# Slide Group And Page Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put slide groups in the left dock, selected-group page thumbnails in the center dock, and preserve the existing shared Preview editor/background/projection pipeline.

**Architecture:** Extract one `SlidePageThumbnailDock` that receives existing slide data and handlers. `SongLibraryDock` retains only group UI, `LyricsControlDock` mounts the page component, and `V5AppShell` only rewires existing props plus a Preview-only selection option. Thumbnail visuals use `V5RenderSurface` inside the existing output scaler.

**Tech Stack:** React 19, Vite 8, Node test runner, existing V5 stage/render pipeline, Electron 42.

---

### Task 1: Lock the three-column slide ownership contract

**Files:**
- Create: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Write the failing source contract**

Assert that `SongLibraryDock.jsx` contains the group list but not `slide-pages-section` or `slide-page-card`; `LyricsControlDock.jsx` imports and mounts `SlidePageThumbnailDock`; and the new page component uses `V5RenderSurface`, `PreviewOutputFrame`, click selection, drag/drop, add, delete, and project callbacks.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because `SlidePageThumbnailDock.jsx` does not exist and pages still render inside `SongLibraryDock.jsx`.

### Task 2: Move page ownership without changing slide state

**Files:**
- Create: `src/v5/ui/components/SlidePageThumbnailDock.jsx`
- Modify: `src/v5/ui/components/SongLibraryDock.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Add the minimal page component**

Render the selected group's pages with the existing flat-index helper. Use `V5RenderSurface` under `PreviewOutputFrame` for each 16:9 thumbnail. Keep action callbacks as props; create no local resource or projection state.

- [ ] **Step 2: Make selection Preview-only**

Extend `selectSlideForEditing(index, mode, options)` with `openEditor !== false`. Call it with `{ openEditor: false }` from ordinary group/page selection. Keep `详细设置` on the default path so the existing floating editor still opens.

- [ ] **Step 3: Remove page markup and page-only props from the left dock**

Keep the current group card selection, group context menu, group reorder, and delete handlers. Do not alter group/page persistence.

- [ ] **Step 4: Mount the page component in the center dock**

Pass the existing selected group/pages, drag state, handlers, V5 resources, output settings, and slide Preview-state builder through `lyricsControlDockProps`.

- [ ] **Step 5: Run and confirm GREEN**

Run: `node --test tests/slide-workspace-structure-source.test.mjs src/utils/slideGroups.test.js src/utils/slideEditorState.test.js`

Expected: all tests pass.

### Task 3: Add scoped layout and thumbnail styling

**Files:**
- Modify: `src/App.css`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Add failing CSS assertions**

Require a vertical, scrollable left group list; a scrollable center page dock; 16:9 thumbnail stages; active/drag/drop states; and no width/height change to the three console columns.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because the new scoped selectors do not exist.

- [ ] **Step 3: Add minimal scoped CSS**

Restyle the left group list as a single column and add `.slide-page-thumbnail-*` rules inside the center dock. Reuse existing colors, radii, button classes, and output stage scale. Do not change Preview, Projection, projector-only, Dock divider, or global background selectors.

- [ ] **Step 4: Run and confirm GREEN**

Run the focused structure test again and then `node --test src/v5/ui/V5AppShellMigration.test.js tests/preview-position-editor-source.test.mjs tests/projection-switch-source.test.mjs`.

Expected: all tests pass.

### Task 4: Full regression and Electron verification

**Files:**
- No source changes unless verification reveals a regression; any fix starts with a failing regression test.

- [ ] **Step 1: Run all automated tests**

Run: `npm test`

Expected: zero failures.

- [ ] **Step 2: Build**

Run: `npm run build`

Expected: exit code 0.

- [ ] **Step 3: Start the desktop app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

- [ ] **Step 4: Verify in Electron**

Confirm left groups only; center thumbnails; page click Preview; drag/add/delete; slide text move and double-click edit; shared image/video/default background; manual Projection submission; no submission on selection; close Projection reset; and regressions for main interface, Preview, Projection, second screen, automatic following, Dock/dividers, lyric paging, and black projection output.

