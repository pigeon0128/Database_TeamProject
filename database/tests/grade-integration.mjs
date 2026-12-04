import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import pg from "pg";

const enabledUrl = process.env.DOROLAND_GRADE_TEST_URL;
const disabledUrl = process.env.DOROLAND_GRADE_DISABLED_TEST_URL;
const dbUrl = process.env.DOROLAND_GRADE_TEST_DATABASE_URL;
const prefix = "g" + randomBytes(4).toString("hex");
const password = "grade-test-password";
const boardPath = "/api/leaderboard?drawingId=1";

async function request(path, { base = enabledUrl, body, cookie, method = body ? "POST" : "GET", status = 200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  assert.equal(response.status, status, JSON.stringify(json));
  return { json, cookie: response.headers.get("set-cookie")?.split(";")[0], headers: response.headers };
}

async function register(suffix, grade) {
  const loginId = prefix + suffix;
  const { json, cookie } = await request("/api/auth/register", { body: { loginId, password, grade }, status: 201 });
  assert.deepEqual(json, { user: { id: json.user.id, loginId } });
  assert.ok(cookie);
  return { id: json.user.id, cookie, loginId };
}

test("grade registration, self-service and public ranking gates", { skip: !enabledUrl || !disabledUrl || !dbUrl }, async (t) => {
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  t.after(() => db.end());
  const accounts = new Map();

  await t.test("register grades 1–9, explicit null and omitted grade; sign in with the existing contract", async () => {
    for (const [index, grade] of [...Array.from({ length: 9 }, (_, i) => i + 1), null, undefined].entries()) {
      const account = await register(index, grade);
      accounts.set(grade, account);
      const { json, headers } = await request("/api/auth/grade", account);
      assert.deepEqual(json, { grade: grade ?? null });
      assert.equal(headers.get("cache-control"), "no-store");
    }
    const { id, loginId } = accounts.get(undefined);
    const { json, cookie } = await request("/api/auth/login", { body: { loginId, password } });
    assert.deepEqual(json, { user: { id, loginId } });
    assert.ok(cookie);
  });

  await t.test("reject invalid grade inputs and only update the signed-in user's grade", async () => {
    const account = accounts.get(undefined);
    const other = accounts.get(2);
    const patch = (body, status = 200, cookie = account.cookie) =>
      request("/api/auth/grade", { method: "PATCH", body, cookie, status });
    for (const [index, grade] of [0, -1, 10, 1.5, "7", "", false, true, [], {}].entries()) {
      await request("/api/auth/register", { body: { loginId: prefix + "bad" + index, password, grade }, status: 400 });
      await patch({ grade }, 400);
    }
    await request("/api/auth/grade", { status: 401 });
    await patch({ grade: 7 }, 401, "");
    await patch({}, 400);
    await patch({ grade: 7, userId: other.id }, 400);
    assert.deepEqual((await request("/api/auth/grade", other)).json, { grade: 2 });
    for (const grade of [7, 9, null]) {
      assert.deepEqual((await patch({ grade })).json, { grade });
      assert.deepEqual((await request("/api/auth/grade", account)).json, { grade });
    }
  });

  await t.test("grade ranks use score, duration, timestamp and record ID; me is relative to the grade", async () => {
    const ranked = [await register("a", 7), await register("b", 7), await register("c", 7), await register("d", 7)];
    const outOfGrade = await register("e", 8);
    const unset = accounts.get(null);
    for (const [account, score, duration, playedAt] of [
      [ranked[3], 96, 90, "2026-01-01T00:00:00Z"],
      [ranked[2], 96, 85, "2026-01-02T00:00:00Z"],
      [ranked[0], 96, 85, "2026-01-01T00:00:00Z"],
      [ranked[1], 96, 85, "2026-01-01T00:00:00Z"],
      [ranked[0], 95, 70, "2026-01-01T00:00:00Z"],
      [outOfGrade, 97, 85, "2026-01-01T00:00:00Z"],
      [unset, 98, 85, "2026-01-01T00:00:00Z"],
    ]) {
      await db.query(
        "INSERT INTO play_records (user_id, drawing_id, similarity_score, duration_ms, played_at) VALUES ($1, 1, $2, $3, $4)",
        [account.id, score, duration, playedAt],
      );
    }
    const { json: filtered } = await request(boardPath + "&grade=7", ranked[3]);
    assert.deepEqual(filtered.top.map(({ userId, ranking }) => [userId, ranking]), ranked.map(({ id }, index) => [id, index + 1]));
    assert.equal(filtered.me.ranking, 4);
    const { json: limited } = await request(boardPath + "&grade=7&limit=2", ranked[3]);
    assert.deepEqual(limited.top, filtered.top.slice(0, 2));
    assert.deepEqual(limited.me, filtered.me);
    assert.equal((await request(boardPath + "&grade=7", outOfGrade)).json.me, null);
    assert.deepEqual((await request(boardPath + "&grade=9", ranked[3])).json, { top: [], me: null });
    const overall = (await request(boardPath, unset)).json;
    assert.ok(overall.top.some(({ userId }) => userId === unset.id));
    assert.ok(overall.top.some(({ userId }) => userId === outOfGrade.id));
    assert.deepEqual((await request(boardPath + "&grade=0", unset)).json, overall);
    await request("/api/auth/grade", { ...ranked[3], method: "PATCH", body: { grade: 8 } });
    assert.equal((await request(boardPath + "&grade=7", ranked[3])).json.me, null);
    assert.equal((await request(boardPath + "&grade=8", ranked[3])).json.me.ranking, 2);
  });

  await t.test("disabled server blocks direct grade queries regardless of authentication", async () => {
    const account = accounts.get(1);
    assert.equal((await request("/api/drawings")).json.gradeLeaderboardEnabled, true);
    assert.equal((await request("/api/drawings", { base: disabledUrl })).json.gradeLeaderboardEnabled, false);
    for (const base of [enabledUrl, disabledUrl]) {
      for (const grade of ["10", "-1", "7.0", "7&grade=8"]) await request(boardPath + "&grade=" + grade, { base, status: 400 });
    }
    for (const cookie of [undefined, account.cookie]) {
      const { headers } = await request(boardPath + "&grade=7", { base: disabledUrl, cookie, status: 403 });
      assert.equal(headers.get("cache-control"), "no-store");
    }
    assert.deepEqual((await request(boardPath + "&grade=0", { base: disabledUrl })).json, (await request(boardPath)).json);
  });
});
