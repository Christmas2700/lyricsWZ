# PowerPoint-Compatible Slide Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make slide creation page-first, migrate legacy title/content into ordinary text elements, remove title-page behavior, and close the slide editor after a successful save.

**Architecture:** Preserve `slideGroups[].pages[]` and the existing V5 Preview/Program/Projection pipeline. Add one normalization boundary for the compatibility text elements, adapt current scene/text-edit/position handlers to element IDs, and remove only title-page and title-specific user surfaces.

**Tech Stack:** React 19, Vite 8, Node test runner, Electron 42, existing V5 scene renderer and dirty-save coordinator.

---

## File map

- `src/utils/slideTextElements.js`: deterministic legacy migration, blank element creation, and page summary helpers.
- `src/utils/slideTextElements.test.js`: migration and blank-page contracts.
- `src/v5/stage/sceneComposer.js`: ordinary element scene nodes with legacy fallback.
- `src/v5/stage/stageEngine.test.js`: Preview/Projection element rendering contracts.
- `src/v5/render/RenderRoot.jsx`: Preview-only empty-text placeholder.
- `src/v5/render/RenderRoot.test.js`: placeholder isolation contract.
- `src/v5/ui/components/PreviewPositionEditor.jsx`: empty-element interaction metadata.
- `src/v5/ui/V5AppShell.jsx`: normalized page creation, element adapters, title-page removal, and awaited save-close flow.
- `src/v5/ui/components/SongLibraryDock.jsx`: classification-only group UI.
- `src/v5/ui/components/SlidePageThumbnailDock.jsx`: page-first labels and create action.
- `src/v5/ui/components/LyricsControlDock.jsx`: page-only editor controls.
- `tests/slide-workspace-structure-source.test.mjs`: title-concept and save-close source contracts.
- `src/App.css`: Preview-only blank-element placeholder styling.

### Task 1: Normalize legacy page text as ordinary elements

**Files:**
- Create: `src/utils/slideTextElements.js`
- Create: `src/utils/slideTextElements.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write failing migration and blank-page tests**

```js
test("legacy title and content become ordinary text elements without deleting legacy data", () => {
  const slide = normalizeSlideTextElements({
    id: "slide-1",
    title: "Welcome",
    content: "Service begins",
    style: {
      slideTitle: { xPercent: 50, yPercent: 25, fontSize: 64 },
      slideContent: { xPercent: 50, yPercent: 60, fontSize: 34 }
    }
  });
  assert.equal(slide.title, "Welcome");
  assert.equal(slide.content, "Service begins");
  assert.deepEqual(slide.textElements.map((item) => item.text), ["Welcome", "Service begins"]);
});

test("a new page owns one empty ordinary text element", () => {
  assert.deepEqual(
    createBlankSlideTextElements("slide-new", { xPercent: 50, yPercent: 58 })
      .map((item) => item.text),
    [""]
  );
});
```

- [ ] **Step 2: Run RED**

Run: `node --test src/utils/slideTextElements.test.js`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement deterministic normalization**

Export `normalizeSlideTextElements(slide, fallbackStyle)`, `createBlankSlideTextElements(slideId, style)`, `getSlideTextElementById(slide, elementId)`, `replaceSlideTextElement(slide, elementId, patch)`, and `getSlideTextSummary(slide)`. Existing `textElements` win; otherwise non-empty legacy `title` and `content` become elements using `slideTitle` and `slideContent` style respectively. Preserve the original object fields.

- [ ] **Step 4: Wire `withNormalizedSlide` and blank creation**

Normalize `textElements` after the slide ID and style are known. Change `createDefaultSlide()` to use empty legacy strings and one empty ordinary element; keep background and image normalization unchanged.

- [ ] **Step 5: Run GREEN**

Run: `node --test src/utils/slideTextElements.test.js src/utils/slideGroups.test.js src/utils/slideEditorState.test.js`

Expected: all tests pass.

### Task 2: Render and edit ordinary text elements through the shared editor

**Files:**
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/v5/stage/stageEngine.test.js`
- Modify: `src/v5/render/RenderRoot.jsx`
- Modify: `src/v5/render/RenderRoot.test.js`
- Modify: `src/v5/ui/components/PreviewPositionEditor.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing scene and placeholder tests**

Assert a page with `textElements` emits `slide-text:<element-id>` adapter metadata, center geometry, and no title/content semantic role. Assert an empty element renders `双击编辑文字` only when Preview interaction is enabled and remains empty in Program/Projection rendering.

- [ ] **Step 2: Run RED**

Run: `node --test src/v5/stage/stageEngine.test.js src/v5/render/RenderRoot.test.js`

Expected: FAIL because scene composition still emits `slide-title` and `slide-content`.

- [ ] **Step 3: Compose ordinary text scene nodes**

When `slide.textElements` exists, map each element to a center-anchored intrinsic text node with adapter key `slide-text:<id>`. Keep a read-only legacy title/content fallback only for snapshots that have not passed through normalization.

- [ ] **Step 4: Add Preview-only blank placeholder**

Have `PreviewPositionEditor` mark an empty editable node with `data-preview-empty-text`. `RenderRoot` renders a measurable `双击编辑文字` helper only for that interactive Preview node. Add local CSS for the subdued placeholder and empty content-editable minimum bounds.

- [ ] **Step 5: Adapt text and position updates by element ID**

Parse the `slide-text:` adapter key, update only the matching `textElements` entry in `slideForm` and `slideGroups`, and store drag positions in that element's `style.xPercent/yPercent`. Continue using the existing deferred text transaction and delayed position saver.

- [ ] **Step 6: Run GREEN**

Run: `node --test src/utils/slideTextElements.test.js src/v5/stage/stageEngine.test.js src/v5/render/RenderRoot.test.js src/v5/ui/components/PreviewPositionEditor.test.js src/v5/ui/previewPositionEditor.test.js src/v5/ui/renderedTextMeasurement.test.js`

Expected: all shared editor and scene tests pass.

### Task 3: Remove title-page behavior and make the UI page-first

**Files:**
- Modify: `src/v5/ui/components/SongLibraryDock.jsx`
- Modify: `src/v5/ui/components/SlidePageThumbnailDock.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Write failing source contracts**

