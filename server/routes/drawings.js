// 장면 목록 API (/api/drawings): 챕터와 원본 그림(drawings). 리더보드의 장면 고르기에 쓴다.
//   GET /api/drawings/mine  그림마다 내 대표 작품(완성 그림 경로)과 완성 여부 (스토리 장면 카드의 미리보기와 별 표시). 읽기만 한다.
import { Router } from "express";
import { requireUser } from "../auth.js";
import { pool } from "../db.js";
import { gradeLeaderboardEnabled } from "../features.js";

export const drawingRoutes = Router();

// 대표 작품: 완성 그림이 저장된 기록 중 그림마다 하나 (v_best_saved_artworks, 완성한 기록 먼저).
// complete: DB 공통 완성 기준(일치율 80 이상 또는 색칠 90% 이상)을 넘었는지. v_completed_drawings 와 같은 기준이다.
// playedAt: 그 기록을 완료한 시각 (카드 미리보기가 이어 그리던 그림과 어느 쪽이 더 나중인지 비교한다).
drawingRoutes.get("/mine", requireUser, async (req, res) => {
  const { rows } = await pool.query(
    "SELECT drawing_id, image_key, is_complete, played_at FROM v_best_saved_artworks WHERE user_id = $1 ORDER BY drawing_id",
    [req.userId],
  );
  res.json({
    artworks: rows.map((r) => ({ drawingId: Number(r.drawing_id), imageKey: r.image_key, complete: r.is_complete, playedAt: r.played_at })),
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
