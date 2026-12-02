BEGIN;

ALTER TABLE chapters ADD COLUMN chapter_code text UNIQUE
    CHECK (chapter_code ~ '^[a-z0-9-]+$');
ALTER TABLE drawings ADD COLUMN drawing_code text UNIQUE
    CHECK (drawing_code ~ '^[a-z0-9-]{1,80}$'),
    ADD COLUMN catalog_only boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT chk_catalog_drawings_have_code CHECK (NOT catalog_only OR drawing_code IS NOT NULL);

-- Attach stable codes only to identified legacy content. Older custom rows retain their IDs and settings.
UPDATE chapters SET chapter_code = 'special'
WHERE chapter_id = 1 AND EXISTS (
    SELECT 1 FROM drawings WHERE drawing_id = 1 AND chapter_id = 1 AND reference_image_key = 'story/forest-guide.webp'
);
UPDATE chapters SET chapter_code = 'creature-guide'
WHERE chapter_id = 2 AND EXISTS (
    SELECT 1 FROM drawings d JOIN creature_profiles p USING (drawing_id) WHERE d.chapter_id = 2
);
UPDATE drawings SET drawing_code = 'forest-music'
WHERE drawing_id = 1 AND chapter_id = 1 AND reference_image_key = 'story/forest-guide.webp';
UPDATE drawings d SET drawing_code = 'creature-' || p.slug
FROM creature_profiles p
WHERE p.drawing_id = d.drawing_id AND d.drawing_code IS NULL AND p.slug ~ '^[a-z0-9-]{1,71}$';

-- Frozen from scripts/story-catalog.mjs against the frontend at origin/main 149a5af.
-- Existing IDs and display order are left intact. A reserved-ID collision aborts this transaction.
INSERT INTO chapters(chapter_id, chapter_code, title, chapter_order)
OVERRIDING SYSTEM VALUE VALUES
    (1001, 'ch1-1', '도로랜드에서 온 초대장', 101),
    (1002, 'ch1-2', '사라진 지도 조각과 운전면허시험', 102),
    (1003, 'ch1-3', '출입금지 너머의 비밀', 103),
    (1004, 'ch2-2', '멈춰버린 하모니아', 104),
    (1005, 'ch2-3', '소리에도 생명이 있구나', 105),
    (1006, 'ch3-1', '밤에 나타난 파란 빛', 106),
    (1007, 'ch3-2', '기억의 틈', 107),
    (1008, 'ch3-3', '흩어진 부품들', 108);

