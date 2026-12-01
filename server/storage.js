// 완성 그림 파일 저장소 (서버 폴더). DB에는 이 폴더 안의 경로(user_artworks.image_key)만 저장한다
// (database/migrations/001_initial.sql 의 원래 설계). 폴더는 .env 의 UPLOAD_DIR, 없으면 프로젝트의 uploads/.
// 서버(routes/records.js)와 pnpm db:migrate(예전에 DB에 넣었던 그림을 파일로 옮길 때)가 같이 쓴다.
import { link, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** 그림 파일을 두는 폴더 (절대 경로). 브라우저에는 /uploads/<image_key> 로 열린다 */
export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(projectRoot, "uploads"));

/** 기록 하나의 완성 그림 경로: artworks/<사용자 번호>/<기록 번호>.png (기록마다 하나라 겹치지 않는다) */
export const artworkKey = (userId, recordId) => `artworks/${userId}/${recordId}.png`;

/** 마이룸에 추가한 AI 그림 경로: ai-artworks/<사용자 번호>/<AI 그림 번호>.png */
export const aiArtworkKey = (userId, aiArtworkId) => `ai-artworks/${userId}/${aiArtworkId}.png`;

/** AI 그림 연습실에서 방금 만든 그림을 "마이룸에 추가"할 때까지 잠시 두는 폴더: ai-temp/<사용자 번호>/ */
export const aiTempDir = (userId) => `ai-temp/${userId}`;

/** 저장소의 파일 내용 (없으면 null) */
export async function loadFile(key) {
  try {
    return await readFile(fileFor(key));
  } catch {
    return null;
  }
}

/** 저장소 폴더 안의 파일 이름과 바뀐 시각 (폴더가 없으면 빈 목록) */
export async function listFiles(dirKey) {
  try {
    const dir = fileFor(dirKey);
    const names = await readdir(dir);
    return await Promise.all(names.map(async (name) => ({ name, mtime: (await stat(join(dir, name))).mtimeMs })));
  } catch {
    return [];
  }
}

/** 경로를 폴더 안의 실제 파일 위치로. 폴더 밖을 가리키는 경로(../ 등)는 거부한다 */
function fileFor(key) {
  const file = resolve(UPLOAD_DIR, key);
  if (!inside(UPLOAD_DIR, file)) {
    throw new Error(`잘못된 그림 경로: ${key}`);
  }
  return file;
}

function inside(root, file) {
  const local = relative(root, file);
  return local && !isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep);
}

/** A legacy BYTEA can only be surrendered after its actual replacement file is verified inside the store. */
export async function readExistingMigrationArtwork(key) {
  const file = fileFor(key);
  const [root, actual] = await Promise.all([realPathIfPresent(UPLOAD_DIR), realPathIfPresent(file)]);
  if (!actual) return null;
  if (!root || !inside(root, actual)) throw new Error(`작품 이전 경로가 업로드 폴더 밖을 가리켜요: ${key}`);
  return readFile(actual);
}

export async function saveFile(key, bytes, options) {
  const file = fileFor(key);
  await mkdir(UPLOAD_DIR, { recursive: true });
  let directory = await realpath(UPLOAD_DIR);
  const localDirectory = relative(UPLOAD_DIR, dirname(file));
  for (const part of localDirectory ? localDirectory.split(sep) : []) {
    directory = join(directory, part);
    await mkdir(directory).catch((err) => { if (err.code !== "EEXIST") throw err; });
    if (!(await lstat(directory)).isDirectory()) throw new Error("업로드 폴더의 실제 경로를 확인할 수 없어요.");
  }
  const target = join(directory, relative(dirname(file), file));
  if (options?.flag === "wx") {
    // Publish only complete bytes. A hard link is an atomic, same-volume, no-overwrite move into visibility.
    const staging = await mkdtemp(join(directory, ".doroland-file-"));
    const temporary = join(staging, "content");
    try {
      await writeFile(temporary, bytes, { ...options, flush: true });
      await link(temporary, target);
    } finally {
      try {
        await rm(temporary, { force: true });
        await rmdir(staging);
      } catch (err) {
        console.warn("[storage] 임시 쓰기 파일 정리를 보류했어요:", err.code);
      }
    }
    return;
  }
  const existing = await lstat(target).catch((err) => { if (err.code !== "ENOENT") throw err; });
  if (existing && !existing.isFile()) throw new Error("업로드 위치에 일반 파일이 아닌 항목이 있어요.");
  await writeFile(target, bytes, options);
}

function pathIdentity(path) {
  return process.platform === "win32" ? path.toLowerCase() : path;
}

function samePath(left, right) {
  return pathIdentity(left) === pathIdentity(right);
}

async function artworkReferenceKeys(client, aiTable) {
  const { rows } = await client.query(
    `SELECT DISTINCT image_key FROM user_artworks
     ${aiTable ? "UNION SELECT image_key FROM user_ai_artworks" : ""}`,
  );
  return new Set(rows.map((row) => row.image_key));
}

