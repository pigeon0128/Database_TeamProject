BEGIN;

CREATE FUNCTION drawing_completion_score() RETURNS integer
LANGUAGE SQL IMMUTABLE PARALLEL SAFE
RETURN 80;

CREATE VIEW v_best_attempts AS
SELECT record_id, user_id, drawing_id, grade, nickname, similarity_score, duration_ms, played_at
FROM (
    SELECT p.*, u.grade, u.nickname,
           row_number() OVER (
               PARTITION BY p.user_id, p.drawing_id, u.grade
               ORDER BY p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p JOIN users u USING (user_id)
) AS attempts
WHERE attempt_rank = 1;

CREATE VIEW v_best_saved_artworks AS
SELECT record_id, user_id, drawing_id, similarity_score, duration_ms, played_at, image_key
FROM (
    SELECT p.*, a.image_key,
           row_number() OVER (
               PARTITION BY p.user_id, p.drawing_id
               ORDER BY p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p JOIN user_artworks a USING (record_id)
) AS attempts
WHERE attempt_rank = 1;

CREATE VIEW v_completed_drawings AS
SELECT user_id, drawing_id
FROM v_best_saved_artworks
WHERE similarity_score >= drawing_completion_score();

CREATE OR REPLACE VIEW v_grade_leaderboard AS
SELECT r.record_id, r.user_id, r.drawing_id, r.grade, r.nickname,
       r.similarity_score, r.duration_ms, r.played_at, a.image_key, r.grade_ranking
FROM (
    SELECT b.*, row_number() OVER (
        PARTITION BY b.drawing_id, b.grade
        ORDER BY b.similarity_score DESC, b.duration_ms, b.played_at, b.record_id
    ) AS grade_ranking
    FROM v_best_attempts b
    WHERE b.grade IS NOT NULL
) r LEFT JOIN user_artworks a USING (record_id);

-- MyRoom currently has one service-wide wire version. 019 enforces that every saved value is 1.
ALTER TABLE user_myrooms DROP COLUMN schema_version;

COMMIT;
