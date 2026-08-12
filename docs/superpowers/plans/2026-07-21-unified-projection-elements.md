# Unified Projection Elements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make lyric pages and slide pages persist and render one shared `elements[]` model containing auto-sized text and independently movable images, with idempotent legacy migration and compatibility writeback.

**Architecture:** A pure `projectionElements` module owns canonical shapes, stable IDs, migration, mutation, and legacy serialization. Scene composition maps those elements into common render nodes, and the existing Preview editor becomes element-generic by measuring either text glyph ranges or image DOM bounds. `V5AppShell` remains the resource/state owner but delegates all element operations to the shared helpers; Program, Projection, backgrounds, following, and second-screen submission keep their existing paths.

**Tech Stack:** React 19, Vite 8, Node test runner, DOM Range/ResizeObserver, Electron 42, existing V5 stage/render pipeline and JSON project persistence.

---

## File map

- Create `src/utils/projectionElements.js`: canonical element normalization, stable IDs, migration, mutations, and legacy compatibility mapping.
- Create `src/utils/projectionElements.test.js`: legacy lyric/slide migration, idempotency, multiple images, and save/reload compatibility.
- Modify `src/v5/stage/sceneComposer.js` and `src/v5/stage/stageEngine.test.js`: compose all page content from canonical elements only.
- Modify `src/v5/render/sceneNodes.js`, `src/v5/render/sceneNodes.test.js`, and `src/v5/render/RenderRoot.jsx`: centered text/image render nodes.
- Modify `src/v5/ui/renderedTextMeasurement.js` and tests: shared rendered-element bounds while retaining glyph-only text measurement.
- Modify `src/v5/ui/previewPositionEditor.js`, tests, and `src/v5/ui/components/PreviewPositionEditor.jsx`: shared selection/drag controller without resize APIs.
- Modify `src/v5/ui/V5AppShell.jsx`, `src/v5/ui/previewTextContent.js`, and their tests: load normalization, shared element updates, lyric synchronization, save compatibility, and image insertion/deletion.
- Modify `src/v5/ui/components/OutputWorkspace.jsx`, `src/v5/ui/components/LyricsControlDock.jsx`, and `src/App.css`: common add-images/delete-selected-image actions and selected image presentation.
- Modify `electron/main.cjs`, `electron/preload.cjs`, and add `tests/projection-image-import-source.test.mjs`: one multi-image import IPC with the old API preserved as an alias.

### Task 1: Lock the canonical model and migration contract

**Files:**
- Create: `src/utils/projectionElements.js`
- Create: `src/utils/projectionElements.test.js`

- [ ] **Step 1: Write failing migration tests**

Cover these exact cases:

```js
const lyricPage = normalizeLyricPageElements({
  songId: "song-1",
  lyrics: ["Line one"],
  page: {
    id: "page-1",
    lineIndexes: [0],
    sideImage: { enabled: true, url: "legacy.png", xPercent: 72, yPercent: 48, widthPercent: 30 }
  }
});
assert.deepEqual(lyricPage.elements.map(({ id, type }) => ({ id, type })), [
  { id: "page-1-text-lyric", type: "text" },
  { id: "page-1-image-legacy-side-image", type: "image" }
]);
assert.deepEqual(normalizeLyricPageElements({ songId: "song-1", lyrics: ["Line one"], page: lyricPage }), lyricPage);
```

Add slide assertions for `textElements` plus `slide.image`, lyric song-level fallback when page `sideImage` is empty, existing canonical elements winning over legacy fields, invalid image sources being ignored, and two canonical images surviving normalization.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/utils/projectionElements.test.js`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement minimal pure helpers**

Export `normalizeLyricPageElements`, `normalizeSlideProjectionElements`, `normalizeProjectionElement`, `getProjectionElementById`, `replaceProjectionElement`, `appendImageElements`, `removeProjectionElement`, `createProjectionImageElement`, and `synchronizeLegacyProjectionElements`.

Use deterministic IDs derived from resource ID and legacy role. Canonical image elements store `source`, `position`, `size`, `opacity`, `objectFit`, and `visible`; canonical text elements store `text`, `role`, and `style`. Never add text width or height.

- [ ] **Step 4: Add save/reload compatibility tests**

Assert that synchronization writes the first lyric image to `sideImage`, the first slide image to `slide.image`, writes disabled empty records after deleting all images, leaves second and later images only in `elements`, and normalizes the serialized result back without duplication.

- [ ] **Step 5: Run and confirm GREEN**

Run: `node --test src/utils/projectionElements.test.js`

Expected: all projection-element tests pass.

### Task 2: Render Preview and Projection only from elements

**Files:**
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/v5/stage/stageEngine.test.js`
- Modify: `src/v5/render/sceneNodes.js`
- Modify: `src/v5/render/sceneNodes.test.js`
- Modify: `src/v5/render/RenderRoot.jsx`
- Modify: `src/v5/render/RenderRoot.test.js`

