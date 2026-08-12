# Unified Layer System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent, stable, reserved-range `layerIndex` system shared by song-global and page projection elements without changing existing Preview, Projection, editing, or project behavior.

**Architecture:** Keep canonical layer defaults, normalization, stable sorting, and immutable layer operations in `src/utils/projectionElements.js`. Compose lyric and slide render lists through the same stable sort, propagate the field through scene/render nodes and existing snapshot/persistence boundaries, and leave backgrounds in the dedicated base render layer at index `0`.

**Tech Stack:** React 19, JavaScript ES modules, Node.js built-in test runner, Vite, Electron.

**Working-tree constraint:** This checkout contains extensive user-owned uncommitted work, including the current song-global image implementation. Modify only the scoped files, use exact-path staging if a documentation checkpoint is committed, and never reset or overwrite unrelated changes.

---

### Task 1: Define and test the canonical layer contract

**Files:**
- Modify: `src/utils/projectionElements.test.js`
- Modify: `src/utils/projectionElements.js`

- [ ] **Step 1: Write failing normalization and sorting tests**

Add assertions that image defaults to `100`, lyric and slide text default to `200`, finite `zIndex` migrates to canonical `layerIndex`, explicit values clamp to `0..299`, and source objects are unchanged. Add a mixed global/page list whose expected stable render order is background-adjacent image, decorative images, then lyric text; equal values must retain source order.

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
node --test src/utils/projectionElements.test.js
```

Expected: FAIL because normalized elements do not contain `layerIndex` and composition does not sort by it.

- [ ] **Step 3: Implement constants and pure normalization/sort helpers**

Add exported frozen constants equivalent to:

```js
export const PROJECTION_LAYER_RANGES = Object.freeze({
  background: Object.freeze({ min: 0, max: 49, default: 0 }),
  decoration: Object.freeze({ min: 50, max: 149, default: 100 }),
  content: Object.freeze({ min: 150, max: 249, default: 200 }),
  foreground: Object.freeze({ min: 250, max: 299, default: 250 })
});
```

Implement `normalizeProjectionLayerIndex(element, fallback)` and `sortProjectionElementsByLayer(elements)`. The sorter must decorate with original index, sort by normalized layer then original index, and return a new array.

Add `layerIndex` to both image and text normalization. Default from element type/role, accept `zIndex` only as a compatibility input, and do not write `zIndex` to canonical output.

- [ ] **Step 4: Make lyric composition layer-aware**

Change `composeLyricProjectionElements` to filter global exclusions, concatenate normalized global plus page elements, and return `sortProjectionElementsByLayer(...)`. Do not mutate or copy global images into pages.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run the same command. Expected: all tests pass with zero failures.

### Task 2: Add immutable layer editing interfaces

**Files:**
- Modify: `src/utils/projectionElements.test.js`
- Modify: `src/utils/projectionElements.js`

- [ ] **Step 1: Write failing API tests**

Test these public operations:

```js
setProjectionElementLayerIndex(elements, id, value)
moveProjectionElementLayerForward(elements, id)
moveProjectionElementLayerBackward(elements, id)
bringProjectionElementToFront(elements, id)
sendProjectionElementToBack(elements, id)
```

Assert one-step operations exchange the target with the adjacent stable render item, front/back place it at the respective boundary, indices remain in `0..299`, unknown IDs return the original array, and position/size/style/source fields are unchanged.

- [ ] **Step 2: Run the focused test and verify RED**

Run `node --test src/utils/projectionElements.test.js`. Expected: import/export failure for the new API.

- [ ] **Step 3: Implement minimal immutable APIs**

Use the stable sorted order to find neighbors. Swap layer values when distinct; when equal, return a reordered array so the stable tie order changes visually. Front/back use the highest/lowest available layer and stable array boundary without exceeding `0..299`. Reuse `setProjectionElementLayerIndex` for explicit numeric changes.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run the same test command and require zero failures.

### Task 3: Propagate layers through live and snapshot scene rendering

**Files:**
- Modify: `src/v5/stage/stageEngine.test.js`
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/v5/render/sceneNodes.test.js`
- Modify: `src/v5/render/sceneNodes.js`
- Modify: `src/v5/render/RenderRoot.jsx`

- [ ] **Step 1: Write failing stage ordering tests**

