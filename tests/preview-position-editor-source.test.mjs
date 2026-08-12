import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const shellSource = readFileSync(resolve(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const dockSource = readFileSync(resolve(root, "src/v5/ui/components/LyricsControlDock.jsx"), "utf8");
const cssSource = readFileSync(resolve(root, "src/App.css"), "utf8");

test("V5 shell keeps Preview position editing directly available with isolated history", () => {
  assert.match(shellSource, /createPositionHistory/);
  assert.match(shellSource, /createPositionSaveScheduler/);
  assert.match(
    shellSource,
    /previewPositionEditing,\s*setPreviewPositionEditing\]\s*=\s*useState\(true\)/
  );
  assert.match(shellSource, /selectedPreviewNodeId/);
  assert.match(shellSource, /previewPositionHistoryRef/);
});

test("Preview content identity changes do not clear position selection or editing state", () => {
  assert.doesNotMatch(
    shellSource,
    /useEffect\(\(\) => \{\s*setSelectedPreviewNodeId\(null\);\s*setEditingPreviewNodeId\(null\);\s*\}, \[[\s\S]*?effectivePreviewState\.songId/
  );
});

test("drag handlers update Preview resource positions and schedule one 500ms save flush", () => {
  assert.match(shellSource, /handlePreviewPositionDragStart/);
  assert.match(shellSource, /handlePreviewPositionChange/);
  assert.match(shellSource, /handlePreviewPositionDragEnd/);
  assert.match(shellSource, /delayMs:\s*500/);
  assert.match(shellSource, /flush:\s*\(\)\s*=>\s*flushProjectSave\(\)/);
  assert.match(shellSource, /xPercent/);
  assert.match(shellSource, /yPercent/);
});

test("one shared adapter registry owns Preview text transactions", () => {
  for (const required of [
    "previewTextAdapters",
    "handlePreviewTextEditStart",
    "handlePreviewTextInput",
    "handlePreviewTextEditEnd",
    "handlePreviewTextEditCancel",
    "commitPendingPreviewTextEdit",
    "previewTextTransactionRef",
    "maskDeferredTextInWorkspace",
    "replaceLyricPageText",
    'markDeferredDirty(PREVIEW_TEXT_DIRTY_KEY)'
  ]) {
    assert.match(shellSource, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.doesNotMatch(shellSource, /LyricTextEditor|SlideTextEditor|NotificationTextEditor/);
});

test("text input updates Preview memory only and waits for approved save boundaries", () => {
  const inputHandler = shellSource.match(/function handlePreviewTextInput[\s\S]*?\n  }\n/)?.[0] || "";
  const closeHandler = shellSource.match(/handleAppCloseRequest[\s\S]*?\n  }\);/)?.[0] || "";

  assert.match(inputHandler, /adapter\.apply/);
  assert.match(inputHandler, /markDeferredDirty/);
  assert.doesNotMatch(inputHandler, /flushProjectSave|saveProject|setProgramSnapshot|commitProgramState/);
  assert.match(closeHandler, /commitPendingPreviewTextEdit/);
});

test("movement accepts finite center percentages without zero-through-one-hundred clamps", () => {
  const positionSection = shellSource.match(/function updatePreviewLyricPosition[\s\S]*?function handlePreviewPositionDragStart/)?.[0] || "";

  assert.match(positionSection, /Number\.isFinite/);
  assert.doesNotMatch(positionSection, /clampNumber\(position\?\.xPercent,\s*0,\s*100/);
  assert.doesNotMatch(positionSection, /clampNumber\(position\?\.yPercent,\s*0,\s*100/);
  assert.match(positionSection, /song-title|song-tag/);
  assert.match(positionSection, /slide-text/);
  assert.doesNotMatch(positionSection, /slide-group-title/);
});

test("position undo and redo are intercepted only by the console edit mode", () => {
  assert.match(shellSource, /previewPositionEditing[\s\S]*metaKey[\s\S]*ctrlKey[\s\S]*["']z["']/i);
  assert.match(shellSource, /handlePreviewPositionUndo/);
  assert.match(shellSource, /handlePreviewPositionRedo/);
  assert.match(shellSource, /isTypingTarget\(event\.target\)/);
});

test("only the console OutputWorkspace receives Preview editor callbacks", () => {
  const mounts = shellSource.match(/<OutputWorkspace[\s\S]*?\/>/g) || [];
  const consoleMount = mounts.find((mount) => /output="console"/.test(mount)) || "";
  const projectionMount = mounts.find((mount) => /output="projection"/.test(mount)) || "";

  assert.match(consoleMount, /previewPositionEditing=/);
  assert.match(consoleMount, /onPreviewPositionChange=/);
  assert.match(consoleMount, /editingPreviewNodeId=/);
  assert.match(consoleMount, /onPreviewTextInput=/);
  assert.doesNotMatch(projectionMount, /previewPosition|onPreviewPosition/);
  assert.doesNotMatch(projectionMount, /previewText|onPreviewText/);
});

test("ordinary slide text controls write element positions without title semantics", () => {
  const ordinaryTextFieldset = dockSource.match(/title=\{`普通文本 \$\{index \+ 1\}`\}[\s\S]*?\/>/)?.[0] || "";

  assert.match(ordinaryTextFieldset, /updateSlideTextElementStyle/);
  assert.match(ordinaryTextFieldset, /showPositionSliders/);
  assert.match(ordinaryTextFieldset, /showVerticalPosition=\{false\}/);
  assert.doesNotMatch(dockSource, /title="幻灯片标题"|title="幻灯片内容"/);
});

test("Preview editor styles scope hit regions selection and center guides to the overlay", () => {
  assert.match(cssSource, /\.preview-position-editor\s*\{/);
  assert.match(cssSource, /\.preview-position-hit-region\s*\{/);
  assert.match(cssSource, /\.preview-position-hit-region\.is-selected/);
  assert.match(cssSource, /\.preview-position-guide-x/);
  assert.match(cssSource, /\.preview-position-guide-y/);
  assert.match(cssSource, /\.preview-position-edit-toggle\.is-active/);
  assert.match(cssSource, /\[data-auto-size-text\]/);
  assert.match(cssSource, /\.preview-position-hit-region\.is-editing/);
  assert.match(cssSource, /\[data-preview-text-editing\]/);
  assert.match(cssSource, /\[data-preview-empty-text\]/);
  assert.match(cssSource, /\[data-preview-empty-text-helper\]/);
  assert.match(cssSource, /\.preview-position-editor\s*\{[\s\S]*?pointer-events:\s*none/);
  assert.match(cssSource, /\.preview-position-hit-region\s*\{[\s\S]*?pointer-events:\s*auto/);
  assert.doesNotMatch(cssSource, /preview-position-(?:resize|corner|edge)-handle/);
  assert.doesNotMatch(cssSource, /\.projector-only[^\n,{]*\.preview-position-editor/);
});
