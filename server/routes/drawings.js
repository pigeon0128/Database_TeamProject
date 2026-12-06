// 장면 목록 API (/api/drawings): 챕터와 원본 그림(drawings). 리더보드의 장면 고르기에 쓴다.
//   GET /api/drawings/completed  내가 완성한 그림 ID 목록 (그림 미리보기 카드의 별 표시). 읽기만 한다.
import { Router } from "express";
import { requireUser } from "../auth.js";
import { pool } from "../db.js";
import { gradeLeaderboardEnabled } from "../features.js";

export const drawingRoutes = Router();

// 완성: 완성 그림이 저장된 대표 작품이 DB 공통 완성 기준(일치율 80 이상 또는 색칠 90% 이상)을 넘은 그림 (v_completed_drawings)
drawingRoutes.get("/completed", requireUser, async (req, res) => {
  const { rows } = await pool.query("SELECT drawing_id FROM v_completed_drawings WHERE user_id = $1 ORDER BY drawing_id", [req.userId]);
  res.json({ drawingIds: rows.map((r) => Number(r.drawing_id)) });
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
