# DOROLAND 데이터베이스

PostgreSQL 18.6의 public 스키마는 계정, 그림, 기록, 도감, 설정, 작품, 상점, 셀 원장, 마이룸을 보관한다. 마이그레이션 032에는 테이블 23개와 VIEW 7개가 있다. SQL 및 파일 이관, 설치, 회귀와 배포 복구는 아래 문서에 있다.

| 경로 | 내용 |
|---|---|
| migrations/ | 파일명 순서로 적용하는 배포 SQL |
| seeds/content.sql, seeds/dev_seed.sql | 기본 카탈로그와 선택적 개발용 시드 |
| scripts/story-catalog.mjs | 프런트엔드 원본에서 개편 카탈로그를 검증하는 스크립트 |
| queries/ | 전체·학년별 리더보드, 도감, 설정, 초안 SQL |
| tests/upgrade-and-queries.mjs | 실제 PostgreSQL과 HTTP 설치·호환성·파일·재화 통합 회귀 |
| tests/grade_leaderboard.sql | 학년 제약, 동점, 이동, 작품 조인 검증 |
| docs/ | 설계, 정규화, Runbook, 실측 결과 및 실제 스키마 ERD |

## 운영과 개발

프로젝트 루트에서 pnpm install --frozen-lockfile 뒤 pnpm db:migrate를 실행한다. 배포 전에는 격리 복제본에서 pnpm db:migrate --check를 사용한다. DOROLAND_TEST_ADMIN_URL과 MYROOM_TEST_URL은 시험 전용 루프백 접속으로 지정하고, HTTP 시험에는 전용 UPLOAD_DIR을 사용한다.

~~~powershell
node --test --experimental-strip-types tests/*.test.js database/tests/upgrade-and-queries.mjs
psql $env:DATABASE_URL -X -v ON_ERROR_STOP=1 -f database/tests/grade_leaderboard.sql
~~~

먼저 [이전 및 복구](docs/MIGRATION_RUNBOOK.md)를 확인한다. 031에서 방 배치의 저장 방식이 바뀌므로 구 API와 새 DB를 동시에 운영하지 않는다. DB와 업로드 파일은 같은 보존 시점에서 백업한다. 운영의 가입·학년·셀·작품과 마이룸 데이터는 일반 테스트에 사용하지 않는다.

## 주요 규칙

- 학년과 전체 순위는 같은 최고 시도 선택 기준을 사용한다. 도감과 마이룸이 사용하는 저장 작품 대표는 별개이며, 80% 완료 기준은 DB 함수의 값이다.
- 신규 스토리 66개는 코드·에셋·초안 FK로 연결됐다. 기존 숫자 ID와 화면 노출을 유지하며, 새 장면의 기록은 프런트엔드 연동 뒤 활성화한다.
- 방 응답은 기존 schemaVersion과 layout.objects를 제공한다. 정상 배치는 관계형으로 복원하며, 레거시 예외의 원문은 myroom_legacy_layouts에 있다.
- 작품 파일을 삭제할 때 공개 URL과 실제 위치, 물리 파일 식별자, 양쪽 작품 테이블의 참조를 검사한다. 참조가 불명확하면 파일을 보존한다.
- 셀 잔액은 원장과 거래 안에서 갱신된다. AI 정산 이력은 사용자와 현재 상태를 대사할 수 있다. 기존 잔액은 기초 잔액, 확인할 수 없는 기존 구매 단가는 NULL로 보존한다.

## 개편 문서

[개편 전체 설계](docs/DATABASE_FULL_REVISION.md) · [스키마 비교](docs/AS_IS_TO_BE.md) · [정규화 증명](docs/NORMALIZATION_PROOF.md) · [검증 결과](docs/REGRESSION_REPORT.md) · [현재 상태](PROJECT_STATE.md) · [최종 감사](../FINAL_DATABASE_AUDIT.md)

[DataGrip 기반 확대용 ERD](docs/db_structure.svg) · [DataGrip 원본 draw.io](docs/doroland-full-revision.drawio)

이전 안정화 기록은 1fb230d와 함께 보관돼 있다. [이전 감사 증거](https://drive.google.com/drive/folders/1IXHySQ2__tzIMikr2rRgEdt1KzT39BuU)
