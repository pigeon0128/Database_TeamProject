# DOROLAND 정규화 분석

PostgreSQL 18.6에서 027과 032를 각각 설치하고 물리 카탈로그로 대조했다. 아래 최소 덮개에서 화살표 오른쪽의 목록은 속성 하나씩인 여러 FD를 줄여 쓴 표기다. K는 표의 기본키다. 다른 후보키 A가 있으면 A → K로 K의 각 속성 중 A 밖에 있는 것만 표현한다. 모든 후보키를 포함하는 집합 및 그 집합의 상위집합이 확인된 FD에서의 슈퍼키다. 괄호 안에서 일부 열이 NULL인 UNIQUE는 전역 후보키 목록과 구분했다.

| 물리 릴레이션과 전체 속성 | PK와 대체 후보키 | 최소 FD 덮개 | FK |
|---|---|---|---|
| users(user_id, nickname, created_at, password_hash, cells, grade) | user_id, nickname | user_id → nickname·created_at·password_hash·cells·grade, nickname → user_id | — |
| user_settings(user_id, brush_size, guide_visible, guide_opacity, smoothing, fade, updated_at, shortcuts) | user_id | user_id → 나머지 | user_id → users |
| chapters(chapter_id, title, chapter_order, chapter_code) | chapter_id, chapter_order | chapter_id → title·chapter_order·chapter_code, chapter_order → chapter_id | — |
| drawings(drawing_id, chapter_id, title, reference_image_key, drawing_order, drawing_code, catalog_only) | drawing_id, (chapter_id,drawing_order) | drawing_id → 나머지, (chapter_id,drawing_order) → drawing_id | chapter_id → chapters |
| drawing_targets(target_code, target_type, drawing_id) | target_code | target_code → target_type·drawing_id | drawing_id → drawings |
| drawing_drafts(user_id, draft_key, strokes, name, saved_at) | (user_id,draft_key) | (user_id,draft_key) → strokes·name·saved_at | user_id → users, draft_key → drawing_targets |
| play_records(record_id, user_id, drawing_id, similarity_score, duration_ms, played_at) | record_id | record_id → 나머지 | user_id → users, drawing_id → drawings |
| user_artworks(artwork_id, record_id, image_key, created_at) | artwork_id, record_id | artwork_id → record_id·image_key·created_at, record_id → artwork_id | record_id → play_records |
| user_ai_artworks(ai_artwork_id, user_id, title, image_key, created_at, source_image_id) | ai_artwork_id | ai_artwork_id → 나머지 | user_id → users |
| creature_profiles(drawing_id, slug, category, summary) | drawing_id, slug | drawing_id → slug·category·summary, slug → drawing_id | drawing_id → drawings |
| creature_facts(drawing_id, fact_order, label, content) | (drawing_id,fact_order) | (drawing_id,fact_order) → label·content | drawing_id → creature_profiles |
| creature_tips(drawing_id, tip_order, content) | (drawing_id,tip_order) | (drawing_id,tip_order) → content | drawing_id → creature_profiles |
| creature_sources(drawing_id, source_order, citation, url) | (drawing_id,source_order) | (drawing_id,source_order) → citation·url | drawing_id → creature_profiles |
| special_brushes(brush_id, slug, name, price, brush_order, category) | brush_id, slug, brush_order | brush_id → 나머지, slug → brush_id, brush_order → brush_id | — |
| user_brushes(user_id, brush_id, purchased_at, purchased_price) | (user_id,brush_id) | (user_id,brush_id) → purchased_at·purchased_price | user_id → users, brush_id → special_brushes |
| user_myrooms(user_id, revision, updated_at) | user_id | user_id → revision·updated_at | user_id → users |
| gallery_drawing_exhibits(user_id, drawing_id, witness_record_id) | (user_id,drawing_id), witness_record_id | (user_id,drawing_id) → witness_record_id, witness_record_id → user_id·drawing_id | user_id → user_myrooms, (witness_record_id,user_id,drawing_id) → play_records, witness_record_id → user_artworks.record_id |
| myroom_placements(user_id, placement_id, position_order, object_type, x, y, z, rotation, scale, wall, drawing_id, ai_artwork_id, stored_object_id) | (user_id,placement_id), (user_id,position_order) | (user_id,placement_id) → 나머지, (user_id,position_order) → placement_id | user_id → user_myrooms, (user_id,drawing_id) → gallery_drawing_exhibits, (user_id,ai_artwork_id) → user_ai_artworks, (user_id,stored_object_id) → user_stored_objects |
| myroom_legacy_layouts(user_id, layout, migration_sqlstate) | user_id | user_id → layout·migration_sqlstate | user_id → user_myrooms |
| user_stored_objects(object_id, user_id, name, source_model, thumbnail, spec, created_at) | object_id | object_id → 나머지 | user_id → users |
| cell_transactions(transaction_id, user_id, delta, transaction_type, created_at) | transaction_id | transaction_id → 나머지 | user_id → users |
| ai_cell_jobs(request_key, job_type, status, debit_transaction_id, refund_transaction_id, created_at, finished_at) | request_key, debit_transaction_id | request_key → 나머지, debit_transaction_id → request_key | debit_transaction_id·refund_transaction_id → cell_transactions |
| schema_migrations(filename, applied_at) | filename | filename → applied_at | — |

