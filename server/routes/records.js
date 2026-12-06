// 기록 API: 기록 저장(/api/play-records), 리더보드(/api/leaderboard).
// 표: play_records, user_artworks. 완성 그림은 서버 폴더에 파일로 두고 DB에는 경로(image_key)만 저장한다
// (migrations/001_initial.sql 의 원래 설계, 파일 저장은 ../storage.js). 브라우저는 /uploads/<image_key> 로 그림을 받는다.
import { Router } from "express";
import { requireUser, sessionUserId } from "../auth.js";
import { pool } from "../db.js";
import { BadRequest } from "../errors.js";
import { gradeLeaderboardEnabled } from "../features.js";
import { artworkKey, removeUnreferencedArtworks, saveFile } from "../storage.js";

/** 완성 그림 최대 크기 (PNG, 바이트) */
const MAX_ARTWORK_BYTES = 3 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const attemptOrder = "similarity_score DESC, duration_ms, played_at, record_id";

/** "data:image/png;base64,..." 를 PNG 바이트로. 없으면 null */
function readArtwork(value) {
  if (value == null) return null;
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(value));
  if (!match) throw new BadRequest("그림 형식이 올바르지 않아요.");
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > MAX_ARTWORK_BYTES) throw new BadRequest("그림이 너무 커서 저장하지 못했어요.");
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) throw new BadRequest("그림 형식이 올바르지 않아요.");
  return bytes;
}

export const recordRoutes = Router();

// 기록을 저장하고, 완성 그림은 사용자·그림마다 많아야 2개 기록에만 남긴다:
//   - 미리보기 기록(대표): 장면·도감 카드 미리보기, 완성 별, 도감 수집 완료, 마이룸 갤러리가 이 그림을 보여 준다 (DB v_best_saved_artworks).
//     완성한 새 기록은 setPreview 가 false 가 아니면 미리보기가 된다 ("미리보기를 이 그림으로 바꿀까요?" 에서 아니요면 false).
//     완성하지 못한 새 기록은 미리보기가 없거나, 지금 미리보기도 미완성이고 새 기록이 최고 기록일 때만 미리보기가 된다.
//     고른 미리보기는 user_drawing_previews 에 적어 둔다 (migrations/035).
//   - 최고 기록: 리더보드 규칙(일치율↓, 걸린 시간↑, 완료 시각↑, 기록 ID↑, database/queries/leaderboard.sql).
//     리더보드와 도감 "최고 n점"이 이 그림을 보여 준다.
// 새 기록이 둘 중 하나가 되면 그림 파일을 저장하고, 둘 다 아닌 이전 기록의 그림(행과 파일)을 지운다. 아니면 기록만 저장한다.
// fillPct: 흰 선이 아닌 구역 중 색칠한 비율 (0~100). 색칠할 수 없는 화면이면 null
// setPreview: 완성했을 때 미리보기를 새 그림으로 바꿀지 (기본 true)
//
// 파일과 DB는 한 트랜잭션으로 묶을 수 없어서 순서로 맞춘다:
//   새 파일 쓰기 → DB 커밋 → 이전 파일 지우기. DB가 실패하면 새 파일을 지우고, 이전 파일은 커밋한 뒤에만 지운다.
recordRoutes.post("/play-records", requireUser, async (req, res) => {
  const drawingId = Number(req.body?.drawingId);
  const score = Number(req.body?.similarityScore);
  const durationMs = Number(req.body?.durationMs);
  const fillPct = req.body?.fillPct == null ? null : Number(req.body.fillPct);
  if (!Number.isInteger(drawingId) || drawingId <= 0) throw new BadRequest("그림 정보가 올바르지 않아요.");
  if (!Number.isFinite(score) || score < 0 || score > 100) throw new BadRequest("점수는 0~100 사이여야 해요.");
  if (!Number.isInteger(durationMs) || durationMs < 0) throw new BadRequest("걸린 시간이 올바르지 않아요.");
  if (fillPct !== null && (!Number.isFinite(fillPct) || fillPct < 0 || fillPct > 100)) throw new BadRequest("색칠 비율은 0~100 사이여야 해요.");
  const artwork = readArtwork(req.body?.image);
  const setPreview = req.body?.setPreview !== false;

  const client = await pool.connect();
  let newKey = null;
  let oldKeys = [];
  let commitStarted = false;
  try {
    await client.query("BEGIN");
    // 같은 사용자가 동시에 두 기록을 올려도 최고 기록 판단이 꼬이지 않게 사용자 행을 잠근다
    await client.query("SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE", [req.userId]);
    const { rows } = await client.query(
      `INSERT INTO play_records (user_id, drawing_id, similarity_score, duration_ms, fill_pct)
       VALUES ($1, $2, ROUND($3::numeric, 2), $4, ROUND($5::numeric, 2))
       RETURNING record_id, played_at, is_drawing_complete(similarity_score, fill_pct) AS complete`,
      [req.userId, drawingId, score, durationMs, fillPct],
    );
    const recordId = String(rows[0].record_id);
    const newComplete = rows[0].complete;
    // 지금 미리보기 (새 기록은 아직 그림이 없어서 여기 들어가지 않는다)
    const { rows: [current] } = await client.query(
      "SELECT record_id, is_complete FROM v_best_saved_artworks WHERE user_id = $1 AND drawing_id = $2",
      [req.userId, drawingId],
    );
    const { rows: [top] } = await client.query(
      `SELECT record_id FROM play_records WHERE user_id = $1 AND drawing_id = $2 ORDER BY ${attemptOrder} LIMIT 1`,
      [req.userId, drawingId],
    );
    const isTop = String(top.record_id) === recordId;
    // isBest: 이번 기록이 미리보기(대표)가 됐는지 (장면 카드·도감에 이 그림이 보인다)
    const isBest = Boolean(artwork) && (
      !current || (newComplete ? setPreview : !current.is_complete && isTop)
    );
    const previewId = isBest ? recordId : current ? String(current.record_id) : null;
    if (artwork && (isBest || isTop)) {
      const keep = [recordId, previewId, String(top.record_id)].filter((id) => id !== null);
      const removed = await client.query(
        `DELETE FROM user_artworks a USING play_records p
          WHERE a.record_id = p.record_id AND p.user_id = $1 AND p.drawing_id = $2
            AND p.record_id <> ALL($3::bigint[])
          RETURNING a.image_key, a.record_id`,
        [req.userId, drawingId, keep],
      );
      oldKeys = removed.rows
        .filter((r) => r.image_key === artworkKey(req.userId, r.record_id))
        .map((r) => r.image_key);
      const key = artworkKey(req.userId, recordId);
      await saveFile(key, artwork, { flag: "wx" });
      newKey = key;
      await client.query("INSERT INTO user_artworks (record_id, image_key) VALUES ($1, $2)", [recordId, newKey]);
      // 미리보기를 적어 둔다. 새 그림이 미리보기가 아니면(아니요, 또는 최고 기록이라서만 남긴 그림) 지금 미리보기를 그대로 적어
      // "가장 최근에 완성한 그림" 규칙이 새 그림을 미리보기로 고르지 않게 한다.
      if (previewId !== null) {
        await client.query(
          `INSERT INTO user_drawing_previews (user_id, drawing_id, record_id) VALUES ($1, $2, $3)
           ON CONFLICT (user_id, drawing_id) DO UPDATE SET record_id = EXCLUDED.record_id`,
          [req.userId, drawingId, previewId],
        );
      }
    }
    commitStarted = true;
    await client.query("COMMIT");
    await removeUnreferencedArtworks(client, oldKeys);
    res.status(201).json({ recordId: Number(recordId), playedAt: rows[0].played_at, isBest, complete: rows[0].complete, imageKey: newKey });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (newKey && (!commitStarted || ["23514", "23505", "23503", "40001", "40P01"].includes(err.code))) {
      await removeUnreferencedArtworks(client, [newKey]);
    }
    throw err;
  } finally {
    client.release();
  }
});

