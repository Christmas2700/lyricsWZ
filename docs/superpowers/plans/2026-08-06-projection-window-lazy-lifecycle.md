# Projection Window Lazy Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the Projection window only on the first explicit open, reuse it with hide/show, and destroy it only during application shutdown.

**Architecture:** Keep Electron main as the lifecycle owner and the existing compact Program snapshot as the state boundary. Remove proactive preparation from startup, display events, and abnormal-close recovery; normal close becomes a pure control reset plus hide, while open creates-or-reuses and synchronizes before showing.

**Tech Stack:** Electron 42, CommonJS main process, React 19 renderer, Node test runner.

---

### Task 1: Lock the lazy lifecycle contract

**Files:**
- Modify: `tests/projection-switch-source.test.mjs`
- Modify: `tests/projection-displays.test.cjs`

- [x] **Step 1: Write failing source-contract tests**

Require the main-window `did-finish-load` handler and display refresh path to omit `prepareProjectorWindow`, require first open to call it after selecting the second display, require normal close to omit `clearProjectorOutput`, and require unexpected closure to omit automatic preparation.

- [x] **Step 2: Verify RED**

Run: `node --test tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs`

Expected: lifecycle assertions fail against the startup-prewarmed implementation.

### Task 2: Implement create-on-open and hide-only close

**Files:**
- Modify: `electron/main.cjs`

- [x] **Step 1: Remove proactive creation**

Keep `refreshProjectionDisplayStatus()` for status publication and disconnect cleanup, but remove all calls that create a Projection window from startup, display events, and the unexpected `closed` handler.

- [x] **Step 2: Make window absence normal**

Only pass `projectionRuntimeState` into `buildProjectionDisplayStatus()`. A connected external display without a Projection window remains available for an explicit open.

- [x] **Step 3: Reuse and reposition on open**

In `prepareProjectorWindow(targetDisplay)`, return an existing healthy renderer only after applying the current target display bounds while hidden. If no window exists, create and load it once. `openProjectorWindowWithStandby()` continues to synchronize the newest payload before `showInactive()`.

- [x] **Step 4: Retain renderer state on close**

Remove the standby update from `closeProjectorWindow()`. Keep generation invalidation, audio mute, `hide()`, state notifications, and the shutdown-only `destroyProjectorWindowForShutdown()` path.

- [x] **Step 5: Verify GREEN**

Run: `node --test tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs tests/projection-window-focus-source.test.mjs tests/project-manager-main-page-source.test.mjs src/utils/projectManagerTransition.test.js`

Expected: all focused lifecycle and project-exit tests pass.

### Task 3: Verify the application

**Files:**
- No production changes expected.

- [x] **Step 1: Run the full automated suite**

Run: `npm test`

Expected: zero test failures.

- [x] **Step 2: Run the production build**

Run: `npm run build`

Expected: Vite exits successfully.

- [x] **Step 3: Verify Electron behavior**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Verify startup leaves the second screen on the desktop; first open creates and displays current lyrics/PPT; close and project exit restore the desktop; reopening reuses the loaded page and shows current state; application exit leaves no Projection window.
