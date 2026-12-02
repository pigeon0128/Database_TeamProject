-- Disposable PostgreSQL already migrated with 027. All fixture rows are rolled back.
BEGIN;
SET LOCAL work_mem = '4MB';
WITH fixture_users AS (
    INSERT INTO users(nickname, grade)
    SELECT 'explain_audit_' || n, NULLIF(n % 10, 0)::smallint
    FROM generate_series(1, 10000) AS fixtures(n)
    RETURNING user_id
)
INSERT INTO play_records(user_id, drawing_id, similarity_score, duration_ms, played_at)
SELECT u.user_id, d, ((u.user_id * 37 + d * 8 + a * 7) % 10000) / 100.0,
       2000 + (u.user_id * 13 + a * 97) % 60000,
       TIMESTAMPTZ '2026-01-01 00:00:00+00' + a * INTERVAL '1 second'
FROM fixture_users u CROSS JOIN generate_series(1, 5) AS drawings(d)
CROSS JOIN generate_series(1, 2) AS attempts(a);

INSERT INTO user_artworks(record_id, image_key)
SELECT p.record_id, 'explain/regular-' || p.record_id || '.png'
FROM play_records p JOIN users u USING (user_id)
WHERE u.nickname LIKE 'explain_audit_%' AND p.record_id % 19 = 0;
WITH ai_fixtures AS (
    SELECT user_id, nextval('user_ai_artworks_ai_artwork_id_seq') AS id,
           ('00000000-0000-4000-8000-' || lpad(substring(nickname FROM '[0-9]+$'), 12, '0'))::uuid AS source
    FROM users WHERE nickname LIKE 'explain_audit_%'
)
INSERT INTO user_ai_artworks (ai_artwork_id, user_id, title, image_key, source_image_id)
SELECT id, user_id, 'EXPLAIN fixture', 'ai-artworks/' || user_id || '/' || id || '.png', source FROM ai_fixtures;
ANALYZE users;
ANALYZE play_records;
ANALYZE user_artworks;
ANALYZE user_ai_artworks;
SELECT user_id AS sample_user FROM users WHERE nickname = 'explain_audit_3' \gset

\echo 'grade leaderboard: API grade 3, drawing 2, top 10 and own rank'
EXPLAIN (ANALYZE, BUFFERS)
SELECT grade_ranking AS ranking, record_id, user_id, nickname, similarity_score, duration_ms, played_at, image_key
FROM v_grade_leaderboard
WHERE drawing_id = 2 AND grade = 3 AND (grade_ranking <= 10 OR user_id = :sample_user)
ORDER BY grade_ranking;

\echo 'overall leaderboard: top 10 and own rank'
EXPLAIN (ANALYZE, BUFFERS)
WITH best_attempts AS (
    SELECT p.record_id, p.user_id, p.similarity_score, p.duration_ms, p.played_at,
           ROW_NUMBER() OVER (
             PARTITION BY p.user_id
             ORDER BY p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p WHERE p.drawing_id = 2
), ranked AS (
    SELECT ROW_NUMBER() OVER (
             ORDER BY b.similarity_score DESC, b.duration_ms, b.played_at, b.record_id
           ) AS ranking, b.record_id, b.user_id, u.nickname, b.similarity_score,
           b.duration_ms, b.played_at, a.image_key
    FROM best_attempts b JOIN users u ON u.user_id = b.user_id
    LEFT JOIN user_artworks a ON a.record_id = b.record_id WHERE b.attempt_rank = 1
)
SELECT * FROM ranked WHERE ranking <= 10 OR user_id = :sample_user ORDER BY ranking;

\echo 'catalog representative artwork and collection'
EXPLAIN (ANALYZE, BUFFERS)
WITH ranked_artworks AS (
    SELECT p.drawing_id, p.record_id, p.similarity_score, p.duration_ms, a.image_key,
           ROW_NUMBER() OVER (
             PARTITION BY p.drawing_id
             ORDER BY p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS rn
    FROM play_records p JOIN user_artworks a ON a.record_id = p.record_id
    WHERE p.user_id = :sample_user
)
SELECT d.drawing_id, p.slug, a.record_id, a.image_key,
       COALESCE(a.similarity_score >= 80, false) AS collected
FROM creature_profiles p JOIN drawings d USING (drawing_id)
LEFT JOIN ranked_artworks a ON a.drawing_id = d.drawing_id AND a.rn = 1;

\echo 'AI myroom list: owner and optional artwork filters'
EXPLAIN (ANALYZE, BUFFERS)
SELECT ai_artwork_id, title, image_key FROM user_ai_artworks
WHERE user_id = :sample_user ORDER BY ai_artwork_id;

\echo 'AI source retry lookup: owner and source image'
EXPLAIN (ANALYZE, BUFFERS)
SELECT ai_artwork_id, title, image_key FROM user_ai_artworks
WHERE user_id = :sample_user AND source_image_id = '00000000-0000-4000-8000-000000000003';
ROLLBACK;
