import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import pg from "pg";
import { AI_ARTWORK_BASE, ROOM } from "../../shared/myroom.js";
import { storyCatalog } from "../../scripts/story-catalog.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const run = promisify(execFile);
const read = (path) => readFile(join(root, path), "utf8");
const legacyMigration = "023_brush_price_100.sql";
const gradeMigrations = ["024_user_grade.sql", "025_grade_leaderboard_view.sql"];
const pendingFrom023 = ["024_dinosaur_catalog_expansion.sql", gradeMigrations[0],
  "025_dinosaur_catalog_details.sql", gradeMigrations[1], "026_ai_artworks.sql", "027_artwork_integrity.sql",
  "028_dinosaur_tip_consistency.sql", "029_common_drawing_queries.sql", "030_story_catalog_and_drafts.sql",
  "031_gallery_and_relational_myroom.sql", "032_cell_transactions.sql", "034_fill_completion.sql",
  "035_drawing_preview_choice.sql"];
const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const imageBytes = Buffer.from(image.split(",")[1], "base64");

function localAdminUrl() {
  const configured = process.env.DOROLAND_TEST_ADMIN_URL;
  assert.ok(configured, "Set DOROLAND_TEST_ADMIN_URL to a disposable local PostgreSQL instance");
  const url = new URL(configured);
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol));
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  assert.equal(url.pathname, "/postgres", "Connect to the test cluster's maintenance database");
  // pg connection-string options can override the host or database in the URL.
  assert.equal(url.search, "", "Use an explicit loopback URL without query options");
  return url;
}

async function applyBaseline(db, through = 23) {
  const files = (await readdir(join(root, "database/migrations")))
    .filter((name) => /^\d{3}_.*\.sql$/.test(name) && Number(name.slice(0, 3)) <= through)
    .sort();
  await db.query(
    "CREATE TABLE schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  for (const name of files) {
    // The baseline database starts empty, so the runner's legacy file-copy hooks have no fixtures to move.
    await db.query(await read("database/migrations/" + name));
    await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [name]);
  }
  if (through === 23) {
    await db.query(await read("database/seeds/content.sql"));
    // The deployed 023 catalog had three dinosaurs, before the 024 expansion.
    await db.query("DELETE FROM drawings WHERE drawing_id BETWEEN 21 AND 27");
  }
}

async function unusedPort() {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await promisify(listener.close.bind(listener))();
  return String(port);
}

async function waitForApi(base, api, port) {
  let output = "";
  api.stdout.setEncoding("utf8");
  api.stdout.on("data", (chunk) => { output += chunk; });
  for (let attempt = 0; attempt < 300; attempt++) {
    assert.equal(api.exitCode, null, "The API exited during startup");
    // Identify the child listener before sending requests to the released port.
    if (output.includes("[api] http://localhost:" + port + " ")) {
      const response = await fetch(base + "/api/health", { signal: AbortSignal.timeout(1000) });
      assert.ok(response.ok, "The child API did not connect to the test database");
      return;
    }
    await delay(50);
  }
  assert.fail("The test API did not become ready: " + output);
}

