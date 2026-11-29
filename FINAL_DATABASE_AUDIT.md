# DOROLAND 최종 데이터베이스 감사

**판정은 Conditional GO다.** 격리 환경에서 신규 설치, 023·025 업그레이드, 기존 전체 순위, 학년 순위, 도감 80% 기준과 작품 파일 보존이 검증됐다. 확인한 경로에서 미해결 Critical·High DB 결함은 없다. 실제 배포 전 DB·파일의 짝 백업과 복제본 대사, 쓰기 일시 중지 및 027→서버 교체가 필요하다. 신규 66개 스토리의 기록 수집을 제출 요구에 포함하면 매핑 승인과 프런트엔드 연결을 먼저 완료해야 한다.

| 항목 | 값 |
|---|---|
| 수행일 | 2026-11-29, Asia/Seoul |
| Git 기준 | `origin/main@506dc9074288e3c37a1695458807756455e6c5fb` |
| 기존 DB 브랜치 | `origin/feature/database@f134ec3db89e10404f884521fd2e1bbf443e8071` |
| 차이 | 기존 DB 브랜치 고유 0개, main 고유 26개. 기존 DB 브랜치가 기준의 조상 |
| 로컬 작업 | `git fetch --all --prune` 후 독립 브랜치 `feature/database-finalization`, 별도 worktree `work/DOROLAND-final` |
| 환경 | Windows, PostgreSQL 18.6, Node.js 22.21.0, pnpm 10.34.9 및 잠금 파일. 실제 격리 PostgreSQL과 HTTP 서버 |
| 데이터 | Git 카탈로그, 소스, 합성 계정·기록·1px PNG. 운영 DB 및 실제 사용자 파일 미사용 |
| 보관 ID | `db-final-audit-2026-11-29-506dc907` |

## 기준 코드와 GitHub 내용 대조

GitHub 공식 REST에서 32개 항목을 읽었다. 이슈 3개는 모두 닫혔고, PR 29개 중 27개가 병합됐다. #18·#23은 닫혔으며 `merged_at`이 없다. 병합과 테스트·구현 사실을 아래에서 대조했다. [기준 커밋](https://github.com/pigeon0128/Database_TeamProject/commit/506dc9074288e3c37a1695458807756455e6c5fb) · [이슈 목록](https://github.com/pigeon0128/Database_TeamProject/issues?q=is%3Aissue) · [PR 목록](https://github.com/pigeon0128/Database_TeamProject/pulls?q=is%3Apr)

| 작업 | 완료 주장과 확인된 코드·실행 결과 |
|---|---|
| #4 설정 보존 | `user_settings` 및 기존 설정 API가 구현됐다. UI 조작성과 채점 변경은 해당 담당 범위다. |
| #11 교육·AI·셀·특수 붓 | 출처·설명과 AI 생성 및 조건부 셀 차감 경로, 브러시 구매·소유 스키마가 존재한다. 외부 AI 제공자와 소비 UX는 이번 실행 범위 밖이다. |
| #16 색칠·마이룸·기획 | 최신 `exportDrawing`은 색칠 층을 펜 선과 합성하며 색 지우기에 구역 클리핑이 있다. 알려진 단일 스토리와 도감의 전시·소유권·리비전은 HTTP 회귀에서 통과했다. 벽·바닥 칸 꾸미기는 v1 저장 스키마에 없다. 고찰스는 #29의 프런트 NPC로 확인했다. |
| #19–#20 이젤·스토리 작품 | 장면 1의 소유 기록/파일로 전시 가능하며 JSON 참조는 서버가 검증한다. #18의 닫힘은 단독 병합을 뜻하지 않는다. |
| #22·#32 스토리 | #22의 78개 중 #32가 12개를 제거했다. 66개 장면의 선화·색칠 쌍과 각 제목 키를 전수 대조했다. 현재 완료 DB 기록이 가능한 비도감 장면은 `forest-music → 1` 한 개다. 챕터 장면은 별도 문자열 키로 초안을 저장하며 완료 제출에는 `drawingId`가 필요하다. [전체 장면 및 인계](database/docs/story-record-integration.md) |
| #24·#25·#29 공룡 | DB에 10종이 ID 18–27로 존재한다. 사실 50개·팁 20개·출처 10개를 실제 조회로 확인했다. #29는 NPC 변경이다. 기준 실행기의 신규 설치 시점에는 챕터 2가 없어 #25 확장이 실패했다. |
| #26 학년·정규화 | 024 학년, 025 VIEW, 도감 SQL과 80% 규칙이 원본에 있다. 기존 화면은 0~6 선택과 준비 중 분기이고 서버 호출에는 학년이 없었다. 선택적 서버 조회를 추가하고 UI 입력·표시는 인계한다. |
| #27·#28·#31 AI | 026 테이블과 마이룸 추가·제목·삭제 코드가 병합됐다. 027 이후 합성 원본 파일로 실제 HTTP 저장, 실패 복구와 소유권을 검증했다. #31의 외부 모델 조언은 기존 구현이다. |

