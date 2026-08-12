# Preview Position Drag Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Preview-only transparent editor for dragging lyric, slide-title, and slide-content nodes in the fixed 1920×1080 logical stage while preserving frozen Program and second-screen output.

**Architecture:** Pure geometry/history helpers provide deterministic coordinate conversion, snapping, bounds, and ten-step undo. A `PreviewPositionEditor` overlay is mounted only inside the Preview frame. `V5AppShell` maps editor updates to existing lyric-page and slide style state, while the existing scene composer consumes `xPercent/yPercent` with `verticalPosition` fallback. Existing project persistence remains authoritative; position gestures only request a debounced flush after 500ms.

**Tech Stack:** React 19, Vite 8, Node test runner, Electron 42, CSS.

---

### Task 1: Logical-stage geometry helpers

**Files:**
- Create: `src/v5/ui/previewPositionEditor.js`
- Create: `src/v5/ui/previewPositionEditor.test.js`

- [ ] **Step 1: Write failing tests for coordinate conversion, dynamic snapping, bounds, and percent conversion**

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  clampNodePosition,
  clientPointToStagePoint,
  nodePositionToPercent,
  snapNodePositionToStageCenter
} from "./previewPositionEditor.js";

test("maps Preview client coordinates into the logical stage", () => {
  assert.deepEqual(clientPointToStagePoint({ clientX: 500, clientY: 300 }, { left: 20, top: 30, width: 960, height: 540 }, { width: 1920, height: 1080 }), { x: 960, y: 540 });
});

test("snaps the node center using a screen-pixel threshold converted by scale", () => {
  assert.deepEqual(snapNodePositionToStageCenter({ x: 555, y: 345, width: 800, height: 360 }, { width: 1920, height: 1080 }, 0.5), { x: 560, y: 360, guideX: true, guideY: true });
});

test("allows no more than twenty logical pixels beyond each edge", () => {
  assert.deepEqual(clampNodePosition({ x: -90, y: 1000, width: 400, height: 200 }, { width: 1920, height: 1080 }), { x: -20, y: 900 });
});

test("converts the node center into xPercent and yPercent", () => {
  assert.deepEqual(nodePositionToPercent({ x: 560, y: 360, width: 800, height: 360 }, { width: 1920, height: 1080 }), { xPercent: 50, yPercent: 50 });
});
```

- [ ] **Step 2: Run tests and confirm RED**

Run: `node --test src/v5/ui/previewPositionEditor.test.js`

Expected: FAIL because `previewPositionEditor.js` does not exist.

- [ ] **Step 3: Implement the pure geometry API**

```js
export const PREVIEW_SNAP_SCREEN_PX = 14;
export const PREVIEW_OVERFLOW_PX = 20;

export function clientPointToStagePoint(point, rect, stage) {
  const rectWidth = Math.max(1, Number(rect?.width) || 0);
  const rectHeight = Math.max(1, Number(rect?.height) || 0);
  return {
    x: (Number(point?.clientX) - Number(rect?.left || 0)) * (Number(stage?.width) / rectWidth),
    y: (Number(point?.clientY) - Number(rect?.top || 0)) * (Number(stage?.height) / rectHeight)
  };
}

export function clampNodePosition(node, stage) {
  return {
    x: Math.min(Number(stage.width) + PREVIEW_OVERFLOW_PX - Number(node.width), Math.max(-PREVIEW_OVERFLOW_PX, Number(node.x))),
    y: Math.min(Number(stage.height) + PREVIEW_OVERFLOW_PX - Number(node.height), Math.max(-PREVIEW_OVERFLOW_PX, Number(node.y)))
  };
}

export function snapNodePositionToStageCenter(node, stage, scale) {
  const threshold = PREVIEW_SNAP_SCREEN_PX / Math.max(Number(scale) || 0, Number.EPSILON);
  const targetX = Number(stage.width) / 2 - Number(node.width) / 2;
  const targetY = Number(stage.height) / 2 - Number(node.height) / 2;
  const guideX = Math.abs(Number(node.x) - targetX) <= threshold;
  const guideY = Math.abs(Number(node.y) - targetY) <= threshold;
  return { x: guideX ? targetX : Number(node.x), y: guideY ? targetY : Number(node.y), guideX, guideY };
}

