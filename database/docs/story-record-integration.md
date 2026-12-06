# 스토리 장면 기록 연동 명세

030은 66개 장면에 그림 ID 10001–10066을 부여하고 기존 초안 키를 연결했다. 프런트엔드는 [장면 ID 매핑](../../src/data/storyDrawingIds.ts)을 사용한다. 공개 그림 목록에 올라온 신규 장면만 완료 기록을 저장할 수 있다. Migration 032 또는 기본 마이그레이션 실행 상태에서는 신규 장면이 도감 데이터와 별개인 `catalog_only` 상태로 유지된다. [032 전환 상태](AS_IS_TO_BE.md)

2026-11-29 기준 커밋 `506dc9074288e3c37a1695458807756455e6c5fb`을 사용했다. 선화 glob과 색칠 이미지 경로, 장면별 제목 키를 전수 대조했다. 아래 66개 선화에 색칠 이미지가 한 개씩 대응하고 장면 키는 중복되지 않는다.

| 콘텐츠 | 프런트엔드 키 | DB `drawing_id` | 완료 기록 |
|---|---|---:|---|
| 기존 숲속의 노래 | `forest-music` | 1 | HTTP 저장 및 마이룸 전시 회귀 검증 |
| 아래 챕터의 66개 장면 | 각 표 참조 | 10001–10066 | 033 활성화 후 점수·소요 시간·대표 PNG·장면 순위·마이룸 전시 |

기존 숲속 장면은 ID 1, 도감은 2–15·17–27이며 16은 퇴역한 대관람차 ID다. 66개의 초안은 기존 `story:<scene-id>` 키를 계속 쓴다. 프런트엔드는 완료 저장 성공 응답을 받은 뒤에만 신규 장면의 초안을 지운다. 스토리 기록은 점수 0–100을 받으며, 도감 수집의 80% 기준은 스토리 저장에 적용하지 않는다. 작품 이미지는 기존 장면별 최고 기록의 대표 작품 정책을 따른다.

## 승인과 연동 순서

1. 팀이 검증된 66개 장면의 기록 공개를 승인하면 같은 릴리스의 API와 프런트엔드를 배포한다. 일반 `pnpm db:migrate`는 032까지 적용한다.
2. 같은 프런트엔드가 제공되는 것을 확인하고 그 릴리스에서 `pnpm db:migrate --activate-story-records`를 명시적으로 실행한다. [033 배포 마이그레이션](../release-migrations/033_activate_story_records.sql)은 66쌍의 `drawing_id`와 `drawing_code`가 일치할 때만 한 트랜잭션에서 공개한다. 성공하면 기존 `schema_migrations`에 기록되며 재실행해도 같은 작업을 반복하지 않는다.
3. `GET /api/drawings`의 66개 ID를 대조하고 장면 완료, 해당 순위, PNG와 마이룸 전시를 점검한다. 운영 DB 복제본과 파일 저장소 조건은 [마이그레이션 절차](MIGRATION_RUNBOOK.md)를 따른다.

학년별 순위 공개는 별도 승인이다. 학년별 이름·기록·작품을 볼 수 있는 범위를 팀이 결정할 때까지 `ENABLE_PUBLIC_GRADE_LEADERBOARD=false`를 유지한다. 학년은 가입 또는 설정에서 선택하거나 비워 둘 수 있다.

PR #32에서 제거된 장면과 에셋은 현재 glob에 포함되지 않는다. 과거에 만들어졌을 수 있는 해당 장면의 문자열 초안은 이번 감사에서 삭제 대상에 포함하지 않았다.

## 현행 장면 전수 목록

DB ID는 위의 장면 ID 매핑을 참조한다. 표시 순번은 챕터에서의 순서다. 색칠 파일명은 선화 파일명의 `_lineart.webp`를 `_coloring.webp`로 바꾼 값이다.