## PostgreSQL 실제 스키마와 변경

**17개 테이블**이 존재한다. `chapters`, `creature_facts`, `creature_profiles`, `creature_sources`, `creature_tips`, `drawing_drafts`, `drawings`, `play_records`, `schema_migrations`, `special_brushes`, `user_ai_artworks`, `user_artworks`, `user_brushes`, `user_myrooms`, `user_settings`, `user_stored_objects`, `users`.

**일반 VIEW 1개**는 `v_grade_leaderboard`다. 물리 FK 15개 중 DELETE CASCADE 11개, RESTRICT 4개이고 모든 ON UPDATE는 NO ACTION이다. 비제약 B-tree 인덱스는 4개다. 실제 컬럼, 키·대체키, DEFAULT·CHECK와 각 카디널리티를 [정규화 검토 및 카탈로그](database/docs/normalization-review.md)와 [ERD](database/docs/db_structure.svg)에 기록했다.

| 대상 | 기준(026) | 검증 후(027) |
|---|---|---|
| `drawings` | BIGINT PK, 가상 ID 구간과 충돌 가능 | `1 ≤ drawing_id < 1,000,000,000` CHECK |
| `user_ai_artworks` | BIGSERIAL PK, 소유자 FK, 제목 1~40자, image_key NOT NULL | 정밀도 안전 범위 CHECK, 공백만 있는 키 금지, nullable 원본 UUID 및 사용자별 유일성, 원본 UUID 보유 행에 표준 경로 CHECK |
| 구조 | 17 테이블, 1 VIEW, 15 FK | 같은 테이블·VIEW·FK. 그 밖의 관계 정의와 기존 인덱스 일치 |
| 경로·번호 | 과거 파일 키 보유 | 원본 UUID가 없는 레거시 경로와 중복은 보존. 새 작품은 `ai-artworks/<user_id>/<ai_artwork_id>.png` |
| 순위 | 전체 HTTP 및 학년 SQL | 기존 전체 경로와 응답을 유지하고 같은 경로에 선택적 grade를 추가 |

정규화 판정은 확인된 업무 FD를 기준으로 한다. 일반 테이블은 1NF·2NF·3NF·BCNF를 충족한다. `user_myrooms`는 형식상 `∅ → schema_version`이 성립하므로 공집합을 포함하는 정의에서 2NF 및 3NF·BCNF 예외다. 버전 1 CHECK와 스냅샷의 해석·복원·Undo/Redo 계약을 유지했다. JSON 획·단축키·스펙·배치의 저장 단위는 전체 문서다. 필드별 정규화는 현재 액세스 패턴에 결합과 쓰기 비용을 추가한다. `creature_sources.url → citation`은 전역 정식 인용문 계약이 생길 때만 성립할 수 있다. VIEW는 사용자 속성을 조회 중 결합한다.