INSERT INTO drawings(drawing_id, chapter_id, drawing_code, title, reference_image_key, drawing_order, catalog_only)
OVERRIDING SYSTEM VALUE VALUES
    (10001, 1001, 'ch1-1-scene-01', '의문의 초대장', 'story/chapters/ch1-1/lineart/scene-01__1501x1048_lineart.webp', 1, true),
    (10002, 1001, 'ch1-1-scene-02', '설레는 출발', 'story/chapters/ch1-1/lineart/scene-02__1496x1051_lineart.webp', 2, true),
    (10003, 1001, 'ch1-1-scene-03', '꿈의 테마파크 도착', 'story/chapters/ch1-1/lineart/scene-03__1504x1046_lineart.webp', 3, true),
    (10004, 1001, 'ch1-1-scene-04', '반가운 환영', 'story/chapters/ch1-1/lineart/scene-04__2170x725_lineart.webp', 4, true),
    (10005, 1001, 'ch1-1-scene-05', '설레는 첫인사', 'story/chapters/ch1-1/lineart/scene-05__1916x821_lineart.webp', 5, true),
    (10006, 1001, 'ch1-1-scene-06', '모험의 시작', 'story/chapters/ch1-1/lineart/scene-06__1498x1050_lineart.webp', 6, true),
    (10007, 1002, 'ch1-2-scene-01-01', '자연과 기술의 만남', 'story/chapters/ch1-2/lineart/ch1-2-scene-01-01__1496x1051_lineart.webp', 1, true),
    (10008, 1002, 'ch1-2-scene-02-03', '친해지는 시간', 'story/chapters/ch1-2/lineart/ch1-2-scene-02-03__1975x796_lineart.webp', 2, true),
    (10009, 1002, 'ch1-2-scene-03-01', '간판 뒤의 지도 조각', 'story/chapters/ch1-2/lineart/ch1-2-scene-03-01__1378x1142_lineart.webp', 3, true),
    (10010, 1002, 'ch1-2-scene-03-02', '접시 뒤의 지도 조각', 'story/chapters/ch1-2/lineart/ch1-2-scene-03-02__1445x1088_lineart.webp', 4, true),
    (10011, 1002, 'ch1-2-scene-04-01', '도로카 조립 완료', 'story/chapters/ch1-2/lineart/ch1-2-scene-04-01__1501x1048_lineart.webp', 5, true),
    (10012, 1002, 'ch1-2-scene-05-01', '첫 운전을 꿈꾸며', 'story/chapters/ch1-2/lineart/ch1-2-scene-05-01__1498x1050_lineart.webp', 6, true),
    (10013, 1002, 'ch1-2-scene-05-02', '아슬아슬한 코너', 'story/chapters/ch1-2/lineart/ch1-2-scene-05-02__1673x940_lineart.webp', 7, true),
    (10014, 1002, 'ch1-2-scene-05-03', '결승선을 향해', 'story/chapters/ch1-2/lineart/ch1-2-scene-05-03__973x1616_lineart.webp', 8, true),
    (10015, 1002, 'ch1-2-scene-07-01', '탐험 역할 나누기', 'story/chapters/ch1-2/lineart/ch1-2-scene-07-01__1498x1050_lineart.webp', 9, true),
    (10016, 1002, 'ch1-2-scene-08-01', '동물 감지 구간', 'story/chapters/ch1-2/lineart/ch1-2-scene-08-01__1144x1375_lineart.webp', 10, true),
    (10017, 1002, 'ch1-2-scene-08-02', '동물 보호 정지 신호', 'story/chapters/ch1-2/lineart/ch1-2-scene-08-02__1180x1333_lineart.webp', 11, true),
    (10018, 1002, 'ch1-2-scene-08-03', '낮잠 자는 사자 가족', 'story/chapters/ch1-2/lineart/ch1-2-scene-08-03__1127x1396_lineart.webp', 12, true),
    (10019, 1002, 'ch1-2-scene-08-04', '조심조심 통과하기', 'story/chapters/ch1-2/lineart/ch1-2-scene-08-04__1127x1396_lineart.webp', 13, true),
    (10020, 1002, 'ch1-2-scene-08-05', '숲속 친구들과 인사', 'story/chapters/ch1-2/lineart/ch1-2-scene-08-05__1114x1411_lineart.webp', 14, true),
    (10021, 1002, 'ch1-2-scene-09-01', '운전면허증 획득', 'story/chapters/ch1-2/lineart/ch1-2-scene-09-01__1494x1053_lineart.webp', 15, true),
    (10022, 1002, 'ch1-2-scene-10-01', '험난한 길도 거뜬히', 'story/chapters/ch1-2/lineart/ch1-2-scene-10-01__1486x1059_lineart.webp', 16, true),
    (10023, 1003, 'ch1-3-scene-01', '낯선 단어 ‘NOSTALGIA’', 'story/chapters/ch1-3/lineart/ch1-3-scene-01__1735x906_lineart.webp', 1, true),
    (10024, 1003, 'ch1-3-scene-02', '고된 수리 뒤의 휴식', 'story/chapters/ch1-3/lineart/ch1-3-scene-02__1715x917_lineart.webp', 2, true),
    (10025, 1003, 'ch1-3-scene-03', '긴급 출동', 'story/chapters/ch1-3/lineart/ch1-3-scene-03__1505x1045_lineart.webp', 3, true),
    (10026, 1003, 'ch1-3-scene-04', '출입금지 표지판', 'story/chapters/ch1-3/lineart/ch1-3-scene-04__1446x1087_lineart.webp', 4, true),
    (10027, 1003, 'ch1-3-scene-06', '오래된 창고', 'story/chapters/ch1-3/lineart/ch1-3-scene-06__1496x1051_lineart.webp', 5, true),
    (10028, 1003, 'ch1-3-scene-07', '창고 속 수상한 물건들', 'story/chapters/ch1-3/lineart/ch1-3-scene-07__1503x1046_lineart.webp', 6, true),
    (10029, 1003, 'ch1-3-scene-08', '굳게 잠긴 비밀 상자', 'story/chapters/ch1-3/lineart/ch1-3-scene-08__1194x1317_lineart.webp', 7, true),
    (10030, 1003, 'ch1-3-scene-09', '톱니바퀴가 든 상자', 'story/chapters/ch1-3/lineart/ch1-3-scene-09__1495x1052_lineart.webp', 8, true),
    (10031, 1003, 'ch1-3-scene-11', '빛바랜 오래된 액자', 'story/chapters/ch1-3/lineart/ch1-3-scene-11__1488x1057_lineart.webp', 9, true),
    (10032, 1003, 'ch1-3-scene-12', '그림 뒤에 숨긴 조각', 'story/chapters/ch1-3/lineart/ch1-3-scene-12__1474x1067_lineart.webp', 10, true),
    (10033, 1003, 'ch1-3-scene-13', '자일로에게 달려가자', 'story/chapters/ch1-3/lineart/ch1-3-scene-13__1506x1044_lineart.webp', 11, true),
    (10034, 1003, 'ch1-3-scene-14', '완성된 지도의 문양', 'story/chapters/ch1-3/lineart/ch1-3-scene-14__1860x846_lineart.webp', 12, true),
    (10035, 1003, 'ch1-3-scene-15', '동굴 속 파란 불꽃', 'story/chapters/ch1-3/lineart/ch1-3-scene-15__1938x812_lineart.webp', 13, true),
    (10036, 1003, 'ch1-3-scene-16', '철창에 갇힌 동물들', 'story/chapters/ch1-3/lineart/ch1-3-scene-16__1787x880_lineart.webp', 14, true),
    (10037, 1003, 'ch1-3-scene-17', '동굴 깊은 곳으로 향하는 계단', 'story/chapters/ch1-3/lineart/ch1-3-scene-17__1500x1049_lineart.webp', 15, true),
    (10038, 1003, 'ch1-3-scene-18', '덩굴에 가려진 입구', 'story/chapters/ch1-3/lineart/ch1-3-scene-18__1188x1324_lineart.webp', 16, true),
    (10039, 1003, 'ch1-3-scene-19', '봉인된 낡은 일기장', 'story/chapters/ch1-3/lineart/ch1-3-scene-19__1117x1408_lineart.webp', 17, true),
    (10040, 1004, 'ch2-2-scene-01', '멈춰 버린 하모니아', 'story/chapters/ch2-2/lineart/ch2-2-scene-01__1492x1054_lineart.webp', 1, true),
    (10041, 1004, 'ch2-2-scene-02', '범인을 찾아라', 'story/chapters/ch2-2/lineart/ch2-2-scene-02__1489x1056_lineart.webp', 2, true),
    (10042, 1004, 'ch2-2-scene-03', '사라진 악보', 'story/chapters/ch2-2/lineart/ch2-2-scene-03__1496x1051_lineart.webp', 3, true),
    (10043, 1004, 'ch2-2-scene-04', '하모니아 긴급 수리', 'story/chapters/ch2-2/lineart/ch2-2-scene-04__2170x725_lineart.webp', 4, true),
    (10044, 1004, 'ch2-2-scene-05', '되살아난 하모니아의 선율', 'story/chapters/ch2-2/lineart/ch2-2-scene-05__1490x1055_lineart.webp', 5, true),
    (10045, 1005, 'ch2-3-scene-01', '새 노래 만들기', 'story/chapters/ch2-3/lineart/ch2-3-scene-01__1070x1470_lineart.webp', 1, true),
    (10046, 1005, 'ch2-3-scene-02', '하모니아 콩쿠르', 'story/chapters/ch2-3/lineart/ch2-3-scene-02__2030x775_lineart.webp', 2, true),
    (10047, 1005, 'ch2-3-scene-03', '스튜디오의 작은 기적', 'story/chapters/ch2-3/lineart/ch2-3-scene-03__1495x1052_lineart.webp', 3, true),
    (10048, 1005, 'ch2-3-scene-04', '새로운 선율의 탄생', 'story/chapters/ch2-3/lineart/ch2-3-scene-04__1494x1052_lineart.webp', 4, true),
    (10049, 1005, 'ch2-3-scene-05', '돌아온 도로랜드의 활기', 'story/chapters/ch2-3/lineart/ch2-3-scene-05__2009x783_lineart.webp', 5, true),
    (10050, 1005, 'ch2-3-scene-06', '생명을 얻은 회전목마', 'story/chapters/ch2-3/lineart/ch2-3-scene-06__1272x1237_lineart.webp', 6, true),
    (10051, 1006, 'ch3-1-scene-01', '하모니아 정기 점검', 'story/chapters/ch3-1/lineart/ch3-1-scene-01__1317x1194_lineart.webp', 1, true),
    (10052, 1006, 'ch3-1-scene-02', '다시 울리는 하모니아', 'story/chapters/ch3-1/lineart/ch3-1-scene-02__1658x949_lineart.webp', 2, true),
    (10053, 1006, 'ch3-1-scene-03', '밤길의 파란 불꽃', 'story/chapters/ch3-1/lineart/ch3-1-scene-03__1149x1369_lineart.webp', 3, true),
    (10054, 1006, 'ch3-1-scene-04', '곳곳에 나타난 네이티', 'story/chapters/ch3-1/lineart/ch3-1-scene-04__1662x946_lineart.webp', 4, true),
    (10055, 1006, 'ch3-1-scene-05', '회전목마 위의 큐브', 'story/chapters/ch3-1/lineart/ch3-1-scene-05__1173x1341_lineart.webp', 5, true),
    (10056, 1006, 'ch3-1-scene-06', '공중에 떠오른 큐브', 'story/chapters/ch3-1/lineart/ch3-1-scene-06__1664x945_lineart.webp', 6, true),
    (10057, 1007, 'ch3-2-scene-01', '큐브 조사 시작', 'story/chapters/ch3-2/lineart/ch3-2-scene-01__1660x947_lineart.webp', 1, true),
    (10058, 1007, 'ch3-2-scene-02', '큐브 속 평화로운 마을', 'story/chapters/ch3-2/lineart/ch3-2-scene-02__1148x1371_lineart.webp', 2, true),
    (10059, 1007, 'ch3-2-scene-03', '큐브 속 쫓겨나는 사람들', 'story/chapters/ch3-2/lineart/ch3-2-scene-03__1180x1333_lineart.webp', 3, true),
    (10060, 1007, 'ch3-2-scene-05', '큐브에 붙잡힌 리코', 'story/chapters/ch3-2/lineart/ch3-2-scene-05__1665x945_lineart.webp', 4, true),
    (10061, 1007, 'ch3-2-scene-06', '조사팀의 긴급 통제', 'story/chapters/ch3-2/lineart/ch3-2-scene-06__1670x942_lineart.webp', 5, true),
    (10062, 1008, 'ch3-3-scene-01', '흩어진 공구와 부품', 'story/chapters/ch3-3/lineart/ch3-3-scene-01__1664x945_lineart.webp', 1, true),
    (10063, 1008, 'ch3-3-scene-03a', '부품 수거 작전', 'story/chapters/ch3-3/lineart/ch3-3-scene-03a__1186x663_lineart.webp', 2, true),
    (10064, 1008, 'ch3-3-scene-04', '막막해진 제로', 'story/chapters/ch3-3/lineart/ch3-3-scene-04__1668x943_lineart.webp', 3, true),
    (10065, 1008, 'ch3-3-scene-05', '자일로에게 도움 요청', 'story/chapters/ch3-3/lineart/ch3-3-scene-05__1117x1409_lineart.webp', 4, true),
    (10066, 1008, 'ch3-3-scene-06', '함께 만드는 로봇', 'story/chapters/ch3-3/lineart/ch3-3-scene-06__1683x935_lineart.webp', 5, true);