async function artworkReferencePaths(keys) {
  const paths = new Set();
  for (const key of keys) {
    // artworkUrl sends the key unescaped. The browser parses it and Express decodes the pathname.
    const publicPath = new URL("/uploads/" + key, "http://localhost").pathname;
    if (!publicPath.startsWith("/uploads/")) throw new Error("그림 URL이 업로드 폴더 밖을 가리켜요.");
    const publicKey = decodeURIComponent(publicPath.slice("/uploads/".length));
    for (const variant of [key, publicKey]) {
      const path = fileFor(variant);
      if (process.platform === "win32" && relative(UPLOAD_DIR, path).includes(":")) {
        throw new Error("Windows 파일 경로의 대체 데이터 스트림을 확인할 수 없어요.");
      }
      paths.add(path);
    }
  }
  const resolved = new Set([...paths].map(pathIdentity));
  const files = new Set();
  const names = [...paths];
  for (let index = 0; index < names.length; index += 32) {
    await Promise.all(names.slice(index, index + 32).map(async (name) => {
      const real = await realPathIfPresent(name);
      if (!real) return;
      resolved.add(pathIdentity(real));
      const info = await stat(real, { bigint: true }).catch((err) => { if (err.code !== "ENOENT") throw err; });
      if (info?.isFile()) {
        if (!info.ino) throw new Error("참조 파일의 식별자를 확인할 수 없어요.");
        files.add(`${info.dev}:${info.ino}`);
      }
    }));
  }
  return { resolved, files };
}

const realPathIfPresent = (path) => realpath(path).catch((err) => {
  if (err.code !== "ENOENT") throw err;
});

/** Best-effort cleanup. Keep the bytes if any path or live reference is ambiguous. */
export async function removeUnreferencedArtworks(client, keys) {
  const removed = new Set();
  if (!keys.length) return removed;
  let guarding = false;
  try {
    const { rows: [schema] } = await client.query("SELECT to_regclass('public.user_ai_artworks') AS ai");
    const snapshot = await artworkReferenceKeys(client, schema.ai);
    const [root, referenced] = await Promise.all([realpath(UPLOAD_DIR), artworkReferencePaths(snapshot)]);
    const candidates = keys.map((key) => ({ key, path: fileFor(key) }))
      .filter(({ path }) => !referenced.resolved.has(pathIdentity(path)));
    if (!candidates.length) return removed;

    // Resolve references before locking so file I/O for a large library never blocks artwork writes.
    // Then prevent new references until unlink and discard the proof if the set grew in the meantime.
    await client.query("BEGIN");
    guarding = true;
    await client.query("SET LOCAL lock_timeout = '250ms'");
    const tables = schema.ai ? "user_artworks, user_ai_artworks" : "user_artworks";
    await client.query(`LOCK TABLE ${tables} IN SHARE MODE`);
    const current = await artworkReferenceKeys(client, schema.ai);
    if ([...current].some((key) => !snapshot.has(key))) {
      console.warn("[storage] 참조가 변경되어 작품 파일 정리를 보류했어요.");
      return removed;
    }
    for (const { key, path } of candidates) {
      const real = await realPathIfPresent(path);
      if (!real) {
        removed.add(key);
        continue;
      }
      if (!samePath(real, join(root, relative(UPLOAD_DIR, path))) || referenced.resolved.has(pathIdentity(real))) continue;
      const info = await lstat(real, { bigint: true });
      if (!info.isFile() || info.nlink !== 1n || !info.ino || referenced.files.has(`${info.dev}:${info.ino}`)) continue;
      await rm(path, { force: true });
      removed.add(key);
    }
  } catch (err) {
    console.warn(`[storage] 작품 파일 정리를 보류했어요: ${err.message}`);
  } finally {
    // The transaction only guards the filesystem operation; it makes no DB changes.
    if (guarding) await client.query("ROLLBACK").catch(() => {});
  }
  return removed;
}

/** DB 행만 남고 이미지가 사라진 작품은 새로 전시할 수 없다. 경로는 기존 저장소 범위로 제한한다. */
export async function artworkFileExists(key) {
  try {
    const info = await stat(fileFor(key));
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

/** 파일이 없어도 오류로 보지 않는다 (이미 지워졌거나, 예시 데이터처럼 처음부터 파일이 없는 경로) */
export async function removeFile(key) {
  try {
    const file = fileFor(key);
    const root = await realpath(UPLOAD_DIR);
    const parent = await realpath(dirname(file));
    if (!samePath(parent, join(root, relative(UPLOAD_DIR, dirname(file))))) {
      throw new Error("업로드 폴더의 실제 경로를 확인할 수 없어요.");
    }
    await rm(file, { force: true });
  } catch (err) {
    if (err.code !== "ENOENT") console.warn(`[storage] 그림 파일을 지우지 못했어요 (${key}): ${err.message}`);
  }
}
