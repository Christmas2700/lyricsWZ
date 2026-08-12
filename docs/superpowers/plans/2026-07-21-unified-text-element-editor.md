# Unified Text Element Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fixed Preview text hit boxes with one shared, DOM-measured editor that selects, moves, and edits every author-editable text element while preserving center positions and existing Program/Projection behavior.

**Architecture:** Scene nodes carry a center anchor and editable-text metadata but no persisted width or height. The existing `PreviewPositionEditor` becomes the single interaction controller: it measures the actual Preview DOM, draws glyph-bound selections and guides, and temporarily enables the real rendered node as `contentEditable`. Pure content adapters update existing song, lyric-page, slide, notification, title, and group state; a keyed deferred-dirty channel prevents text keystrokes from triggering database writes while leaving ordinary autosave unchanged.

**Tech Stack:** React 19, Vite 8, Node test runner, DOM `Range`, `ResizeObserver`, Electron 42, existing JSON project persistence.

---

## File map

- `src/v5/ui/previewPositionEditor.js`: shared interaction reducer, center conversion, snapping, and glyph-based clamping.
- `src/v5/ui/renderedTextMeasurement.js`: DOM range collection and screen-to-stage glyph measurement.
- `src/v5/ui/previewTextContent.js`: lyric segment/page-reference updates and persistence masking.
- `src/v5/stage/sceneComposer.js`: center-anchored intrinsic text nodes and editable adapter metadata.
- `src/v5/render/sceneNodes.js`: intrinsic center geometry render styles.
- `src/v5/render/RenderRoot.jsx`: Preview-only interaction on the real rendered text DOM.
- `src/v5/ui/components/PreviewPositionEditor.jsx`: one controller for select, drag, edit, measure, cancel, outside click, and shortcuts.
- `src/v5/ui/components/OutputWorkspace.jsx`: mounts the editor around console Preview only.
- `src/v5/ui/V5AppShell.jsx`: resource adapters, transaction lifecycle, synchronization, and save boundaries.
- `src/utils/dirtySaveCoordinator.js`: keyed deferred-dirty support without changing ordinary debounce.
- `src/App.css`: intrinsic text and explicit move/edit presentation.

### Task 1: Replace fixed-box geometry with center and glyph geometry

**Files:**
- Modify: `src/v5/ui/previewPositionEditor.js:1-223`
- Modify: `src/v5/ui/previewPositionEditor.test.js:1-180`

- [ ] **Step 1: Write failing center, glyph-limit, snap, and mode tests**

```js
import {
  clampCenterToVisibleGlyphs,
  createPreviewTextInteractionState,
  percentToStageCenter,
  stageCenterToPercent,
  transitionPreviewTextInteraction
} from "./previewPositionEditor.js";

test("center percentages can leave 0..100 while glyphs remain visible", () => {
  assert.deepEqual(
    stageCenterToPercent({ x: -39, y: 540 }, { width: 1920, height: 1080 }),
    { xPercent: -2.03125, yPercent: 50 }
  );
  assert.deepEqual(
    percentToStageCenter({ xPercent: 102, yPercent: 50 }, { width: 1920, height: 1080 }),
    { x: 1958.4, y: 540 }
  );
});

test("glyph clamping leaves one logical pixel on the stage", () => {
  assert.deepEqual(
    clampCenterToVisibleGlyphs(
      { x: -500, y: 2000 },
      { left: -80, top: -30, right: 80, bottom: 30 },
      { width: 1920, height: 1080 }
    ),
    { x: -79, y: 1109 }
  );
});

test("move and edit are distinct shared modes", () => {
  let state = createPreviewTextInteractionState();
  state = transitionPreviewTextInteraction(state, { type: "SELECT", nodeId: "lyric-1" });
  state = transitionPreviewTextInteraction(state, { type: "START_DRAG" });
  assert.equal(state.mode, "dragging");
  state = transitionPreviewTextInteraction(state, { type: "END_DRAG" });
  state = transitionPreviewTextInteraction(state, { type: "START_EDIT", nodeId: "lyric-1" });
  assert.equal(state.mode, "editing");
  assert.equal(transitionPreviewTextInteraction(state, { type: "START_DRAG" }).mode, "editing");
});
```