-- Preserve the next values even if a local import allocated IDs beyond the reserved range.
DO $sequences$
DECLARE
    chapter_next bigint;
    drawing_next bigint;
BEGIN
    SELECT greatest(last_value + is_called::int, (SELECT max(chapter_id) + 1 FROM chapters))
      INTO chapter_next FROM chapters_chapter_id_seq;
    SELECT greatest(last_value + is_called::int, (SELECT max(drawing_id) + 1 FROM drawings))
      INTO drawing_next FROM drawings_drawing_id_seq;
    EXECUTE format('ALTER TABLE chapters ALTER COLUMN chapter_id RESTART WITH %s', chapter_next);
    EXECUTE format('ALTER TABLE drawings ALTER COLUMN drawing_id RESTART WITH %s', drawing_next);
END
$sequences$;

-- These records are inventoried in the DB while older frontend builds lack their numeric IDs.
CREATE FUNCTION require_active_drawing() RETURNS trigger LANGUAGE plpgsql AS $trigger$
BEGIN
    IF EXISTS (SELECT 1 FROM drawings WHERE drawing_id = NEW.drawing_id AND catalog_only) THEN
        RAISE foreign_key_violation USING MESSAGE = 'Drawing is not enabled for recorded play';
    END IF;
    RETURN NEW;
