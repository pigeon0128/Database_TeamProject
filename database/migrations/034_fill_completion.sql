BEGIN;

-- 색칠로도 완성: 흰 선 따라 그리기 점수(similarity_score)가 80 이상이거나,
-- 흰 선이 아닌 구역을 칠한 비율(fill_pct)이 90 이상이면 완성(수집 완료·완성 작품)이다.
-- fill_pct 는 완료할 때 브라우저가 색칠 층에서 잰 값이다. 이 열이 생기기 전 기록과 색칠할 수 없는 화면의 기록은 NULL.

ALTER TABLE play_records
    ADD COLUMN fill_pct NUMERIC(5,2),
    ADD CONSTRAINT play_records_fill_pct_range CHECK (fill_pct BETWEEN 0 AND 100);

CREATE FUNCTION drawing_fill_completion_pct() RETURNS integer
LANGUAGE SQL IMMUTABLE PARALLEL SAFE
RETURN 90;

-- 한 기록이 완성인지. 서버(routes/records.js)와 VIEW 가 같은 기준을 쓴다.
CREATE FUNCTION is_drawing_complete(score numeric, fill numeric) RETURNS boolean
LANGUAGE SQL IMMUTABLE PARALLEL SAFE
RETURN score >= drawing_completion_score() OR COALESCE(fill >= drawing_fill_completion_pct(), false);

-- 저장 작품 대표 (장면 카드 미리보기·별, 도감 수집 완료, 완성 작품 수, 마이룸 갤러리가 보여 주는 그림):
--   완성한 기록이 있으면 그중 가장 최근에 완성한 기록. 다시 그려서 또 완성하면 새 그림으로 바뀐다.
--   완성한 기록이 없으면 리더보드와 같은 순서 (점수↓ 시간↑ 완료시각↑ 기록ID↑).
-- 서버(routes/records.js 의 representativeOrder)가 같은 순서로 그림 파일을 남긴다.
-- 출력 열은 그대로 두고 is_complete 를 끝에 더한다.
CREATE OR REPLACE VIEW v_best_saved_artworks AS
SELECT record_id, user_id, drawing_id, similarity_score, duration_ms, played_at, image_key, is_complete
FROM (
    SELECT p.record_id, p.user_id, p.drawing_id, p.similarity_score, p.duration_ms, p.played_at, a.image_key,
           is_drawing_complete(p.similarity_score, p.fill_pct) AS is_complete,
           row_number() OVER (
               PARTITION BY p.user_id, p.drawing_id
               ORDER BY is_drawing_complete(p.similarity_score, p.fill_pct) DESC,
                        CASE WHEN is_drawing_complete(p.similarity_score, p.fill_pct) THEN p.played_at END DESC NULLS LAST,
                        CASE WHEN is_drawing_complete(p.similarity_score, p.fill_pct) THEN p.record_id END DESC NULLS LAST,
                        p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p JOIN user_artworks a USING (record_id)
) AS attempts
WHERE attempt_rank = 1;

CREATE OR REPLACE VIEW v_completed_drawings AS
SELECT user_id, drawing_id
FROM v_best_saved_artworks
WHERE is_complete;

-- 최고 점수 저장 작품: 그림이 저장된 기록 중 리더보드 순서로 첫 기록 (점수↓ 시간↑ 완료시각↑ 기록ID↑).
-- 서버는 이 기록의 그림 파일도 남기므로(routes/records.js) 리더보드 최고 기록의 그림과 같다.
-- 마이룸 갤러리와 도감의 "최고 n점"이 쓴다. (대표 작품 v_best_saved_artworks 는 가장 최근에 완성한 그림이라 다를 수 있다)
CREATE VIEW v_top_saved_artworks AS
SELECT record_id, user_id, drawing_id, similarity_score, duration_ms, played_at, image_key
FROM (
    SELECT p.record_id, p.user_id, p.drawing_id, p.similarity_score, p.duration_ms, p.played_at, a.image_key,
           row_number() OVER (
               PARTITION BY p.user_id, p.drawing_id
               ORDER BY p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p JOIN user_artworks a USING (record_id)
) AS attempts
WHERE attempt_rank = 1;

-- 마이룸 갤러리는 원래대로 최고 점수 그림을 건다 (031 의 정의에서 v_best_saved_artworks 만 바꾼다).
CREATE OR REPLACE VIEW v_gallery_artworks AS
SELECT saved.user_id, saved.drawing_id, NULL::bigint AS ai_artwork_id,
       d.title, p.slug,
       CASE WHEN p.drawing_id IS NULL THEN 'story' ELSE 'creature' END AS kind,
       saved.image_key, d.chapter_id, d.drawing_order
FROM v_top_saved_artworks saved JOIN drawings d USING (drawing_id)
LEFT JOIN creature_profiles p USING (drawing_id)
UNION ALL
SELECT user_id, NULL, ai_artwork_id, title, NULL, 'ai', image_key, NULL, NULL
FROM user_ai_artworks;

COMMIT;
