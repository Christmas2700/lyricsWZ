# Unified Floating Window System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace ordinary fixed editing dialogs and drawers with reusable, non-blocking, draggable and optionally resizable floating windows whose geometry is remembered per window.

**Architecture:** A pure `floatingWindowState` module handles persistence, default geometry, clamping, and stacking. A shared `FloatingWindow` React component handles pointer drag/resize interactions and the standard header/body/footer shell. Existing editor state and business handlers remain in their current owning components while only their containers and visibility rules change.

**Tech Stack:** React 19, browser Pointer Events, localStorage, CSS, Node built-in test runner, Vite, Electron.

---

### Task 1: Geometry and persistence state

**Files:**
- Create: `src/v5/ui/floatingWindowState.js`
- Create: `src/v5/ui/floatingWindowState.test.js`

- [ ] **Step 1: Write failing tests for storage keys and safe persisted geometry**

Test that `createFloatingWindowStorageKey("song-editor")` returns the namespaced key, that valid `{x,y,width,height}` data loads, and malformed/missing data returns `null`.

- [ ] **Step 2: Run the focused state test and verify RED**

Run: `node --test src/v5/ui/floatingWindowState.test.js`
Expected: FAIL because `floatingWindowState.js` does not exist.

- [ ] **Step 3: Implement storage helpers**

Implement `createFloatingWindowStorageKey`, `loadFloatingWindowGeometry`, and `saveFloatingWindowGeometry`. Validate all four values as finite numbers and catch localStorage access/JSON errors.

- [ ] **Step 4: Write failing tests for default placement and geometry clamping**

Cover right-side placement, cascade offsets, minimum sizes, maximum viewport sizes, negative coordinates, and restored windows that are outside a smaller viewport.

- [ ] **Step 5: Run the focused state test and verify RED**

Run: `node --test src/v5/ui/floatingWindowState.test.js`
Expected: FAIL because geometry calculation exports are missing.

- [ ] **Step 6: Implement geometry calculation**

Implement `createDefaultFloatingWindowGeometry` and `clampFloatingWindowGeometry`. Preserve the requested default size when it fits, constrain it to the viewport when it does not, and keep the full window reachable with a consistent edge margin.

- [ ] **Step 7: Write failing tests for shared z-index allocation**

Verify successive `allocateFloatingWindowZIndex()` calls strictly increase and remain above the application chrome.

- [ ] **Step 8: Implement z-index allocation and run GREEN**

Run: `node --test src/v5/ui/floatingWindowState.test.js`
Expected: PASS.

### Task 2: Shared FloatingWindow component

**Files:**
- Create: `src/v5/ui/components/FloatingWindow.jsx`
- Create: `src/v5/ui/components/FloatingWindow.test.js`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing component contract tests**

Use source-contract assertions consistent with the repository to require dialog semantics without `aria-modal`, a title-bar pointer handler, window-level pointer listeners, a conditional resize handle, click-to-front handling, viewport resize clamping, and persistence after pointer end.

- [ ] **Step 2: Run the focused component test and verify RED**

Run: `node --test src/v5/ui/components/FloatingWindow.test.js`
Expected: FAIL because `FloatingWindow.jsx` does not exist.

- [ ] **Step 3: Implement the shared component**

Create `FloatingWindow` with props `windowId`, `open`, `title`, `subtitle`, `onClose`, `children`, `footer`, `defaultWidth`, `defaultHeight`, `minWidth`, `minHeight`, `resizable`, and `className`. Initialize geometry from localStorage or the right-side default, clamp it after measuring, drag only from the header, resize only from the bottom-right handle, bring the shell forward on pointer down, and persist only after drag/resize ends.

- [ ] **Step 4: Add shared shell styling**

Add `.floating-window`, header, body, footer, close button, dragging state, and resize-handle rules. Use the current dark panel visual language and ensure body overflow is independent.

- [ ] **Step 5: Run focused tests and lint the new files**

Run: `node --test src/v5/ui/floatingWindowState.test.js src/v5/ui/components/FloatingWindow.test.js`
Expected: PASS.

Run: `npx eslint src/v5/ui/floatingWindowState.js src/v5/ui/floatingWindowState.test.js src/v5/ui/components/FloatingWindow.jsx src/v5/ui/components/FloatingWindow.test.js`
Expected: PASS.