test("023 to latest migration, query and HTTP contracts", { timeout: 90_000 }, async (t) => {
  const adminUrl = localAdminUrl();
  const dbName = "doro_grade_test_" + randomUUID().replaceAll("-", "");
  const testUrl = new URL(adminUrl);
  testUrl.pathname = "/" + dbName;

  const uploadDirectory = await mkdtemp(join(tmpdir(), "doro-grade-test-"));
  const admin = new pg.Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 5000 });
  let db, api, apiExit;
  let created = false;
  t.after(async () => {
    try {
      if (api && api.exitCode === null && api.signalCode === null) api.kill();
      if (apiExit) await apiExit;
      await db?.end();
      if (created) await admin.query("DROP DATABASE " + dbName);
    } finally {
      await admin.end();
      await rm(uploadDirectory, { recursive: true, force: true });
    }
  });
  await admin.connect();
  await admin.query("CREATE DATABASE " + dbName);
  created = true;
  db = new pg.Client({ connectionString: testUrl.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  await applyBaseline(db);

  const port = await unusedPort();
  const base = "http://127.0.0.1:" + port;
  const env = {
    ...process.env,
    DATABASE_URL: testUrl.href,
    UPLOAD_DIR: uploadDirectory,
    SESSION_SECRET: randomUUID() + randomUUID(),
    API_PORT: port,
    OPENAI_API_KEY: "fixture-not-a-provider-key",
    DOROLAND_TEST_AI_PNG: imageBytes.toString("base64"),
  };
  api = spawn(process.execPath, ["--import", "./database/tests/mock-ai.mjs", "server/index.js"],
    { cwd: root, env, stdio: ["ignore", "pipe", "inherit"] });
  apiExit = once(api, "exit");
  await waitForApi(base, api, port);

  let cookie;
  async function request(path, { body, status = 200, method = body === undefined ? "GET" : "POST", session = cookie } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(session ? { Cookie: session } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, status, path);
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return response.json();
  }

  const credentials = { loginId: "grade_legacy", password: randomUUID() };
  const account = await request("/api/auth/register", { body: credentials, status: 201 });
  const userId = account.user.id;
  const { drawings } = await request("/api/drawings");
  const [below, exact, above, noImage, olderImage, unplayed] = drawings.filter((drawing) => drawing.category !== null);
  const story = drawings.find((drawing) => drawing.category === null);
  assert.ok(unplayed && story, "The baseline content must contain six creature drawings and a story drawing");
  const legacyDraftKeys = ["character", "story:forest-music", "story:creature-lion", "story:ch1-1-scene-01", "story:retired-scene"];
  for (const key of legacyDraftKeys) {
    await request("/api/drafts/" + key, { method: "PUT", body: { strokes: [{ points: [[2, 4], [4, 8]] }], name: "legacy draft" } });
  }
  const legacyDrafts = await request("/api/drafts");
  const draftDetails = await Promise.all(legacyDraftKeys.map((key) => request("/api/drafts/" + key)));

  const records = new Map();
  for (const [drawing, similarityScore, artwork] of [
    [below, 79.99, image],
    [exact, 80, image],
    [above, 80.01, image],
    [noImage, 96, null],
    [olderImage, 81, image],
    [olderImage, 82, image],
    [olderImage, 95, null],
    [story, 91, image],
  ]) {
    const record = await request("/api/play-records", {
      body: { drawingId: drawing.id, similarityScore, durationMs: 1000, image: artwork },
      status: 201,
    });
    if (artwork) records.set(drawing.id, record);
  }

  const applied = async () =>
    (await db.query("SELECT filename, applied_at::text FROM schema_migrations ORDER BY filename")).rows;
  const beforeMigrations = await applied();
  assert.equal(beforeMigrations.at(-1).filename, legacyMigration);
  const boardPath = "/api/leaderboard?drawingId=" + exact.id;
  const beforeBoard = await request(boardPath);
  assert.equal(beforeBoard.me.recordId, records.get(exact.id).recordId);
  assert.ok(beforeBoard.me.imageKey);

  await t.test("023 upgrade applies each filename, preserves accounts, results and artwork bytes", async () => {
    const output = await run(process.execPath, ["scripts/db-migrate.js"], { cwd: root, env, timeout: 15_000 });
    assert.deepEqual(output.stdout.match(/\b\d{3}_[a-z_]+\.sql/g), pendingFrom023);
    const afterMigrations = await applied();
    assert.deepEqual(afterMigrations.slice(0, -pendingFrom023.length), beforeMigrations);
    assert.deepEqual(afterMigrations.slice(-pendingFrom023.length).map(({ filename }) => filename), pendingFrom023);
    assert.equal((await db.query("SELECT grade FROM users WHERE user_id = $1", [userId])).rows[0].grade, null);
    assert.equal((await db.query("SELECT 1 FROM v_grade_leaderboard WHERE user_id = $1", [userId])).rowCount, 0);
    cookie = undefined;
    assert.deepEqual(await request("/api/auth/login", { body: credentials }), account);
    assert.deepEqual(await request(boardPath), beforeBoard);
    assert.deepEqual(await request("/api/drafts"), legacyDrafts);
    for (const [index, key] of legacyDraftKeys.entries()) {
      assert.deepEqual(await request("/api/drafts/" + key), draftDetails[index]);
    }
    for (const record of records.values()) {
      assert.deepEqual(await readFile(join(uploadDirectory, record.imageKey)), imageBytes);
    }
  });

  await t.test("story catalog matches frontend inputs without exposing unlinked IDs and all draft kinds round trip", async () => {
    const catalog = await storyCatalog();
    const expected = catalog.flatMap((chapter) => chapter.drawings.map((drawing, index) => ({
      ...drawing, chapter_code: chapter.chapter_code, drawing_order: index + 1,
    })));
    assert.equal(expected.length, 66);
    const { rows } = await db.query(`
      SELECT d.drawing_code, d.title, d.reference_image_key, c.chapter_code, d.drawing_order
      FROM drawings d JOIN chapters c USING (chapter_id)
      JOIN drawing_targets t USING (drawing_id)
      WHERE d.catalog_only AND t.target_code = 'story:' || d.drawing_code
      ORDER BY c.chapter_order, d.drawing_order`);
    assert.deepEqual(rows, expected);
    const visible = (await request("/api/drawings")).drawings;
    assert.equal(visible.length, 26);
    assert.deepEqual(visible.filter((drawing) => drawing.category === null).map((drawing) => drawing.id), [1]);
    const unavailable = await request("/api/play-records", { status: 400,
      body: { drawingId: 10001, similarityScore: 95, durationMs: 1000 } });
    assert.deepEqual(unavailable, { error: "존재하지 않는 그림이거나 사용자예요." });
    const key = "story:unlisted-but-valid";
    await request("/api/drafts/" + key, { method: "PUT", body: { strokes: [], name: "new draft" } });
    assert.equal((await request("/api/drafts/" + key)).draft.name, "new draft");
    assert.deepEqual((await db.query(
      "SELECT target_type, drawing_id FROM drawing_targets WHERE target_code = $1", [key],
    )).rows, [{ target_type: "unmapped", drawing_id: null }]);
    await request("/api/drafts/" + key, { method: "DELETE" });
    assert.deepEqual(await request("/api/drafts/" + key), { draft: null });
  });

  await t.test("the committed parameterized SQL filters drawing and grade and bounds NULL and large limits", async () => {
    const sql = await read("database/queries/grade_leaderboard.sql");
    const lookup = async (drawingId, grade, limit) => (await db.query(sql, [drawingId, grade, limit])).rows;
    assert.deepEqual(await lookup(exact.id, 3, 10), []);
    await db.query("UPDATE users SET grade = 3 WHERE user_id = $1", [userId]);
    const [legacy] = await lookup(exact.id, 3, null);
    assert.equal(legacy.record_id, String(beforeBoard.me.recordId));
    assert.equal(legacy.image_key, beforeBoard.me.imageKey);
    assert.deepEqual(await request(boardPath), beforeBoard);
    assert.deepEqual(await request(boardPath + "&grade=0"), beforeBoard);
    const graded = await request(boardPath + "&grade=3");
    assert.deepEqual(graded, beforeBoard);
    assert.deepEqual(await request(boardPath + "&grade=9"), { top: [], me: null });
    await request(boardPath + "&grade=10", { status: 400 });

    await db.query(
      `WITH players AS (
         INSERT INTO users (nickname, grade)
         SELECT 'grade_player_' || n, 3 FROM generate_series(1, 55) AS n
         RETURNING user_id, nickname
       )
       INSERT INTO play_records (user_id, drawing_id, similarity_score, duration_ms)
       SELECT user_id, $1, 100 - substring(nickname FROM '[0-9]+$')::integer / 10.0, 2000 FROM players`,
      [exact.id],
    );
    const top = await lookup(exact.id, 3, 500);
    assert.deepEqual(top.map(({ nickname, grade_ranking }) => [nickname, Number(grade_ranking)]),
      Array.from({ length: 50 }, (_, i) => ["grade_player_" + (i + 1), i + 1]));
    assert.deepEqual(await lookup(exact.id, 3, null), top.slice(0, 10));
    assert.deepEqual(await lookup(exact.id, 3, 2), top.slice(0, 2));
    const outsideTop = await request(boardPath + "&grade=3&limit=2");
    assert.equal(outsideTop.top.length, 2);
    assert.equal(outsideTop.me.recordId, beforeBoard.me.recordId);
    assert.equal(outsideTop.me.ranking, 56);
    assert.deepEqual(await lookup(exact.id, 3, 0), []);
    assert.deepEqual(await lookup(exact.id, null, 10), []);
    assert.deepEqual(await lookup(null, 3, 10), []);
    assert.deepEqual(await lookup(exact.id, 0, 10), []);
    assert.deepEqual(await lookup(exact.id, 4, 10), []);
    await assert.rejects(lookup(exact.id, 3, -1), { code: "2201W" });
    const otherDrawing = await lookup(above.id, 3, 10);
    assert.equal(otherDrawing.length, 1);
    assert.equal(otherDrawing[0].record_id, String(records.get(above.id).recordId));
  });

  await t.test("three collection SQL queries agree with the APIs around 80 and with optional saved images", async () => {
    const queries = (await read("database/queries/collection.sql")).trim().split(/;\r?\n/);
    assert.equal(queries.length, 3);
    const all = (await db.query(queries[0], [userId])).rows;
    const chapters = (await db.query(queries[1], [userId])).rows;
    const creatures = (await db.query(queries[2], [userId])).rows;
    for (const [drawing, collected, score] of [
      [below, false, 79.99], [exact, true, 80], [above, true, 80.01],
      [noImage, false, null], [olderImage, true, 82], [unplayed, false, null],
      [story, true, 91],
    ]) {
      const lists = drawing === story ? [all] : [all, creatures];
      for (const list of lists) {
        const row = list.find(({ drawing_id }) => Number(drawing_id) === drawing.id);
        assert.ok(row, "Missing drawing " + drawing.id);
        const artwork = records.get(drawing.id);
        assert.equal(row.is_collected, collected);
        assert.equal(row.best_score === null ? null : Number(row.best_score), score);
        assert.equal(row.representative_record_id, artwork ? String(artwork.recordId) : null);
        assert.equal(row.representative_image_key, artwork?.imageKey ?? null);
      }
    }

    assert.deepEqual(creatures.map((row) => ({
      drawingId: Number(row.drawing_id),
      name: row.title,
      slug: row.slug,
      category: row.category,
      summary: row.summary,
      facts: row.facts,
      tips: row.tips,
      sources: row.sources,
      collected: row.is_collected,
      recordId: row.representative_record_id === null ? null : Number(row.representative_record_id),
      imageKey: row.representative_image_key,
      bestScore: row.best_score === null ? null : Number(row.best_score),
      bestDurationMs: row.best_duration_ms,
    })), (await request("/api/collection")).creatures);
    const summary = await request("/api/summary");
    assert.equal(summary.completeScore, 80);
    assert.equal(summary.creatureCollected, 3);
    assert.equal(summary.storyCompleted, 1);
    assert.equal(summary.completedArtworks, 4);
    for (const chapter of chapters) {
      const sameChapter = all.filter((row) => row.chapter_id === chapter.chapter_id);
      assert.equal(Number(chapter.total_drawings), sameChapter.length);
      assert.equal(Number(chapter.collected_drawings), sameChapter.filter((row) => row.is_collected).length);
    }
    assert.equal(chapters.reduce((total, row) => total + Number(row.collected_drawings), 0), summary.completedArtworks);
  });

  await t.test("AI creation is retryable, owner-scoped and serialized with exhibition deletion", async () => {
    const dir = join(uploadDirectory, "ai-temp", String(userId));
    await mkdir(dir, { recursive: true });
    const imageId = randomUUID();
    await writeFile(join(dir, imageId + ".png"), imageBytes);
    await writeFile(join(dir, imageId + ".json"), JSON.stringify({ title: "AI fixture" }));
    const path = "/api/ai/image/" + imageId + "/myroom";
    const create = () => request(path, { method: "POST", status: 201 });
    const [first, retry] = await Promise.all([create(), create()]);
    assert.deepEqual(first, retry);
    assert.deepEqual(await create(), first);
    const { drawingId, imageKey } = first.artwork;
    assert.ok(drawingId > AI_ARTWORK_BASE);
    assert.deepEqual(await readFile(join(uploadDirectory, imageKey)), imageBytes);
    assert.equal((await db.query("SELECT 1 FROM user_ai_artworks WHERE source_image_id = $1", [imageId])).rowCount, 1);
    const url = "/api/ai/artworks/" + drawingId;
    const originalCookie = cookie;
    await request("/api/auth/register", { body: { loginId: "grade_ai_other", password: randomUUID() }, status: 201 });
    await request(path, { method: "POST", status: 400 });
    await request(url, { method: "PATCH", body: { title: "other" }, status: 404 });
    await request(url, { method: "DELETE", status: 404 });
    cookie = originalCookie;
    assert.deepEqual(await request(url, { method: "PATCH", body: { title: "새 이름" } }), { title: "새 이름" });
    assert.equal((await request("/api/ai/artworks")).artworks[0].title, "새 이름");

    const frame = { id: "ai-frame", type: "frame", wall: "back",
      position: { x: 0, y: 2.5, z: ROOM.halfDepth - 0.12 }, rotation: 0, scale: 1, artworkDrawingId: drawingId };
    const save = (objects, expectedRevision, status = 200) => request("/api/myroom", {
      method: "PUT", body: { schemaVersion: 1, expectedRevision, layout: { objects } }, status,
    });
    await save([frame], 0);
    await request(url, { method: "DELETE", status: 409 });
    await save([], 1);
    const race = await Promise.all([
      fetch(base + "/api/myroom", { method: "PUT", headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ schemaVersion: 1, expectedRevision: 2, layout: { objects: [frame] } }) }),
      fetch(base + url, { method: "DELETE", headers: { Cookie: cookie } }),
    ]);
    const statuses = race.map(({ status }) => status);
    assert.ok([[200, 409], [400, 200]].some((allowed) => String(allowed) === String(statuses)), statuses.join(","));
    if (statuses[0] === 200) {
      await save([], 3);
      await request(url, { method: "DELETE" });
    }
    await assert.rejects(readFile(join(uploadDirectory, imageKey)), { code: "ENOENT" });
    assert.deepEqual(await request("/api/ai/artworks"), { artworks: [] });
  });

  await t.test("AI database failure and file collision preserve retry input and existing bytes", async () => {
    const imageId = randomUUID();
    const path = "/api/ai/image/" + imageId + "/myroom";
    const temp = join(uploadDirectory, "ai-temp", String(userId), imageId + ".png");
    await writeFile(temp, imageBytes);
    await db.query(`CREATE FUNCTION fail_ai_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE check_violation USING MESSAGE = 'fixture commit rejection'; END $$;
      CREATE CONSTRAINT TRIGGER fail_ai_audit AFTER INSERT ON user_ai_artworks
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_ai_audit()`);
    await request(path, { method: "POST", status: 500 });
    await db.query("DROP TRIGGER fail_ai_audit ON user_ai_artworks; DROP FUNCTION fail_ai_audit()");
    assert.deepEqual(await readFile(temp), imageBytes);
    assert.deepEqual(await readdir(join(uploadDirectory, "ai-artworks", String(userId))), []);

    const { rows: [seq] } = await db.query("SELECT last_value + 1 AS next FROM user_ai_artworks_ai_artwork_id_seq");
    const collision = join(uploadDirectory, "ai-artworks", String(userId), seq.next + ".png");
    await writeFile(collision, "existing bytes");
    await request(path, { method: "POST", status: 500 });
    assert.equal(await readFile(collision, "utf8"), "existing bytes");
    assert.deepEqual(await readFile(temp), imageBytes);
    const { artwork } = await request(path, { method: "POST", status: 201 });
    assert.deepEqual(await readFile(join(uploadDirectory, artwork.imageKey)), imageBytes);
    const { rows: [legacy] } = await db.query(
      "INSERT INTO user_ai_artworks(user_id, title, image_key) VALUES ($1, 'legacy share', $2) RETURNING ai_artwork_id",
      [userId, artwork.imageKey],
    );
    await request("/api/ai/artworks/" + artwork.drawingId, { method: "DELETE" });
    assert.deepEqual(await readFile(join(uploadDirectory, artwork.imageKey)), imageBytes);
    await request("/api/ai/artworks/" + (AI_ARTWORK_BASE + Number(legacy.ai_artwork_id)), { method: "DELETE" });
    assert.deepEqual(await readFile(join(uploadDirectory, artwork.imageKey)), imageBytes);
  });

  await t.test("AI deletion and normal replacement preserve path aliases in the other artwork table", async () => {
    const imageId = randomUUID();
    await writeFile(join(uploadDirectory, "ai-temp", String(userId), imageId + ".png"), imageBytes);
    const { artwork } = await request("/api/ai/image/" + imageId + "/myroom", { method: "POST", status: 201 });
    const regular = await request("/api/play-records", { status: 201,
      body: { drawingId: unplayed.id, similarityScore: 88, durationMs: 3000, image } });
    const alias = (key) => key.replace("/", "/./");
    await db.query("UPDATE user_artworks SET image_key = $2 WHERE record_id = $1", [regular.recordId, alias(artwork.imageKey)]);
    await request("/api/ai/artworks/" + artwork.drawingId, { method: "DELETE" });
    assert.deepEqual(await readFile(join(uploadDirectory, artwork.imageKey)), imageBytes);
    assert.ok((await request("/api/myroom/artworks")).artworks.some((item) => item.imageKey === alias(artwork.imageKey)));

    await db.query("UPDATE user_artworks SET image_key = $2 WHERE record_id = $1", [regular.recordId, regular.imageKey]);
    const { rows: [legacy] } = await db.query(
      "INSERT INTO user_ai_artworks(user_id, title, image_key) VALUES ($1, 'legacy normal share', $2) RETURNING ai_artwork_id",
      [userId, alias(regular.imageKey)],
    );
    await request("/api/play-records", { status: 201,
      body: { drawingId: unplayed.id, similarityScore: 99, durationMs: 2500, image } });
    assert.deepEqual(await readFile(join(uploadDirectory, regular.imageKey)), imageBytes);
    assert.ok((await request("/api/myroom/artworks")).artworks.some((item) =>
      item.drawingId === AI_ARTWORK_BASE + Number(legacy.ai_artwork_id)));
  });

  await t.test("normal replacement cannot unlink a file used through a percent-encoded public image URL", async () => {
    const saved = await request("/api/play-records", { status: 201,
      body: { drawingId: below.id, similarityScore: 92, durationMs: 4000, image } });
    const encoded = saved.imageKey.replace(/([0-9])\.png$/, (_, digit) =>
      "%" + digit.charCodeAt(0).toString(16) + ".png");
    await db.query("INSERT INTO user_ai_artworks(user_id,title,image_key) VALUES ($1,'legacy URL',$2)", [userId, encoded]);
    const readPublic = async () => {
      const response = await fetch(base + "/uploads/" + encoded);
      assert.equal(response.status, 200);
      return Buffer.from(await response.arrayBuffer());
    };
    assert.deepEqual(await readPublic(), imageBytes);
    await request("/api/play-records", { status: 201,
      body: { drawingId: below.id, similarityScore: 97, durationMs: 2500, image } });
    assert.deepEqual(await readPublic(), imageBytes);
  });

  await t.test("brush charge and AI debit, success or retryable refund stay consistent with the wallet", async () => {
    const first = await request("/api/brushes");
    const brush = first.brushes.find((item) => !item.owned);
    const purchase = () => fetch(base + "/api/brushes/" + brush.slug + "/purchase", { method: "POST", headers: { Cookie: cookie } });
    assert.deepEqual((await Promise.all([purchase(), purchase()])).map((r) => r.status).sort(), [201, 400]);
    const purchased = await request("/api/brushes");
    assert.equal(purchased.cells, first.cells - brush.price);
    assert.deepEqual((await db.query(
      "SELECT purchased_price FROM user_brushes WHERE user_id = $1 AND brush_id = $2", [userId, brush.id],
    )).rows, [{ purchased_price: brush.price }]);
    const wallet = await request("/api/ai/image");
    const success = await request("/api/ai/image", { body: { prompt: "fixture generation success" } });
    assert.equal(success.cost, wallet.cost);
    assert.equal(success.cells, wallet.cells - wallet.cost);
    assert.equal(success.image, image);
    assert.match(success.imageId, /^[0-9a-f-]{36}$/);
    await db.query(`
      CREATE SEQUENCE refund_retry_fixture;
      CREATE FUNCTION fail_refund_once_fixture() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        IF NEW.transaction_type = 'ai_refund' AND nextval('refund_retry_fixture') = 1 THEN
          RAISE serialization_failure USING MESSAGE = 'fixture retryable refund failure';
        END IF;
        RETURN NEW;
      END $fn$;
      CREATE TRIGGER fail_refund_once_fixture BEFORE INSERT ON cell_transactions
      FOR EACH ROW EXECUTE FUNCTION fail_refund_once_fixture()`);
    const failure = await request("/api/ai/image", { status: 502, body: { prompt: "fixture generation failure" } });
    assert.equal(failure.cells, success.cells);
    assert.match(failure.error, /셀은 돌려드렸어요/);
    await db.query("DROP TRIGGER fail_refund_once_fixture ON cell_transactions");
    const { rows: jobs } = await db.query(`
      SELECT j.request_key, j.status, debit.delta, refund.delta AS refunded
      FROM ai_cell_jobs j JOIN cell_transactions debit ON debit.transaction_id = j.debit_transaction_id
      LEFT JOIN cell_transactions refund ON refund.transaction_id = j.refund_transaction_id
      WHERE debit.user_id = $1 ORDER BY debit.transaction_id`, [userId]);
    assert.deepEqual(jobs.map(({ status, delta, refunded }) => [status, delta, refunded]), [
      ["succeeded", -wallet.cost, null], ["refunded", -wallet.cost, wallet.cost],
    ]);
    const replay = () => db.query("SELECT finish_ai_cell_job($1, false) AS cells", [jobs[1].request_key]);
    assert.equal((await replay()).rows[0].cells, success.cells);
    await assert.rejects(db.query("SELECT * FROM begin_ai_cell_job($1, $2, 'image', $3)", [
      jobs[1].request_key, userId, wallet.cost,
    ]), { code: "23505" });
    const { rows: [balance] } = await db.query(`
      SELECT u.cells, sum(tx.delta)::integer AS ledger, count(*) FILTER (WHERE tx.transaction_type = 'ai_refund')::integer AS refunds
      FROM users u JOIN cell_transactions tx USING (user_id) WHERE u.user_id = $1 GROUP BY u.user_id`, [userId]);
    assert.deepEqual(balance, { cells: success.cells, ledger: success.cells, refunds: 1 });

    await db.query(`
      CREATE FUNCTION fail_refund_fixture() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        IF NEW.transaction_type = 'ai_refund' THEN RAISE check_violation USING MESSAGE = 'fixture unavailable refund'; END IF;
        RETURN NEW;
      END $fn$;
      CREATE TRIGGER fail_refund_fixture BEFORE INSERT ON cell_transactions
      FOR EACH ROW EXECUTE FUNCTION fail_refund_fixture()`);
    const refundUnavailable = await request("/api/ai/image", { status: 500, body: { prompt: "fixture generation failure" } });
    assert.deepEqual(refundUnavailable, { error: "서버 오류가 발생했어요." });
    const { rows: [pending] } = await db.query(`
      SELECT j.request_key, debit.user_id, j.refund_transaction_id
      FROM ai_cell_jobs j JOIN cell_transactions debit ON debit.transaction_id = j.debit_transaction_id
      WHERE j.status = 'pending'`);
    assert.equal(Number(pending.user_id), userId);
    assert.equal(pending.refund_transaction_id, null);
    assert.equal((await request("/api/ai/image")).cells, success.cells - wallet.cost);
    await db.query("DROP TRIGGER fail_refund_fixture ON cell_transactions");
    assert.equal((await db.query("SELECT finish_ai_cell_job($1, false) AS cells", [pending.request_key])).rows[0].cells, success.cells);
  });

  await t.test("consuming or expiring a temporary PNG cannot remove bytes used by a durable artwork", async () => {
    const saved = await request("/api/play-records", { status: 201,
      body: { drawingId: unplayed.id, similarityScore: 100, durationMs: 2300, image } });
    const imageId = randomUUID();
    const key = `ai-temp/${userId}/${imageId}.png`;
    const file = join(uploadDirectory, key);
    await writeFile(file, imageBytes);
    await db.query("UPDATE user_artworks SET image_key = $1 WHERE record_id = $2", [key, saved.recordId]);
    const endpoint = "/api/ai/image/" + imageId + "/myroom";
    const copied = await request(endpoint, { method: "POST", status: 201 });
    assert.deepEqual(await readFile(file), imageBytes);
    const expired = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await utimes(file, expired, expired);
    await request("/api/ai/image", { body: { prompt: "fixture generation success" } });
    assert.deepEqual(await readFile(file), imageBytes);
    assert.deepEqual(await request(endpoint, { method: "POST", status: 201 }), copied);
  });

  await t.test("simultaneous play records leave exactly one best saved artwork", async () => {
    const saveScore = (similarityScore) => request("/api/play-records", { status: 201,
      body: { drawingId: noImage.id, similarityScore, durationMs: 1900, image } });
    const [lower, higher] = await Promise.all([saveScore(97), saveScore(98)]);
    assert.notEqual(lower.recordId, higher.recordId);
    const { rows } = await db.query(`
      SELECT p.record_id, a.image_key FROM play_records p JOIN user_artworks a USING (record_id)
      WHERE p.user_id = $1 AND p.drawing_id = $2`, [userId, noImage.id]);
    assert.deepEqual(rows, [{ record_id: String(higher.recordId), image_key: higher.imageKey }]);
    assert.deepEqual(await readFile(join(uploadDirectory, higher.imageKey)), imageBytes);
  });

  await t.test("deleting an unshared AI image still unlinks it in a catalog larger than 1000 references", async () => {
    await db.query(`
      INSERT INTO user_ai_artworks(user_id,title,image_key)
      SELECT $1,'disposable fixture','legacy/missing-' || value || '.png' FROM generate_series(1,1001) value`, [userId]);
    const source = randomUUID();
    await writeFile(join(uploadDirectory, "ai-temp", String(userId), source + ".png"), imageBytes);
    const { artwork } = await request("/api/ai/image/" + source + "/myroom", { method: "POST", status: 201 });
    const fileUrl = base + "/uploads/" + artwork.imageKey;
    assert.equal((await fetch(fileUrl)).status, 200);
    await request("/api/ai/artworks/" + artwork.drawingId, { method: "DELETE" });
    assert.equal((await fetch(fileUrl)).status, 404);
  });
});

