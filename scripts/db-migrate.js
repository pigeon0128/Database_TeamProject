// pnpm db:migrate [--seed] — apply each deployed SQL file and its history in one transaction.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { artworkKey, readExistingMigrationArtwork, saveFile, UPLOAD_DIR } from "../server/storage.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dbDir = join(root, "database");
const read = (...parts) => readFileSync(join(dbDir, ...parts), "utf8");
const withSeed = process.argv.includes("--seed");
const checkOnly = process.argv.includes("--check");
const artworkMigration = "027_artwork_integrity.sql";
const storyActivation = "033_activate_story_records.sql";
const activateStoryRecords = process.argv.includes("--activate-story-records");

function databaseUrl() {
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    if (decodeURIComponent(url.password) === "비밀번호") {
      throw new Error(".env 의 DATABASE_URL 에 PostgreSQL 비밀번호를 넣어 주세요.");
    }
    return url;
  }
  if (checkOnly) throw new Error("--check 실행 전 DATABASE_URL을 설정하세요.");
  const envPath = join(root, ".env");
  if (!existsSync(envPath)) {
    copyFileSync(join(root, ".env.example"), envPath);
    const text = readFileSync(envPath, "utf8").replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${randomBytes(32).toString("hex")}`);
    writeFileSync(envPath, text);
    throw new Error(".env 파일을 만들었어요. DATABASE_URL 의 '비밀번호'를 바꾸고 다시 실행하세요.");
  }
  throw new Error(".env 에 DATABASE_URL 이 없어요. .env.example 을 참고해 채워 주세요.");
}

async function connect(url) {
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  return client;
}

async function connectOrCreate(url) {
  try {
    return await connect(url);
  } catch (err) {
    if (err.code !== "3D000") throw err;
  }
  const dbName = decodeURIComponent(url.pathname.slice(1));
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = await connect(adminUrl);
  try {
    await admin.query("SET lock_timeout = '5s'");
    await admin.query("SELECT pg_advisory_lock(1146049103, hashtext($1))", [dbName]);
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (!existing.rowCount) {
      await admin.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`);
      console.log(`DB "${dbName}" 를 만들었어요.`);
    }
  } finally {
    await admin.end();
  }
  return connect(url);
}

// Deployed files have one outer BEGIN/COMMIT. The runner owns that boundary.
function transactionBody(sql, file) {
  const header = /^(?:[ \t]*(?:--[^\r\n]*)?[\r\n])*[ \t]*BEGIN[ \t]*;/i;
  const footer = /\bCOMMIT[ \t]*;\s*$/i;
  if (!header.test(sql) || !footer.test(sql)) throw new Error(`${file}: BEGIN/COMMIT 래퍼를 확인하세요.`);
  return sql.replace(header, "").replace(footer, "");
}

async function transaction(client, run) {
  await client.query("BEGIN");
  try {
    await run();
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  }
}

const alreadyThere = {
  "001_initial.sql": "SELECT to_regclass('public.users') IS NOT NULL AS ok",
  "002_auth.sql": "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password_hash') AS ok",
  "003_user_settings.sql": "SELECT to_regclass('public.user_settings') IS NOT NULL AS ok",
  "004_drawing_drafts.sql": "SELECT to_regclass('public.drawing_drafts') IS NOT NULL AS ok",
};

async function seedDemo(client) {
  const seeded = (await client.query("SELECT 1 FROM users WHERE nickname = 'user_A'")).rowCount;
  const { rows: [{ occupied }] } = await client.query(`SELECT
    EXISTS (SELECT 1 FROM chapters) OR EXISTS (SELECT 1 FROM users) AS occupied`);
  if (seeded) console.log("  예시 데이터는 이미 있어요.");
  else if (occupied) console.log("  예시 데이터는 사용자나 장면이 없는 빈 DB에서만 넣을 수 있어요.");
  else {
    await client.query(transactionBody(read("seeds", "dev_seed.sql"), "dev_seed.sql"));
    console.log("  예시 데이터(dev_seed.sql)를 넣었어요.");
  }
}

