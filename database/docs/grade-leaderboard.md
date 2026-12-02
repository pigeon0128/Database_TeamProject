# 학년별 리더보드 설계와 연동

## DB 계약

`024_user_grade.sql`은 기본값 없는 `users.grade SMALLINT NULL`과 1~9 CHECK를 추가한다. 1~6은 초등학교 1~6학년, 7~9는 중학교 1~3학년이다. 기존 계정과 기존 회원가입에서 학년은 미설정(NULL)이다.

`025_grade_leaderboard_view.sql`의 `v_grade_leaderboard`는 현재 학년이 설정된 사용자에서 그림마다 최고 기록 하나를 선택한다. 이후 그림·학년마다 1부터 연속 순위를 매긴다. 두 단계 모두 `similarity_score DESC, duration_ms ASC, played_at ASC, record_id ASC`를 적용한다. 그 기록의 작품 키를 LEFT JOIN하며 작품이 없는 기록의 `image_key`는 NULL이다. 학년을 옮기면 기존 기록도 현재 학년으로 즉시 이동한다. 학년이 NULL이면 전체 순위에만 포함된다. 도감 수집의 80%와 이미지 조건은 리더보드 자격과 독립적이다.

VIEW 출력의 실제 타입과 NULL 의미는 [카탈로그 전수 대조](normalization-review.md#부록--postgresql-카탈로그-전수-대조)에 있다.

## 서버 조회 계약

| 요청 | 결과 |
|---|---|
| `GET /api/leaderboard?drawingId=2` 또는 `&grade=0` | 기존 전체 순위 |
| `GET /api/leaderboard?drawingId=2&grade=3&limit=10` | 그림 2의 3학년 순위 |
| `grade`가 단일 문자 0~9 범위 밖이거나 반복됨 | HTTP 400 |

응답은 기존 `{ top, me }`다. 각 행은 `ranking, recordId, imageKey, userId, nickname, score, durationMs, playedAt`이다. 같은 학년의 로그인 사용자는 상위 N명 밖이어도 `me`를 받는다. 미인증, 해당 학년 기록 없음, 학년 미설정인 학년 조회는 `me: null`이다. HTTP `limit`는 기존 경로의 기본 10 및 최대 50을 공유한다.

직접 조회는 [매개변수 SQL](../queries/grade_leaderboard.sql)을 사용한다. `$1`은 그림, `$2`는 학년, `$3`은 상한이다. 그림 또는 학년 NULL 및 학년 0은 빈 결과다. 직접 SQL에서 limit NULL은 10, 0은 빈 결과, 50 초과는 50, 음수는 오류다.

## 프런트엔드 전달 사항

1. `src/lib/api.ts`의 기존 리더보드 호출에 선택적 `grade`를 추가한다. 전체 요청은 기존과 같은 URL을 사용해도 된다. 그림·학년 변경 시 다시 조회하고 오래된 요청의 응답이 현재 화면을 덮지 않게 한다.
2. `src/pages/LeaderboardPage.tsx`의 0~6 목록 및 준비 중 분기를 확장한다. 7~9의 레이블은 중학교 1~3학년이다. 상위권·내 순위·빈 결과를 기존 응답 필드로 표시한다.
3. 학년 입력·갱신 경로와 수집 동의 범위는 팀이 결정한다. 회원가입 응답과 계정 API는 현행 계약을 그대로 사용한다. 학년 저장이 없는 상태에서 빈 결과는 정상이다.
4. 기존 전체 모드와 1·9·NULL, 변경 후 재조회, 그림별 분리, 이미지 없는 기록, 상위 N명 밖의 내 순위를 확인한다.

## 성능과 적용

PostgreSQL 18.6에서 고정 합성 사용자 10,000명과 기록 100,000건으로 측정했다. 그림 2의 20,000건에서 학년 3에 해당하는 2,000건이 첫 윈도우로 들어갔다. 동일 조건에서 상위 10명과 내 순위를 포함한 학년 조회는 11.214ms, 전체 조회는 37.168ms였다. 두 조회는 기존 그림별 인덱스를 Bitmap Index Scan으로 사용했다. 이 값은 한 번의 로컬 실행 시간이다. 실제 분포와 동시 부하는 측정 범위에 포함되지 않았다.

[실행계획 재현 SQL](../tests/explain-finalization.sql) · [배포와 복구](grade-migration-runbook.md) · [최종 감사](../../FINAL_DATABASE_AUDIT.md)
