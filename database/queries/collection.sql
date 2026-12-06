-- 1. 사용자별 그림 수집 현황. $1: user_id
SELECT
    d.drawing_id, d.chapter_id, d.title, d.reference_image_key, d.drawing_order,
    COALESCE(ra.is_complete, false) AS is_collected,
    ra.image_key AS representative_image_key, ra.record_id AS representative_record_id,
    top.similarity_score AS best_score, top.duration_ms AS best_duration_ms
FROM drawings d JOIN chapters c USING (chapter_id)
LEFT JOIN v_best_saved_artworks ra ON ra.drawing_id = d.drawing_id AND ra.user_id = $1
LEFT JOIN LATERAL (
    -- 최고 점수: 그림이 저장된 기록 중 리더보드 순서로 첫 기록 (대표 그림은 가장 최근 완성 그림이라 다를 수 있다)
    SELECT p2.similarity_score, p2.duration_ms
    FROM play_records p2 JOIN user_artworks a2 USING (record_id)
    WHERE p2.user_id = $1 AND p2.drawing_id = d.drawing_id
    ORDER BY p2.similarity_score DESC, p2.duration_ms, p2.played_at, p2.record_id
    LIMIT 1
) top ON true
WHERE NOT d.catalog_only
ORDER BY c.chapter_order, d.drawing_order;

-- 2. 챕터별 그림 수집 집계. $1: user_id
SELECT
    c.chapter_id, c.title, COUNT(d.drawing_id) AS total_drawings,
    COUNT(cd.drawing_id) AS collected_drawings
FROM chapters c
LEFT JOIN drawings d ON d.chapter_id = c.chapter_id AND NOT d.catalog_only
LEFT JOIN v_completed_drawings cd ON cd.drawing_id = d.drawing_id AND cd.user_id = $1
WHERE EXISTS (SELECT 1 FROM drawings active WHERE active.chapter_id = c.chapter_id AND NOT active.catalog_only)
   OR NOT EXISTS (SELECT 1 FROM drawings any_drawing WHERE any_drawing.chapter_id = c.chapter_id)
GROUP BY c.chapter_id, c.title, c.chapter_order
ORDER BY c.chapter_order;

-- 3. 생물 도감과 사용자별 대표 작품. $1: user_id
SELECT
    d.drawing_id, d.title, p.slug, p.category, p.summary,
    COALESCE(ra.is_complete, false) AS is_collected,
    ra.record_id AS representative_record_id, ra.image_key AS representative_image_key,
    top.similarity_score AS best_score, top.duration_ms AS best_duration_ms,
    COALESCE((
        SELECT json_agg(json_build_object('label', f.label, 'content', f.content) ORDER BY f.fact_order)
        FROM creature_facts f WHERE f.drawing_id = d.drawing_id
    ), '[]'::json) AS facts,
    COALESCE((
        SELECT json_agg(t.content ORDER BY t.tip_order)
        FROM creature_tips t WHERE t.drawing_id = d.drawing_id
    ), '[]'::json) AS tips,
    COALESCE((
        SELECT json_agg(json_build_object('citation', s.citation, 'url', s.url) ORDER BY s.source_order)
        FROM creature_sources s WHERE s.drawing_id = d.drawing_id
    ), '[]'::json) AS sources
FROM creature_profiles p JOIN drawings d USING (drawing_id) JOIN chapters c USING (chapter_id)
LEFT JOIN v_best_saved_artworks ra ON ra.drawing_id = d.drawing_id AND ra.user_id = $1
LEFT JOIN LATERAL (
    -- 최고 점수: 그림이 저장된 기록 중 리더보드 순서로 첫 기록 (대표 그림은 가장 최근 완성 그림이라 다를 수 있다)
    SELECT p2.similarity_score, p2.duration_ms
    FROM play_records p2 JOIN user_artworks a2 USING (record_id)
    WHERE p2.user_id = $1 AND p2.drawing_id = d.drawing_id
    ORDER BY p2.similarity_score DESC, p2.duration_ms, p2.played_at, p2.record_id
    LIMIT 1
) top ON true
ORDER BY c.chapter_order, d.drawing_order;
