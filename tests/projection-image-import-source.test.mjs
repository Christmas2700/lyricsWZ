import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mainSource = readFileSync(resolve("electron/main.cjs"), "utf8");
const preloadSource = readFileSync(resolve("electron/preload.cjs"), "utf8");
const shellSource = readFileSync(resolve("src/v5/ui/V5AppShell.jsx"), "utf8");
const workspaceSource = readFileSync(resolve("src/v5/ui/components/OutputWorkspace.jsx"), "utf8");

test("Electron exposes one multi-image projection import with the slide alias retained", () => {
  assert.match(mainSource, /select-projection-images/);
  assert.match(mainSource, /multiSelections/);
  assert.match(mainSource, /images:/);
  assert.match(mainSource, /assetType:\s*"images"/);
  assert.match(mainSource, /nativeImage/);
  assert.match(mainSource, /naturalWidth/);
  assert.match(mainSource, /naturalHeight/);
  assert.match(preloadSource, /selectProjectionImages/);
  assert.match(preloadSource, /selectSlideImage/);
});

test("lyrics and slides use one renderer image insertion and deletion path", () => {
  assert.match(shellSource, /async function handleAddProjectionImages/);
  assert.match(shellSource, /function handleDeleteSelectedProjectionImage/);
  assert.match(shellSource, /appendImageElements/);
  assert.match(shellSource, /removeProjectionElement/);
  assert.equal((shellSource.match(/selectProjectionImages/g) || []).length >= 1, true);
});

test("Preview exposes common image actions and canonical geometry callbacks", () => {
  assert.match(workspaceSource, />添加图片</);
  assert.match(workspaceSource, />删除所选图片</);
  assert.match(workspaceSource, /onPreviewElementGeometryChange/);
  assert.match(workspaceSource, /onPreviewElementGeometryEnd/);
});
