import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
const preloadSource = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");

test("V5 shell uses project-content signatures and the dirty save coordinator", () => {
  assert.match(shellSource, /createDirtySaveCoordinator/);
  assert.match(shellSource, /DEFAULT_AUTOSAVE_DEBOUNCE_MS/);
  assert.match(shellSource, /createPersistableWorkspaceState/);
  assert.match(shellSource, /createProjectContentSignature/);
  assert.match(shellSource, /markProjectDirty/);
  assert.doesNotMatch(shellSource, /dirtySaveCoordinatorRef\.current\?\.dispose/);
  assert.doesNotMatch(shellSource, /function schedulePersist\s*\(/);
  assert.doesNotMatch(shellSource, /requestIdleCallback\(writePersistedState/);
});

test("save indicator maps the four real dirty states", () => {
  assert.match(shellSource, /pending:\s*"待保存"/);
  assert.match(shellSource, /saving:\s*"保存中"/);
  assert.match(shellSource, /saved:\s*"已保存"/);
  assert.match(shellSource, /failed:\s*"保存失败"/);
});

test("project switching flushes dirty work and hydration resets the clean baseline", () => {
  assert.match(shellSource, /await flushProjectSave\(\);/);
  assert.match(shellSource, /resetProjectPersistenceBaseline/);
});

test("deferred text snapshots sign the masked workspace that is actually persisted", () => {
  assert.match(
    shellSource,
    /workspaceState,\s*signature:\s*createProjectContentSignature\(workspaceState\)/
  );
  assert.match(
    shellSource,
    /workspaceState:\s*persistableWorkspaceState,\s*signature:\s*createProjectContentSignature\(persistableWorkspaceState\)/
  );
  assert.doesNotMatch(
    shellSource,
    /signature:\s*createProjectContentSignature\(liveWorkspaceState\)/
  );
});

test("Electron close requests a renderer flush and only confirms after handling the result", () => {
  assert.match(mainSource, /app:request-close/);
  assert.match(mainSource, /app:confirm-close/);
  assert.match(preloadSource, /onAppCloseRequested/);
  assert.match(preloadSource, /confirmAppClose/);
  assert.match(shellSource, /onAppCloseRequested/);
  assert.match(shellSource, /confirmAppClose/);
});
