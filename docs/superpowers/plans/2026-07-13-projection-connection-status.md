# Projection Connection Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add real-time external-display feedback and blocking guards for every projection action, while making background music play on the host by default.

**Architecture:** Electron owns display discovery and pushes normalized status snapshots through preload IPC. `V5AppShell` owns renderer state, one projection-availability guard, and host audio; `LyricsControlDock` renders the connection indicator and output selector without changing projection rendering.

**Tech Stack:** Electron CommonJS main/preload, React JSX, CSS, Node test runner.

---

### Task 1: Display status service and IPC

**Files:**
- Create: `electron/projectionDisplays.cjs`
- Create: `tests/projection-displays.test.cjs`
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`

- [ ] **Step 1: Write failing unit and source-contract tests**

Test `buildProjectionDisplayStatus(displays, primaryDisplay)` with one display and with an external display, then assert main/preload contain the query, subscription, message-box, and display event channels.

- [ ] **Step 2: Run tests and confirm RED**

Run: `node --test tests/projection-displays.test.cjs`
Expected: FAIL because `electron/projectionDisplays.cjs` and IPC APIs do not exist.

- [ ] **Step 3: Implement the status builder and IPC**

Add a pure helper returning `{ projectionConnected, displayCount, displayName, width, height }`. In `main.cjs`, query it from `screen.getAllDisplays()`, push it to the main window, register `display-added`, `display-removed`, and `display-metrics-changed`, expose `projection:get-display-status`, and expose a native warning dialog with the specified Chinese copy. Add corresponding preload APIs with removable listeners.

- [ ] **Step 4: Run tests and confirm GREEN**

Run: `node --test tests/projection-displays.test.cjs`
Expected: PASS.

### Task 2: Renderer state, unified guard, and status UI

**Files:**
- Create: `tests/projection-availability-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing source-contract tests**

Assert the shell queries and subscribes to display status, defines `checkProjectionAvailable()`, and calls it from lyric-page projection, preview send/restore, slide, countdown, blank-page, and projector-window-open handlers. Assert the Dock renders connected/disconnected text, name, and resolution while retaining the existing projection content status.

- [ ] **Step 2: Run tests and confirm RED**

Run: `node --test tests/projection-availability-source.test.mjs`
Expected: FAIL because the renderer state and guard are absent.

- [ ] **Step 3: Implement renderer integration**

Initialize a disconnected display snapshot, hydrate it after mount, subscribe/unsubscribe through preload, and define an async guard that re-queries status before sending and opens the native warning when unavailable. Gate every listed handler before it mutates projection state or opens the projection window. Pass the snapshot to the Dock and render a locally styled status pill in the header/right Dock area.

- [ ] **Step 4: Run tests and confirm GREEN**

Run: `node --test tests/projection-availability-source.test.mjs`
Expected: PASS.

### Task 3: Host-default background music

**Files:**
- Create: `tests/music-output-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing music lifecycle tests**

Assert normalized music state defaults `outputTarget` to `host`, playback is allowed without a projector in host mode, projector mode retains its window requirement, the main page owns a host audio element, and the Dock exposes both radio options.

- [ ] **Step 2: Run tests and confirm RED**

Run: `node --test tests/music-output-source.test.mjs`
Expected: FAIL because output selection and host audio do not exist.

- [ ] **Step 3: Implement host and projector playback ownership**

Extend normalization with `outputTarget`. Keep the current projector audio active only for `projector`; add a hidden host audio element active only for `host`. Route play, pause, volume, loop, ended, and output changes through the selected owner, defaulting to host. In projector mode retain the current disabled/play lifecycle rule.

- [ ] **Step 4: Run tests and confirm GREEN**

Run: `node --test tests/music-output-source.test.mjs`
Expected: PASS.

### Task 4: Full verification

**Files:**
- Verify only; no planned production changes.

- [ ] **Step 1: Run focused and complete automated checks**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 2: Compile**

Run: `npm run build`
Expected: Vite production build succeeds.

- [ ] **Step 3: Start the Electron desktop app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`
Expected: Vite and Electron start, main window loads, no startup exception.

- [ ] **Step 4: Verify no-display behavior in Electron**

Confirm the red Dock indicator, warning dialog on lyric/preview/slide/countdown/blank projection actions, and host music playback independent of the projector window.

- [ ] **Step 5: Verify hardware-dependent behavior when available**

With HDMI attached, confirm green status plus display metadata and successful sends; remove HDMI and confirm immediate red status. If hardware is unavailable, report these cases as not executed rather than passing.