## 정규형 판정

- **1NF.** 모든 릴레이션의 저장 단위를 타입과 API 연산으로 확인했다. 단축키 맵, 획 스냅샷, 사용자 3D 모델 스펙은 그대로 저장·복원하는 값이다. 정상 마이룸은 독립적으로 참조되는 배치를 행으로 옮겼다. 예외 방의 JSON은 원본 전체를 보존하는 단위다.
- **2NF.** 표의 모든 후보키에서 비주요 속성이 키 전체에 완전 함수 종속된다. 복합키에서 진부분집합 종속을 확인할 근거가 없다. 예를 들어 배치 순서는 방 안에서만 유일하고, 구매 시각·단가는 사용자가 산 브러시 쌍에 따른다. 027의 user_myrooms에는 NOT NULL 및 CHECK 때문에 ∅ → schema_version이 성립한다. 공집합을 포함하는 판정에서 이 상수 속성은 2NF·3NF·BCNF를 충족하지 않는다. 029가 열을 제거했다.
- **3NF와 BCNF.** 032의 물리 테이블에서 확인된 비자명 전체 FD의 결정자는 모두 후보키 또는 슈퍼키다. 대체키를 경유한 FD는 비키 속성에 의한 이행 위반을 만들지 않는다. FK가 한 관계에서 다른 관계의 키를 참조하는 것은 내부 FD와 별개다. play_records의 (record_id,user_id,drawing_id)와 AI·수납함의 복합 UNIQUE는 소유권 FK용 슈퍼키다.
- **NULL과 부분집합.** chapter_code, drawing_code, drawing_targets.drawing_id, ai_cell_jobs.refund_transaction_id, AI의 (user_id,source_image_id)는 각각 값이 있는 부분집합에서 식별자다. 새 형식의 AI 경로도 내부 ID를 인코딩하지만 레거시 경로와 공유를 포함한 전체 테이블에는 적용되지 않는다. 원장에는 사용자별 opening_balance 한 건을 부분 유일 인덱스로 제한한다. 이 제약도 전체 테이블 후보키와 구별했다.
- **다치 종속성.** 한 도감 프로필의 사실·팁·문맥별 출처는 서로 독립적인 일대다 집합이다. 각 테이블은 별도 순서 키를 가진다. 셋을 한 릴레이션으로 조인해 저장하면 독립 다치 속성 사이에 교차곱이 생긴다. 현재 물리 테이블의 확인된 업무 규칙에서는 이와 같은 비키 결정자의 비자명 독립 다치 종속성이 남지 않았다.

## 분해·종속성·업무 규칙 보존

1. **상수 열.** 사영한 방 행에 API 전역 상수 1을 붙이면 원래 schema_version 값을 정확히 복구한다. 기존 키와 revision 종속성은 동일하다.
2. **마이룸.** 사용자 키를 공통으로 갖는 부모–자식 분해다. 행의 식별과 배열 순서를 별도 후보키로 유지한다. 빈 배열은 부모와 일치하는 배치가 없을 때 복구한다. 숫자 정밀도와 배열 순서를 보존하는 재구성, 예외 방 원문과의 상호 배타적 선택을 통해 모든 이전 행의 JSON을 대조한다. 031은 비교가 성공해야 이전 열을 제거한다. 선택 참조는 허용 타입과 복합 FK로 검증한다. 직접 SQL에서 지워진 참조나 앱이 복원할 수 없는 구조는 레거시 원문과 SQLSTATE로 남는다.
3. **일반 작품 전시.** 실제 전시 후보는 사용자·그림 쌍이다. 참조하는 저장 작품의 record_id는 소유자와 그림을 결정하고, 실제 작품 행을 가리키는 지연 FK가 같은 트랜잭션의 대표 교체를 허용한다. 물리 파일 존재와 기하·충돌 검증은 공유 앱 규칙이다.
4. **초안.** 키·획·이름·시각을 그대로 보존했다. 대상 코드의 FK가 존재 검증을 추가하고, 명시적으로 매핑된 코드에서만 그림 FK가 채워진다. 알 수 없는 기존 토큰과 자유 캐릭터를 지원한다. 기존 문자열 PK를 유지했다.
5. **거래.** 보유 잔액은 원장의 delta 합계와의 교차 릴레이션 불변조건이다. 값의 동시 갱신은 트리거와 같은 DB 트랜잭션으로 보장한다. AI 작업의 사용자·금액은 차감 원장에서 파생하며, 환불의 사용자·부호·액수는 트리거가 대조한다. 각 계정의 기초 잔액을 정확히 이전하고 관측되지 않은 결제 이력은 추가하지 않았다.

저장 시각, 그림 파일의 내용, 정책상 같은 가격처럼 우연히 반복되는 값에서 함수 종속성을 추론하지 않았다. VIEW의 조인과 파생 속성은 물리 테이블에 중복 저장되지 않는다. 시스템 카탈로그 JSON과 스키마 덤프는 리뷰 패키지의 증거에 포함된다.