### Task 3: Migrate existing overlay editors

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/App.css`
- Create: `tests/floating-window-migrations-source.test.mjs`

- [ ] **Step 1: Write a failing source migration test**

Require `song-editor`, `settings`, `lyric-page-editor`, and `song-library-search` `FloatingWindow` usages. Require ordinary editors not to be wrapped in `.modal-backdrop`, while preserving destructive `window.confirm` calls.

- [ ] **Step 2: Run the migration test and verify RED**

Run: `node --test tests/floating-window-migrations-source.test.mjs`
Expected: FAIL because existing overlays still use fixed modal/drawer shells.

- [ ] **Step 3: Migrate output settings and lyric-page editor**

Replace their backdrop/panel markup with `FloatingWindow`, moving existing header text into component props and existing buttons into `footer`. Keep every state update and save handler unchanged.

- [ ] **Step 4: Migrate song editor**

Replace only the drawer shell with `FloatingWindow windowId="song-editor" resizable`. Remove the `activeResource === "songs"` render restriction so the window can coexist with slide editing. Preserve the current content, footer actions, background selectors, Preview synchronization, save, and delete handlers.

- [ ] **Step 5: Migrate external song-library search**

Replace its ordinary modal shell with `FloatingWindow windowId="song-library-search" resizable` and preserve search/import logic.

- [ ] **Step 6: Adjust window-specific CSS and run GREEN**

Remove obsolete positioning/backdrop dependencies while retaining editor content styles.

Run: `node --test tests/floating-window-migrations-source.test.mjs`
Expected: PASS.

### Task 4: In-console project manager

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/App.css`
- Modify: `tests/floating-window-migrations-source.test.mjs`

- [ ] **Step 1: Extend the failing migration test**

Require the main-console Project Manager button to open local floating-window state, require `windowId="project-manager"`, and ensure the startup selector still renders `ProjectHomePanel` as the full-page gate.

- [ ] **Step 2: Run the migration test and verify RED**

Run: `node --test tests/floating-window-migrations-source.test.mjs`
Expected: FAIL because the header button still exits the current project.

- [ ] **Step 3: Make ProjectHomePanel embeddable**

Add a presentation prop that keeps startup selector markup unchanged but allows the same project operations to render inside a floating-window body without full-page app wrappers.

- [ ] **Step 4: Add independent project-manager visibility**

Add `showProjectManager`, change the console header button to open it, and render the embedded `ProjectHomePanel` inside `FloatingWindow windowId="project-manager" resizable`. Reuse all existing callbacks and keep project deletion confirmation unchanged.

- [ ] **Step 5: Run GREEN**

Run: `node --test tests/floating-window-migrations-source.test.mjs tests/project-home-loading-source.test.mjs tests/project-delete-source.test.mjs tests/project-import-export-ui-source.test.mjs`
Expected: PASS.

### Task 5: Slide/PPT floating editor

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`
- Modify: `tests/floating-window-migrations-source.test.mjs`

- [ ] **Step 1: Extend the failing migration test**

Require `windowId="slide-editor"`, a dedicated slide-editor visibility prop, and removal of the active-resource-only mounting restriction from the selected-slide form.

- [ ] **Step 2: Run the migration test and verify RED**

Run: `node --test tests/floating-window-migrations-source.test.mjs`
Expected: FAIL because slide editing remains fixed in the control dock.

- [ ] **Step 3: Add slide-editor visibility state**

Add `showSlideEditor` in `V5AppShell`. Open it when a slide is selected or created, pass it with an `onCloseSlideEditor` callback to `LyricsControlDock`, and do not close other floating editors.

- [ ] **Step 4: Wrap the existing slide form**

In `LyricsControlDock`, move the existing selected-slide editing JSX into `FloatingWindow windowId="slide-editor" resizable`. Preserve every existing slide update, media, style, save, duplicate, projection, and delete callback.

- [ ] **Step 5: Run focused slide and migration tests**

Run: `node --test tests/floating-window-migrations-source.test.mjs src/utils/slideEditorState.test.js src/utils/slideGroups.test.js tests/slide-page-image-source.test.mjs tests/slide-page-preview-source.test.mjs`
Expected: PASS for tests present in the current checkout.

### Task 6: Full verification

**Files:**
- Modify only files required to fix regressions exposed by verification.

- [ ] **Step 1: Run the complete automated suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: PASS, or document pre-existing unrelated failures while ensuring changed files pass focused lint.

- [ ] **Step 3: Build production assets**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 4: Start and verify Electron**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Verify in the Electron desktop application: dragging, resizing, geometry restoration, multiple simultaneous windows, click-to-front, closing independently, main-console and Preview clicks outside windows, live song background/video/side-image Preview updates, project management, slide editing, and destructive confirmations.

- [ ] **Step 5: Run required regression checks in Electron**

Check the main interface, background rhythm, Preview, Projection, dual-screen behavior, Dock, Dock dragging, split-bar dragging, lyric paging, and pure-black projection background. Do not use browser screenshots or browser behavior as evidence.
