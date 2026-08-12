# Dirty Autosave Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Only persist real project-content edits, debounce writes for 1000 ms, serialize saves, preserve edits made during a save, and flush dirty work before project switches or app exit.

**Architecture:** Add a pure project-content selector that removes selection, Preview/Projection, playback, countdown runtime, and other UI state from the persistence signature. Add a framework-independent dirty-save coordinator with generation tracking and one in-flight save. Integrate both into the existing V5 shell and add a small Electron close handshake; keep the existing project schema wrapper and feature logic intact.

**Tech Stack:** React 19, Electron IPC, Node test runner, Vite.

---

### Task 1: Project-content boundary tests

**Files:**
- Create: `src/utils/projectPersistence.test.js`
- Create: `src/utils/projectPersistence.js`

- [ ] Write tests proving song/slide/config edits change the signature while selection, preview, projection, playback, countdown runtime, and equivalent object references do not.
- [ ] Run `node --test src/utils/projectPersistence.test.js` and confirm it fails because the module/API does not exist.
- [ ] Implement `createPersistableWorkspaceState` and `createProjectContentSignature` with stable key ordering and runtime-field removal.
- [ ] Re-run the focused test and confirm it passes.

### Task 2: Dirty-save coordinator tests

**Files:**
- Create: `src/utils/dirtySaveCoordinator.test.js`
- Create: `src/utils/dirtySaveCoordinator.js`

- [ ] Write fake-timer tests for 1000 ms debounce, timer reset, no clean save, one in-flight write, dirty-during-save follow-up, failure retention, reset, and flush.
- [ ] Run `node --test src/utils/dirtySaveCoordinator.test.js` and confirm it fails because the coordinator does not exist.
- [ ] Implement `createDirtySaveCoordinator` with a generation counter, pending timer, in-flight promise, status callback, `markDirty`, `reset`, `flush`, and `dispose`.
- [ ] Re-run the focused test and confirm it passes.

### Task 3: React integration

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Test: `tests/project-dirty-autosave-source.test.mjs`

- [ ] Add a source regression test requiring the content signature boundary, 1000 ms coordinator, explicit `pending/saving/saved/failed` status mapping, removal of the broad runtime dependency autosave effect, and project-switch flush.
- [ ] Run the source test and confirm it fails on the current implementation.
- [ ] Replace `schedulePersist` and its broad effect with the coordinator. Build the latest snapshot at write time, include committed existing song/slide drafts, reset the baseline after hydration/undo, and await `flush` before switching projects.
- [ ] Re-run focused persistence tests and confirm they pass.

### Task 4: Electron close flush

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Test: `tests/project-dirty-autosave-source.test.mjs`

- [ ] Extend the source test to require a close request/confirmation IPC handshake.
- [ ] Run the source test and confirm the new assertion fails.
- [ ] Intercept main-window close once, request renderer flush, confirm close without writing when clean, and show a clear choice if dirty saving fails.
- [ ] Re-run the focused tests and confirm they pass.

### Task 5: Verification

**Files:**
- Verify only.

- [ ] Run `npm test` and resolve only regressions caused by this change.
- [ ] Run `npm run build` and confirm exit code 0.
- [ ] Run `npm run electron:dev` from the required repository.
- [ ] In Electron, verify song/page/slide/tab switching keeps `已保存`, lyrics edits show `待保存` then one `保存中` then `已保存`, rapid edits coalesce, switching after editing preserves the change, ordinary switching produces zero `save-project` logs, and Preview/Projection/dual-screen/undo remain operational.

