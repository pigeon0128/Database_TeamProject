BEGIN;

-- 미리보기 그림 고르기: 그림을 완성했을 때 "미리보기를 이 그림으로 바꿀까요?" 에 답한 결과를 적어 둔다.
-- 사용자·그림마다 한 줄, 미리보기(장면 카드·도감 카드 그림, 완성 별, 도감 수집 완료, 마이룸 갤러리)로 쓸 기록.
-- 고른 기록이 없으면 지금처럼 가장 최근에 완성한 그림(034)을 쓴다. 그래서 이 표가 비어 있어도 화면은 그대로다.
-- 그림 파일이 지워지면(user_artworks) 이 줄도 같이 지워지고, 다시 034 규칙으로 돌아간다.
-- 리더보드와 도감 "최고 n점"(최고 점수 그림)은 이 표를 보지 않는다.
CREATE TABLE user_drawing_previews (
    user_id bigint NOT NULL,
    drawing_id bigint NOT NULL,
    record_id bigint NOT NULL UNIQUE REFERENCES user_artworks(record_id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, drawing_id),
    FOREIGN KEY (record_id, user_id, drawing_id) REFERENCES play_records(record_id, user_id, drawing_id) ON DELETE CASCADE
);

-- 저장 작품 대표 = 미리보기 그림: 고른 기록이 있으면 그것, 없으면 034 의 순서 (가장 최근에 완성한 그림 → 리더보드 순서).
-- 034 정의에서 ORDER BY 맨 앞에 "고른 기록 먼저" 하나만 더했다. 출력 열은 그대로.
CREATE OR REPLACE VIEW v_best_saved_artworks AS
SELECT record_id, user_id, drawing_id, similarity_score, duration_ms, played_at, image_key, is_complete
FROM (
    SELECT p.record_id, p.user_id, p.drawing_id, p.similarity_score, p.duration_ms, p.played_at, a.image_key,
           is_drawing_complete(p.similarity_score, p.fill_pct) AS is_complete,
           row_number() OVER (
               PARTITION BY p.user_id, p.drawing_id
               ORDER BY (chosen.record_id IS NOT NULL) DESC,
                        is_drawing_complete(p.similarity_score, p.fill_pct) DESC,
                        CASE WHEN is_drawing_complete(p.similarity_score, p.fill_pct) THEN p.played_at END DESC NULLS LAST,
                        CASE WHEN is_drawing_complete(p.similarity_score, p.fill_pct) THEN p.record_id END DESC NULLS LAST,
                        p.similarity_score DESC, p.duration_ms, p.played_at, p.record_id
           ) AS attempt_rank
    FROM play_records p JOIN user_artworks a USING (record_id)
    LEFT JOIN user_drawing_previews chosen USING (record_id)
) AS attempts
WHERE attempt_rank = 1;

COMMIT;