AI와 플레이 작품은 수명이 다르다. 전자는 사용자 소유로 점수 없이 별도 제목과 파일을 갖는다. 후자는 플레이 기록당 최대 하나이고 대표 이미지 교체 규칙을 따른다. 신규 AI의 파일 키는 PK 및 사용자로부터 결정되며 CHECK와 기존 키 기반 응답을 위해 같이 보관한다. 파일 존재, 소유자별 JSON 내부 참조, 방 버전 충돌과 오브젝트 동시 삭제는 앱이 책임진다.

## 발견된 문제와 처리

| 심각도 | 발견 사항 | 결과 |
|---|---|---|
| High | 기준 실행기의 신규 설치에서 024 공룡 확장이 챕터 2의 FK를 위반했다. | 재현 후 수정. 기존 챕터나 공룡 ID가 다른 콘텐츠이면 중단하고, 정상 경로는 024와 같은 트랜잭션에서 선행 챕터를 준비한다. |
| High | 기준 실행기는 파일 SQL을 커밋한 다음 이력을 따로 기록했고 세션 잠금이 없었다. | 파일 SQL·이력 원자성, DB별 직렬화, 5초 lock_timeout 적용. 이력 삽입 실패와 DDL 락을 주입해 롤백·재시도를 검증했다. 기존 실행기에서 이미 커밋된 경우 학년 DDL은 카탈로그 일치 시 복구하며 다른 비일치 상태는 수동 대조한다. |
| High | 010 레거시 파일 덮어쓰기, 미적용 012 대관람차 기록·초안·파일 삭제, 024의 고정 ID 덮어쓰기 가능성이 있었다. | 010 바이트 대조·배타 파일 쓰기, 012 사용자 행 검출 시 중단과 파일 삭제 제거, 024 콘텐츠 식별 검사 적용. 023·025 경로의 파일 바이트와 행을 검증했다. 기준보다 더 오래된 012 미적용 운영 DB에 실제 대관람차 기록이 있으면 보존 방안을 먼저 합의해야 한다. |
| High | 동시 AI 추가에서 같은 임시 그림이 두 번 저장될 수 있었고, 빈 경로 및 가상 ID 구간을 DB가 강제하지 않았다. | 사용자 행 잠금, 사용자·원본 UUID 유일성, 비공백 및 안전 정수 범위를 적용했다. 같은 원본의 동시·재시도는 같은 기존 작품 ID를 응답한다. 기존 AI 가상 ID 계산은 유지했다. |
| High | 플레이 작품의 COMMIT 응답이 끊기면 기존 코드는 새 파일을 지워 커밋된 작품을 훼손할 수 있었다. | 커밋 여부가 불확실할 때 파일을 보존한다. 정상 삭제·교체는 표준 키이고 다른 작품 행의 동일 키 참조가 없는 경우 처리한다. AI는 DB 거부 후 파일 정리 및 원본 재사용을 검증했다. 실제 네트워크 절단에 의한 결과 불명 COMMIT은 재현 범위 밖이다. |
| Medium | DB·디스크는 단일 트랜잭션이 아니다. 프로세스 강제 종료·삭제 실패·계정 CASCADE·외부 파일 손실은 미참조 파일 또는 파일 누락을 남길 수 있다. | 남은 운영 대사 항목. 의심 파일은 보존하고 DB와 파일을 짝으로 복원·점검한다. AI 전시 검색은 실제 비어 있지 않은 파일을 요구한다. 레거시 DB가 파일 경로를 수동 입력했다면 경로 별칭도 확인한다. |
| Medium | 챕터 장면 66개의 완료 기록과 학년 프로필/선택 UI가 연결돼 있지 않다. | 팀 결정·UI 작업으로 남았다. DB 숫자 ID를 임의로 부여하지 않았다. 승인된 스토리의 기록 수집이 제출 조건에 해당하는지는 별도 확인이 필요하다. |
| Medium | 외부 AI 요청 도중 API 프로세스가 종료되면 선차감된 셀에 대해 동기 환불 코드가 실행되지 않을 수 있다. | 인접 기능의 코드 검토 결과다. AI 생성 제공자·지갑의 내구 원장 정책은 팀 후속 범위다. |
| Low | 현재 그림·학년 분포의 100,000 합성 기록에서 랭킹 윈도우 입력은 관리 가능한 크기지만 인기 그림에서 더 커질 수 있다. | 기존 인덱스가 실제 계획에서 사용됐다. 027에 성능 전용 인덱스를 추가하지 않았다. |

