// 장면 목록 API (/api/drawings): 챕터와 원본 그림(drawings). 리더보드의 장면 고르기에 쓴다.
//   GET /api/drawings/mine  그림마다 내 대표 작품(완성 그림 경로)과 완성 여부 (스토리 장면 카드의 미리보기와 별 표시). 읽기만 한다.
import { Router } from "express";
import { requireUser } from "../auth.js";
import { pool } from "../db.js";
import { gradeLeaderboardEnabled } from "../features.js";

export const drawingRoutes = Router();

// 대표 작품(미리보기 그림): 그림마다 하나 (v_best_saved_artworks: 고른 그림, 없으면 가장 최근에 완성한 그림).
// complete: DB 공통 완성 기준(일치율 80 이상 또는 색칠 90% 이상)을 넘었는지. v_completed_drawings 와 같은 기준이다.
// playedAt: 그 기록을 완료한 시각.
// lastPlayedAt: 이 그림을 마지막으로 완료한 시각 (미리보기로 고르지 않은 기록 포함). 카드 미리보기가
//   이어 그리던 그림이 그 뒤에 더 그린 것인지 비교한다 (완료할 때 저장한 그리던 그림은 미리보기를 가리지 않게).
drawingRoutes.get("/mine", requireUser, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT b.drawing_id, b.image_key, b.is_complete, b.played_at,
            (SELECT max(r.played_at) FROM play_records r WHERE r.user_id = b.user_id AND r.drawing_id = b.drawing_id) AS last_played_at
       FROM v_best_saved_artworks b WHERE b.user_id = $1 ORDER BY b.drawing_id`,
    [req.userId],
  );
  res.json({
    artworks: rows.map((r) => ({
      drawingId: Number(r.drawing_id), imageKey: r.image_key, complete: r.is_complete,
      playedAt: r.played_at, lastPlayedAt: r.last_played_at,
    })),
  });
});

drawingRoutes.get("/", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT d.drawing_id, d.title, d.reference_image_key, d.drawing_order,
            c.chapter_id, c.title AS chapter_title, c.chapter_order,
            p.category
       FROM drawings d
       JOIN chapters c ON c.chapter_id = d.chapter_id
       LEFT JOIN creature_profiles p ON p.drawing_id = d.drawing_id
      WHERE (to_jsonb(d)->>'catalog_only') IS DISTINCT FROM 'true'
      ORDER BY c.chapter_order, d.drawing_order`,
  );
  res.json({
    gradeLeaderboardEnabled,
    drawings: rows.map((r) => ({
      id: Number(r.drawing_id),
      title: r.title,
      referenceImageKey: r.reference_image_key,
      order: r.drawing_order,
      chapter: { id: Number(r.chapter_id), title: r.chapter_title, order: r.chapter_order },
      // 도감 생물이면 동물·식물·무생물, 스토리 장면이면 null
      category: r.category,
    })),
  });
});