async function prepareDinosaurExpansion(client) {
  await client.query("LOCK TABLE chapters, drawings, creature_profiles IN SHARE ROW EXCLUSIVE MODE");
  const conflict = await client.query(`
    WITH expected AS (
      SELECT 20 + ord AS drawing_id, 18 + ord AS drawing_order, title, slug
      FROM unnest(
        ARRAY['티라노사우루스', '브라키오사우루스', '안킬로사우루스', '파라사우롤로푸스',
              '벨로시랩터', '스피노사우루스', '파키케팔로사우루스'],
        ARRAY['tyrannosaurus', 'brachiosaurus', 'ankylosaurus', 'parasaurolophus',
              'velociraptor', 'spinosaurus', 'pachycephalosaurus']
      ) WITH ORDINALITY AS catalog(title, slug, ord)
    )
    SELECT 1 FROM chapters WHERE (chapter_id = 2 OR chapter_order = 2)
      AND (chapter_id, chapter_order, title) IS DISTINCT FROM (2::bigint, 2, '생물 도감'::varchar)
    UNION ALL
    SELECT 1 FROM expected e JOIN drawings d USING (drawing_id)
      LEFT JOIN creature_profiles p USING (drawing_id)
      WHERE d.chapter_id <> 2 OR d.drawing_order <> e.drawing_order OR d.title <> e.title
         OR d.reference_image_key <> 'creatures/dinosaurs/' || e.slug || '-guide.webp'
         OR (p.drawing_id IS NOT NULL AND (p.slug <> e.slug OR p.category <> 'dinosaur'))
    LIMIT 1`);
  if (conflict.rowCount) throw new Error("공룡 도감 ID 또는 챕터가 기존 콘텐츠에 사용 중입니다. 기존 데이터를 보존했어요.");
  await client.query(`
    INSERT INTO chapters (chapter_id, title, chapter_order) OVERRIDING SYSTEM VALUE
    VALUES (2, '생물 도감', 2) ON CONFLICT DO NOTHING`);
  // 024 uses setval on this sequence. A transactional restart protects the old
  // sequence position if 024 rolls back and preserves previously allocated IDs.
  const { rows: [seq] } = await client.query("SELECT last_value, is_called FROM drawings_drawing_id_seq");
  const next = BigInt(seq.last_value) + BigInt(seq.is_called);
  await client.query(`ALTER TABLE drawings ALTER COLUMN drawing_id RESTART WITH ${next}`);
  return next;
}

async function runMigration(client, file, sql) {
  if (file === artworkMigration) {
    await client.query("LOCK TABLE drawings, user_ai_artworks IN SHARE ROW EXCLUSIVE MODE");
    await verifyArtworkUpgrade(client);
  }
  if (file === "030_story_catalog_and_drafts.sql") {
    // Stock drawings missing on a fresh database must exist before assigning stable codes.
    await client.query(transactionBody(read("seeds", "content.sql"), "content.sql"));
  }
  if (file === "010_artwork_files.sql") {
    const hasData = await client.query("SELECT 1 FROM pg_attribute WHERE attrelid = 'user_artworks'::regclass AND attname = 'image_data' AND NOT attisdropped");
    if (hasData.rowCount) {
      await client.query("LOCK TABLE play_records, user_artworks IN SHARE ROW EXCLUSIVE MODE");
      const { rows } = await client.query(`
        SELECT a.artwork_id, a.record_id, p.user_id, a.image_key, a.image_data
        FROM user_artworks a JOIN play_records p USING (record_id)
        WHERE a.image_data IS NOT NULL`);
      for (const row of rows) {
        const key = row.image_key?.trim() ? row.image_key : artworkKey(row.user_id, row.record_id);
        const previous = await readExistingMigrationArtwork(key);
        if (previous === null) await saveFile(key, row.image_data, { flag: "wx" });
        else if (!previous.equals(row.image_data)) throw new Error(`기존 작품 파일과 DB 바이트가 달라 보존을 위해 중단했어요 (artwork_id=${row.artwork_id}).`);
        await client.query("UPDATE user_artworks SET image_key = $1 WHERE artwork_id = $2", [key, row.artwork_id]);
      }
      if (rows.length) console.log(`  완성 그림 ${rows.length}개를 파일에서 확인했어요 (${UPLOAD_DIR})`);
    }
  }
  if (file === "012_playground.sql") {
    await client.query("LOCK TABLE drawings, play_records, drawing_drafts IN SHARE ROW EXCLUSIVE MODE");
    const legacy = await client.query(`
      SELECT 1 FROM drawing_drafts WHERE draft_key = 'story:creature-ferriswheel'
      UNION ALL
      SELECT 1 FROM play_records p JOIN drawings d USING (drawing_id)
      WHERE d.drawing_id = 16 AND d.title = '대관람차' LIMIT 1`);
    if (legacy.rowCount) throw new Error("012가 삭제할 기존 대관람차 기록/초안이 있어 중단했어요. 백업 및 전환 정책을 먼저 확인하세요.");
  }
  if (file === "024_dinosaur_catalog_expansion.sql") {
    if (withSeed) await seedDemo(client);
    const next = await prepareDinosaurExpansion(client);
    await client.query(sql);
    const { rows: [seq] } = await client.query("SELECT last_value FROM drawings_drawing_id_seq");
    const nextAfterExpansion = BigInt(seq.last_value) + 1n;
    await client.query(`ALTER TABLE drawings ALTER COLUMN drawing_id RESTART WITH ${next > nextAfterExpansion ? next : nextAfterExpansion}`);
    return;
  }
  await client.query(sql);
}