AI 작품의 최대 PK는 9,007,198,254,740,991이다. 여기에 `AI_ARTWORK_BASE = 1,000,000,000`을 더하면 JS의 최대 안전 정수 9,007,199,254,740,991이다. 사용자별 소유 FK는 계정 삭제 시 CASCADE이고 레코드가 있는 계정은 별도의 RESTRICT를 받는다. 마이룸 PUT과 AI DELETE가 동일 사용자 행을 잠근다. PUT 선행 시 DELETE가 409를 반환하며, DELETE 선행 시 해당 작품을 참조하는 PUT이 400을 반환한다. JSON을 직접 수정하면 이 보호를 우회할 수 있다.

## 실제 검증 결과

| 실행 | 통과 | 실패 | 건너뜀 | 근거 |
|---|---:|---:|---:|---|
| Node 전체 기존 + DB 통합 회귀 | 75 | 0 | 0 | HTTP API 세션·기록·마이룸·외부 파일, 023·025 적용 이력, 신규 동시 실행, 파일 충돌·DB 실패, 보호된 파일 |
| 학년 독립 SQL | 1 | 0 | 0 | 1~9 및 NULL, 잘못된 학년, 모든 동점 기준, 그림·학년 분리, 학년 변경, 선택 이미지 |
| 실행계획 SQL | 5 | 0 | 0 | 학년, 전체, 도감 대표 작품, AI 목록, AI 생성 재시도 조회 |
| 타입 검사 및 빌드 | 2 | 0 | 0 | Vite에서 기존 대형 번들 크기 경고가 출력됨 |

변경 전 실제 실패는 신규 DB에서 `024_dinosaur_catalog_expansion.sql`의 FK 오류다. 교정된 실행기는 28개 파일을 전체 파일명으로 기록했다. 023 기준, 학년 025 기준, 두 025가 모두 적용된 기준을 검증했다. 재실행은 기존 `applied_at`을 유지했다. 외부 AI 생성은 호출하지 않았으며, API가 저장해 둔 임시 PNG 형식을 합성해 사용했다.

| PostgreSQL 18.6 단일 실행 | Execution Time | 관찰 |
|---|---:|---|
| 그림 2, 학년 3, 상위 10과 내 순위 | 11.214 ms | 기존 그림별 인덱스에서 20,000건, 학년 결합 후 첫 윈도우 2,000건 |
| 그림 2, 전체, 상위 10과 내 순위 | 37.168 ms | 같은 그림별 인덱스에서 20,000건 |
| 도감 대표 작품 | 0.162 ms | 기존 사용자별 기록, 작품 record_id 인덱스 |
| AI 소유자 목록 | 0.021 ms | 기존 사용자·AI ID 인덱스 |
| AI 재시도 키 조회 | 0.014 ms | 027 원본 UUID 유일 제약 인덱스 |

측정 조건은 합성 사용자 10,000명, 그림 5개, 사용자·그림당 시도 2건, `work_mem=4MB`, 학년 균등 1~9와 NULL, 고정 시각·산술 값이다. 난수 시드가 필요하지 않다. 로컬 1회 실행이며 운영 부하, p95, 실제 사용량과 스토리지 지연은 측정 범위에 포함되지 않았다.

### 재현 명령

