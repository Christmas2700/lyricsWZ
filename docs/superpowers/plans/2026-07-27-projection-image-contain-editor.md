# Projection Image Contain Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fit newly imported projection images to 95% of the 1920×1080 stage and add ratio-locked Preview image editing without changing lyrics, slides, backgrounds, or output synchronization.

**Architecture:** Keep `projectionElements.js` as canonical data ownership and add pure contain/resize geometry helpers that can be tested independently. `PreviewPositionEditor` emits image geometry patches, `V5AppShell` applies them to the selected canonical image, and the existing scene composer/RenderRoot pipeline renders the same data in every output.

**Tech Stack:** React 19, Electron, Vite, Node test runner, CSS.

---

### Task 1: Intrinsic contain geometry and legacy compatibility

**Files:**
- Modify: `src/utils/projectionElements.js`
- Test: `src/utils/projectionElements.test.js`

- [ ] Add failing tests for 1920×1080, 1080×1920, and 4:3 sources using a 95% stage limit.
- [ ] Add a failing test proving a legacy image with only `widthPercent: 35` still normalizes and renders.
- [ ] Run `node --test src/utils/projectionElements.test.js` and confirm the new geometry tests fail.
- [ ] Implement `calculateContainedImageGeometry()` and preserve intrinsic dimensions in normalized image sources.
- [ ] Make `appendImageElements()` use calculated center, width, and height when dimensions are valid, with the legacy 35% fallback otherwise.
- [ ] Re-run `node --test src/utils/projectionElements.test.js` and confirm all tests pass.

### Task 2: Ratio-locked resize math

**Files:**
- Modify: `src/v5/ui/previewPositionEditor.js`
- Test: `src/v5/ui/previewPositionEditor.test.js`

- [ ] Add failing tests for corner and edge resize handles that assert the width/height ratio never changes.
- [ ] Add a failing test that clamps resizing to a positive minimum size.
- [ ] Run `node --test src/v5/ui/previewPositionEditor.test.js` and confirm the new tests fail.
- [ ] Implement pure resize geometry helpers using one uniform scale factor and an opposite-anchor model.
- [ ] Re-run the focused tests and confirm they pass.

### Task 3: Preview image edit controls

**Files:**
- Modify: `src/v5/ui/components/PreviewPositionEditor.jsx`
- Modify: `src/App.css`
- Test: `src/v5/ui/components/PreviewPositionEditor.test.js`

- [ ] Add failing component/source tests for image double-click editing, four corner handles, four edge handles, and a center move target.
- [ ] Run the focused tests and confirm they fail for missing image controls.
- [ ] Extend the editor state with a resize gesture, render handles only for the selected image in edit mode, and emit canonical position/size changes.
- [ ] Add scoped CSS for handles, cursors, and selected-image outline without changing text editor styles.
- [ ] Re-run focused tests and confirm they pass.

### Task 4: Canonical update wiring and output parity

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/stage/sceneComposer.js`
- Test: `src/v5/stage/stageEngine.test.js`
- Test: `tests/projection-image-import-source.test.mjs`

- [ ] Add failing tests proving both width and height flow from the canonical image into the shared render node and image patches do not modify lyric text fields.
- [ ] Run the focused tests and confirm they fail.
- [ ] Wire image geometry change callbacks to `replaceProjectionElement()` and persist via the existing save scheduler.
- [ ] Preserve `scale`, `rotation`, and `objectFit` in normalized/shared render data while leaving non-image branches unchanged.
- [ ] Re-run focused tests and confirm they pass.

### Task 5: Regression and Electron verification

**Files:**
- Modify only if a failing regression identifies an image-scoped defect.

- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Start the desktop app with `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.
- [ ] In Electron, verify a 1920×1080 image nearly fills the stage with 2.5% margins.
- [ ] In Electron, verify a 1080×1920 image is complete and undistorted.
- [ ] In Electron, verify a 4:3 image has correct letterboxing.
- [ ] Move and resize an image from corners and edges; confirm Preview and Projection match.
- [ ] Switch lyric pages and confirm lyric position, font size, and line height remain unchanged.
- [ ] Confirm slide text/images/background, rhythm background, projection output, Dock dragging, split-bar dragging, lyric paging, and black projection background still operate.