END
$trigger$;
CREATE TRIGGER play_records_require_active_drawing
BEFORE INSERT OR UPDATE OF drawing_id ON play_records
FOR EACH ROW EXECUTE FUNCTION require_active_drawing();

CREATE TABLE drawing_targets (
    target_code varchar(100) PRIMARY KEY CHECK (length(trim(target_code)) > 0),
    target_type text NOT NULL CHECK (target_type IN ('character', 'drawing', 'unmapped')),
    drawing_id bigint UNIQUE REFERENCES drawings(drawing_id) ON DELETE RESTRICT,
    CHECK ((target_type = 'drawing') = (drawing_id IS NOT NULL)),
    CHECK ((target_type = 'character') = (target_code = 'character')),
    CHECK (target_type <> 'drawing' OR target_code ~ '^story:[a-z0-9-]{1,80}$')
);

INSERT INTO drawing_targets (target_code, target_type) VALUES ('character', 'character');
INSERT INTO drawing_targets (target_code, target_type, drawing_id)
SELECT 'story:' || drawing_code, 'drawing', drawing_id FROM drawings WHERE drawing_code IS NOT NULL;
INSERT INTO drawing_targets (target_code, target_type)
SELECT DISTINCT d.draft_key, 'unmapped' FROM drawing_drafts d
WHERE NOT EXISTS (SELECT 1 FROM drawing_targets t WHERE t.target_code = d.draft_key);

ALTER TABLE drawing_drafts
    ADD CONSTRAINT fk_drafts_target FOREIGN KEY (draft_key) REFERENCES drawing_targets(target_code) ON DELETE RESTRICT;
CREATE INDEX idx_drafts_target ON drawing_drafts(draft_key);

-- Older clients can submit syntactically valid story keys even when a catalog row has yet to be registered.
CREATE FUNCTION register_missing_draft_target() RETURNS trigger LANGUAGE plpgsql AS $trigger$
BEGIN
    INSERT INTO drawing_targets (target_code, target_type)
    VALUES (NEW.draft_key, CASE WHEN NEW.draft_key = 'character' THEN 'character' ELSE 'unmapped' END)
    ON CONFLICT (target_code) DO NOTHING;
    RETURN NEW;
END
$trigger$;
CREATE TRIGGER drawing_drafts_register_target
BEFORE INSERT OR UPDATE OF draft_key ON drawing_drafts
FOR EACH ROW EXECUTE FUNCTION register_missing_draft_target();

COMMIT;
