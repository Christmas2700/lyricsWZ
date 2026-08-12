import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("main window stops shrinking below the default console working size", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.match(
    source,
    /mainWindow = new BrowserWindow\(\{\s*width:\s*1500,\s*height:\s*950,\s*minWidth:\s*1200,\s*minHeight:\s*780,/s
  );
});
