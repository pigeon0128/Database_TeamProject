# DOROLAND 마이그레이션 배포와 복구

## 사전 점검

1. 대상 DB·배포 커밋·업로드 경로를 확인한다. 작업 전에 쓰기를 멈추고 DB 백업과 `UPLOAD_DIR` 스냅샷을 한 쌍으로 만든다. 파일 해시 및 행 개수를 별도 기록한다. 대상 복제본에서 복원까지 확인한다.
2. 숫자 접두사는 순서를 알려준다. 배포 이력의 키는 전체 파일명이다. 024의 공룡 확장과 학년 컬럼, 025의 공룡 상세와 학년 VIEW는 모두 독립 이력을 가진다.
3. 027 전에는 아래 조회의 결과가 0건인지 확인한다. 026이 아직 없으면 AI 쿼리는 026 적용 후 실행하거나 복제본에서 확인한다. 부적합 행이 있다면 관리자와 기존 데이터를 복원 가능한 상태에서 판단한다.

```sql
SELECT drawing_id FROM drawings WHERE drawing_id <= 0 OR drawing_id >= 1000000000;
SELECT ai_artwork_id FROM user_ai_artworks
WHERE ai_artwork_id NOT BETWEEN 1 AND 9007198254740991
   OR image_key IS NULL OR image_key !~ '[^[:space:]]';
SELECT image_key, count(*) FROM (
    SELECT image_key FROM user_ai_artworks UNION ALL SELECT image_key FROM user_artworks
) AS artwork_keys GROUP BY image_key HAVING count(*) > 1;
```

중복 경로는 레거시 조사 항목이다. 백업에서 키마다 실제 PNG 존재와 해시를 확인한다. 파일이 없는 행과 DB에서 참조하지 않는 파일은 목록을 보존하고 원인을 확인한 뒤 처리한다.

## 실행과 잠금

```powershell
pnpm install --frozen-lockfile
pnpm db:migrate
if ($LASTEXITCODE -ne 0) { throw "Migration failed ($LASTEXITCODE)" }
pnpm db:migrate
```

실행기는 메인 세션에서 `lock_timeout = '5s'`를 적용한다. DB 생성 전에 관리 DB의 이름별 advisory lock을, 마이그레이션·시드 구간 전체에는 대상 DB별 advisory lock을 잡는다. 각 SQL 파일의 본문과 그 파일의 이력은 같은 트랜잭션에 포함된다. 이미 배포된 SQL 파일은 변경 없이 사용한다. 마지막 콘텐츠 시드에도 별도 트랜잭션을 사용한다. 신규 SQL 파일은 한 쌍의 최상위 BEGIN/COMMIT만 사용하며 내부에서 트랜잭션을 종료하거나 트랜잭션 밖에서만 가능한 명령을 실행하지 않는다.

학년 CHECK와 027의 검증된 CHECK 추가, AI UNIQUE의 생성은 DDL 잠금을 얻은 뒤 테이블을 읽는다. 027은 `drawings`와 `user_ai_artworks`의 액세스를 커밋까지 차단할 수 있다. 5초는 각 잠금 획득 대기의 상한이고 DDL 실행 시간에는 적용되지 않는다. 배포 복제본에서 행 수와 예상 유지보수 시간을 확인한다. [PostgreSQL 잠금](https://www.postgresql.org/docs/18/explicit-locking.html) · [lock_timeout](https://www.postgresql.org/docs/18/runtime-config-client.html#GUC-LOCK-TIMEOUT)

## 장애별 복구

| 상황 | 확인과 조치 |
|---|---|
| `55P03` | 같은 DB의 다른 실행기 또는 DDL 대상의 오래 열린 트랜잭션을 확인한다. 블로커가 종료되면 같은 명령을 재실행한다. 이미 커밋된 전체 파일명은 건너뛴다. |
| 새 실행기가 SQL 또는 이력 삽입 중 종료 | 재접속 후 이력과 객체를 확인한다. 해당 파일의 SQL과 이력은 함께 커밋되거나 함께 롤백된다. PostgreSQL 시퀀스 번호에는 공백이 남을 수 있다. |
| 구 실행기에서 학년 DDL만 이미 커밋 | 024의 grade 타입·NULL·DEFAULT와 CHECK 및 025의 VIEW 객체 종류·출력 열·SQL 정의가 원본과 일치하면 새 실행기가 자동 기록한다. 불일치하면 중단한다. |
| 그 밖의 예전 파일이 이력 없이 적용되었거나 이력과 객체가 모순됨 | 대상 DB와 기준 복제본의 `pg_dump --schema-only --schema=public`, 시드 상태, 파일 경로를 대조한다. 상태를 확인하기 전에 적용 이력을 손으로 만들거나 삭제하지 않는다. 001–004 이전의 psql 설치 감지는 기존 방식으로 일부 객체를 확인하므로 별도 전체 스키마 대조가 필요하다. |
| 010의 그림 파일과 DB 바이트가 다름 | 실행기는 파일을 덮어쓰지 않고 멈춘다. 원본과 파일의 해시를 보존한 뒤 정상 기준을 결정한다. 이미 옮긴 파일의 바이트가 동일하면 재실행에 재사용된다. |
| 미적용 012에 대관람차 기록·초안이 있음 | 실행기가 사용자 데이터를 삭제하기 전에 멈춘다. 운영 복제본에서 보존·전환 방안을 팀과 결정한다. SQL을 직접 실행해 가드를 우회하지 않는다. |
| 미적용 024에서 공룡 번호나 챕터 충돌 | 충돌 행과 그 부모/자식·파일을 보존한다. 승인된 콘텐츠로 식별을 확인하고 복제본에서 수동 전환을 검증한다. |
| 027 기존 행 CHECK 실패 | 부적합 ID와 빈 경로를 보고한다. 파일과 소유 관계를 복원·대조한 뒤 팀 승인된 값으로 정리하고 재실행한다. ID나 기존 파일을 일괄 삭제하지 않는다. |
| 작품 쓰기 중 커밋 응답 유실 또는 삭제 파일 정리 실패 | DB에 대한 결과가 불확실할 때 파일을 유지한다. DB와 파일을 대사하고, AI 추가는 같은 원본 ID로 재시도한다. 장애 후 남은 미참조 파일은 복구 사본과 소유 관계를 확인한 뒤 별도 처리한다. |

```sql
SELECT filename, applied_at FROM schema_migrations ORDER BY filename;
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid IN ('public.users'::regclass, 'public.drawings'::regclass,
                  'public.user_ai_artworks'::regclass);
SELECT pg_get_viewdef('public.v_grade_leaderboard'::regclass);
```

027 적용·재실행과 DB/파일 해시 확인 후 API를 배포한다. 기존 AI API 프로세스는 일시적으로 빈 `image_key`를 넣으므로 쓰기 중지 상태에서 027 적용과 API 교체를 끝낸다. API 롤백이 필요하면 027과 호환되는 쓰기 버전을 사용하거나 쓰기를 계속 중지하고 승인된 복원 절차를 적용한다. 신규·업그레이드 재현 명령과 결과는 [최종 감사](../../FINAL_DATABASE_AUDIT.md)에 있다.