export function nodePositionToPercent(node, stage) {
  return {
    xPercent: ((Number(node.x) + Number(node.width) / 2) / Number(stage.width)) * 100,
    yPercent: ((Number(node.y) + Number(node.height) / 2) / Number(stage.height)) * 100
  };
}
```

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run: `node --test src/v5/ui/previewPositionEditor.test.js`

Expected: 4 passing tests.

### Task 2: Ten-step position history and 500ms flush scheduling

**Files:**
- Modify: `src/v5/ui/previewPositionEditor.js`
- Modify: `src/v5/ui/previewPositionEditor.test.js`

- [ ] **Step 1: Add failing tests for history capacity, undo/redo, redo clearing, and timer reset**

```js
test("position history keeps ten gestures and supports undo and redo", () => {
  const history = createPositionHistory(10);
  for (let index = 0; index < 12; index += 1) history.push({ id: String(index), before: index, after: index + 1 });
  assert.equal(history.undo().id, "11");
  assert.equal(history.redo().id, "11");
  assert.equal(history.getState().undo.length, 10);
});

test("a new gesture clears redo", () => {
  const history = createPositionHistory(10);
  history.push({ id: "a" });
  history.undo();
  history.push({ id: "b" });
  assert.equal(history.redo(), null);
});

test("position save scheduler flushes once five hundred milliseconds after the last gesture", async () => {
  const calls = [];
  const scheduler = createPositionSaveScheduler({ delayMs: 500, flush: () => calls.push("flush"), setTimer: fakeSetTimer, clearTimer: fakeClearTimer });
  scheduler.schedule();
  scheduler.schedule();
  await runLatestTimer();
  assert.deepEqual(calls, ["flush"]);
});
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `node --test src/v5/ui/previewPositionEditor.test.js`

Expected: FAIL because the history and scheduler exports are missing.

- [ ] **Step 3: Implement `createPositionHistory` and `createPositionSaveScheduler`**

The history stores immutable gesture records, truncates the undo stack to ten, and clears redo on push. The scheduler owns one timer, clears it before rescheduling, calls the supplied `flush` at 500ms, and exposes `cancel()` for unmount cleanup.

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run: `node --test src/v5/ui/previewPositionEditor.test.js`

Expected: all geometry, history, and scheduler tests pass.

### Task 3: Compatible xPercent/yPercent scene geometry

**Files:**
- Modify: `src/utils/slideTextStyle.js`
- Modify: `src/utils/slideTextStyle.test.js`
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/v5/stage/stageEngine.test.js`

- [ ] **Step 1: Add failing tests proving x/y priority and verticalPosition fallback**

```js
test("slide styles prefer xPercent and yPercent while retaining verticalPosition", () => {
  const styles = buildSlideTextStyles({ slideTitle: { xPercent: 25, yPercent: 30, verticalPosition: 70 } }, fallbackStyle, String);
  assert.equal(styles.title.left, "25%");
  assert.equal(styles.title.top, "30%");
});