Replace the `PREVIEW_OVERFLOW_PX` assertion with separate left, right, top, bottom, and corner cases. Add a center-snap case proving that movement leaves the snap as soon as the candidate exceeds the screen-pixel threshold.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/ui/previewPositionEditor.test.js
```

Expected: FAIL because the new helpers do not exist and the old 20-pixel clamp remains.

- [ ] **Step 3: Implement the shared pure model**

Remove `PREVIEW_OVERFLOW_PX`, `clampNodePosition`, and width/height-based percent conversion. Add:

```js
export const PREVIEW_VISIBLE_GLYPH_EPSILON = 1;
export const PREVIEW_DRAG_THRESHOLD_SCREEN_PX = 4;

export function stageCenterToPercent(center, stage = {}) {
  const width = positiveNumber(stage.width, PREVIEW_STAGE_WIDTH);
  const height = positiveNumber(stage.height, PREVIEW_STAGE_HEIGHT);
  return {
    xPercent: finiteNumber(center?.x) / width * 100,
    yPercent: finiteNumber(center?.y) / height * 100
  };
}

export function percentToStageCenter(position, stage = {}) {
  const width = positiveNumber(stage.width, PREVIEW_STAGE_WIDTH);
  const height = positiveNumber(stage.height, PREVIEW_STAGE_HEIGHT);
  return {
    x: finiteNumber(position?.xPercent) / 100 * width,
    y: finiteNumber(position?.yPercent) / 100 * height
  };
}

export function clampCenterToVisibleGlyphs(center, glyphBounds, stage = {}, epsilon = 1) {
  const width = positiveNumber(stage.width, PREVIEW_STAGE_WIDTH);
  const height = positiveNumber(stage.height, PREVIEW_STAGE_HEIGHT);
  return {
    x: clamp(finiteNumber(center?.x), epsilon - finiteNumber(glyphBounds?.right), width - epsilon - finiteNumber(glyphBounds?.left)),
    y: clamp(finiteNumber(center?.y), epsilon - finiteNumber(glyphBounds?.bottom), height - epsilon - finiteNumber(glyphBounds?.top))
  };
}

export function snapCenterToStageCenter(center, stage = {}, previewScale = 1) {
  const width = positiveNumber(stage.width, PREVIEW_STAGE_WIDTH);
  const height = positiveNumber(stage.height, PREVIEW_STAGE_HEIGHT);
  const threshold = PREVIEW_SNAP_SCREEN_PX / positiveNumber(previewScale, 1);
  const guideX = Math.abs(finiteNumber(center?.x) - width / 2) <= threshold;
  const guideY = Math.abs(finiteNumber(center?.y) - height / 2) <= threshold;
  return {
    x: guideX ? width / 2 : finiteNumber(center?.x),
    y: guideY ? height / 2 : finiteNumber(center?.y),
    guideX,
    guideY
  };
}
```

Implement `createPreviewTextInteractionState()` and `transitionPreviewTextInteraction()` with only `idle`, `selected`, `dragging`, and `editing`. Ignore `START_DRAG` while editing. Change `getEditablePreviewNodes` to require `editableText.adapterKey` plus finite `centerX/centerY`; do not hard-code lyric/title/content roles.

- [ ] **Step 4: Run and confirm GREEN**

Run the same test command. Expected: all new geometry, history, and state tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/v5/ui/previewPositionEditor.js src/v5/ui/previewPositionEditor.test.js
git commit -m "refactor: use glyph bounds for preview text movement"
```

### Task 2: Emit intrinsic center-anchored text scene nodes

**Files:**
- Modify: `src/v5/stage/sceneComposer.js:4-468`
- Modify: `src/v5/stage/stageEngine.test.js:290-443`
- Modify: `src/v5/render/sceneNodes.js:1-132`
- Create: `src/v5/render/sceneNodes.test.js`

- [ ] **Step 1: Write failing stage and render-node contracts**

Change lyric expectations to:

```js
assert.deepEqual(snapshot.scene.nodes[0], {
  id: "lyric-song-1-0",
  kind: "lyric",
  centerX: 480,
  centerY: 810,
  autoSize: true,
  editableText: { adapterKey: "lyric", text: "Move this lyric" },
  lines: ["Move this lyric"]
});
```

Add equivalent slide title/content, song title/tag, and slide-group-title cases. Assert countdown has no `editableText`. Create:

```js
test("intrinsic text geometry is centered without fixed dimensions", () => {
  assert.deepEqual(createGeometryStyle({ centerX: 480, centerY: 810, autoSize: true }), {
    position: "absolute",
    left: "480px",
    top: "810px",
    width: "max-content",
    height: "max-content",
    transform: "translate(-50%, -50%)"
  });
});
```

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/stage/stageEngine.test.js src/v5/render/sceneNodes.test.js
```

Expected: fixed `x/y/width/height` nodes violate the new contract.

- [ ] **Step 3: Implement center anchors and text metadata**

Replace fixed editable geometry with:

```js
function resolveTextAnchor(style, fallbackXPercent, fallbackYPercent) {
  const xPercent = resolveFinitePercent(style?.xPercent ?? style?.x, fallbackXPercent);
  const yPercent = resolveFinitePercent(style?.yPercent ?? style?.y ?? style?.verticalPosition, fallbackYPercent);
  return {
    centerX: STAGE_WIDTH * xPercent / 100,
    centerY: STAGE_HEIGHT * yPercent / 100,
    autoSize: true
  };
}

