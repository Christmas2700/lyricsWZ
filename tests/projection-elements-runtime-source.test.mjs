import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const shellSource = readFileSync(resolve("src/v5/ui/V5AppShell.jsx"), "utf8");
const sceneSource = readFileSync(resolve("src/v5/stage/sceneComposer.js"), "utf8");
const dockSource = readFileSync(resolve("src/v5/ui/components/LyricsControlDock.jsx"), "utf8");

test("runtime normalizes lyric and slide pages into canonical projection elements", () => {
  for (const helper of [
    "normalizeLyricPageElements",
    "normalizeSlideProjectionElements",
    "replaceProjectionElement",
    "appendImageElements",
    "removeProjectionElement",
    "synchronizeLyricPageTextElement",
    "getPrimaryLyricTextElement",
    "synchronizePrimaryLyricTextElementLayout"
  ]) {
    assert.match(shellSource, new RegExp(helper));
  }
  assert.match(shellSource, /function updatePreviewProjectionElement/);
  assert.match(shellSource, /function getPreviewProjectionElementTarget/);
});

test("scene composition maps one canonical elements array for lyrics and slides", () => {
  assert.match(sceneSource, /function createProjectionElementNodes/);
  assert.match(sceneSource, /composeLyricProjectionElements/);
  assert.match(sceneSource, /globalElementIds/);
  assert.match(sceneSource, /createProjectionElementNodes\(slide\.elements/);
});

test("runtime image editing has no resource-specific lyric or slide drag implementation", () => {
  assert.doesNotMatch(shellSource, /function updateLyricImagePosition/);
  assert.doesNotMatch(shellSource, /function updateSlideImagePosition/);
});

test("legacy image compatibility fields have no separate runtime editing controls", () => {
  assert.doesNotMatch(shellSource, /function updateSongLyricSideImage/);
  assert.doesNotMatch(shellSource, /function updateLyricPageDraftSideImage/);
  assert.doesNotMatch(shellSource, /lyric-page-side-image-card/);
  assert.doesNotMatch(shellSource, /drawer-section lyric-side-image-card/);
  assert.doesNotMatch(dockSource, /slide-image-controls/);
  assert.doesNotMatch(dockSource, /updateSlideImage/);
  assert.doesNotMatch(dockSource, /normalizeLyricSideImage/);
  assert.doesNotMatch(dockSource, /editSlide\.textElements/);
  assert.match(dockSource, /\(page\.elements \|\| \[\]\)\.some/);
  assert.match(dockSource, /\(editSlide\.elements \|\| \[\]\)/);
});

test("lyric page migration derives missing page ids from the stable song id", () => {
  assert.match(shellSource, /normalizeLyricPages\(\s*lyrics,\s*song\?\.lyricPages,\s*defaultLinesPerPage,\s*song\?\.id,/);
  assert.match(shellSource, /createLegacyLyricPageId/);
});

test("whole-song lyric style sync delegates to canonical primary text elements", () => {
  const syncSection = shellSource.match(
    /function syncCurrentLyricPageStyleToAllSongPages[\s\S]*?function updateCurrentLyricPageStyle/
  )?.[0] || "";
  const toggleSection = shellSource.match(
    /function handleToggleFollowingLyricPosition[\s\S]*?function isLyricStyleSyncField/
  )?.[0] || "";
  const projectionUpdateSection = shellSource.match(
    /function updatePreviewProjectionElement[\s\S]*?function replacePreviewProjectionPageElements/
  )?.[0] || "";

  assert.match(syncSection, /synchronizePrimaryLyricTextElementLayout/);
  assert.doesNotMatch(syncSection, /extractLyricPageSyncStyle|extractLyricStyleFromPage|lyricStyle\s*:/);
  assert.doesNotMatch(syncSection, /globalElements/);
  assert.match(toggleSection, /nextValue[\s\S]*syncCurrentLyricPageStyleToAllSongPages/);
  assert.match(projectionUpdateSection, /getPrimaryLyricTextElement/);
  assert.match(projectionUpdateSection, /synchronizePrimaryLyricTextElementLayout/);
  assert.doesNotMatch(projectionUpdateSection, /setProgramSnapshot|setProjectionMode|setCurrentLyricIndex/);
});

test("background normalization persists the reserved background layer index", () => {
  const backgroundSection = shellSource.match(
    /const emptyBackground\s*=\s*\{[\s\S]*?function normalizeBackground[\s\S]*?\n\}/
  )?.[0] || "";

  assert.match(shellSource, /normalizeProjectionBackgroundLayerIndex/);
  assert.match(backgroundSection, /layerIndex:\s*0/);
  assert.match(backgroundSection, /layerIndex:\s*normalizeProjectionBackgroundLayerIndex\(background\)/);
});