async function migrationFixture(t) {
  const adminUrl = localAdminUrl();
  const name = "doro_audit_" + randomUUID().replaceAll("-", "");
  const url = new URL(adminUrl);
  url.pathname = "/" + name;
  const uploadDirectory = await mkdtemp(join(tmpdir(), "doro-migration-test-"));
  const admin = new pg.Client({ connectionString: adminUrl.href });
  const db = new pg.Client({ connectionString: url.href });
  await admin.connect();
  t.after(async () => {
    try {
      await db.end();
      await admin.query("DROP DATABASE IF EXISTS " + name);
    } finally {
      await admin.end();
      await rm(uploadDirectory, { recursive: true, force: true });
    }
  });
  const migrate = (...args) => run(process.execPath, ["scripts/db-migrate.js", ...args], {
    cwd: root, env: { ...process.env, DATABASE_URL: url.href, UPLOAD_DIR: uploadDirectory }, timeout: 20_000,
  });
  const create = async () => {
    await admin.query("CREATE DATABASE " + name);
    await db.connect();
  };
  return { db, migrate, create, uploadDirectory };
}

test("concurrent fresh runners converge and rerun preserves history", { timeout: 65_000 }, async (t) => {
  const { db, migrate } = await migrationFixture(t);
  const results = await Promise.all([migrate(), migrate()]);
  assert.equal(results.filter(({ stdout }) => stdout.includes("실행함")).length, 1);
  assert.equal(results.filter(({ stdout }) => stdout.includes("새로 실행할 마이그레이션이 없어요")).length, 1);
  await db.connect();
  const history = async () => (await db.query("SELECT * FROM schema_migrations ORDER BY filename")).rows;
  const before = await history();
  const files = (await readdir(join(root, "database/migrations"))).filter((name) => name.endsWith(".sql")).sort();
  assert.deepEqual(before.map((row) => row.filename), files);
  assert.equal((await db.query("SELECT 1 FROM creature_profiles WHERE category = 'dinosaur'")).rowCount, 10);
  const { rows: [allocated] } = await db.query("SELECT nextval('drawings_drawing_id_seq') AS id");
  await migrate();
  assert.deepEqual(await history(), before);
  const { rows: [next] } = await db.query("SELECT nextval('drawings_drawing_id_seq') AS id");
  assert.ok(BigInt(next.id) > BigInt(allocated.id));
});