function resolveFinitePercent(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function createEditableTextMetadata(adapterKey, text) {
  return { adapterKey, text: String(text ?? "") };
}
```

Use legacy visual-center fallbacks derived from the current boxes. Map existing font family, font size, line height, weight, letter spacing, alignment, and color into JSON-safe node `style`. For group titles, prefer `xPercent/yPercent` and fall back to legacy `x/y`. Never clamp centers to `0..100`.

In `sceneNodes.js`, add `centerX`, `centerY`, and `autoSize` to structural keys. Return the intrinsic style shown in the test and preserve `autoSize: safeNode.autoSize === true` on the mapped render node for Task 4 to expose as a DOM attribute. Keep countdown/media fixed geometry unchanged.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused command. Expected: snapshots remain frozen/serializable and only author-editable text uses intrinsic centers.

- [ ] **Step 5: Commit**

```bash
git add src/v5/stage/sceneComposer.js src/v5/stage/stageEngine.test.js src/v5/render/sceneNodes.js src/v5/render/sceneNodes.test.js
git commit -m "feat: compose intrinsic editable text nodes"
```

### Task 3: Measure actual glyphs in logical-stage coordinates

**Files:**
- Create: `src/v5/ui/renderedTextMeasurement.js`
- Create: `src/v5/ui/renderedTextMeasurement.test.js`

- [ ] **Step 1: Write failing rectangle-union tests**

```js
test("converts rendered ranges into center-relative logical bounds", () => {
  assert.deepEqual(
    screenRectsToRelativeGlyphBounds(
      [{ left: 440, top: 280, right: 560, bottom: 300 }],
      { left: 20, top: 30, width: 960, height: 540 },
      { x: 960, y: 540 },
      { width: 1920, height: 1080 }
    ),
    { left: -120, top: -40, right: 120, bottom: 0 }
  );
});

test("returns null for empty or non-finite ranges", () => {
  assert.equal(screenRectsToRelativeGlyphBounds([], stageRect, center, stage), null);
});
```

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/ui/renderedTextMeasurement.test.js
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement DOM range measurement**

Export `getRenderedTextRangeRects(element)`, `screenRectsToRelativeGlyphBounds(rects, stageRect, center, stage)`, and `measureRenderedText(element, stageElement, center, stage)`. Walk text nodes with `createTreeWalker`, create a `Range` for each, collect finite non-empty `getClientRects()`, union them, convert by stage scale, then subtract the stored center. Use `globalThis.NodeFilter?.SHOW_TEXT ?? 4` so Node tests do not require browser globals.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused test. Expected: scale conversion, multi-line union, empty ranges, and invalid rectangles pass.

- [ ] **Step 5: Commit**

```bash
git add src/v5/ui/renderedTextMeasurement.js src/v5/ui/renderedTextMeasurement.test.js
git commit -m "feat: measure rendered preview glyph bounds"
```

### Task 4: Make the real Preview text DOM opt-in interactive

**Files:**
- Modify: `src/v5/render/RenderRoot.jsx:17-276`
- Modify: `src/v5/render/RenderRoot.test.js`
- Modify: `src/v5/ui/components/PreviewOutput.jsx:1-12`
- Modify: `src/v5/outputs/outputContracts.test.js:187-242`

- [ ] **Step 1: Add failing Preview-only interaction tests**

Pass a `nodeInteraction` whose `getNodeProps` returns `contentEditable`, `suppressContentEditableWarning`, and `data-preview-text-editing` for one lyric node. Assert those attributes render only with that prop. Extend output contracts so only `PreviewOutput` forwards `nodeInteraction`; Program and Projection clients never accept it.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/render/RenderRoot.test.js src/v5/outputs/outputContracts.test.js
```

Expected: current render root ignores interaction props.

- [ ] **Step 3: Implement opt-in interaction props**

Use signatures:

```jsx
export function RenderRoot({ renderResult, rhythmSettings, className = "", nodeInteraction = null })
export function RenderNodeView({ node, index = 0, nodeInteraction = null })
```

For lyric/text only:

```jsx
const interactionProps = nodeInteraction?.enabled === true
  && typeof nodeInteraction.getNodeProps === "function"
    ? nodeInteraction.getNodeProps(node) || {}
    : {};
```

Split `interactionProps.style` from the remaining interaction attributes and merge it into the existing geometry/style object:

```jsx
const { style: interactionStyle = {}, ...interactionAttributes } = interactionProps;
const nodeProps = {
  "data-v5-render-node": kind,
  "data-node-id": normalizeText(safeNode.id, ""),
  "data-node-index": index,
  "data-auto-size-text": safeNode.autoSize === true || undefined,
  ...interactionAttributes,
  style: { ...style, ...interactionStyle }
};
```

This must not replace `left/top/transform` while enabling pointer events. Forward `nodeInteraction` only through `src/v5/ui/components/PreviewOutput.jsx`.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused command. Expected: console Preview can opt in; normal Preview, Program, and Projection remain pointer-free.

- [ ] **Step 5: Commit**

```bash
git add src/v5/render/RenderRoot.jsx src/v5/render/RenderRoot.test.js src/v5/ui/components/PreviewOutput.jsx src/v5/outputs/outputContracts.test.js
git commit -m "feat: expose preview-only text interaction"
```

### Task 5: Refactor the existing overlay into one shared editor controller

**Files:**
- Modify: `src/v5/ui/components/PreviewPositionEditor.jsx:1-210`
- Modify: `src/v5/ui/components/PreviewPositionEditor.test.js:1-75`
- Modify: `src/v5/ui/components/OutputWorkspace.jsx:9-158`

- [ ] **Step 1: Write failing component/source contracts**

Assert one `PreviewPositionEditor` supplies `nodeInteraction` and `stageOverlay`; source contains `ResizeObserver`, `document.fonts`, `onDoubleClick`, `contentEditable`, outside click, and cancel/commit shortcuts. Assert it contains no `resize-handle`, `corner-handle`, `edge-handle`, or `onResize`.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/ui/components/PreviewPositionEditor.test.js src/v5/outputs/outputContracts.test.js
```

Expected: current overlay only renders fixed transparent drag boxes.

- [ ] **Step 3: Implement the render-prop controller**

Keep the component name. Accept `editingNodeId`, `textValues`, `measureRevision`, edit callbacks, existing position callbacks, and `children`. Return:

```jsx
return children({
  nodeInteraction: {
    enabled,
    editingNodeId,
    getNodeProps(node) {
      if (!node?.props?.editableText?.adapterKey) return {};
      const editing = node.id === editingNodeId;
      return {
        contentEditable: editing || undefined,
        suppressContentEditableWarning: editing || undefined,
        "data-preview-text-editing": editing || undefined,
        onInput: editing ? (event) => onTextInput?.(node.id, event.currentTarget.innerText) : undefined,
        onKeyDown: editing ? createEditingKeyHandler(node.id) : undefined,
        onBlur: editing ? () => onEditEnd?.(node.id, "blur") : undefined,
        style: editing ? { pointerEvents: "auto" } : undefined
      };
    }
  },
  stageOverlay: renderOverlay()
});
```

Measure the actual sibling `[data-node-id]` nodes with Task 3 helpers. Store only runtime glyph bounds. Re-measure on mount, `ResizeObserver`, `document.fonts.loadingdone`, text/style changes, and `measureRevision`. Disconnect all listeners on cleanup.

Single pointer down selects; movement starts only after the 4-screen-pixel threshold. Double click calls edit start and never starts a drag. While editing, the overlay hit region becomes pointer-transparent. `Esc` cancels; `Ctrl/Cmd+Enter` and outside pointer down end. After `Esc`, measure on two animation frames so the restored DOM has laid out.

- [ ] **Step 4: Mount it around console Preview only**

```jsx
<PreviewPositionEditor {...previewTextEditorProps}>
  {({ nodeInteraction, stageOverlay }) => (
    <PreviewOutputFrame
      className={className}
      viewport={viewport}
      outputSettings={outputSettings}
      stageOverlay={stageOverlay}
    >
      <PreviewOutput
        stageSnapshot={previewStageSnapshot ?? stageSnapshot}
        rhythmSettings={rhythmSettings}
        nodeInteraction={nodeInteraction}
      />
    </PreviewOutputFrame>
  )}
</PreviewPositionEditor>
```

Do not add editor props to Program or Projection branches.

- [ ] **Step 5: Run and confirm GREEN**

Run the focused tests. Expected: one controller owns select, move, edit, measurement, keyboard, and outside-click behavior.

- [ ] **Step 6: Commit**

```bash
git add src/v5/ui/components/PreviewPositionEditor.jsx src/v5/ui/components/PreviewPositionEditor.test.js src/v5/ui/components/OutputWorkspace.jsx src/v5/outputs/outputContracts.test.js
git commit -m "feat: add shared preview text editor controller"
```

### Task 6: Add stable lyric-page updates and persistence masks

**Files:**
- Create: `src/v5/ui/previewTextContent.js`
- Create: `src/v5/ui/previewTextContent.test.js`

- [ ] **Step 1: Write failing lyric stability and mask tests**

```js
test("lyric editing changes references without rebuilding pages", () => {
  const result = replaceLyricPageText({
    lyrics: ["old", "later"],
    pages: [
      { id: "page-a", startIndex: 0, lineIndexes: [0], lyricStyle: { lyricMain: { xPercent: 40 } } },
      { id: "page-b", startIndex: 1, lineIndexes: [1], sideImage: { enabled: true } }
    ],
    pageIndex: 0,
    text: "new first\nnew second"
  });
  assert.deepEqual(result.lyrics, ["new first", "new second", "later"]);
  assert.deepEqual(result.pages.map((page) => page.id), ["page-a", "page-b"]);
  assert.deepEqual(result.pages.map((page) => page.lineIndexes), [[0, 1], [2]]);
  assert.equal(result.pages[0].lyricStyle.lyricMain.xPercent, 40);
  assert.equal(result.pages[1].sideImage.enabled, true);
  assert.equal(result.activePageIndex, 0);
});
```

Add shrinking, non-contiguous unselected-line preservation, unchanged page-object identity, and mask tests for lyric, slide title/content, song title/tag, and slide-group title.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/v5/ui/previewTextContent.test.js
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement stable replacement and masking**

Export `splitEditableLines`, `replaceLyricPageText`, and `maskDeferredTextInWorkspace`. Iterate the original lyrics once, replace selected indexes in order, remove surplus selected indexes, insert extra edited lines after the last selected index, and record an old-to-new index map. Map the existing page array without generating IDs:

```js
const nextPages = pages.map((page, index) => {
  const nextIndexes = index === pageIndex
    ? editedPageIndexes
    : page.lineIndexes.map((lineIndex) => oldToNew.get(lineIndex)).filter(Number.isInteger);
  const nextStartIndex = nextIndexes[0] ?? page.startIndex;
  if (arraysEqual(nextIndexes, page.lineIndexes) && nextStartIndex === page.startIndex) return page;
  return { ...page, startIndex: nextStartIndex, lineIndexes: nextIndexes };
});
```

Preserve page ID, order, styles, images, active index, and all unrelated fields. Never call `buildDefaultLyricPages`. `maskDeferredTextInWorkspace` returns a persistence-only clone with `beforePersistedValue`; it never mutates the live UI state.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused test. Expected: growth/shrink and every mask target pass.

- [ ] **Step 5: Commit**

```bash
git add src/v5/ui/previewTextContent.js src/v5/ui/previewTextContent.test.js
git commit -m "feat: add shared preview text content adapters"
```

### Task 7: Add a deferred-text dirty channel

**Files:**
- Modify: `src/utils/dirtySaveCoordinator.js:3-135`
- Modify: `src/utils/dirtySaveCoordinator.test.js:1-214`

- [ ] **Step 1: Write failing targeted persistence tests**

```js
test("deferred text does not schedule a write", () => {
  coordinator.markDeferredDirty("preview-text");
  assert.equal(timers.pending.length, 0);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["preview-text"]);
});