- [ ] **Step 1: Write failing element-scene tests**

Create lyric and slide resources with canonical text plus two images. Assert node order and IDs match `elements`, text nodes expose `editableElement` and `editableText`, image nodes expose `editableElement`, `source`, centered geometry, and Preview/Program computations yield equivalent scene nodes.

Add a guard case where canonical `elements` conflicts with legacy `sideImage`, `slide.image`, or `textElements`; assert only canonical elements render.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/v5/stage/stageEngine.test.js src/v5/render/sceneNodes.test.js src/v5/render/RenderRoot.test.js`

Expected: FAIL because scene composition still reads lyric lines and slide text fields directly and RenderRoot has no image-node renderer.

- [ ] **Step 3: Implement common element scene nodes**

Replace lyric/slide node construction with one `createProjectionElementNodes(page, context)` mapper. Text uses intrinsic centered geometry and an adapter key; image uses centered geometry and retains its existing width percentage as render width. Add `editableElement: { elementId, type, adapterKey }` metadata for both types.

Render `kind: "image"` as a real `<img>` with `src`, empty alt text, opacity, object fit, and no resize attributes. Keep backgrounds outside `elements` and leave countdown/title paths unchanged.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused command from Step 2.

Expected: all focused stage and render tests pass.

### Task 3: Generalize measurement and the Preview controller

**Files:**
- Modify: `src/v5/ui/renderedTextMeasurement.js`
- Modify: `src/v5/ui/renderedTextMeasurement.test.js`
- Modify: `src/v5/ui/previewPositionEditor.js`
- Modify: `src/v5/ui/previewPositionEditor.test.js`
- Modify: `src/v5/ui/components/PreviewPositionEditor.jsx`
- Modify: `src/v5/ui/components/PreviewPositionEditor.test.js`

- [ ] **Step 1: Write failing common-controller tests**

Add tests showing `getEditablePreviewNodes` returns both text and image nodes by `editableElement`; `measureRenderedElement` delegates text to DOM Range glyph measurement and uses `getBoundingClientRect` for images; image bounds clamp through the same `clampCenterToVisibleGlyphs` path; double-click is attached only to text; and source contains none of `resize-handle`, `corner-handle`, `edge-handle`, `onResize`, `width-drag`, or `height-drag`.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/v5/ui/renderedTextMeasurement.test.js src/v5/ui/previewPositionEditor.test.js src/v5/ui/components/PreviewPositionEditor.test.js`

Expected: FAIL because extraction and measurement are text-only.

- [ ] **Step 3: Implement the shared interaction path**

Rename internal state and labels from text node to projection element while retaining public props where needed for compatibility. Measure each rendered editable element, create the same selected hit region, start the same center-based drag, and send `{ elementId, elementType, adapterKey, before, after }`. Only text nodes receive `contentEditable`, input, key, blur, and double-click handlers. Re-measure after text input while leaving the stored center untouched.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused command from Step 2.

Expected: all shared-controller tests pass.

### Task 4: Make runtime resource state canonical and synchronize lyric edits

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/previewTextContent.js`
- Modify: `src/v5/ui/previewTextContent.test.js`
- Modify: `src/utils/projectPersistence.js`
- Modify: `src/utils/projectPersistence.test.js`

- [ ] **Step 1: Write failing state/persistence tests**

Assert project persistence applies `synchronizeLegacyProjectionElements` before returning songs/slides, lyric text edits update both `lyrics`/page indexes and the matching lyric text element, and deferred edit masking restores both representations.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/v5/ui/previewTextContent.test.js src/utils/projectPersistence.test.js`

Expected: FAIL because persistence does not synchronize legacy fields and deferred masking knows only legacy slide text elements.

- [ ] **Step 3: Normalize all loaded and newly-created pages**

Update `withNormalizedSong`, `normalizeLyricPages`, default lyric page creation, `withNormalizedSlide`, and default slide creation so React resource state always contains canonical elements. Preserve legacy fields on the records but never use them for runtime editing or rendering.

- [ ] **Step 4: Replace resource-specific move paths with element mutation**

