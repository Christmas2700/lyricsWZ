import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const shellSource = fs.readFileSync(new URL("../src/v5/ui/V5AppShell.jsx", import.meta.url), "utf8");
const dockSource = fs.readFileSync(new URL("../src/v5/ui/components/LyricsControlDock.jsx", import.meta.url), "utf8");

test("ordinary V5 editors use independent FloatingWindow identities", () => {
  assert.match(shellSource, /import FloatingWindow from "\.\/components\/FloatingWindow\.jsx"/);
  for (const windowId of [
    "song-editor",
    "settings",
    "lyric-page-editor",
    "song-library-search"
  ]) {
    assert.match(shellSource, new RegExp(`windowId="${windowId}"`));
  }
  assert.match(dockSource, /windowId="slide-editor"/);
});

test("ordinary editor sections are no longer mounted inside modal backdrops", () => {
  assert.doesNotMatch(shellSource, /showOutputSettingsModal && \(\s*<div className="modal-backdrop"/);
  assert.doesNotMatch(shellSource, /editingLyricPage && \(\s*<div className="modal-backdrop"/);
  assert.doesNotMatch(shellSource, /showJiyanPanel && \(\s*<div className="modal-backdrop"/);
});

test("song editor stays mounted independently from the active resource tab", () => {
  assert.doesNotMatch(shellSource, /showSongEditModal && activeResource === "songs"/);
});

test("dangerous operations retain explicit confirmation", () => {
  assert.match(shellSource, /window\.confirm\(`\u786e\u5b9a\u8981\u5220\u9664\u300a\$\{songToDelete\.title\}\u300b\u5417\uff1f`\)/);
  assert.match(shellSource, /window\.confirm\("\u786e\u5b9a\u8981\u64a4\u56de\u5f53\u524d\u9879\u76ee\u6700\u8fd1\u4e00\u6b21\u4fee\u6539\u5417\uff1f"\)/);
});

test("project selector and project manager remain full-page routes", () => {
  assert.match(shellSource, /projectViewMode === "booting"/);
  assert.match(shellSource, /shouldShowProjectGate/);
  assert.match(shellSource, /APP_ROUTES\.PROJECT_MANAGER/);
  assert.doesNotMatch(shellSource, /windowId="project-manager"/);
});

test("slide editor has independent visibility and no active-resource-only mount", () => {
  assert.match(shellSource, /showSlideEditor/);
  assert.match(dockSource, /showSlideEditor/);
  assert.doesNotMatch(dockSource, /activeResource === "slides" && editSlide && \(/);
});