async function verifyArtworkUpgrade(client) {
  const { rows } = await client.query(`
    SELECT 'drawing_id out of range' AS issue, drawing_id AS id
      FROM drawings WHERE drawing_id <= 0 OR drawing_id >= 1000000000
    UNION ALL
    SELECT 'ai_artwork_id out of range', ai_artwork_id
      FROM user_ai_artworks WHERE ai_artwork_id NOT BETWEEN 1 AND 9007198254740991
    UNION ALL
    SELECT 'blank AI image_key', ai_artwork_id
      FROM user_ai_artworks WHERE image_key !~ '[^[:space:]]'
    ORDER BY issue, id LIMIT 20`);
  const { rows: [source] } = await client.query(`
    SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'user_ai_artworks'::regclass
      AND attname = 'source_image_id' AND NOT attisdropped) AS present`);
  if (source.present) {
    const { rows: [history] } = await client.query("SELECT to_regclass('public.schema_migrations') AS table_name");
    const applied = history.table_name && (await client.query(
      "SELECT 1 FROM schema_migrations WHERE filename = $1", [artworkMigration],
    )).rowCount;
    if (!applied) {
      const { rows: duplicates } = await client.query(`
        SELECT 'duplicate source for user' AS issue, MIN(ai_artwork_id) AS id
          FROM user_ai_artworks WHERE source_image_id IS NOT NULL
         GROUP BY user_id, source_image_id HAVING COUNT(*) > 1
         ORDER BY id LIMIT 20`);
      rows.push(...duplicates, { issue: "source_image_id exists without 027 history", id: null });
    }
  }
  if (rows.length) {
    const details = rows.map(({ issue, id }) => id === null ? issue : `${issue} (id=${id})`).join(", ");
    const error = new Error(`027 사전 검사 실패 (표본 최대 항목별 20건). DB와 업로드 폴더를 백업하고 식별자·원본 파일을 대조한 뒤 승인된 복구를 적용하세요. ${details}`);
    error.code = "23514";
    throw error;
  }
}

async function checkArtworkMigration(client) {
  await client.query("BEGIN READ ONLY");
  try {
    await client.query("SET LOCAL search_path = public");
    const { rows: [schema] } = await client.query("SELECT to_regclass('public.user_ai_artworks') AS ai");
    if (!schema.ai) {
      console.log("026 이전 스키마입니다. 027 사전 검사는 업그레이드 중 다시 실행됩니다.");
    } else {
      await verifyArtworkUpgrade(client);
      console.log("027 작품 호환성 사전 검사를 통과했어요.");
    }
  } finally {
    await client.query("ROLLBACK");
  }
}