test("ordinary dirtiness still autosaves while text remains deferred", async () => {
  coordinator.markDeferredDirty("preview-text");
  coordinator.markDirty();
  assert.equal(timers.pending.length, 1);
  await timers.runLatest();
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["preview-text"]);
  assert.equal(coordinator.getState().status, "pending");
});
```

Add commit-and-flush, cancel-only-this-key, reset, failure, and in-flight cases.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test src/utils/dirtySaveCoordinator.test.js
```

Expected: deferred methods do not exist.

- [ ] **Step 3: Implement keyed deferred dirtiness**

Maintain `const deferredDirtyKeys = new Set()`. Add `markDeferredDirty(key)`, `commitDeferredDirty(key,{schedule})`, and `clearDeferredDirty(key)`. Normal `markDirty`, debounce, retry, and in-flight logic remain unchanged. `startSave` clears normal dirtiness but leaves deferred keys pending. `getState()` reports combined `isDirty` plus sorted `deferredDirtyKeys`. Update existing exact `getState()` assertions to include `deferredDirtyKeys: []`. `reset()` and `dispose()` clear the set.

- [ ] **Step 4: Run and confirm GREEN**

Run the whole coordinator test file. Expected: every existing autosave test and new deferred test passes.

- [ ] **Step 5: Commit**