test("025 grade deployment upgrades with files intact and an atomic rollback on failed history writes", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create, uploadDirectory } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  for (const filename of gradeMigrations) {
    await db.query(await read("database/migrations/" + filename));
    await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
  }
  await db.query(`
    INSERT INTO users(nickname, grade) VALUES ('preserve', 9);
    INSERT INTO play_records(user_id, drawing_id, similarity_score, duration_ms) VALUES (1, 1, 80, 0);
    INSERT INTO user_artworks(record_id, image_key) VALUES (1, 'artworks/1/1.png');
    CREATE FUNCTION fail_history_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE check_violation USING MESSAGE = 'fixture history rejection'; END $$;
    CREATE TRIGGER fail_history_audit BEFORE INSERT ON schema_migrations FOR EACH ROW
      WHEN (NEW.filename = '027_artwork_integrity.sql') EXECUTE FUNCTION fail_history_audit()`);
  const key = join(uploadDirectory, "artworks", "1", "1.png");
  await mkdir(join(uploadDirectory, "artworks", "1"), { recursive: true });
  await writeFile(key, imageBytes);
  await assert.rejects(migrate(), /fixture history rejection/);
  assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename = '027_artwork_integrity.sql'")).rowCount, 0);
  assert.equal((await db.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'user_ai_artworks' AND column_name = 'source_image_id'")).rowCount, 0);
  const { rows: [legacy] } = await db.query(`
    INSERT INTO user_ai_artworks(user_id, title, image_key) VALUES (1, 'legacy', 'ai-artworks/1/1.png')
    RETURNING ai_artwork_id, title, image_key`);
  const legacyFile = join(uploadDirectory, legacy.image_key);
  await mkdir(join(uploadDirectory, "ai-artworks", "1"), { recursive: true });
  await writeFile(legacyFile, imageBytes);
  await db.query("DROP TRIGGER fail_history_audit ON schema_migrations; DROP FUNCTION fail_history_audit()");
  await db.query("BEGIN; LOCK TABLE drawings IN ACCESS SHARE MODE");
  try {
    await assert.rejects(migrate(), /55P03/);
  } finally {
    await db.query("ROLLBACK");
  }
  await migrate();
  assert.deepEqual((await db.query("SELECT ai_artwork_id, title, image_key, source_image_id FROM user_ai_artworks")).rows,
    [{ ...legacy, source_image_id: null }]);
  assert.deepEqual(await readFile(legacyFile), imageBytes);
  assert.deepEqual(await readFile(key), imageBytes);
  const { rows: [rank] } = await db.query("SELECT grade, record_id, image_key FROM v_grade_leaderboard WHERE user_id = 1");
  assert.deepEqual(rank, { grade: 9, record_id: "1", image_key: "artworks/1/1.png" });

  const insert = (owner, key, id, source = null) => db.query(
    "INSERT INTO user_ai_artworks(ai_artwork_id, user_id, title, image_key, source_image_id) VALUES($1, $2, 'test', $3, $4)",
    [id, owner, key, source],
  );
  await assert.rejects(insert(9999, "x", 2), { code: "23503" });
  await assert.rejects(insert(1, null, 2), { code: "23502" });
  for (const value of ["", " \t\n"]) {
    await assert.rejects(insert(1, value, 2), { constraint: "chk_ai_artworks_image_nonblank" });
  }
  const source = randomUUID();
  await assert.rejects(insert(1, "wrong.png", 2, source), { constraint: "chk_ai_artworks_new_image_key" });
  await insert(1, "ai-artworks/1/2.png", 2, source);
  await assert.rejects(insert(1, "ai-artworks/1/3.png", 3, source), { constraint: "uq_ai_artworks_user_source" });
  await insert(1, legacy.image_key, 3);
  await insert(1, "x", Number.MAX_SAFE_INTEGER - AI_ARTWORK_BASE);
  await assert.rejects(insert(1, "x", Number.MAX_SAFE_INTEGER - AI_ARTWORK_BASE + 1), { constraint: "chk_ai_artworks_myroom_id_range" });
  await assert.rejects(db.query(`INSERT INTO drawings(drawing_id,chapter_id,title,reference_image_key,drawing_order)
    OVERRIDING SYSTEM VALUE VALUES (1000000000,1,'reserved','fixture.png',9000)`),
    { constraint: "chk_drawings_myroom_id_range" });
  await db.query("INSERT INTO users(nickname) VALUES ('cascade_fixture')");
  await insert(2, "x", 4);
  await db.query("DELETE FROM users WHERE nickname = 'cascade_fixture'");
  assert.equal((await db.query("SELECT 1 FROM user_ai_artworks WHERE ai_artwork_id = 4")).rowCount, 0);
  await assert.rejects(db.query("DELETE FROM users WHERE nickname = 'preserve'"), { constraint: "play_records_user_id_fkey" });
});

