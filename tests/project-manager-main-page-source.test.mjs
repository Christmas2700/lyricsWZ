import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");
const transitionSource = fs.readFileSync(
  path.join(root, "src/utils/projectManagerTransition.js"),
  "utf8"
);

function functionSource(name) {
  const start = shellSource.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const nextFunction = shellSource.indexOf("\n  async function ", start + 1);
  return shellSource.slice(start, nextFunction === -1 ? shellSource.length : nextFunction);
}

test("project manager uses the main React route and no floating shell", () => {
  assert.match(shellSource, /async function enterProjectManager\(\)/);
  assert.match(shellSource, /setAppRoute\(APP_ROUTES\.PROJECT_MANAGER\)/);
  assert.match(shellSource, /onClick=\{enterProjectManager\}/);
  assert.doesNotMatch(shellSource, /showProjectManager/);
  assert.doesNotMatch(shellSource, /windowId="project-manager"/);
  assert.doesNotMatch(shellSource, /project-manager-floating-window/);
  assert.doesNotMatch(cssSource, /\.project-manager-floating-window/);
  assert.doesNotMatch(cssSource, /\.project-manager-window-content/);
});

test("project page exposes only software-level navigation before project content", () => {
  assert.match(shellSource, /className="project-manager-app-nav"/);
  assert.match(shellSource, /className="project-manager-brand"/);
  assert.match(shellSource, /className="project-manager-nav-item is-active"/);
  assert.match(cssSource, /\.project-manager-app-nav\s*\{/);
});

test("project manager copy remains valid when projects already exist", () => {
  assert.match(shellSource, /: "管理、创建、导入或打开项目"/);
  assert.doesNotMatch(shellSource, /当前还没有可进入的项目/);
});

test("leaving the editor uses dirty-only persistence and releases project references", () => {
  const source = functionSource("enterProjectManager");
  assert.match(source, /markProjectDirty\(workspaceState\)/);
  assert.match(source, /saveIfDirty,/);
  assert.match(transitionSource, /await saveIfDirty\(\)/);
  assert.match(source, /setCurrentProjectId\(null\)/);
  assert.match(source, /setCurrentProject\(null\)/);
  assert.match(source, /persistenceProjectIdRef\.current = null/);
  assert.doesNotMatch(source, /flushProjectSave\(/);
});

test("leaving the editor saves before reusing the top switch close-projection path", () => {
  const source = functionSource("enterProjectManager");
  const toggleSource = functionSource("toggleProjectorWindow");

  assert.match(source, /saveIfDirty,\s*closeProjection,/);
  assert.match(transitionSource, /await saveIfDirty\(\);[\s\S]{0,240}?await closeProjection\(\)/);
  assert.match(toggleSource, /if \(projectionEnabled\) \{[\s\S]{0,160}?await closeProjection\(\)/);

  for (const forbidden of [
    "commitProgramState",
    "clearProjection",
    "openProjectorWindow",
    "closeProjectorWindow",
    "setProjectionEnabled",
    "setProjectionContentActive",
    "setSize",
    "setBounds",
    "setPosition",
    "center",
    "maximize",
    "unmaximize",
    "setFullScreen"
  ]) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});