Assert the slide workspace contains `+ 新增幻灯片`, contains no `投影标题页`, `页面类型`, `幻灯片标题 / 主题`, or title/content display-mode selector, and selecting a group previews its first page rather than a group title state.

- [ ] **Step 2: Run RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL on the current title-page and title-specific controls.

- [ ] **Step 3: Make groups classification-only**

Remove group-title Preview/Projection callbacks and context actions from `SongLibraryDock`. Group selection calls the existing page-selection handler for its first page and sets a slide Preview state.

- [ ] **Step 4: Make creation page-first**

Rename the page action to `+ 新增幻灯片`. `addSlide()` inserts the blank normalized page, selects it, updates Preview, opens the floating editor, and enables Preview position/text editing.

- [ ] **Step 5: Remove title-specific page controls**

Remove group-title input, page type selector, legacy title/content inputs, and display-mode selector from the floating editor. Show ordinary text-element font controls without title/content naming. Keep background, image, project-page, delete, and save controls.

- [ ] **Step 6: Normalize legacy title-page state**

Do not accept `slideGroupTitle` as a current saved Preview/Projection mode. Route any legacy group selection or navigation state to its first page or blank state. Leave low-level readers tolerant of old snapshots.

- [ ] **Step 7: Run GREEN**

Run: `node --test tests/slide-workspace-structure-source.test.mjs src/utils/keyboardNavigation.test.js src/utils/projectionSnapshot.test.js`

Expected: page-first UI tests pass and navigation stays compatible.

### Task 4: Await save and close the editor

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Add a failing save-close source contract**

Assert the slide editor save callback awaits the shared save operation and calls `setShowSlideEditor(false)` only after success; assert the failure path keeps the editor open.

- [ ] **Step 2: Run RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because the current save is fire-and-forget and does not close the editor.

- [ ] **Step 3: Implement `saveSlideAndCloseEditor`**

Refactor `saveNow()` to return `true` only after `flushProjectSave()` succeeds and `false` on failure. Add `saveSlideAndCloseEditor()` that awaits `saveNow()` and closes the slide editor only when it returns `true`. Pass that callback only to the slide editor save button.

- [ ] **Step 4: Run focused GREEN**

Run: `node --test tests/slide-workspace-structure-source.test.mjs src/utils/projectPersistence.test.js src/utils/dirtySaveCoordinator.test.js`

Expected: all tests pass.

### Task 5: Full verification

**Files:**
- Verify only

- [ ] **Step 1: Run the complete automated suite**

Run: `npm test`

Expected: zero failures.

- [ ] **Step 2: Build production assets**

Run: `npm run build`

Expected: exit code 0.

- [ ] **Step 3: Verify in Electron**

Run: `npm run electron:dev`

Verify in the Electron desktop app: direct blank slide creation; no title requirement; Preview double-click edit and drag; DOM-sized center movement and edge limits; background/image controls; save closes editor; reopen preserves content; Projection renders the same page/background; group selection opens a page rather than a title page; main interface, background rhythm, Dock, Dock drag, split-bar drag, lyrics paging, dual-screen behavior, and pure-black projection background remain operational.