test("legacy committed grade DDL is adopted only when the catalog matches", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  for (const filename of gradeMigrations) await db.query(await read("database/migrations/" + filename));
  await db.query("ALTER TABLE users ALTER COLUMN grade SET DEFAULT 1");
  await assert.rejects(migrate(), /users.grade/);
  assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename = $1", [gradeMigrations[0]])).rowCount, 0);
  await db.query("ALTER TABLE users ALTER COLUMN grade DROP DEFAULT");
  const { stdout } = await migrate();
  for (const filename of gradeMigrations) assert.ok(stdout.includes("이력 복구 " + filename));
});

test("010 preserves bytes and 012 halts before deleting legacy drafts", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create, uploadDirectory } = await migrationFixture(t);
  await create();
  await applyBaseline(db, 9);
  await db.query(`
    INSERT INTO users(nickname) VALUES ('legacy_file');
    INSERT INTO chapters(title, chapter_order) VALUES ('숲속의 만남', 1);
    INSERT INTO drawings(chapter_id,title,reference_image_key,drawing_order)
      VALUES (1, '숲속의 노래', 'story/forest-guide.webp', 1);
    INSERT INTO play_records(user_id,drawing_id,similarity_score,duration_ms) VALUES(1,1,80,0);
    INSERT INTO drawing_drafts(user_id,draft_key,strokes) VALUES(1,'story:creature-ferriswheel','[]')`);
  await db.query("INSERT INTO user_artworks(record_id,image_data,content_type) VALUES(1,$1,'image/png')", [imageBytes]);
  const external = await mkdtemp(join(tmpdir(), "doro-migration-external-"));
  t.after(() => rm(external, { recursive: true, force: true }));
  await writeFile(join(external, "legacy.png"), imageBytes);
  await symlink(external, join(uploadDirectory, "external"), process.platform === "win32" ? "junction" : "dir");
  await db.query("UPDATE user_artworks SET image_key = 'external/legacy.png' WHERE record_id = 1");
  await assert.rejects(migrate(), /010_artwork_files.sql.*업로드 폴더 밖/s);
  assert.deepEqual((await db.query("SELECT image_data FROM user_artworks WHERE record_id = 1")).rows[0].image_data, imageBytes);
  assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename = '010_artwork_files.sql'")).rowCount, 0);
  await db.query("UPDATE user_artworks SET image_key = NULL WHERE record_id = 1");
  await assert.rejects(migrate(), /012_playground.sql/);
  assert.equal((await db.query("SELECT 1 FROM drawing_drafts")).rowCount, 1);
  assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename = '012_playground.sql'")).rowCount, 0);
  assert.deepEqual(await readFile(join(uploadDirectory, "artworks", "1", "1.png")), imageBytes);
  await db.query("DELETE FROM drawing_drafts WHERE user_id = 1");
  await migrate();
  assert.deepEqual((await db.query("SELECT record_id,image_key FROM user_artworks")).rows,
    [{ record_id: "1", image_key: "artworks/1/1.png" }]);
});

