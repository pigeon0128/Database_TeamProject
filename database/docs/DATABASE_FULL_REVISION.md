# DOROLAND 데이터베이스 전체 개편

기준은 origin/main의 149a5af12161bbc2fd0b55b072ea801498f67a32다. feature/database-full-revision에서 기존 안정화 커밋 1fb230d를 최신 기준 위에 재적용했다. 실행 증거와 릴레이션별 판정은 변경 전후, 정규화 증명, 업그레이드 절차, 회귀 보고서에 각각 기록했다.

## 기능별 데이터 흐름과 계약

| 기능 | 읽기와 입력 | 쓰기와 업무 규칙 |
|---|---|---|
| 회원가입·로그인·비밀번호 | /api/auth 및 server/auth.js의 서명 세션, users | 가입과 비밀번호 변경은 해시를 저장한다. 신규 잔액은 가입 시 원장에도 기록한다. |
| 사용자 정보·학년 | /api/auth/me, users.nickname과 grade | 학년은 선택적 1–9다. 학년 리더보드는 현재 속한 학년을 사용한다. |
| 그리기 설정·단축키 | /api/settings, user_settings, 프런트엔드 기본값 | 사용자당 한 행을 UPSERT한다. 전체 설정 단위로 읽는 단축키는 JSONB를 유지한다. |
| 스토리 챕터·장면 | src/data/chapterScenes.ts, 선화·색칠 에셋, chapters와 drawings | 챕터 8개와 장면 66개를 카탈로그에 등록했다. 현재 화면이 사용하는 그림 목록은 기존 26개다. |
| 생물·공룡 도감 | /api/collection, creature_profiles/facts/tips/sources | 도감의 순서와 출처 문맥을 보존한다. 028은 기존 표준 문구에 정확히 일치하는 공룡 팁만 보정한다. |
| 캐릭터·이어서 그리기 | /api/drafts, character와 story 장면 키 | drawing_targets에 FK를 두고 획·이름·시각·기존 키를 보존한다. 알 수 없는 키도 기존 규칙에 따라 저장하고 복원한다. |
| 플레이 기록·일반 작품 | /api/play-records, play_records와 user_artworks | 같은 사용자의 쓰기를 직렬화한다. 유효 시도를 저장하고 이미지가 첨부된 최고 시도에서 작품을 교체한다. |
| 전체·학년 리더보드 | /api/leaderboard, v_best_attempts와 v_grade_leaderboard | 점수 내림차순, 시간·완료 시각·기록 ID 오름차순을 적용한다. 최고 시도에 이미지가 없으면 순위 이미지가 NULL이다. |
| 도감 수집·사용자 요약과 레벨 | /api/collection, /api/summary, v_best_saved_artworks와 v_completed_drawings | 저장 작품 완료 기준 80%를 DB 함수에서 공유한다. 요약의 최고 점수는 전체 시도로 계산한다. 레벨 표시용 응답 필드를 유지한다. |
| AI 밑그림·연습실·조언 | /api/ai/sketch, /api/ai/image, /api/ai/advice | 요청 검사 뒤 차감과 작업 생성을 함께 커밋한다. 외부 호출 뒤 성공 또는 환불로 정산한다. |
| AI 임시 생성물·AI 작품 | uploads/ai-temp, /api/ai/image/:imageId/myroom, /api/ai/artworks | 원본 UUID로 중복 소비를 막고 소유자만 이름을 바꾸거나 삭제할 수 있다. 영구 작품의 참조가 남은 임시 PNG를 보존한다. |
| 특수 브러시·상점·셀 | /api/brushes, special_brushes, user_brushes, cell_transactions | 사용자 행 잠금 아래 구매·차감·단가를 함께 저장한다. 확인할 수 없는 과거 가격은 NULL이다. |
| 마이룸·액자·이젤·가구 | /api/myroom, v_myroom_state, v_gallery_artworks | revision을 비교하고 기존 409를 유지한다. 일반 전시는 사용자별 그림을, AI 전시는 특정 작품을 참조한다. 같은 JSON 응답을 조립한다. Undo/Redo·스냅·충돌에는 기존 화면과 공유 검증을 사용한다. |
| 3D 색칠·수납함 | /api/myroom/storage, user_stored_objects와 myroom_placements | 형상·색·변환·썸네일을 보존한다. 배치 중 삭제는 기존 409와 FK가 막는다. |
| 이미지 파일 | server/storage.js, /uploads, 두 작품 테이블 | 파일을 배타 발행한다. 커밋 뒤 공개 URL·실제 경로·파일 식별자·참조를 대조해 안전한 파일만 정리한다. |
| 설치·업그레이드 | scripts/db-migrate.js, schema_migrations | 실행기 세션 잠금과 파일 단위 트랜잭션을 적용한다. 027 제약을 위반하는 데이터와 예약 ID 충돌은 원본을 보존하며 중단한다. |

## 설계 선택

1. **작품.** 두 테이블과 v_gallery_artworks를 선택했다. 단일 테이블은 작품 유형별 NULL과 조건 제약이 추가된다. 슈퍼타입은 공통 ID를 제공하나 전면 데이터 이동, 외부 ID 대사, 전체·배타 분류 보장이 필요하다. 현재 선택은 두 ID와 소유권 모델을 유지하며 마이룸 내부에 실제 참조 타입을 제공한다. 일반 작품의 소유자는 기록에서 판정한다. record_id가 후보키인 일반 작품의 artwork_id는 기존 대사 식별자로 유지했다.
2. **관계형 마이룸.** 위치·각도·크기·벽·순서·객체 종류를 배치 행으로 저장한다. 일반 전시의 사용자·그림 쌍은 고정하고, 대표 이미지 교체 시 소유 증명 기록을 같은 트랜잭션에서 교체한다. AI와 수납물은 각각 소유자 복합 FK를 사용한다. 원본 JSON과 재구성 JSON의 동등성 확인 후 전환한다.
3. **카탈로그와 초안.** 프런트엔드 챕터·선화·제목에서 읽은 목록과 030 스냅샷의 일치를 테스트했다. DB에는 제목과 순서를 별도 값으로 보관한다. 기존 도감 slug, 콘텐츠 코드, 숫자 ID는 각자의 계약을 유지한다. 초안은 안정적인 문자열 자연키를 사용한다.
4. **셀 거래.** 기존 잔액을 정확히 한 건의 기초 잔액으로 이관한다. AI 작업 UUID와 원장 행을 연결한다. 브라우저의 독립 HTTP 생성 요청은 각각 작업을 만든다. 같은 서버 작업의 정산 재실행은 중복 환불을 막는다. 브라우저 요청 재시도를 같은 작업으로 묶으려면 클라이언트가 재사용하는 키와 결과 보관 계약이 필요하다.
5. **나머지 관계.** 문맥별 출처, 단축키와 초안 획, 사용자별 3D 스펙, 브러시 카테고리 CHECK를 유지했다. 출처 URL이 정식 인용문을 결정하거나 원본 모델 코드가 사용자 스펙을 결정하는 업무 규칙은 확인되지 않았다. 임시 이미지 만료는 기존 mtime과 파일 개수 규칙을 유지했고, DB 만료 메타데이터는 추후 운영 선택으로 남겼다.

[변경 전후](AS_IS_TO_BE.md) · [정규화 증명](NORMALIZATION_PROOF.md) · [Runbook](MIGRATION_RUNBOOK.md) · [회귀 보고서](REGRESSION_REPORT.md)
