import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const shellSource = readFileSync(resolve("src/v5/ui/V5AppShell.jsx"), "utf8");
const workspaceSource = readFileSync(resolve("src/v5/ui/components/OutputWorkspace.jsx"), "utf8");
const sceneSource = readFileSync(resolve("src/v5/stage/sceneComposer.js"), "utf8");
const snapshotSource = readFileSync(resolve("src/utils/projectionSnapshot.js"), "utf8");

function getFunctionSource(name, nextName) {
  const start = shellSource.indexOf(`function ${name}`);
  const end = shellSource.indexOf(`function ${nextName}`, start + 1);
  return start >= 0 ? shellSource.slice(start, end >= 0 ? end : undefined) : "";
}

test("song global elements cross normalization, scene composition, and snapshot boundaries", () => {
  for (const helper of [
    "normalizeSongGlobalElements",
    "composeLyricProjectionElements",
    "promotePageImageToSongGlobal"
  ]) {
    assert.match(shellSource, new RegExp(helper));
  }
  assert.match(shellSource, /globalElements/);
  assert.match(shellSource, /excludedGlobalElementIds/);
  assert.match(sceneSource, /composeLyricProjectionElements/);
  assert.match(sceneSource, /elementLayer/);
  assert.match(snapshotSource, /"globalElements"/);
});

test("image imports branch between page and song-global ownership", () => {
  const addHandler = getFunctionSource(
    "handleAddProjectionImages",
    "handleDeleteSelectedProjectionImage"
  );

  assert.match(shellSource, /projectionImageScope/);
  assert.match(addHandler, /projectionImageScope\s*===\s*"song-global"/);
  assert.match(addHandler, /globalElements/);
  assert.match(addHandler, /appendImageElements/);
  assert.match(addHandler, /setSongs/);
  assert.match(addHandler, /setSongForm/);
});

test("selection editing and deletion dispatch to the declared element layer", () => {
  const targetLookup = getFunctionSource(
    "getPreviewProjectionElementTarget",
    "updatePreviewProjectionElement"
  );
  const updateHandler = getFunctionSource(
    "updatePreviewProjectionElement",
    "replacePreviewProjectionPageElements"
  );
  const deleteHandler = getFunctionSource(
    "handleDeleteSelectedProjectionImage",
    "updatePreviewSlideTextElement"
  );

  assert.match(targetLookup, /elementLayer/);
  assert.match(targetLookup, /song-global/);
  assert.match(targetLookup, /globalElements/);
  assert.match(updateHandler, /target\.elementLayer\s*===\s*"song-global"/);
  assert.match(updateHandler, /replaceProjectionElement/);
  assert.match(shellSource, /payload\.after\.rotation/);
  assert.match(deleteHandler, /target\.elementLayer\s*===\s*"song-global"/);
  assert.match(deleteHandler, /removeProjectionElement/);
});

test("selected page images can be copied to the song layer without a duplicate", () => {
  const syncHandler = getFunctionSource(
    "handleSyncSelectedProjectionImageToSong",
    "updatePreviewSlideTextElement"
  );

  assert.match(shellSource, /function handleSyncSelectedProjectionImageToSong/);
  assert.match(syncHandler, /promotePageImageToSongGlobal/);
  assert.match(syncHandler, /setSongs/);
  assert.match(syncHandler, /setSongForm/);
  assert.match(syncHandler, /globalElementId/);
  assert.doesNotMatch(syncHandler, /setProgramSnapshot|setProjectionMode|setCurrentLyricIndex/);
});

test("Preview image toolbar exposes scoped add and selected-image synchronization", () => {
  for (const label of ["当前页面", "整首歌曲", "同步整首歌"]) {
    assert.match(workspaceSource, new RegExp(`>${label}<`));
  }
  assert.match(workspaceSource, /projectionImageScope/);
  assert.match(workspaceSource, /canUseSongGlobalImageScope/);
  assert.match(workspaceSource, /canSyncSelectedImageToSong/);
  assert.match(workspaceSource, /onSyncSelectedImageToSong/);
});