test("both 025 histories are preserved when upgrading a fully applied 025 database", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  for (const filename of pendingFrom023.slice(0, 4)) {
    await db.query(await read("database/migrations/" + filename));
    await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
  }
  const history = async () => (await db.query("SELECT * FROM schema_migrations ORDER BY filename")).rows;
  const before = await history();
  const { stdout } = await migrate();
  assert.deepEqual(stdout.match(/\b\d{3}_[a-z_]+\.sql/g), pendingFrom023.slice(4));
  assert.deepEqual((await history()).slice(0, -pendingFrom023.slice(4).length), before);
});

test("026 preflight preserves invalid artwork data and history", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  for (const filename of pendingFrom023.slice(0, 5)) {
    await db.query(await read("database/migrations/" + filename));
    await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
  }
  const { rows: [user] } = await db.query("INSERT INTO users (nickname) VALUES ('preflight') RETURNING user_id");
  await db.query(
    "INSERT INTO user_ai_artworks (ai_artwork_id, user_id, title, image_key) VALUES (0, $1, 'legacy', $2)",
    [user.user_id, " \t"],
  );
  const snapshot = async () => (await db.query("SELECT to_jsonb(a) AS row FROM user_ai_artworks a")).rows;
  const before = await snapshot();
  for (const args of [["--check"], []]) {
    await assert.rejects(migrate(...args), /ai_artwork_id out of range \(id=0\).*blank AI image_key \(id=0\)/s);
    assert.deepEqual(await snapshot(), before);
    assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename = $1", [pendingFrom023[5]])).rowCount, 0);
  }
});

