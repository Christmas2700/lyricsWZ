# Projection Submit Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every projection action succeed only after the Electron main process freshly detects a second display, creates or repositions a usable projector window there, and delivers content.

**Architecture:** Add one invoke-based main/preload submission boundary and make renderer program-state changes transactional. Keep the existing output workspace layout and switch only the Projection pane's status/content rendering based on detection, connection, and successful-submit state.

**Tech Stack:** Electron CommonJS main/preload, React JSX, Node test runner, Vite.

---

### Task 1: Main-process real-time submit contract

**Files:**
- Modify: `tests/projection-displays.test.cjs`
- Modify: `electron/main.cjs`
- Modify: `electron/projectionDisplays.cjs`

- [ ] Add failing tests for `NO_SECOND_DISPLAY`, no window creation without a second display, real external `bounds`, window failure, and success only after payload delivery.
- [ ] Run `node --test tests/projection-displays.test.cjs` and confirm the new assertions fail for the missing submit handler.
- [ ] Implement a fresh-display selector and `projection:submit` handler that creates/repositions, awaits readiness/visibility, sends content, then returns `{ success: true }`.
- [ ] Make `display-removed` close/hide the projector without replay, clear the last payload, and publish disconnected state.
- [ ] Re-run `node --test tests/projection-displays.test.cjs` and confirm it passes.

### Task 2: Promise preload bridge and transactional renderer

**Files:**
- Modify: `electron/preload.cjs`
- Modify: `tests/projection-availability-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] Add failing source-contract tests requiring `submitProjection`, await-before-commit ordering, failure preservation, disconnect clearing, and unified use by lyric, preview, slides, notification/blank, countdown, and open-window entry points.
- [ ] Run `node --test tests/projection-availability-source.test.mjs` and confirm the new assertions fail.
- [ ] Expose `submitProjection(payload)` through preload and replace send-entry success assumptions with a shared async transaction helper.
- [ ] Ensure failed results show the returned message without applying program state, while successful results apply state and mark the current connection session as outputting.
- [ ] Re-run `node --test tests/projection-availability-source.test.mjs` and confirm it passes.

### Task 3: Persistent Projection pane and connection empty states

**Files:**
- Modify: `src/v5/ui/components/OutputWorkspace.jsx`
- Modify: `tests/projection-availability-source.test.mjs`
- Modify only if required: `src/App.css`

- [ ] Add failing assertions for the four required Projection states and conditional `正在输出` rendering.
- [ ] Run the focused test and confirm RED.
- [ ] Pass display/output status into `OutputWorkspace`, retain both panes, and render the existing Program output only after a successful submit.
- [ ] Re-run the focused test and confirm GREEN without changing pane proportions.

### Task 4: Full verification

**Files:**
- Verify only.

- [ ] Run the focused projection tests.
- [ ] Run `npm test` and record pass/fail counts.
- [ ] Run `npm run build` and record the exit status.
- [ ] Run `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.
- [ ] Verify no-second-display startup, persistent Projection pane, blocked send, explicit warning, no main-screen projector window, and no `正在输出` state.
- [ ] If real second-display hardware is available, verify connect/send/placement/unplug/re-block. Otherwise report those steps as not executed.
