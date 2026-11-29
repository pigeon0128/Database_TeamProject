# DOROLAND DB 프로젝트 상태

## 검수 상태

2026-11-29 기준 `origin/main@506dc9074288e3c37a1695458807756455e6c5fb`에서 신규·기존 DB의 최종 제출 검수를 수행했다. 독립 로컬 브랜치는 `feature/database-finalization`이다. 기준의 `feature/database@f134ec3db89e10404f884521fd2e1bbf443e8071`는 이미 main에 포함돼 있었다.

**Conditional GO.** 검증한 신규·023·025 경로에서 미해결 Critical·High DB 결함이 없다. 실제 데이터의 027 사전 점검, 짝 백업, 복제본 검증과 쓰기 중지 후 DDL→서버 전환이 배포 조건이다. 신규 66개 스토리의 완료 저장이 제출 요구라면 아래 인계도 선행해야 한다.

## 완료 실험

실험 ID는 `db-final-audit-2026-11-29-506dc907`이고 보관 경로는 `Research/DOROLAND/experiments/db-final-audit-2026-11-29-506dc907/`이다. 재현 환경은 PostgreSQL 18.6, Node.js 22.21.0, pnpm 10.34.9, 잠금 파일 및 격리 업로드 폴더다.

| 검증 질문 | 관측 결과 | 증거 |
|---|---|---|
| 빈 DB에서 기존 마이그레이션이 완료되는가 | 기존 실행기는 024의 의존 챕터가 없어 DDL이 실패했다. 수정 실행기는 28개 파일을 적용했고 두 실행기 동시 시작과 재실행이 같은 이력에 수렴했다. | [마이그레이션/통합 테스트](tests/upgrade-and-queries.mjs) |
| 023·025 및 실패 경로는 안전한가 | 023, 학년 025 및 두 025 적용 DB를 확인했다. 5초 DDL 락, 이력 삽입 거부, 사라진 학년 이력, 010 이전과 012 사용자 데이터 가드, 파일 바이트 일치를 검증했다. | [배포·복구](docs/grade-migration-runbook.md) |
| DB 설계와 업무 규칙이 일치하는가 | 17 테이블, 1 VIEW, 15 FK. 학년 1~9·NULL, 현재 학년 이동, 사용자별 최고 기록과 네 정렬 기준, 도감 80%, 공룡 10종 세부 데이터를 확인했다. | [정규화·카탈로그](docs/normalization-review.md), [학년 SQL](tests/grade_leaderboard.sql), [ERD](docs/db_structure.svg) |
| API와 파일이 이전 동작을 보존하는가 | 75개 Node 테스트 통과. 동일 원본의 동시·재요청, 제목, 권한, 저장·삭제 경쟁, DB 실패와 파일 충돌, 기존 전체 순위·도감·마이룸을 실제 HTTP에서 확인했다. | [최종 감사](../FINAL_DATABASE_AUDIT.md), [통합 테스트](tests/upgrade-and-queries.mjs) |
| 신규 최적화 인덱스가 필요한가 | 고정 100,000 합성 기록에서 기존 그림 순위 인덱스가 두 순위 SQL에서 사용됐다. 사용자·원본 UUID 유일 제약 B-tree는 재시도 조회에 쓰인다. | [실행계획 SQL](tests/explain-finalization.sql) |
| 신규 스토리 장면을 지금 저장할 수 있는가 | 숲속의 노래 1번만 등록됐다. 66개 챕터 장면은 완료 기록용 ID가 없고 초안은 기존 문자열 키를 사용한다. | [장면 키·파일 전수 목록](docs/story-record-integration.md) |

## 한계와 열린 작업

- 운영 DB·파일의 실데이터는 사용하지 않았다. 대상 복제본에서 경로 중복·누락·CHECK 위반과 실제 잠금 비용을 확인한다. DB와 파일의 장애 시점 불일치는 운영 대사 대상으로 남는다.
- 외부 AI 생성과 장기 파일 스토리지 장애를 실행하지 않았다. 검증에서는 서버가 보관하는 임시 PNG와 요청을 합성했고 생성·커밋 실패를 주입했다. 실제 연결 절단의 커밋 응답 불명 상태는 파일을 보존하게 했으며 네트워크 장애 자체는 검증 범위에 포함되지 않았다.
- 학년 입력·공개 범위 및 UI 연결, 스토리 ID 승인은 팀 인계 사항이다. 후속 작업은 [학년 연동](docs/grade-leaderboard.md), [스토리 연동](docs/story-record-integration.md)에 있다.
- 기준 브랜치의 이전 학년 데이터 실험과 025 상태 증거는 원본 Git 커밋에서 찾아볼 수 있다. [이전 DB 상태](https://github.com/pigeon0128/Database_TeamProject/blob/506dc9074288e3c37a1695458807756455e6c5fb/database/PROJECT_STATE.md)