### ch1-1 · 도로랜드에서 온 초대장

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch1-1-scene-01` | 의문의 초대장 | `scene-01__1501x1048_lineart.webp` |
| 02 | `ch1-1-scene-02` | 설레는 출발 | `scene-02__1496x1051_lineart.webp` |
| 03 | `ch1-1-scene-03` | 꿈의 테마파크 도착 | `scene-03__1504x1046_lineart.webp` |
| 04 | `ch1-1-scene-04` | 반가운 환영 | `scene-04__2170x725_lineart.webp` |
| 05 | `ch1-1-scene-05` | 설레는 첫인사 | `scene-05__1916x821_lineart.webp` |
| 06 | `ch1-1-scene-06` | 모험의 시작 | `scene-06__1498x1050_lineart.webp` |

### ch1-2 · 사라진 지도 조각과 운전면허시험

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch1-2-scene-01-01` | 자연과 기술의 만남 | `ch1-2-scene-01-01__1496x1051_lineart.webp` |
| 02 | `ch1-2-scene-02-03` | 친해지는 시간 | `ch1-2-scene-02-03__1975x796_lineart.webp` |
| 03 | `ch1-2-scene-03-01` | 간판 뒤의 지도 조각 | `ch1-2-scene-03-01__1378x1142_lineart.webp` |
| 04 | `ch1-2-scene-03-02` | 접시 뒤의 지도 조각 | `ch1-2-scene-03-02__1445x1088_lineart.webp` |
| 05 | `ch1-2-scene-04-01` | 도로카 조립 완료 | `ch1-2-scene-04-01__1501x1048_lineart.webp` |
| 06 | `ch1-2-scene-05-01` | 첫 운전을 꿈꾸며 | `ch1-2-scene-05-01__1498x1050_lineart.webp` |
| 07 | `ch1-2-scene-05-02` | 아슬아슬한 코너 | `ch1-2-scene-05-02__1673x940_lineart.webp` |
| 08 | `ch1-2-scene-05-03` | 결승선을 향해 | `ch1-2-scene-05-03__973x1616_lineart.webp` |
| 09 | `ch1-2-scene-07-01` | 탐험 역할 나누기 | `ch1-2-scene-07-01__1498x1050_lineart.webp` |
| 10 | `ch1-2-scene-08-01` | 동물 감지 구간 | `ch1-2-scene-08-01__1144x1375_lineart.webp` |
| 11 | `ch1-2-scene-08-02` | 동물 보호 정지 신호 | `ch1-2-scene-08-02__1180x1333_lineart.webp` |
| 12 | `ch1-2-scene-08-03` | 낮잠 자는 사자 가족 | `ch1-2-scene-08-03__1127x1396_lineart.webp` |
| 13 | `ch1-2-scene-08-04` | 조심조심 통과하기 | `ch1-2-scene-08-04__1127x1396_lineart.webp` |
| 14 | `ch1-2-scene-08-05` | 숲속 친구들과 인사 | `ch1-2-scene-08-05__1114x1411_lineart.webp` |
| 15 | `ch1-2-scene-09-01` | 운전면허증 획득 | `ch1-2-scene-09-01__1494x1053_lineart.webp` |
| 16 | `ch1-2-scene-10-01` | 험난한 길도 거뜬히 | `ch1-2-scene-10-01__1486x1059_lineart.webp` |

### ch1-3 · 출입금지 너머의 비밀

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch1-3-scene-01` | 낯선 단어 ‘NOSTALGIA’ | `ch1-3-scene-01__1735x906_lineart.webp` |
| 02 | `ch1-3-scene-02` | 고된 수리 뒤의 휴식 | `ch1-3-scene-02__1715x917_lineart.webp` |
| 03 | `ch1-3-scene-03` | 긴급 출동 | `ch1-3-scene-03__1505x1045_lineart.webp` |
| 04 | `ch1-3-scene-04` | 출입금지 표지판 | `ch1-3-scene-04__1446x1087_lineart.webp` |
| 05 | `ch1-3-scene-06` | 오래된 창고 | `ch1-3-scene-06__1496x1051_lineart.webp` |
| 06 | `ch1-3-scene-07` | 창고 속 수상한 물건들 | `ch1-3-scene-07__1503x1046_lineart.webp` |
| 07 | `ch1-3-scene-08` | 굳게 잠긴 비밀 상자 | `ch1-3-scene-08__1194x1317_lineart.webp` |
| 08 | `ch1-3-scene-09` | 톱니바퀴가 든 상자 | `ch1-3-scene-09__1495x1052_lineart.webp` |
| 09 | `ch1-3-scene-11` | 빛바랜 오래된 액자 | `ch1-3-scene-11__1488x1057_lineart.webp` |
| 10 | `ch1-3-scene-12` | 그림 뒤에 숨긴 조각 | `ch1-3-scene-12__1474x1067_lineart.webp` |
| 11 | `ch1-3-scene-13` | 자일로에게 달려가자 | `ch1-3-scene-13__1506x1044_lineart.webp` |
| 12 | `ch1-3-scene-14` | 완성된 지도의 문양 | `ch1-3-scene-14__1860x846_lineart.webp` |
| 13 | `ch1-3-scene-15` | 동굴 속 파란 불꽃 | `ch1-3-scene-15__1938x812_lineart.webp` |
| 14 | `ch1-3-scene-16` | 철창에 갇힌 동물들 | `ch1-3-scene-16__1787x880_lineart.webp` |
| 15 | `ch1-3-scene-17` | 동굴 깊은 곳으로 향하는 계단 | `ch1-3-scene-17__1500x1049_lineart.webp` |
| 16 | `ch1-3-scene-18` | 덩굴에 가려진 입구 | `ch1-3-scene-18__1188x1324_lineart.webp` |
| 17 | `ch1-3-scene-19` | 봉인된 낡은 일기장 | `ch1-3-scene-19__1117x1408_lineart.webp` |

### ch2-2 · 멈춰버린 하모니아

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch2-2-scene-01` | 멈춰 버린 하모니아 | `ch2-2-scene-01__1492x1054_lineart.webp` |
| 02 | `ch2-2-scene-02` | 범인을 찾아라 | `ch2-2-scene-02__1489x1056_lineart.webp` |
| 03 | `ch2-2-scene-03` | 사라진 악보 | `ch2-2-scene-03__1496x1051_lineart.webp` |
| 04 | `ch2-2-scene-04` | 하모니아 긴급 수리 | `ch2-2-scene-04__2170x725_lineart.webp` |
| 05 | `ch2-2-scene-05` | 되살아난 하모니아의 선율 | `ch2-2-scene-05__1490x1055_lineart.webp` |

