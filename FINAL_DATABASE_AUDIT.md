# DOROLAND 최종 데이터베이스 감사

**판정은 CONDITIONAL GO다.** 로컬 후보는 PostgreSQL과 HTTP 회귀 및 독립 검수를 통과했다. 운영과 같은 복제본의 DB·업로드 짝 복원, 하드링크 지원, 실제 규모에서 파일 정리 지연, 팀의 학년 공개 결정까지 확인한 뒤 배포한다.

| 식별 항목 | 값 |
|---|---|
| 검증일 | 2026-12-01 KST |
| 원격 기준 | 149a5af12161bbc2fd0b55b072ea801498f67a32 |
| 보존한 안정화 버전 | 1fb230dcc64030c970724251899eb56f3653d739 |
| 브랜치 | feature/database-full-revision |
| 독립 검수 대상 최종 기능 커밋 | 2925cd13b6d778176de106f9632e15e803cc733d |
| DB | PostgreSQL 18.6, 최종 마이그레이션 032, 이력 33행 |
| 회귀 | Node·HTTP 86개와 PostgreSQL 학년 SQL 1건 모두 통과 |
| 정적 검사 | TypeScript 및 Vite 빌드 통과 |
| 저장소 제한 | src/, public/, shared/ 및 기존 배포 마이그레이션 변경 0 |
| 원격 변경 | push 0, merge 0 |

## 전환 결과

테이블 17→23개, VIEW 1→7개, 물리 FK 15→28개다. 기존 숫자 ID, 사용자와 학년, 잔액, 구매, 완료 기록, 이미지 파일, 초안 내용, 마이룸, 수납함 스펙을 네 역사적 DB의 격리 표본으로 검증했다. 027의 상수 버전 열을 제거하고 기존 응답의 버전 1은 백엔드에서 구성한다. 공통 조회는 최고 시도와 저장 대표를 구분하며 기존 순위 및 80% 완료 계약을 유지한다.

031은 유효한 방을 소유자 FK가 있는 관계형 배치로 전환한다. 기존 JSON에 있는 값·배열·참조를 재구성해 비교할 수 없는 방은 전체 원문으로 보존한다. 032는 과거 후속 거래를 추정하지 않고 기존 잔액을 기초 잔액으로 이관한다. 새 브러시 거래와 AI 정산은 잔액과 원장이 함께 커밋된다.

## 독립 검수

기능 구현과 별도의 검수에서 중간 후보 ec27a90에 High 2건을 확인했다. 퍼센트 인코딩·프래그먼트 별칭이나 임시 PNG를 참조하는 영구 작품이 파일을 잃을 수 있었다. 2925cd1에서 공개 URL·실제 경로·파일 식별자 대조를 함께 적용하고, 임시 PNG 정리에도 동일한 참조 검사를 적용했다. 독립 검수는 수정본에서 실제 루프백 HTTP와 Express로 이전 결과를 재현하고 보존을 확인했다. 별도 실험에서 외부 Windows 정션 거부, 실패 시 부분 파일 미공개, 동시 배타 쓰기의 단일 승자를 확인했다.

최종 기능 커밋의 미해결 Critical 0건, High 0건이다. 운영 복제본과 실제 원격 공급자 호출은 향후 검증 대상이다. 학년을 채우면 공개 리더보드에서 닉네임과 학년의 관계를 추론할 수 있다.

## ERD 근거

DataGrip 2026.3을 격리 PostgreSQL 18.6에 연결하고 최종 public의 Diagrams → Show Diagram에서 생성했다. DataGrip의 JGraph 내보내기와 이미지 내보내기를 각각 사용했다. SVG는 편집 가능한 동일 원본을 draw.io Desktop의 SVG 내보내기로 변환했다. 카탈로그와 테이블 23개, VIEW 7개, 컬럼 이름 159개와 FK 28개를 대조했다. SVG에 포함된 모델도 원본의 개체 위치와 관계선을 유지한다. PNG와 변환 증거는 리뷰 패키지에 포함된다. [DataGrip 다이어그램 문서](https://www.jetbrains.com/help/datagrip/creating-diagrams.html)

## 문서와 재현 경로

- [아키텍처 및 기능 사용 관계](database/docs/DATABASE_FULL_REVISION.md)
- [변경 전후와 개체 집계](database/docs/AS_IS_TO_BE.md)
- [후보키·함수 종속성과 정규형](database/docs/NORMALIZATION_PROOF.md)
- [이전과 복구](database/docs/MIGRATION_RUNBOOK.md)
- [회귀와 EXPLAIN ANALYZE](database/docs/REGRESSION_REPORT.md)
- [현재 상태](database/PROJECT_STATE.md)
- [DataGrip 기반 SVG](database/docs/db_structure.svg) · [DataGrip draw.io 원본](database/docs/doroland-full-revision.drawio)
