# Projection Switch Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an explicit, highest-priority projector window switch with a default-background standby state and configurable close confirmation.

**Architecture:** Electron owns `projectionEnabled` and `projectionContentActive`, gates the existing projection submitter, and hides the existing BrowserWindow for immediate desktop restoration. React mirrors that state, builds standby through the existing blank/default-background path, and renders the control, waiting state, and safety setting without changing Preview or projection rendering.

**Tech Stack:** Electron CommonJS IPC, React 19, existing V5 projection state builders, CSS, Node test runner.

---

### Task 1: Projection runtime gate

**Files:**
- Modify: `electron/projectionSubmit.cjs`
- Modify: `tests/projection-submit.test.cjs`

- [ ] Add failing tests for disabled submissions, waiting-state automatic submissions, explicit user activation, and close-generation supersession.
- [ ] Run `node --test tests/projection-submit.test.cjs`; expect the new cases to fail because the submitter has no runtime-state dependencies.
- [ ] Extend `createProjectionSubmitter` with `getProjectionControlState()` and `markProjectionContentActive()` dependencies. Return `PROJECTION_DISABLED` when disabled, return `PROJECTION_WAITING_FOR_USER` for non-activating traffic during standby, and re-check the control generation after window creation and before payload delivery.
- [ ] Re-run the focused test; expect all cases to pass.

### Task 2: Main-process priority control and IPC

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`
- Modify: `tests/projection-displays.test.cjs`
- Create: `tests/projection-switch-source.test.mjs`

- [ ] Add failing source-contract assertions for the two default-false booleans, generation invalidation, synchronous close ordering, pending-ack rejection, hidden-window standby opening, native confirmation copy, and preload APIs.
- [ ] Run `node --test tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs`; expect failures for missing state and channels.
- [ ] Add authoritative main-process state and include it in `getProjectorWindowState()`.
- [ ] Refactor the existing payload sender into one helper so normal submit and standby open reuse the same acknowledgement path.
- [ ] Implement `projector:open` with `{ standbyPayload }`: detect the second display, enable output, prepare the hidden window with standby, show inactive only after apply, and reset to disabled on failure.
- [ ] Implement `projection:show-standby` through the same sender and mark content inactive after applying the default background.
- [ ] Make `projector:close` synchronously disable both states, increment generation, reject pending acknowledgements, clear the cached payload, mute, and hide.
- [ ] Add `projection:confirm-close` with the specified native dialog and expose open/standby/confirm methods through preload.
- [ ] Re-run the focused tests; expect them to pass.

### Task 3: Renderer states, user activation, and close protection

**Files:**
- Modify: `src/v5/outputs/outputSettings.js`
- Modify: `src/v5/outputs/outputSettings.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `tests/projection-availability-source.test.mjs`
- Modify: `tests/header-status-indicator-source.test.mjs`

- [ ] Add failing tests that default `projectionCloseProtection` to `confirm`, preserve `immediate`, require renderer state mirroring, forbid `commitProgramState(programState)` during open, require a default-background standby payload, and mark manual content activation explicitly.
- [ ] Run the focused tests; expect failures for the missing setting and renderer behavior.
- [ ] Normalize `projectionCloseProtection` in the existing output settings object.
- [ ] Mirror `projectionEnabled` and `projectionContentActive` from projector-window state IPC.
- [ ] Build standby with `buildBlankProgramState({ fallbackBackground: emptyBackground })`; do not use project, song, slide, or current Program state.
- [ ] Change open to send only this standby payload. Change clear to use `projection:show-standby`. Mark successful manual content submissions as activation requests, while voice traffic remains non-activating.
- [ ] Apply close protection before invoking the priority close IPC; immediate mode skips confirmation.
- [ ] Re-run the focused tests; expect them to pass.

### Task 4: Top Dock status and Settings UI

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/App.css`
- Modify: `tests/projection-switch-source.test.mjs`

- [ ] Add failing UI source assertions for exact green/white/red labels, waiting text, one top-Dock control, Projection settings radios, and the absence of a long-press option.
- [ ] Run `node --test tests/projection-switch-source.test.mjs`; expect UI assertions to fail.
- [ ] Move the existing F4 projection control into the top Dock row, map runtime and display status to the three labels, render waiting status when enabled but inactive, and add scoped styles.
- [ ] Add the `投影` settings section with `点击确认关闭` and `立即关闭投影` radio choices.
- [ ] Re-run the focused test; expect it to pass.

### Task 5: Full verification

**Files:**
- Verify only.

- [ ] Run `npm test`; expect zero failed tests.
- [ ] Run `npm run build`; expect a successful Vite build.
- [ ] Run `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`; expect Vite and Electron startup without a startup exception.
- [ ] In Electron, verify default closed state, native confirmation and immediate close, desktop restoration, reopen-to-default-background without old content, waiting/content-active status transitions, explicit lyric/PPT/send activation, clear-to-default-background, no-display warning, Preview continuity, and regression surfaces.
