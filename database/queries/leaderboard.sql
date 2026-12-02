SELECT
    ROW_NUMBER() OVER (
        ORDER BY similarity_score DESC, duration_ms, played_at, record_id
    ) AS ranking,
    nickname,
    similarity_score,
    duration_ms,
    played_at
FROM v_best_attempts
WHERE drawing_id = 1
ORDER BY ranking
LIMIT 10;
