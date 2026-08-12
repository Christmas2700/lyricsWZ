# Space Clear Projection Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make keyboard Space and every blank-page button invoke one `clearProjection()` action that updates the renderer program state and the second-screen Projection window, while keeping typing contexts untouched and aligning PageUp/PageDown with existing projection navigation.

**Architecture:** Keep the existing Electron `before-input-event -> control:input -> renderer` bridge and the existing `commitProgramState -> projection:submit -> projector:update` submission path. Rename the renderer blank-page business action to `clearProjection()`, route Space and blank-page buttons through it, and extend the shared keyboard action resolver plus Electron control-code allowlist for PageUp/PageDown.

**Tech Stack:** Electron, React, Node.js built-in test runner, ESLint, Vite.

---

### Task 1: Lock the Electron keyboard bridge behavior

**Files:**
- Modify: `tests/window-control-policy.test.cjs`
- Modify: `electron/windowControlPolicy.cjs`

- [ ] **Step 1: Write the failing test**

Add PageUp and PageDown to the forwarded desktop control-key table and assert that typing contexts leave Space, arrows, PageUp, and PageDown untouched.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/window-control-policy.test.cjs`

Expected: FAIL because PageUp/PageDown are not currently in `CONTROL_CODES`.

- [ ] **Step 3: Write minimal implementation**

Add `PageUp` and `PageDown` to `CONTROL_CODES`; retain the existing `isTyping()` guard before `event.preventDefault()` so text editing is unaffected.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/window-control-policy.test.cjs`

Expected: PASS.

### Task 2: Unify Space and blank-page controls

**Files:**
- Modify: `src/v5/ui/V5AppShellMigration.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`

- [ ] **Step 1: Write the failing test**

Assert that `V5AppShell` defines `clearProjection()`, that the Space branch calls it, and that all blank-page button props/handlers use that same action without calling `clearPreview()`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/v5/ui/V5AppShellMigration.test.js`

Expected: FAIL because the current action is still named `showBlankProjection`.

- [ ] **Step 3: Write minimal implementation**

Rename `showBlankProjection()` to `clearProjection()` without changing its `commitProgramState(createBlankProgramState())` submission behavior, then update the Space handler and every blank-page button prop/call site.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/v5/ui/V5AppShellMigration.test.js`

Expected: PASS.

### Task 3: Align page keys with existing projection navigation

**Files:**
- Modify: `src/utils/keyboardNavigation.test.js`
- Modify: `src/utils/keyboardNavigation.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write the failing test**

Assert that PageDown resolves to the same `projectNext` business action as the forward direction keys and PageUp resolves to `projectPrevious`, including preview-only movement while blank projection pause is active.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/utils/keyboardNavigation.test.js`

Expected: FAIL because PageUp/PageDown currently resolve to `ignore`.

- [ ] **Step 3: Write minimal implementation**

Map PageDown to next and PageUp to previous in the shared action resolver. Use the resolver in `handleGlobalHotkeys` so these keys call the existing `projectNextProgram()` / `projectPreviousProgram()` functions used by mouse navigation controls.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/utils/keyboardNavigation.test.js`

Expected: PASS.

### Task 4: Verify the complete behavior

**Files:**
- Verify only; no additional production files expected.

- [ ] **Step 1: Run focused tests**

Run: `node --test tests/window-control-policy.test.cjs src/utils/keyboardNavigation.test.js src/v5/ui/V5AppShellMigration.test.js`

Expected: all tests PASS.

- [ ] **Step 2: Run repository verification**

Run: `npm test`, `npm run lint`, and `npm run build`.

Expected: zero test failures, zero lint errors, successful Vite build.

- [ ] **Step 3: Run Electron verification**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.

Expected: Space and blank-page buttons clear Preview/Program/Projection through one action; lyrics -> Space -> lyrics -> Space remains stable; typing Space in editable fields is preserved; no-second-display handling remains safe; with a second display, Projection clears immediately.