async function recoverGradeHistory(client, file, sql) {
  if (file === "024_user_grade.sql") {
    const { rows: [grade] } = await client.query(`
      SELECT format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull, a.atthasdef,
             a.attidentity, a.attgenerated, c.contype, c.convalidated, c.connoinherit,
             COALESCE((to_jsonb(c)->>'conenforced')::boolean, true) AS enforced,
             pg_get_constraintdef(c.oid) AS definition
      FROM pg_attribute a LEFT JOIN pg_constraint c
        ON c.conrelid = a.attrelid AND c.conname = 'chk_users_grade'
      WHERE a.attrelid = 'users'::regclass AND a.attname = 'grade' AND NOT a.attisdropped`);
    if (!grade) return false;
    if (grade.type === "smallint" && !grade.attnotnull && !grade.atthasdef && !grade.attidentity && !grade.attgenerated
        && grade.contype === "c" && grade.convalidated && grade.enforced && !grade.connoinherit
        && grade.definition === "CHECK (((grade >= 1) AND (grade <= 9)))") return true;
    throw new Error("이력에 없는 users.grade 정의가 배포 파일과 다릅니다. 수동 대조가 필요합니다.");
  }
  if (file === "025_grade_leaderboard_view.sql") {
    const definition = `SELECT c.relkind, c.reloptions, pg_get_viewdef(c.oid) AS definition,
      (SELECT jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
       FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns
      FROM pg_class c WHERE c.oid = to_regclass($1)`;
    const { rows: [view] } = await client.query(definition, ["public.v_grade_leaderboard"]);
    if (!view) return false;
    if (view.relkind !== "v" || view.reloptions) throw new Error("이력에 없는 v_grade_leaderboard의 객체 종류 또는 옵션이 다릅니다.");
    await client.query(sql.replace("CREATE VIEW v_grade_leaderboard", "CREATE TEMP VIEW migration_expected_grade"));
    const { rows: [expected] } = await client.query(definition, ["pg_temp.migration_expected_grade"]);
    if (view.definition === expected.definition && JSON.stringify(view.columns) === JSON.stringify(expected.columns)) return true;
    throw new Error("이력에 없는 v_grade_leaderboard 정의가 배포 파일과 다릅니다. 수동 대조가 필요합니다.");
  }
  return false;
}

async function migrate(client) {
  // Session lock covers discovery, per-file commits and seeds. Closing the connection releases it.
  await client.query("SET search_path = public; SET lock_timeout = '5s'");
  await client.query("SELECT pg_advisory_lock(1146049103, 0)");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const applied = new Set((await client.query("SELECT filename FROM schema_migrations")).rows.map((row) => row.filename));
  const files = readdirSync(join(dbDir, "migrations")).filter((file) => file.endsWith(".sql"));
  if (activateStoryRecords) files.push(storyActivation);
  files.sort();
  let ran = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    let recovered = false;
    try {
      const sql = transactionBody(read(file === storyActivation ? "release-migrations" : "migrations", file), file);
      await transaction(client, async () => {
        recovered = await recoverGradeHistory(client, file, sql);
        if (!recovered && applied.size === 0 && alreadyThere[file]) {
          recovered = (await client.query(alreadyThere[file])).rows[0].ok;
        }
        if (!recovered) await runMigration(client, file, sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
      });
    } catch (err) {
      throw new Error(`${file}: ${err.message}`, { cause: err });
    }
    console.log(`  ${recovered ? "이력 복구" : "실행함   "} ${file}`);
    ran++;
  }
  if (!ran) console.log("  새로 실행할 마이그레이션이 없어요.");

  await transaction(client, async () => {
    // Restore the old ordering for databases that already passed 024 before this runner.
    if (withSeed && applied.has("024_dinosaur_catalog_expansion.sql")) await seedDemo(client);
    await client.query(transactionBody(read("seeds", "content.sql"), "content.sql"));
  });
  console.log("  장면 목록(content.sql) 확인 완료");
  const { rows } = await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' ORDER BY table_name`);
  console.log(`완료: 관계 ${rows.length}개 (${rows.map((row) => row.table_name).join(", ")})`);
}

try {
  const client = await (checkOnly ? connect : connectOrCreate)(databaseUrl());
  try {
    if (checkOnly) await checkArtworkMigration(client);
    else await migrate(client);
  } finally {
    await client.end();
  }
} catch (err) {
  const code = err.cause?.code ?? err.code;
  const known = {
    "28P01": "PostgreSQL 비밀번호가 맞지 않아요. .env 의 DATABASE_URL 을 확인하세요.",
    ECONNREFUSED: "PostgreSQL 에 연결할 수 없어요. PostgreSQL 이 설치·실행 중인지 확인하세요.",
  };
  console.error(`오류: ${known[code] ?? err.message}${code ? ` [${code}]` : ""}`);
  process.exitCode = 1;
}