### ch2-3 · 소리에도 생명이 있구나

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch2-3-scene-01` | 새 노래 만들기 | `ch2-3-scene-01__1070x1470_lineart.webp` |
| 02 | `ch2-3-scene-02` | 하모니아 콩쿠르 | `ch2-3-scene-02__2030x775_lineart.webp` |
| 03 | `ch2-3-scene-03` | 스튜디오의 작은 기적 | `ch2-3-scene-03__1495x1052_lineart.webp` |
| 04 | `ch2-3-scene-04` | 새로운 선율의 탄생 | `ch2-3-scene-04__1494x1052_lineart.webp` |
| 05 | `ch2-3-scene-05` | 돌아온 도로랜드의 활기 | `ch2-3-scene-05__2009x783_lineart.webp` |
| 06 | `ch2-3-scene-06` | 생명을 얻은 회전목마 | `ch2-3-scene-06__1272x1237_lineart.webp` |

### ch3-1 · 밤에 나타난 파란 빛

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch3-1-scene-01` | 하모니아 정기 점검 | `ch3-1-scene-01__1317x1194_lineart.webp` |
| 02 | `ch3-1-scene-02` | 다시 울리는 하모니아 | `ch3-1-scene-02__1658x949_lineart.webp` |
| 03 | `ch3-1-scene-03` | 밤길의 파란 불꽃 | `ch3-1-scene-03__1149x1369_lineart.webp` |
| 04 | `ch3-1-scene-04` | 곳곳에 나타난 네이티 | `ch3-1-scene-04__1662x946_lineart.webp` |
| 05 | `ch3-1-scene-05` | 회전목마 위의 큐브 | `ch3-1-scene-05__1173x1341_lineart.webp` |
| 06 | `ch3-1-scene-06` | 공중에 떠오른 큐브 | `ch3-1-scene-06__1664x945_lineart.webp` |

### ch3-2 · 기억의 틈

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch3-2-scene-01` | 큐브 조사 시작 | `ch3-2-scene-01__1660x947_lineart.webp` |
| 02 | `ch3-2-scene-02` | 큐브 속 평화로운 마을 | `ch3-2-scene-02__1148x1371_lineart.webp` |
| 03 | `ch3-2-scene-03` | 큐브 속 쫓겨나는 사람들 | `ch3-2-scene-03__1180x1333_lineart.webp` |
| 04 | `ch3-2-scene-05` | 큐브에 붙잡힌 리코 | `ch3-2-scene-05__1665x945_lineart.webp` |
| 05 | `ch3-2-scene-06` | 조사팀의 긴급 통제 | `ch3-2-scene-06__1670x942_lineart.webp` |

### ch3-3 · 흩어진 부품들

| 표시 | 장면 키 | 제목 | 선화 파일 |
|---:|---|---|---|
| 01 | `ch3-3-scene-01` | 흩어진 공구와 부품 | `ch3-3-scene-01__1664x945_lineart.webp` |
| 02 | `ch3-3-scene-03a` | 부품 수거 작전 | `ch3-3-scene-03a__1186x663_lineart.webp` |
| 03 | `ch3-3-scene-04` | 막막해진 제로 | `ch3-3-scene-04__1668x943_lineart.webp` |
| 04 | `ch3-3-scene-05` | 자일로에게 도움 요청 | `ch3-3-scene-05__1117x1409_lineart.webp` |
| 05 | `ch3-3-scene-06` | 함께 만드는 로봇 | `ch3-3-scene-06__1683x935_lineart.webp` |
