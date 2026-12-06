// 도감 API (/api/collection): 생물 도감 목록과 내 수집 현황.
// 대표 작품(그림·수집 완료)은 가장 최근에 완성한 그림, 최고 점수·시간은 그림이 저장된 기록 중 최고 기록이다.
// database/queries/collection.sql 의 3번 쿼리와 같다 (대표 작품 규칙은 리더보드와 같다: 일치율↓ 시간↑ 완료시각↑ 기록ID↑).
// 수집 완료는 완성 그림이 저장된 대표 작품과 DB 공통 완성 기준(일치율 80 이상 또는 색칠 90% 이상, is_drawing_complete)으로 판단한다.
// 표: creature_profiles·creature_facts·creature_tips (migrations/007), creature_sources (migrations/011), drawings, play_records, user_artworks
import { Router } from "express";
import { requireUser } from "../auth.js";
import { pool } from "../db.js";

export const collectionRoutes = Router();

collectionRoutes.get("/", requireUser, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT d.drawing_id, d.title, p.slug, p.category, p.summary,
            COALESCE(ra.is_complete, false) AS is_collected,
            ra.record_id AS representative_record_id,
            ra.image_key AS representative_image_key,
            top.similarity_score AS best_score,
            top.duration_ms AS best_duration_ms,
            COALESCE((SELECT json_agg(json_build_object('label', f.label, 'content', f.content) ORDER BY f.fact_order)
                        FROM creature_facts f WHERE f.drawing_id = d.drawing_id), '[]'::json) AS facts,
            COALESCE((SELECT json_agg(t.content ORDER BY t.tip_order)
                        FROM creature_tips t WHERE t.drawing_id = d.drawing_id), '[]'::json) AS tips,
            COALESCE((SELECT json_agg(json_build_object('citation', s.citation, 'url', s.url) ORDER BY s.source_order)
                        FROM creature_sources s WHERE s.drawing_id = d.drawing_id), '[]'::json) AS sources
       FROM creature_profiles p
       JOIN drawings d ON d.drawing_id = p.drawing_id
       JOIN chapters c ON d.chapter_id = c.chapter_id
       LEFT JOIN v_best_saved_artworks ra ON d.drawing_id = ra.drawing_id AND ra.user_id = $1
       LEFT JOIN LATERAL (
            -- 최고 점수: 그림이 저장된 기록 중 리더보드 순서로 첫 기록 (대표 그림은 가장 최근 완성 그림이라 다를 수 있다)
            SELECT p2.similarity_score, p2.duration_ms
              FROM play_records p2 JOIN user_artworks a2 USING (record_id)
             WHERE p2.user_id = $1 AND p2.drawing_id = d.drawing_id
             ORDER BY p2.similarity_score DESC, p2.duration_ms, p2.played_at, p2.record_id
             LIMIT 1
       ) top ON true
      ORDER BY c.chapter_order, d.drawing_order`,
    [req.userId],
  );
  res.json({
    creatures: rows.map((r) => ({
      drawingId: Number(r.drawing_id),
      name: r.title,
      slug: r.slug,
      category: r.category,
      summary: r.summary,
      facts: r.facts,
      tips: r.tips,
      sources: r.sources,
      collected: r.is_collected,
      recordId: r.representative_record_id === null ? null : Number(r.representative_record_id),
      imageKey: r.representative_image_key,
      bestScore: r.best_score === null ? null : Number(r.best_score),
      bestDurationMs: r.best_duration_ms,
    })),
  });
});
