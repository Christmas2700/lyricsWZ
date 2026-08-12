import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("main process no longer depends on 极演投影.app for hymn database boot", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.doesNotMatch(source, /\/Applications\/极演投影\.app/);
  assert.doesNotMatch(source, /db\.zip/);
  assert.match(source, /JiyanSongs\.db/);
});

test("renderer normalizes legacy hymn database wording before display", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /replaceAll\("极演数据库", "诗歌数据库"\)/);
  assert.match(source, /replaceAll\("极演诗歌库", "诗歌库"\)/);
});

test("bundled hymn database exists and exposes expected sqlite tables", () => {
  const dbPath = path.join(root, "user-data", "external-db", "JiyanSongs.db");
  assert.equal(fs.existsSync(dbPath), true, "expected bundled hymn database");

  const output = execFileSync(
    "python3",
    [
      "-c",
      [
        "import json, sqlite3, sys",
        "conn = sqlite3.connect(sys.argv[1])",
        "cur = conn.cursor()",
        "tables = [row[0] for row in cur.execute(\"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name\")]",
        "print(json.dumps(tables, ensure_ascii=False))",
      ].join("\n"),
      dbPath
    ],
    { encoding: "utf8" }
  ).trim();

  const tables = JSON.parse(output);
  assert.ok(tables.includes("song_info"));
  assert.ok(tables.includes("song_content"));
  assert.ok(tables.includes("song_author_info"));
});

test("bundled hymn database returns searchable song rows", () => {
  const dbPath = path.join(root, "user-data", "external-db", "JiyanSongs.db");
  const output = execFileSync(
    "python3",
    [
      "-c",
      [
        "import json, sqlite3, sys",
        "conn = sqlite3.connect(sys.argv[1])",
        "conn.row_factory = sqlite3.Row",
        "cur = conn.cursor()",
        "keyword = '%真爱%'",
        "rows = cur.execute(\"SELECT si.name AS title FROM song_info si WHERE si.name LIKE ? ORDER BY si.id LIMIT 5\", (keyword,)).fetchall()",
        "print(json.dumps([row['title'] for row in rows], ensure_ascii=False))",
      ].join("\n"),
      dbPath
    ],
    { encoding: "utf8" }
  ).trim();

  const titles = JSON.parse(output);
  assert.ok(titles.length > 0, "expected search results from bundled hymn database");
});

test("packaged app only includes active electron runtime files", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const buildFiles = packageJson.build?.files || [];

  assert.ok(buildFiles.includes("electron/main.cjs"));
  assert.ok(buildFiles.includes("electron/preload.cjs"));
  assert.ok(buildFiles.includes("electron/projectUndo.cjs"));
  assert.ok(buildFiles.includes("electron/projectPackage.cjs"));
  assert.ok(buildFiles.includes("electron/projectAssets.cjs"));
  assert.ok(!buildFiles.includes("electron/**/*"));
});
