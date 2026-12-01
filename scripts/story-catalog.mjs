// Generate the DB catalog input from the existing story source and asset names.
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const sourceUrl = new URL("../src/data/chapterScenes.ts", import.meta.url);
const assets = new URL("../src/assets/story/chapters/", import.meta.url);

function initializer(source, name) {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const entry = statement.declarationList.declarations.find((decl) => decl.name.getText(source) === name);
    if (entry) return entry.initializer;
  }
  throw new Error(`Missing story catalog declaration: ${name}`);
}

function literal(node) {
  if (!node || !ts.isStringLiteral(node)) throw new Error("Story catalog requires a string literal");
  return node.text;
}

export async function storyCatalog() {
  const source = ts.createSourceFile("chapterScenes.ts", await readFile(sourceUrl, "utf8"), ts.ScriptTarget.Latest, true);
  let chapters = initializer(source, "storyChapters");
  if (ts.isAsExpression(chapters)) chapters = chapters.expression;
  const copy = initializer(source, "sceneCopyById");
  if (!ts.isArrayLiteralExpression(chapters) || !ts.isObjectLiteralExpression(copy)) {
    throw new Error("Story catalog structure changed");
  }
  const titles = new Map();
  for (const prop of copy.properties) {
    if (!ts.isPropertyAssignment(prop) || !ts.isCallExpression(prop.initializer) ||
        prop.initializer.expression.getText(source) !== "copy") throw new Error("Invalid scene title");
    const code = literal(prop.name);
    if (titles.has(code)) throw new Error(`Duplicate scene: ${code}`);
    titles.set(code, literal(prop.initializer.arguments[0]));
  }
  const result = [];
  const codes = new Set();
  for (const chapter of chapters.elements) {
    if (!ts.isObjectLiteralExpression(chapter)) throw new Error("Invalid chapter declaration");
    const fields = Object.fromEntries(chapter.properties.map((prop) => {
      if (!ts.isPropertyAssignment(prop)) throw new Error("Invalid chapter property");
      return [prop.name.getText(source), literal(prop.initializer)];
    }));
    const { id: code, title } = fields;
    if (code === "special") continue;
    if (!/^ch\d+-\d+$/.test(code) || codes.has(code)) throw new Error(`Invalid or duplicate chapter: ${code}`);
    codes.add(code);
    const linearts = await readdir(new URL(`${code}/lineart/`, assets));
    const colorings = new Set(await readdir(new URL(`${code}/coloring/`, assets)));
    const drawings = [];
    for (const file of linearts.filter((name) => name.endsWith("_lineart.webp"))) {
      const match = /^(.+)__\d+x\d+_lineart\.webp$/.exec(file);
      if (!match || !colorings.has(file.replace("_lineart.webp", "_coloring.webp"))) throw new Error(`Missing asset pair: ${file}`);
      const drawingCode = match[1].startsWith(code + "-") ? match[1] : `${code}-${match[1]}`;
      const drawingTitle = titles.get(drawingCode);
      if (!drawingTitle) throw new Error(`Missing or duplicate scene: ${drawingCode}`);
      titles.delete(drawingCode);
      drawings.push({ drawing_code: drawingCode, title: drawingTitle, reference_image_key: `story/chapters/${code}/lineart/${file}` });
    }
    drawings.sort((a, b) => a.drawing_code.localeCompare(b.drawing_code, "ko", { numeric: true }));
    result.push({ chapter_code: code, title, drawings });
  }
  if (titles.size) throw new Error(`Scene titles without lineart: ${[...titles.keys()].join(", ")}`);
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await storyCatalog(), null, 2));
}