test("027 dinosaur catalog converges with fresh installation and preserves custom tips", { timeout: 65_000 }, async (t) => {
  const upgraded = await migrationFixture(t);
  const fresh = await migrationFixture(t);
  await upgraded.create();
  await applyBaseline(upgraded.db);
  for (const filename of pendingFrom023.slice(0, 6)) {
    await upgraded.db.query(await read("database/migrations/" + filename));
    await upgraded.db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
  }
  await upgraded.db.query(
    "UPDATE creature_tips SET content = 'local curated text' WHERE drawing_id = 20 AND tip_order = 2",
  );
  const tips = async (db) => (await db.query(
    "SELECT drawing_id, tip_order, content FROM creature_tips ORDER BY drawing_id, tip_order",
  )).rows;
  const before = await tips(upgraded.db);
  await upgraded.migrate();
  await fresh.migrate();
  await fresh.db.connect();
  const canonical = await tips(fresh.db);
  const differences = (left, right) => left.filter((row, i) => row.content !== right[i].content);
  assert.equal(before.length, canonical.length);
  assert.equal(differences(before, canonical).length, 6);
  const result = await tips(upgraded.db);
  assert.equal(result.length, canonical.length);
  assert.deepEqual(differences(result, canonical), [{ drawing_id: "20", tip_order: 2, content: "local curated text" }]);
});

test("reserved catalog ID collision leaves the original row and the new migration unapplied", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  await db.query(`
    INSERT INTO drawings(drawing_id, chapter_id, title, reference_image_key, drawing_order)
    OVERRIDING SYSTEM VALUE VALUES (10001, 1, 'Locally cataloged', 'local/file.webp', 2)`);
  const snapshot = async () => (await db.query("SELECT to_jsonb(d) AS row FROM drawings d WHERE drawing_id = 10001")).rows;
  const before = await snapshot();
  await assert.rejects(migrate(), /030_story_catalog_and_drafts.sql.*drawings_pkey/s);
  assert.deepEqual(await snapshot(), before);
  assert.equal((await db.query("SELECT 1 FROM schema_migrations WHERE filename LIKE '030_%'")).rowCount, 0);
  assert.equal((await db.query("SELECT to_regclass('drawing_targets') AS targets")).rows[0].targets, null);
});