```bash
git add src/utils/dirtySaveCoordinator.js src/utils/dirtySaveCoordinator.test.js
git commit -m "feat: defer preview text persistence"
```

### Task 8: Wire one adapter registry into existing state and save boundaries

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx:1-11220`
- Modify: `tests/preview-position-editor-source.test.mjs:1-64`

- [ ] **Step 1: Add failing shell contracts**

Require `previewTextAdapters`, `handlePreviewTextEditStart`, `handlePreviewTextInput`, `handlePreviewTextEditCancel`, and `commitPendingPreviewTextEdit`. Require `markDeferredDirty("preview-text")`. Reject `LyricTextEditor`, `SlideTextEditor`, and `NotificationTextEditor`. Reject `clampNumber(position.xPercent, 0, 100, ...)` in movement handlers and Program/Projection setters inside text-input handlers.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test tests/preview-position-editor-source.test.mjs src/v5/ui/previewTextContent.test.js
```

Expected: the shell currently has movement only and hard `0..100` clamps.

- [ ] **Step 3: Add one transaction and adapter registry**

```js
const [editingPreviewNodeId, setEditingPreviewNodeId] = useState(null);
const [previewTextMeasureRevision, setPreviewTextMeasureRevision] = useState(0);
const previewTextTransactionRef = useRef(null);
const PREVIEW_TEXT_DIRTY_KEY = "preview-text";

const previewTextAdapters = {
  lyric: { read: readPreviewLyricText, apply: applyPreviewLyricText, capturePersisted: capturePreviewLyricPersistedValue },
  "slide-title": createSlideTextAdapter("title"),
  "slide-content": createSlideTextAdapter("content"),
  "song-title": createSongTextAdapter("title"),
  "song-tag": createSongTextAdapter("tag"),
  "slide-group-title": createSlideGroupTextAdapter("title")
};
```

