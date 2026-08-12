import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("project store preserves thumbnailImage metadata and legacy backgroundImage compatibility", () => {
  const source = fs.readFileSync(path.join(root, "src/utils/projectStore.js"), "utf8");

  assert.match(source, /thumbnailImage:\s*typeof project\.thumbnailImage === "string" \? project\.thumbnailImage : ""/);
  assert.match(source, /backgroundImage:\s*typeof project\.backgroundImage === "string" \? project\.backgroundImage : ""/);
  assert.match(source, /thumbnailImage:\s*project\.thumbnailImage \|\| ""/);
  assert.match(source, /backgroundImage:\s*project\.backgroundImage \|\| ""/);
});

test("main process exposes project background image management IPC", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.match(source, /project-backgrounds/);
  assert.match(source, /ipcMain\.handle\("select-project-background-image"/);
  assert.match(source, /ipcMain\.handle\("remove-project-background-image"/);
  assert.match(source, /extensions:\s*\["jpg",\s*"jpeg",\s*"png",\s*"webp"\]/);
  assert.match(source, /copyFileSync|fs\.promises\.copyFile/);
});

test("preload exposes project background image APIs", () => {
  const source = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");

  assert.match(source, /selectProjectBackgroundImage:\s*\(projectId\)\s*=>\s*ipcRenderer\.invoke\("select-project-background-image",\s*\{\s*projectId\s*\}\)/);
  assert.match(source, /removeProjectBackgroundImage:\s*\(projectId\)\s*=>\s*ipcRenderer\.invoke\("remove-project-background-image",\s*\{\s*projectId\s*\}\)/);
});

test("project home source uses thumbnail fallback, explicit title colors, and card context menu actions", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /className="project-home-title"/);
  assert.match(source, /className="project-home-subtitle"/);
  assert.match(source, /onContextMenu=\{\(event\) =>/);
  assert.match(source, /const thumbnailImage = project\.thumbnailImage \|\| project\.backgroundImage \|\| ""/);
  assert.match(source, /打开项目/);
  assert.match(source, /导出项目/);
  assert.match(source, /删除项目/);
  assert.match(source, /设置背景图/);
  assert.match(source, /移除缩略图/);
  assert.match(source, /编辑名称/);
  assert.match(source, /导出/);
  assert.match(source, /设置背景图/);
  assert.match(source, /window\.electronAPI\?\.selectProjectBackgroundImage/);
  assert.match(source, /window\.electronAPI\?\.removeProjectBackgroundImage/);
  assert.match(source, /className="project-card-background"/);
  assert.match(source, /className="project-card-overlay project-home-card-layout"/);
  assert.match(source, /className="project-cover-image"/);
  assert.match(source, /className="project-card-meta project-home-info-meta"/);
  assert.match(source, /className="project-card-footer"/);
  assert.doesNotMatch(source, /className="project-delete-button"/);
});

test("project home styles keep project text visible and background controls layered", () => {
  const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

  assert.match(css, /\.project-home-title\s*\{[\s\S]*color:\s*(#f8fafc|white);/);
  assert.match(css, /\.project-home-subtitle\s*\{[\s\S]*color:\s*#(?:94a3b8|cbd5e1);/);
  assert.match(css, /\.project-home-page \.project-grid,[\s\S]*width:\s*min\(100%,\s*1280px\);/);
  assert.match(css, /\.project-home-page \.project-card,[\s\S]*position:\s*relative;[\s\S]*width:\s*100%;/);
  assert.match(css, /\.project-home-page \.project-card-background\s*\{[\s\S]*opacity:\s*0\.14;[\s\S]*background-size:\s*cover;/);
  assert.match(css, /\.project-home-page \.project-card-overlay,[\s\S]*z-index:\s*1;[\s\S]*grid-template-columns:/);
  assert.match(css, /\.project-home-page \.project-card-actions,[\s\S]*z-index:\s*2;/);
  assert.match(css, /\.project-home-page \.project-context-menu\s*\{/);
  assert.match(css, /@media \(max-width:\s*640px\)/);
});
