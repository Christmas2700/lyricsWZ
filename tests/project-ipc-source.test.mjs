import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("main process registers project management IPC channels", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  for (const channel of [
    "list-projects",
    "create-project",
    "read-project",
    "save-project",
    "update-project-meta",
    "has-project-undo",
    "undo-project",
    "export-project",
    "import-project"
  ]) {
    assert.match(source, new RegExp(`ipcMain\\.handle\\("${channel}"`), `missing ${channel}`);
  }

  assert.match(source, /app\.getPath\("userData"\).*"projects"/s);
});

test("preload exposes project management APIs to the renderer", () => {
  const source = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");

  for (const apiName of [
    "listProjects",
    "createProject",
    "readProject",
    "saveProject",
    "updateProjectMeta",
    "hasProjectUndo",
    "undoProject",
    "exportProject",
    "importProject"
  ]) {
    assert.match(source, new RegExp(`${apiName}:`), `missing ${apiName}`);
  }
});
