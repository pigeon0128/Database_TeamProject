import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";
import { storyCatalog } from "../../scripts/story-catalog.mjs";
import { storyDrawingIds } from "../../src/data/storyDrawingIds.ts";

const base = process.env.DOROLAND_STORY_TEST_URL;
const databaseUrl = process.env.DOROLAND_STORY_TEST_DATABASE_URL;
const uploadDir = process.env.DOROLAND_STORY_TEST_UPLOAD_DIR;
const migration = "033_activate_story_records.sql";
const root = new URL("../../", import.meta.url);
const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const png = Buffer.from(image.split(",")[1], "base64");

test("story records on a disposable, seeded Migration 032 database", { skip: !base || !databaseUrl || !uploadDir }, async (t) => {
  for (const url of [base, databaseUrl]) assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  t.after(() => db.end());

  const runMigration = (...args) =>
    execFileSync(process.execPath, ["scripts/db-migrate.js", ...args], {
      cwd: root, env: { ...process.env, DATABASE_URL: databaseUrl, UPLOAD_DIR: uploadDir }, encoding: "utf8",
    });
  const activationCount = async () => (await db.query("SELECT 1 FROM schema_migrations WHERE filename = $1", [migration])).rowCount;
  const catalogRows = async () => (await db.query(
    "SELECT drawing_id::int, drawing_code, reference_image_key, catalog_only FROM drawings WHERE drawing_id BETWEEN 10001 AND 10066 ORDER BY drawing_id",
  )).rows;
  let cookie;
  async function request(path, { method = "GET", body, status = 200 } = {}) {
    const response = await fetch(new URL(path, base), {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    return { json, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }
  const login = await request("/api/auth/register", {
    method: "POST", body: { loginId: "story" + randomBytes(5).toString("hex"), password: "story-test-only" }, status: 201,
  });
  cookie = login.cookie;
  const complete = (drawingId, similarityScore, durationMs, status) =>
    request("/api/play-records", { method: "POST", body: { drawingId, similarityScore, durationMs, image }, status });
  const listDrawings = async () => (await request("/api/drawings")).json.drawings;
  const draftsPath = (code) => "/api/drafts/" + encodeURIComponent("story:" + code);

  assert.equal(await activationCount(), 0, "use a fresh, seeded Migration 032 DB");
  const original = await catalogRows();
  await t.test("all 66 frontend codes, numeric IDs and line-art paths match the database without duplicates", async () => {
    const fromAssets = (await storyCatalog()).flatMap(({ drawings }) => drawings);
    assert.equal(storyDrawingIds.size, 66);
    assert.equal(new Set(storyDrawingIds.values()).size, 66);
    assert.equal(fromAssets.length, 66);
    assert.equal(new Set(fromAssets.map(({ drawing_code }) => drawing_code)).size, 66);
    const expected = fromAssets.map(({ drawing_code, reference_image_key }) => ({
      drawing_id: storyDrawingIds.get(drawing_code), drawing_code, reference_image_key, catalog_only: true,
    })).sort((a, b) => a.drawing_id - b.drawing_id);
    assert.deepEqual(original, expected);
    assert.equal((await db.query("SELECT drawing_code FROM drawings WHERE drawing_id = 1")).rows[0].drawing_code, "forest-music");
  });

  await t.test("all 66 reject completion and retain drafts by their existing keys before activation", async () => {
    runMigration();
    assert.equal(await activationCount(), 0);
    assert.deepEqual((await listDrawings()).filter(({ id }) => id >= 10001 && id <= 10066), []);
    const strokes = [{ points: [{ x: 30, y: 40 }, { x: 60, y: 50 }], color: "#ffffff", width: 5 }];
    for (const [code, id] of storyDrawingIds) {
      const path = draftsPath(code);
      await request(path, { method: "PUT", body: { strokes, name: code } });
      await complete(id, 23, 1200, 400);
      const { json: { draft } } = await request(path);
      assert.deepEqual(draft.strokes, strokes, code);
      assert.equal(draft.name, code.slice(0, 20), code);
    }
    assert.equal((await db.query("SELECT 1 FROM play_records WHERE user_id = $1", [login.json.user.id])).rowCount, 0);
  });

  await t.test("activation rolls back on a wrong code, then applies once and only changes the catalog flag", async () => {
    const sql = await readFile(new URL("database/release-migrations/" + migration, root), "utf8");
    await db.query("BEGIN");
    try {
      await db.query("UPDATE drawings SET drawing_code = 'qa-invalid-story-code' WHERE drawing_id = 10066");
      await assert.rejects(db.query(sql.replace(/^BEGIN;\s*|\s*COMMIT;\s*$/g, "")), /matched 65 of 66/);
    } finally {
      await db.query("ROLLBACK");
    }
    assert.deepEqual(await catalogRows(), original);
    assert.match(runMigration("--activate-story-records"), /033_activate_story_records\.sql/);
    assert.equal(await activationCount(), 1);
    assert.deepEqual(await catalogRows(), original.map((row) => ({ ...row, catalog_only: false })));
    assert.doesNotMatch(runMigration("--activate-story-records"), /033_activate_story_records\.sql/);
    const active = (await listDrawings()).filter(({ id }) => id >= 10001 && id <= 10066);
    assert.equal(active.length, 66);
    for (const row of original) {
      const drawing = active.find(({ id }) => id === row.drawing_id);
      assert.equal(drawing.category, null);
      assert.equal(drawing.referenceImageKey, row.reference_image_key);
    }
  });

  let roomRevision = 0;
  for (const [code, id] of storyDrawingIds) {
    await t.test(`${code} → ${id} saves a record and PNG, ranks and exhibits in MyRoom`, async () => {
      const durationMs = id - 9000;
      const { json: record } = await complete(id, 23.75, durationMs, 201);
      assert.equal(record.isBest, true);
      assert.ok(record.imageKey);
      const response = await fetch(new URL("/uploads/" + record.imageKey, base));
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
      const { json: board } = await request("/api/leaderboard?drawingId=" + id);
      assert.equal(board.top[0].recordId, record.recordId);
      assert.deepEqual(
        [board.me.recordId, board.me.ranking, board.me.score, board.me.durationMs, board.me.imageKey],
        [record.recordId, 1, 23.75, durationMs, record.imageKey],
      );
      const { json: { artworks } } = await request("/api/myroom/artworks");
      const artwork = artworks.find(({ drawingId }) => drawingId === id);
      assert.equal(artwork?.kind, "story");
      assert.equal(artwork.imageKey, record.imageKey);
      const frame = { id: "test-frame", type: "frame", wall: "back", position: { x: -2, y: 2.5, z: 11.88 }, rotation: 0, scale: 1, artworkDrawingId: id };
      const { json: room } = await request("/api/myroom", {
        method: "PUT", body: { schemaVersion: 1, expectedRevision: roomRevision, layout: { objects: [frame] } },
      });
      roomRevision = room.revision;
      assert.deepEqual((await request("/api/myroom")).json.layout.objects, [frame]);
      assert.ok((await request(draftsPath(code))).json.draft, "activation and completion leave independently managed drafts intact");
    });
  }
});