Implement one target resolver and one `updatePreviewProjectionElement(target, patch)` path for lyric pages and slides. Position changes update `style.xPercent/yPercent` for text or `position.xPercent/yPercent` for images. Keep the existing history, deferred save, and transaction boundaries.

- [ ] **Step 5: Synchronize lyric content**

When the lyric text element changes, keep using `replaceLyricPageText` to update `lyrics` and page indexes, then update the active lyric element text from the resulting lines. Slide text edits update their canonical text element. Extend deferred masking so unsaved canonical text is not persisted early.

- [ ] **Step 6: Synchronize legacy fields only at save boundaries**

Call `synchronizeLegacyProjectionElements` from `createPersistableWorkspaceState`. Do not read the synchronized legacy fields back into live state.

- [ ] **Step 7: Run and confirm GREEN**

Run the focused command from Step 2 plus `node --test src/utils/slideEditorState.test.js src/utils/slideGroups.test.js`.

Expected: all tests pass.

### Task 5: Add one multi-image import and page action UI

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`
- Create: `tests/projection-image-import-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/OutputWorkspace.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing import/UI source contracts**

Require `select-projection-images`, `multiSelections`, an `images` result array, a compatibility `selectSlideImage` alias, one renderer handler used for lyric and slide modes, append semantics, and common Preview actions labeled `添加图片` and `删除所选图片`.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test tests/projection-image-import-source.test.mjs src/v5/ui/components/PreviewPositionEditor.test.js`

Expected: FAIL because the current IPC imports one slide image and the Preview toolbar has no common image actions.

- [ ] **Step 3: Implement the generic IPC**

Open one image dialog with `openFile` and `multiSelections`, validate every selected extension, copy every image through the current project asset copier, and return `{ ok, canceled, images }`. Keep `selectSlideImage` mapped to the same IPC and return the first image for older renderer callers.

- [ ] **Step 4: Implement shared add/delete operations**

Resolve the active lyric or slide page, append one canonical image element per imported asset with distinct stable IDs and staggered default centers, then select the last inserted image. Delete only when the selected element is an image. Both operations use the same page-element mutation and dirty-save path.

- [ ] **Step 5: Add scoped controls and styling**

Place the common actions beside the current Preview position-edit control. Keep the existing slide/image and lyric-side-image legacy form sections as compatibility displays for this release, but route their changes through canonical elements. Add selection styling only; add no resize handles.

- [ ] **Step 6: Run and confirm GREEN**

Run the focused command from Step 2.

Expected: all import and shared-editor source contracts pass.

### Task 6: Full automated regression

**Files:**
- No source changes unless a failing test exposes a regression; every fix starts with a focused failing test.

- [ ] **Step 1: Run element and projection suites**

Run: `node --test src/utils/projectionElements.test.js src/v5/ui/renderedTextMeasurement.test.js src/v5/ui/previewPositionEditor.test.js src/v5/ui/components/PreviewPositionEditor.test.js src/v5/stage/stageEngine.test.js src/v5/render/sceneNodes.test.js src/v5/render/RenderRoot.test.js src/v5/ui/previewTextContent.test.js src/utils/projectPersistence.test.js tests/projection-image-import-source.test.mjs src/utils/projectionSnapshot.test.js src/utils/projectorSync.test.js src/v5/runtime/projectionRuntimeAdapter.test.js`

Expected: zero failures.

- [ ] **Step 2: Run all tests**

Run: `npm test`

Expected: zero failures.

- [ ] **Step 3: Build**

Run: `npm run build`

Expected: exit code 0.

### Task 7: Electron-only behavior verification

**Files:**
- No source changes unless Electron reveals a reproducible regression; add a failing automated test before each fix where practical.

- [ ] **Step 1: Start Electron**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

- [ ] **Step 2: Verify migration and persistence**

Open an old project with lyric and slide legacy images, confirm display, save, close, reopen, and confirm images remain. Add multiple images to one lyric page and one slide page, move each independently, save/reopen, and confirm positions.

- [ ] **Step 3: Verify shared editing behavior**

For lyric and slide text, confirm single-click selection, drag, double-click editing, automatic DOM-sized bounds, unchanged center after content changes, and no resize handles. For images, confirm selection, drag, actual-boundary clamping, multiple images, and no resize handles.

- [ ] **Step 4: Verify unchanged projection systems**

Confirm Preview and Projection match; manual projection submission remains the only activation path; Program state, automatic following, backgrounds/rhythm, second screen, Dock/divider dragging, lyric paging, and black projection output behave as before.

- [ ] **Step 5: Stop the development process cleanly**

Terminate only the Electron development process started in Step 1 after verification is complete.