test("027 room upgrade round-trips all layout data and enforces ownership across representative artwork changes", { timeout: 65_000 }, async (t) => {
  const { db, migrate, create, uploadDirectory } = await migrationFixture(t);
  await create();
  await applyBaseline(db);
  for (const filename of pendingFrom023.slice(0, 6)) {
    await db.query(await read("database/migrations/" + filename));
    await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [filename]);
  }
  const { rows: [owner, other] } = await db.query(
    "INSERT INTO users(nickname, cells, grade) VALUES ('room owner', 37, 6), ('room other', 549, NULL) RETURNING user_id",
  );
  const { rows: [regular] } = await db.query(`
    INSERT INTO play_records(user_id, drawing_id, similarity_score, duration_ms)
    VALUES ($1, 2, 82, 4000) RETURNING record_id`, [owner.user_id]);
  const { rows: [ai] } = await db.query(`
    INSERT INTO user_ai_artworks(user_id, title, image_key) VALUES ($1, 'Legacy AI', 'ai-artworks/legacy.png')
    RETURNING ai_artwork_id, image_key`, [owner.user_id]);
  const { rows: [stored] } = await db.query(`
    INSERT INTO user_stored_objects(user_id, name, source_model, thumbnail, spec)
    VALUES ($1, 'Stored object', 'cube', 'fixture', '{"v":1,"parts":[{"color":"#abcde0","localPosition":[1,0,2]}]}')
    RETURNING object_id`, [owner.user_id]);
  await db.query("INSERT INTO user_artworks(record_id, image_key) VALUES ($1, 'artworks/legacy.png')", [regular.record_id]);
  await db.query("INSERT INTO drawing_drafts(user_id,draft_key,strokes,name) VALUES ($1,'character','[{\"points\":[[1,2]]}]','name')", [owner.user_id]);
  await db.query("INSERT INTO user_settings(user_id) VALUES ($1)", [owner.user_id]);
  const brush = (await db.query("SELECT brush_id FROM special_brushes ORDER BY brush_id LIMIT 1")).rows[0];
  await db.query("INSERT INTO user_brushes (user_id,brush_id) VALUES ($1,$2)", [owner.user_id, brush.brush_id]);

  const files = ["artworks/legacy.png", ai.image_key];
  for (const key of files) {
    await mkdir(join(uploadDirectory, key.split("/")[0]), { recursive: true });
    await writeFile(join(uploadDirectory, key), imageBytes);
  }
  const frame = (id, x, artworkDrawingId) => ({
    id, type: "frame", wall: "back", position: { x, y: 2.5, z: 11.88 }, rotation: 0, scale: 1, artworkDrawingId,
  });
  const layout = { objects: [
    frame("second-id", -4, 2),
    { id: "first-id", type: "colored", position: { x: 2.125, y: 0, z: -3.75 },
      rotation: Math.PI / 2, scale: 1.5, storedObjectId: Number(stored.object_id) },
    frame("ai-id", 3, AI_ARTWORK_BASE + Number(ai.ai_artwork_id)),
  ] };
  const legacy = { objects: [frame("missing", 0, 99999)], previousProperty: "retained" };
  await db.query(`INSERT INTO user_myrooms(user_id, revision, layout, updated_at)
    VALUES ($1, 7, $3, '2026-11-25 11:12:13+09'), ($2, 2, $4, '2026-11-26 14:15:16+09')`,
  [owner.user_id, other.user_id, JSON.stringify(layout), JSON.stringify(legacy)]);
  const roomRows = async (relation) => (await db.query(
    "SELECT user_id, revision, updated_at::text, layout::text FROM " + relation + " ORDER BY user_id",
  )).rows;
  const beforeRooms = await roomRows("user_myrooms");
  const relations = ["users", "play_records", "user_artworks", "user_ai_artworks", "user_stored_objects",
    "drawing_drafts", "user_settings", "user_brushes"];
  const snapshot = async () => {
    const result = [];
    for (const relation of relations) {
      const { rows } = await db.query("SELECT (to_jsonb(r) - 'purchased_price')::text AS row FROM " + relation + " r ORDER BY 1");
      result.push(rows);
    }
    return result;
  };
  const before = await snapshot();
  await migrate();
  assert.deepEqual(await roomRows("v_myroom_state"), beforeRooms);
  assert.deepEqual(await snapshot(), before);
  assert.equal((await db.query("SELECT purchased_price FROM user_brushes")).rows[0].purchased_price, null);
  assert.deepEqual((await db.query(
    "SELECT user_id, delta, transaction_type FROM cell_transactions ORDER BY user_id",
  )).rows, [
    { user_id: owner.user_id, delta: 37, transaction_type: "opening_balance" },
    { user_id: other.user_id, delta: 549, transaction_type: "opening_balance" },
  ]);
  for (const key of files) assert.deepEqual(await readFile(join(uploadDirectory, key)), imageBytes);
  assert.deepEqual((await db.query(
    "SELECT user_id, layout FROM myroom_legacy_layouts ORDER BY user_id",
  )).rows, [{ user_id: other.user_id, layout: legacy }]);
  assert.deepEqual((await db.query(
    "SELECT placement_id FROM myroom_placements WHERE user_id = $1 ORDER BY position_order", [owner.user_id],
  )).rows.map((r) => r.placement_id), layout.objects.map((o) => o.id));
  const crossOwner = (kind, value) => db.query(`
    INSERT INTO myroom_placements(user_id, placement_id, position_order, object_type, x, y, z, rotation, scale,
      wall, drawing_id, ai_artwork_id, stored_object_id)
    VALUES ($1, 'foreign', 1, $2, 0, 0, 0, 0, 1, NULL, $3, $4, $5)`,
  [other.user_id, kind === "stored" ? "colored" : "easel",
    kind === "regular" ? value : null, kind === "ai" ? value : null, kind === "stored" ? value : null]);
  await assert.rejects(crossOwner("regular", 2), { code: "23503" });
  await assert.rejects(crossOwner("ai", ai.ai_artwork_id), { code: "23503" });
  await assert.rejects(crossOwner("stored", stored.object_id), { code: "23503" });
  await assert.rejects(db.query("DELETE FROM user_stored_objects WHERE object_id = $1", [stored.object_id]), { code: "23503" });
  await assert.rejects(db.query("DELETE FROM user_ai_artworks WHERE ai_artwork_id = $1", [ai.ai_artwork_id]), { code: "23503" });

  await db.query("BEGIN");
  const { rows: [replacement] } = await db.query(`
    INSERT INTO play_records(user_id,drawing_id,similarity_score,duration_ms)
    VALUES ($1,2,99,3000) RETURNING record_id`, [owner.user_id]);
  await db.query("DELETE FROM user_artworks WHERE record_id = $1", [regular.record_id]);
  await db.query("INSERT INTO user_artworks(record_id,image_key) VALUES ($1,'artworks/replacement.png')", [replacement.record_id]);
  await db.query("COMMIT");
  assert.equal((await db.query("SELECT witness_record_id FROM gallery_drawing_exhibits")).rows[0].witness_record_id, replacement.record_id);
  assert.deepEqual(await roomRows("v_myroom_state"), beforeRooms);
  assert.equal((await db.query("SELECT image_key FROM v_gallery_artworks WHERE drawing_id = 2")).rows[0].image_key, "artworks/replacement.png");
});

test("optional demo seed remains usable on a fresh database", { timeout: 65_000 }, async (t) => {
  const { db, migrate } = await migrationFixture(t);
  await migrate("--seed");
  await db.connect();
  const count = async (table) => (await db.query("SELECT 1 FROM " + table)).rowCount;
  assert.equal(await count("users"), 3);
  assert.equal(await count("play_records"), 4);
  assert.equal(await count("drawings"), 92);
  assert.equal((await db.query("SELECT 1 FROM drawings WHERE NOT catalog_only")).rowCount, 26);
  await migrate("--seed");
  assert.equal(await count("play_records"), 4);
});