Lyrics use Task 6 and update the matching `songs` item, `songForm.lyricsText`, `songForm.lyricPages`, active page payload, and Preview without changing `lyricPageIndex`. Slides update `slideFormRef`, `slideForm`, and matching `slideGroups` page. Notification slides use those same slide adapters. Song/group adapters update their existing fields and forms.

On edit start capture session rollback text and persisted before-value. On input:

```js
adapter.apply(target, nextText);
previewTextTransactionRef.current = { ...transaction, currentText: nextText };
ensureDirtySaveCoordinator().markDeferredDirty(PREVIEW_TEXT_DIRTY_KEY);
```

On `Esc`, restore through the same adapter, clear only the preview-text deferred key, exit editing, and increment `previewTextMeasureRevision` after Preview state is restored.

- [ ] **Step 4: Mask pending text from ordinary autosave**

Build database-bound workspace state with `maskDeferredTextInWorkspace` while the transaction is pending, but retain the live signature so ordinary non-text autosave does not loop. Implement:

```js
async function commitPendingPreviewTextEdit({ flush = true } = {}) {
  const transaction = previewTextTransactionRef.current;
  if (!transaction) return true;
  previewTextTransactionRef.current = null;
  setEditingPreviewNodeId(null);
  ensureDirtySaveCoordinator().commitDeferredDirty(PREVIEW_TEXT_DIRTY_KEY, { schedule: false });
  updateProjectSaveSnapshot(buildPersistedState());
  if (flush) await flushProjectSave();
  return true;
}
```

If flush fails, restore the transaction ref, retain memory content, show the existing failure status, and return `false`.

- [ ] **Step 5: Add only the approved save boundaries**

Await the commit before operator-driven song/page/slide/group/element selection, project switching, project exit, and app close. Call it from existing save actions. Empty-area click ends the caret with `flush:false`; selecting a different element is a content switch and flushes first. Do not call this path from voice matching, automatic following, Program transitions, or Projection control.

- [ ] **Step 6: Extend movement targets without hard clamps**

Accept any finite `xPercent/yPercent`. Add song title/tag and slide-group title position targets through existing style objects, using `xPercent/yPercent` with legacy `x/y` fallback. Do not modify Program/Projection snapshots during Preview movement.

- [ ] **Step 7: Pass unified editor props**

Pass editing ID, text values, measure revision, and shared callbacks to the console `OutputWorkspace`. The projector mount receives none.

- [ ] **Step 8: Run and confirm GREEN**

```bash
node --test tests/preview-position-editor-source.test.mjs src/v5/ui/previewPositionEditor.test.js src/v5/ui/previewTextContent.test.js src/utils/dirtySaveCoordinator.test.js src/v5/stage/stageEngine.test.js
```

Expected: one adapter registry, synchronization, targeted persistence, save boundaries, and unrestricted centers pass.

- [ ] **Step 9: Commit**

```bash
git add src/v5/ui/V5AppShell.jsx tests/preview-position-editor-source.test.mjs
git commit -m "feat: synchronize preview text editing"
```

### Task 9: Style intrinsic text and explicit move/edit modes

**Files:**
- Modify: `src/App.css:3022-3101,3275-3326`
- Modify: `tests/preview-position-editor-source.test.mjs`

- [ ] **Step 1: Add failing CSS contracts**

Require `[data-auto-size-text]`, `.preview-position-hit-region.is-editing`, and `[data-preview-text-editing]`. Reject all Preview resize/corner/edge handle selectors and reject padding used to enlarge hit regions.

- [ ] **Step 2: Run and confirm RED**

```bash
node --test tests/preview-position-editor-source.test.mjs
```