test("slide styles fall back to verticalPosition when yPercent is absent", () => {
  const styles = buildSlideTextStyles({ slideTitle: { verticalPosition: 70 } }, fallbackStyle, String);
  assert.equal(styles.title.top, "70%");
});
```

Add stage-engine expectations that lyric nodes read page `lyricStyle.lyricMain.xPercent/yPercent` and slide nodes read `slide.style.slideTitle/slideContent.xPercent/yPercent`, converting element centers to logical x/y.

- [ ] **Step 2: Run focused style and stage tests and confirm RED**

Run: `node --test src/utils/slideTextStyle.test.js src/v5/stage/stageEngine.test.js`

Expected: new coordinate assertions fail against fixed geometry and vertical-only styles.

- [ ] **Step 3: Implement compatible normalization and scene geometry**

Use helpers that clamp percentages to 0–100, prefer `yPercent`, and fall back to `verticalPosition`. Preserve the legacy field in normalized objects. Calculate node top-left from its fixed width/height and center percentage. Snapshot scenes resolve styles from the frozen snapshot; live Preview scenes resolve current resource styles.

- [ ] **Step 4: Run focused tests and confirm GREEN**

Run: `node --test src/utils/slideTextStyle.test.js src/v5/stage/stageEngine.test.js src/v5/runtime/projectionRuntimeAdapter.test.js`

Expected: all focused tests pass and legacy snapshot tests remain green.

### Task 4: Preview-only overlay component

**Files:**
- Create: `src/v5/ui/components/PreviewPositionEditor.jsx`
- Create: `src/v5/ui/components/PreviewPositionEditor.test.js`
- Modify: `src/v5/ui/components/OutputWorkspace.jsx`
- Modify: `src/v5/outputs/StageOutputView.jsx`

- [ ] **Step 1: Add failing component/source-contract tests**

Test that the overlay returns no interactive hit regions when disabled, renders lyric/title/content hit regions when enabled, stops pointer propagation, emits logical node positions, and is only passed into `PreviewOutputFrame`. Assert that Program and Projection frames receive no editor props.

- [ ] **Step 2: Run focused tests and confirm RED**

Run: `node --test src/v5/ui/components/PreviewPositionEditor.test.js src/v5/outputs/outputContracts.test.js`

Expected: FAIL because the component and Preview-only editor slot do not exist.

- [ ] **Step 3: Implement the overlay**

`PreviewPositionEditor` receives `enabled`, `stageSnapshot`, `selectedNodeId`, `onSelectionChange`, `onDragStart`, `onPositionChange`, and `onDragEnd`. It renders inside the scaled `projection-frame`, uses pointer capture, maps client points with the stage frame rect, clamps and snaps the node, and renders selection plus guide lines. `StageOutputView` accepts an optional `stageOverlay` child placed after normal Preview content; only `OutputWorkspace` Preview passes it.

- [ ] **Step 4: Run focused tests and confirm GREEN**

Run: `node --test src/v5/ui/components/PreviewPositionEditor.test.js src/v5/outputs/outputContracts.test.js`

Expected: Preview-only editor tests pass.

### Task 5: V5 shell state mapping, XY controls, history, and save flush

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Create: `tests/preview-position-editor-source.test.mjs`

- [ ] **Step 1: Add failing source and behavior contracts**

Assert that the Preview header has a default-off “位置编辑” button; lyric updates write the current page `lyricMain.xPercent/yPercent`; slide title/content updates write their matching style objects; drag start captures one history record; drag end pushes one gesture and schedules the 500ms flush; edit-mode Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z bypass typing targets and stop propagation; slide title/content `StyleFieldset` instances enable XY sliders and disable duplicate vertical controls.

- [ ] **Step 2: Run the focused contracts and confirm RED**

Run: `node --test tests/preview-position-editor-source.test.mjs src/v5/ui/previewPositionEditor.test.js`

Expected: FAIL because shell wiring and UI controls are absent.

- [ ] **Step 3: Implement shell wiring**

Add default-off editor state and selected node state. Map lyric node drags to the active Preview song/page and slide node roles to the current Preview slide draft. Update state during dragging without sending projection. At drag end push one before/after gesture and call the position-save scheduler. Apply undo/redo through the same state mapper. Cleanup timers on unmount. Pass editor props only to the console `OutputWorkspace` Preview pane.

- [ ] **Step 4: Make manual XY inputs use the same fields**

For lyric and slide style fieldsets, show `xPercent/yPercent`. New changes write these fields. Keep `verticalPosition` data untouched and only use it as a read fallback.

- [ ] **Step 5: Run focused tests and confirm GREEN**

Run: `node --test tests/preview-position-editor-source.test.mjs src/v5/ui/previewPositionEditor.test.js src/utils/slideTextStyle.test.js src/v5/stage/stageEngine.test.js`

Expected: all focused editor contracts pass.

### Task 6: Preview editor styling

**Files:**
- Modify: `src/App.css`

- [ ] **Step 1: Add CSS contract assertions to the source test**

Require selectors for `.preview-position-editor`, `.preview-position-hit-region`, `.is-selected`, `.preview-position-guide-x`, and `.preview-position-guide-y`, with Preview-only pointer-event behavior and no projector selectors.

- [ ] **Step 2: Run contract and confirm RED**

Run: `node --test tests/preview-position-editor-source.test.mjs`

Expected: FAIL because the editor selectors do not exist.

- [ ] **Step 3: Add scoped CSS**

The overlay fills the fixed logical stage. Hit regions are transparent with a visible cyan outline only when selected/hovered. Center guides are one logical pixel, cyan, and pointer-transparent. The mode button uses existing small secondary button styling with an active modifier.

- [ ] **Step 4: Run contract and confirm GREEN**

Run: `node --test tests/preview-position-editor-source.test.mjs`

Expected: PASS.

### Task 7: Full verification in Electron

**Files:**
- Verify only; repair only files already listed if a failing test exposes a defect.

- [ ] **Step 1: Run the complete automated test suite**

Run: `npm test`

Expected: zero failed tests.

- [ ] **Step 2: Run the production build**

Run: `npm run build`

Expected: Vite build exits 0.

- [ ] **Step 3: Start the actual Electron app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Expected: Vite and Electron start, the console opens, and no browser is used as evidence.

- [ ] **Step 4: Verify the requested behavior in Electron**

Check Preview edit off/on, lyric drag, slide title drag, slide content drag, guides, center snap, XY bidirectional sync, ten-step undo/redo, 500ms save, re-send behavior, restart persistence, frozen Projection, second-screen output, Dock dragging, split bars, lyric paging, and black projection output.

- [ ] **Step 5: Inspect the final diff**

Run: `git diff --check && git status --short && git diff --stat`

Expected: no whitespace errors; only planned feature files plus pre-existing user changes are present.