async function overallLeaderboard(params) {
  const query = (best) => pool.query(
    `WITH ranked AS (
       SELECT row_number() OVER (ORDER BY ${attemptOrder}) AS ranking, b.*, a.image_key
       FROM (${best}) b LEFT JOIN user_artworks a USING (record_id)
     )
     SELECT * FROM ranked WHERE ranking <= $2 OR user_id = $3 ORDER BY ranking`,
    params,
  );
  try {
    return await query(`
      SELECT record_id, user_id, nickname, similarity_score, duration_ms, played_at
      FROM v_best_attempts WHERE drawing_id = $1`);
  } catch (error) {
    if (error.code !== "42P01" || !error.message.includes('"v_best_attempts"')) throw error;
    // The public overall board also runs while a legacy database is being upgraded.
    return query(`
      SELECT record_id, user_id, nickname, similarity_score, duration_ms, played_at
      FROM (
        SELECT DISTINCT ON (user_id) record_id, user_id, similarity_score, duration_ms, played_at
        FROM play_records WHERE drawing_id = $1 ORDER BY user_id, ${attemptOrder}
      ) prior JOIN users USING (user_id)`);
  }
}

// database/queries/leaderboard.sql 과 같은 규칙(사용자별 최고 기록 1건, 일치율↓ 시간↑ 완료시각↑ 기록ID↑)에
// 그림 ID·개수를 매개변수로 받고, 상위 N명 밖에 있는 내 순위도 함께 돌려준다. 기록의 그림 경로(image_key)도 함께 준다.
recordRoutes.get("/leaderboard", async (req, res) => {
  const drawingId = Number(req.query.drawingId);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  if (!Number.isInteger(drawingId) || drawingId <= 0) throw new BadRequest("그림 정보가 올바르지 않아요.");
  const me = sessionUserId(req);
  const gradeOption = req.query.grade;
  if (gradeOption !== undefined && (typeof gradeOption !== "string" || !/^[0-9]$/.test(gradeOption))) {
    throw new BadRequest("학년은 0~9 사이여야 해요.");
  }
  const grade = Number(gradeOption ?? 0);
  if (grade > 0) {
    res.set("Cache-Control", "no-store");
    if (!gradeLeaderboardEnabled) return res.status(403).json({ error: "학년별 순위는 준비 중이에요." });
  }

  const { rows } = grade > 0 ? await pool.query(
    `SELECT grade_ranking AS ranking, record_id, user_id, nickname, similarity_score, duration_ms, played_at, image_key
       FROM v_grade_leaderboard
      WHERE drawing_id = $1 AND grade = $4 AND (grade_ranking <= $2 OR user_id = $3)
      ORDER BY grade_ranking`,
    [drawingId, limit, me, grade],
  ) : await overallLeaderboard([drawingId, limit, me]);

  const entries = rows.map((r) => ({
    ranking: Number(r.ranking),
    recordId: Number(r.record_id),
    imageKey: r.image_key,
    userId: Number(r.user_id),
    nickname: r.nickname,
    score: Number(r.similarity_score),
    durationMs: r.duration_ms,
    playedAt: r.played_at,
  }));
  res.json({
    top: entries.filter((e) => e.ranking <= limit),
    me: entries.find((e) => me !== null && String(e.userId) === me) ?? null,
  });
});