Expected: intrinsic/editing styles are absent.

- [ ] **Step 3: Add scoped styles**

```css
.v5-render-root [data-auto-size-text] {
  box-sizing: content-box;
  width: max-content;
  max-width: none;
  height: max-content;
  padding: 0;
  white-space: pre;
}

.preview-position-hit-region {
  position: absolute;
  padding: 0;
  border: 2px solid transparent;
  background: transparent;
  cursor: move;
}

.preview-position-hit-region.is-editing {
  pointer-events: none;
  border-color: #22d3ee;
}

.v5-render-root [data-preview-text-editing] {
  pointer-events: auto;
  cursor: text;
  outline: 2px solid #22d3ee;
  outline-offset: 3px;
  caret-color: #ffffff;
  user-select: text;
}
```

Retain center-guide selectors and keep every interaction selector scoped away from projector-only output.

- [ ] **Step 4: Run and confirm GREEN**

Run the source contract. Expected: intrinsic, selection, edit, guide, and no-handle assertions pass.

- [ ] **Step 5: Commit**

```bash
git add src/App.css tests/preview-position-editor-source.test.mjs
git commit -m "style: distinguish preview text move and edit modes"
```

### Task 10: Full regression and Electron verification

**Files:**
- Verify all files listed above; repair only files whose failures directly belong to this feature.

- [ ] **Step 1: Run focused behavior tests**

```bash
node --test src/v5/ui/previewPositionEditor.test.js src/v5/ui/renderedTextMeasurement.test.js src/v5/ui/previewTextContent.test.js src/v5/ui/components/PreviewPositionEditor.test.js src/v5/render/sceneNodes.test.js src/v5/render/RenderRoot.test.js src/v5/stage/stageEngine.test.js src/utils/dirtySaveCoordinator.test.js tests/preview-position-editor-source.test.mjs src/v5/outputs/outputContracts.test.js
```

Expected: zero failures.

- [ ] **Step 2: Run full tests, lint, and build**

```bash
npm test
npm run lint
npm run build
```

Expected: all commands exit 0 with no new warnings or failures.

- [ ] **Step 3: Start the required Electron app**

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Do not use `npm run dev`, browser pages, or browser screenshots as evidence.

- [ ] **Step 4: Verify shared interaction in Electron**

For lyric, slide title, slide body, and notification text: single click selects; drag reaches all edges/corners; glyphs cannot leave completely; guides snap and release; double click edits; input updates Preview and existing editor; font/content/line changes remeasure around a stable center; `Esc` restores text, Preview, and dimensions; outside click and `Ctrl/Cmd+Enter` end editing; element/content/project switches persist once at the boundary.

- [ ] **Step 5: Verify protected systems and persistence**

Save and reopen to confirm text/position. Confirm Program and Projection stay frozen during Preview editing, second-screen output changes only through the existing send action, automatic follow/state machine do not transition, lyric page index remains stable, and Dock drag, split bars, paging, rhythm, and pure black projection background still work. Exit with pending text and confirm close-save completes before window close.

- [ ] **Step 6: Review final scope**

```bash
git diff --check
git status --short
git diff -- src/v5/ui/previewPositionEditor.js src/v5/ui/renderedTextMeasurement.js src/v5/ui/previewTextContent.js src/v5/stage/sceneComposer.js src/v5/render/sceneNodes.js src/v5/render/RenderRoot.jsx src/v5/ui/components/PreviewOutput.jsx src/v5/ui/components/PreviewPositionEditor.jsx src/v5/ui/components/OutputWorkspace.jsx src/v5/ui/V5AppShell.jsx src/utils/dirtySaveCoordinator.js src/App.css
```

Expected: no whitespace errors and no edits to projection control, automatic follow, lyric state-machine modules, Electron database schema, or unrelated modules.

- [ ] **Step 7: Commit verification repairs if needed**

```bash
git add src/v5/ui src/v5/stage/sceneComposer.js src/v5/render src/utils/dirtySaveCoordinator.js src/App.css tests/preview-position-editor-source.test.mjs
git commit -m "test: verify unified text element editing"
```
