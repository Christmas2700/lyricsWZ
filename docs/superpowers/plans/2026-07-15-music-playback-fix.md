# Music Playback Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore reliable local music playback with visible state, actionable errors, and seekable progress in both host and projector output modes.

**Architecture:** Keep the existing music directory, `project-asset://` protocol, React state owner, and host/projector selection. Extend the existing music state and existing Electron IPC bridge so native media events are reflected in the control window without introducing another messaging architecture.

**Tech Stack:** Electron IPC and custom protocol, React 19 hooks, HTMLAudioElement events, Node test runner, CSS.

---

### Task 1: Specify playback state, progress, and error behavior

**Files:**
- Modify: `tests/music-output-source.test.mjs`
- Modify: `tests/project-assets.test.mjs`

- [ ] Add source-level regression assertions for `status`, `currentTime`, `duration`, `errorMessage`, all required audio events, seek handling, and projector telemetry through the existing preload bridge.
- [ ] Add protocol/file validation assertions for missing, unsupported, unreadable, and valid music files.
- [ ] Run `node --test tests/music-output-source.test.mjs tests/project-assets.test.mjs` and verify the new assertions fail for the missing behavior.

### Task 2: Validate imported and played files in Electron

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`

- [ ] Add a focused music-file inspection IPC handler that checks path presence, allowed extension, regular-file access, and read permission, returning stable Chinese error categories.
- [ ] Extend the existing projector music event bridge to carry status/progress/error telemetry back to the control window.
- [ ] Run the focused tests and verify the Electron contract assertions pass.

### Task 3: Synchronize React state with real audio events

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] Extend normalized state with `status`, `currentTime`, `duration`, and `errorMessage`, resetting transient playback state when a track changes.
- [ ] Validate the selected file before play, catch `audio.play()` rejection, and translate media errors into actionable Chinese messages.
- [ ] Bind `loadstart`, `loadedmetadata`, `timeupdate`, `play`, `pause`, `ended`, and `error` for host and projector audio elements.
- [ ] Seek the active audio element from the control window and synchronize projector time/status through the existing projector update and music event flow.
- [ ] Run the focused tests and verify state/event assertions pass.

### Task 4: Add progress and status UI

**Files:**
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`

- [ ] Render loading, playing, paused, and error labels with the concrete error message.
- [ ] Render `mm:ss / mm:ss` and a range input whose value follows `currentTime`, whose maximum follows `duration`, and whose change handler seeks playback.
- [ ] Style the controls using the existing compact dark card language and responsive sizing.
- [ ] Run the focused source tests and confirm the UI assertions pass.

### Task 5: Verify the complete Electron behavior

**Files:**
- Test: existing Node test suite and Electron desktop application

- [ ] Run `npm test` and confirm zero failures.
- [ ] Run `npm run build` and confirm a successful production build.
- [ ] Run `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.
- [ ] In Electron, verify MP3 upload, play, live status/time/progress, seek, pause/resume, track change reset, and missing/unsupported/error feedback.
- [ ] Sanity-check lyrics projection, backgrounds, projector window, dual-screen path, and voice controls for regressions.