Create lyric fixtures with global image `120`, page image `80`, and lyric text `200`. Require live Preview and legacy snapshot scene node IDs to be `[page-image, global-image, lyric-text]`, with each node retaining its `layerIndex` and ownership metadata. Create a slide with image `100` and text `200` and require the same order in Preview and Program.

- [ ] **Step 2: Write failing render-node tests**

Require `createRenderNode({ kind: "image", layerIndex: 100, ... })` to produce `style.zIndex === 100`, with `layerIndex` treated as structural rather than duplicated in props. Source-check or component-test the background layer at `zIndex: 0` and content context above it.

- [ ] **Step 3: Run focused tests and verify RED**

Run:

```bash
node --test src/v5/stage/stageEngine.test.js src/v5/render/sceneNodes.test.js
```

Expected: FAIL because stage nodes and render styles do not carry canonical layer metadata.

- [ ] **Step 4: Sort every canonical element render list**

Import the shared sorter into `sceneComposer.js`. Sort the input of `createProjectionElementNodes` so lyric and slide live/snapshot paths cannot diverge. Add `layerIndex` to canonical image/text nodes and assign `250` to countdown, `200` to generated lyric/title/slide text fallbacks.

- [ ] **Step 5: Map layer index to child z-index**

Add `layerIndex` to `sceneNodes.js` structural keys. Extend geometry style creation with canonical `zIndex`, while keeping the existing background/content stacking contexts. Add `data-layer-index="0"` to the background layer for inspectable desktop verification.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run the same focused command and require zero failures.

### Task 4: Preserve background, snapshot, promotion, and persistence metadata

**Files:**
- Modify: `src/utils/projectionElements.test.js`
- Modify: `src/utils/projectionSnapshot.test.js`
- Modify: `src/utils/projectPersistence.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write failing boundary tests**

Assert promoted page images keep `layerIndex` together with position, size, scale, rotation, and opacity. Assert lyric and slide projection snapshots deep-clone layer metadata. Assert `createPersistableWorkspaceState` round-trips song `globalElements`, page/slide elements, and their indices without page duplication.

- [ ] **Step 2: Run boundary tests and verify RED**

Run:

```bash
node --test src/utils/projectionElements.test.js src/utils/projectionSnapshot.test.js src/utils/projectPersistence.test.js
```

Expected: at least the explicit background/layer boundary assertions fail before implementation.

- [ ] **Step 3: Normalize backgrounds at index zero**

Add `layerIndex: 0` to `emptyBackground` and return a clamped background-band layer from `normalizeBackground`, accepting legacy `zIndex` as an alias. Preserve existing type, URL, name, and file path behavior.

- [ ] **Step 4: Verify existing snapshot and persistence cloning paths**

Use the existing deep-clone projection snapshot fields and persistence path; change production code only if the failing tests prove a boundary drops the field. Do not bump/reset project schema and do not copy `globalElements` into lyric pages.

- [ ] **Step 5: Run boundary tests and verify GREEN**

Run the same command and require zero failures.

### Task 5: Automated regression and Electron desktop verification

**Files:**
- Create: `docs/testing/lyrics-projection-layer-system-regression-report.md`
- Verify all scoped production and test files.

- [ ] **Step 1: Run the focused layer regression suite**

Run the helper, stage, render, snapshot, persistence, global-element, Preview editor, and projection-isolation tests. Record counts and failures.

- [ ] **Step 2: Run full static and automated verification**

Run:

```bash
npm test
npm run lint
npm run build
```

Require fresh exit codes. Diagnose failures systematically, separating pre-existing unrelated failures from layer-system regressions.

- [ ] **Step 3: Start the only allowed UI runtime**

Run:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Do not use `npm run dev`, a browser, or browser screenshots as evidence.

- [ ] **Step 4: Exercise the Electron regression matrix**

In a test project, cover lyric font/size/color/position/alignment; image drag/scale/rotation/delete; lyric-style whole-song synchronization; image promotion to `globalElements`; stable mixed layer order without duplicates; Preview/Program/physical Projection consistency; lyric switching; save/close/reopen; project switching; Dock and split-bar behavior; background rhythm; blank output; and a second display if Electron reports one.

- [ ] **Step 5: Write the required report**

Create `《lyrics-projection 图层系统与功能回归测试报告》` with modified-file list, data-structure changes, environment, every requested test item marked `通过` or `失败`, and for each failure its location, reproduction steps, and suggested repair. Hardware-unavailable checks must be marked failed/blocked rather than inferred from browser behavior.