PostgreSQL의 루프백 격리 서버, 쓰기 가능한 독립 `UPLOAD_DIR`, 테스트용 세션 비밀 값과 API 포트를 환경 변수로 지정한다. `DOROLAND_TEST_ADMIN_URL`은 그 서버의 `postgres` 유지보수 DB를, `DATABASE_URL`은 빈 테스트 대상 DB를 가리킨다. 호스트 비밀 값은 로깅하거나 데이터 파일에 기록할 필요가 없다.

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:migrate
psql $env:DATABASE_URL -X -v ON_ERROR_STOP=1 -f database/tests/grade_leaderboard.sql
psql $env:DATABASE_URL -X -v ON_ERROR_STOP=1 -f database/tests/explain-finalization.sql
pg_dump $env:DATABASE_URL --schema-only --schema=public --no-owner --no-privileges
pnpm typecheck
pnpm build
```

별도 터미널에서 같은 테스트 DB와 저장소 환경으로 `node server/index.js`를 실행한다. 해당 루프백 URL을 `MYROOM_TEST_URL`로 지정하고 아래를 실행한다. 023·025·신규 경로와 새 API의 파일 검증용 하위 DB는 테스트가 직접 만든다.

```powershell
node --test --experimental-strip-types tests/*.test.js database/tests/upgrade-and-queries.mjs
git diff --check origin/main...HEAD
git diff --name-only origin/main...HEAD -- src public shared
```

## 담당자 인계와 변경 범위

- 학년 API는 `GET /api/leaderboard?drawingId=<id>&grade=<0..9>`를 사용하며 응답은 기존 `{ top, me }`다. 0/누락은 전체다. 1~9 학년의 입력·저장·표시와 응답 재조회는 [연동 명세](database/docs/grade-leaderboard.md)에 있다.
- 신규 스토리 키, 원본 파일, 현재 등록 상태 및 승인 절차는 [장면 연동 명세](database/docs/story-record-integration.md)에 있다. 기존 1–27과 퇴역 ID 16을 보존한다.
- Git 변경은 DB 문서·시드·마이그레이션·테스트, `scripts/db-migrate.js`, `server/routes/ai.js`, `server/routes/records.js`, `server/storage.js`, 그리고 이 감사 문서다. `src/`, `public/`, `shared/` 및 기존 마이그레이션 파일의 변경은 0건이다.
- 운영 배포 판단은 [배포와 복구 절차](database/docs/grade-migration-runbook.md)에 따라 대상 복제본에서 027 전후 파일 해시와 데이터, 잠금 소요를 확인한 뒤 내린다. 현재 결과는 로컬 제출 후보의 검증이다.

## 부록 · GitHub 감사 목록

| 번호 | 종류 | GitHub 상태 | 제목 |
|---|---|---|---|
| [#1](https://github.com/pigeon0128/Database_TeamProject/pull/1) | PR | 병합 | Storypage |
| [#2](https://github.com/pigeon0128/Database_TeamProject/pull/2) | PR | 병합 | Storyselect |
| [#3](https://github.com/pigeon0128/Database_TeamProject/pull/3) | PR | 병합 | Storyselect |
| [#4](https://github.com/pigeon0128/Database_TeamProject/issues/4) | Issue | 닫힘 | TODO: 점수 산정 방식 및 페이지 구조 |
| [#5](https://github.com/pigeon0128/Database_TeamProject/pull/5) | PR | 병합 | Feature/database |
| [#6](https://github.com/pigeon0128/Database_TeamProject/pull/6) | PR | 병합 | Feature/trace score |
| [#7](https://github.com/pigeon0128/Database_TeamProject/pull/7) | PR | 병합 | Feature/login api |
| [#8](https://github.com/pigeon0128/Database_TeamProject/pull/8) | PR | 병합 | Feature/leaderboard artwork |
| [#9](https://github.com/pigeon0128/Database_TeamProject/pull/9) | PR | 병합 | feat(settings): change password and customize drawing shortcuts |
| [#10](https://github.com/pigeon0128/Database_TeamProject/pull/10) | PR | 병합 | feat(ui): fit home screen to the window, move password change to login |
| [#11](https://github.com/pigeon0128/Database_TeamProject/issues/11) | Issue | 닫힘 | TODO: 인터페이스 스크롤 문제 해결 및 기능 구현 |
| [#12](https://github.com/pigeon0128/Database_TeamProject/pull/12) | PR | 병합 | feat(db): add collection queries and documentation |
| [#13](https://github.com/pigeon0128/Database_TeamProject/pull/13) | PR | 병합 | Feature/myroom |
| [#14](https://github.com/pigeon0128/Database_TeamProject/pull/14) | PR | 병합 | 도로버스 드로잉 가이드 및 콘텐츠별 캐릭터 적용 |
| [#15](https://github.com/pigeon0128/Database_TeamProject/pull/15) | PR | 병합 | feat: 3D 색칠하기 모드와 마이룸 수납함 추가 |
| [#16](https://github.com/pigeon0128/Database_TeamProject/issues/16) | Issue | 닫힘 | 중간 발표 이후 기획 방향성 |
| [#17](https://github.com/pigeon0128/Database_TeamProject/pull/17) | PR | 병합 | feat: 도감 화면 수정 및 반응형 배치 개선 |
| [#18](https://github.com/pigeon0128/Database_TeamProject/pull/18) | PR | 닫힘·미병합 | Add floor easels for shared artwork rendering |
| [#19](https://github.com/pigeon0128/Database_TeamProject/pull/19) | PR | 병합 | feat(myroom): 바닥 배치형 이젤 및 작품 전시 기능 추가 |
| [#20](https://github.com/pigeon0128/Database_TeamProject/pull/20) | PR | 병합 | feat(myroom): support completed story artwork exhibition |
| [#21](https://github.com/pigeon0128/Database_TeamProject/pull/21) | PR | 병합 | feat(myroom): Undo/Redo 및 배치 격자 시각화 추가 |
| [#22](https://github.com/pigeon0128/Database_TeamProject/pull/22) | PR | 병합 | feat: 챕터별 스토리 그리기 장면 추가 |
| [#23](https://github.com/pigeon0128/Database_TeamProject/pull/23) | PR | 닫힘·미병합 | feat: 스토리 챕터 선택 탭 추가 |
| [#24](https://github.com/pigeon0128/Database_TeamProject/pull/24) | PR | 병합 | feat: 공룡 도감 추가 및 챕터 선택 개선 |
| [#25](https://github.com/pigeon0128/Database_TeamProject/pull/25) | PR | 병합 | feat: 공룡 도감 10종 확장 |
| [#26](https://github.com/pigeon0128/Database_TeamProject/pull/26) | PR | 병합 | feat(db): 학년별 리더보드 구현 및 DB 정규화 검토 |
| [#27](https://github.com/pigeon0128/Database_TeamProject/pull/27) | PR | 병합 | feat: AI 밑그림·AI 그림 연습실·AI 조언, 그리기 화면 UI 정리 |
| [#28](https://github.com/pigeon0128/Database_TeamProject/pull/28) | PR | 병합 | AI 연습실 입력 확장 · 마이룸 그린 그림 보기(지우기/이름 바꾸기) |
| [#29](https://github.com/pigeon0128/Database_TeamProject/pull/29) | PR | 병합 | feat(creatures): 고찰스 NPC 적용 및 배경 배치 개선 |
| [#30](https://github.com/pigeon0128/Database_TeamProject/pull/30) | PR | 병합 | Feature/special brush recent seamless |
| [#31](https://github.com/pigeon0128/Database_TeamProject/pull/31) | PR | 병합 | 그리기 화면 반응형 · AI 조언 세 칸 · Doro-Si 화실 |
| [#32](https://github.com/pigeon0128/Database_TeamProject/pull/32) | PR | 병합 | feat(story): 장면별 제목·대사 적용 및 중복 장면 정리 |
