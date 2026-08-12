import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("main process exposes soft-delete project IPC with trash protection", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.match(source, /ipcMain\.handle\("delete-project"/);
  assert.match(source, /projects-trash/);
  assert.match(source, /fs\.renameSync\(/);
  assert.match(source, /项目ID无效/);
});

test("preload exposes deleteProject bridge", () => {
  const source = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");

  assert.match(source, /deleteProject:\s*\(projectId\)\s*=>\s*ipcRenderer\.invoke\("delete-project",\s*\{\s*projectId\s*\}\)/);
});

test("project home source adds delete action with confirm and current-project guard", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /window\.confirm\(/);
  assert.match(source, /请先退出项目后再删除/);
  assert.match(source, /项目已删除/);
  assert.match(source, /setProjects\(\(prev\)\s*=>\s*prev\.filter\(\(project\)\s*=>\s*project\.id !== projectId\)\)/);
  assert.match(source, /删除项目/);
  assert.doesNotMatch(source, /className="project-delete-button"/);
});

test("project home styles keep delete action inside the project context menu", () => {
  const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

  assert.match(css, /\.project-context-menu \.danger\s*\{/);
  assert.doesNotMatch(css, /\.project-delete-button\s*\{/);
});
