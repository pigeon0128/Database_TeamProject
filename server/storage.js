// 완성 그림 파일 저장소 (서버 폴더). DB에는 이 폴더 안의 경로(user_artworks.image_key)만 저장한다
// (database/migrations/001_initial.sql 의 원래 설계). 폴더는 .env 의 UPLOAD_DIR, 없으면 프로젝트의 uploads/.
// 서버(routes/records.js)와 pnpm db:migrate(예전에 DB에 넣었던 그림을 파일로 옮길 때)가 같이 쓴다.
import { lstat, mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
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
  const local = relative(UPLOAD_DIR, file);
  if (!local || isAbsolute(local) || local === ".." || local.startsWith(".." + sep)) {
    throw new Error(`잘못된 그림 경로: ${key}`);
  }
  return file;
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
  if (options?.flag !== "wx") {
    const existing = await lstat(target).catch((err) => { if (err.code !== "ENOENT") throw err; });
    if (existing && !existing.isFile()) throw new Error("업로드 위치에 일반 파일이 아닌 항목이 있어요.");
  }
  await writeFile(target, bytes, options);
}

function samePath(left, right) {
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** Best-effort cleanup. Keep the bytes if any path or live reference is ambiguous. */
export async function removeUnreferencedArtworks(client, keys) {
  if (!keys.length) return;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '250ms'");
    const { rows: [schema] } = await client.query("SELECT to_regclass('public.user_ai_artworks') AS ai");
    // Hold off inserts/updates until after unlink, including legacy references from other users.
    const tables = schema.ai ? "user_artworks, user_ai_artworks" : "user_artworks";
    await client.query(`LOCK TABLE ${tables} IN SHARE MODE`);
    const root = await realpath(UPLOAD_DIR);
    const { rows } = await client.query(
      `SELECT image_key FROM user_artworks
       ${schema.ai ? "UNION ALL SELECT image_key FROM user_ai_artworks" : ""} LIMIT 1001`,
    );
    // A request must not turn into an unbounded filesystem scan. A separate audit can reclaim leftovers.
    if (rows.length <= 1000) {
      const referenced = [];
      for (const { image_key: key } of rows) {
        const path = fileFor(key);
        if (process.platform === "win32" && relative(UPLOAD_DIR, path).includes(":")) {
          throw new Error("Windows 파일 경로의 대체 데이터 스트림을 확인할 수 없어요.");
        }
        const real = await realpath(path).catch((err) => { if (err.code !== "ENOENT") throw err; });
        referenced.push({ path, real });
      }
      for (const key of keys) {
        const path = fileFor(key);
        const real = await realpath(path).catch((err) => { if (err.code !== "ENOENT") throw err; });
        if (!real || !samePath(real, join(root, relative(UPLOAD_DIR, path)))) continue;
        const info = await lstat(real);
        if (!info.isFile() || info.nlink !== 1) continue;
        if (referenced.some((ref) => samePath(path, ref.path) || (ref.real && samePath(real, ref.real)))) continue;
        await rm(path, { force: true });
      }
    }
  } catch (err) {
    console.warn(`[storage] 작품 파일 정리를 보류했어요: ${err.message}`);
  } finally {
    // The transaction only guards the filesystem operation; it makes no DB changes.
    await client.query("ROLLBACK").catch(() => {});
  }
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
