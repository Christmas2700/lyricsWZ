# Offline Audio Format Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve six supported original audio formats and generate/reuse offline MP3 playback copies for reliable Electron playback.

**Architecture:** Keep the current renderer playlist and native `<audio>` components. Add focused CommonJS helpers in Electron for format validation, deterministic cache conversion, safe deletion, and FFmpeg resolution; expose results through the existing preload boundary and extend track normalization with original/playback metadata.

**Tech Stack:** Electron 42, Node.js CommonJS/ES modules, React 19, Node test runner, FFmpeg/libmp3lame audio-only release resources.

---

### Task 1: Audio asset helper contract

**Files:**
- Create: `electron/musicAssets.cjs`
- Create: `tests/music-assets.test.cjs`

- [ ] Write failing tests for the exact six extensions, uppercase normalization, the required support message, SHA-256 cache naming, existing non-empty cache reuse, atomic conversion output, failed temporary-file cleanup, and managed-directory deletion boundaries.
- [ ] Run `node --test tests/music-assets.test.cjs` and confirm failures are caused by the missing helper.
- [ ] Implement the minimal pure helpers and injected-process conversion function in `electron/musicAssets.cjs`.
- [ ] Re-run `node --test tests/music-assets.test.cjs` and confirm all tests pass.

### Task 2: Electron import, conversion, inspection, and deletion IPC

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`
- Modify: `tests/music-output-source.test.mjs`

- [ ] Add failing source-contract tests for FFmpeg resolution, conversion metadata, cache reuse, deletion IPC, and the exact support message.
- [ ] Run `node --test tests/music-output-source.test.mjs` and confirm the new assertions fail.
- [ ] Route music validation/import through `musicAssets.cjs`; preserve the original, generate/reuse MP3 for non-MP3, return `originalPath`, `originalExtension`, `playbackPath`, and playback URL, and add safe `delete-music-files` IPC.
- [ ] Expose `deleteMusicFiles` in preload and re-run both focused test files.

### Task 3: Playlist schema and renderer behavior

**Files:**
- Modify: `src/v5/music/musicPlaylist.js`
- Modify: `src/v5/music/musicPlaylist.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`

- [ ] Add failing tests proving original metadata and playback paths survive normalization/migration and that compatibility fields use the MP3 playback source.
- [ ] Run `node --test src/v5/music/musicPlaylist.test.js` and confirm the new tests fail.
- [ ] Extend normalized track fields, map import results to the new schema, strictly validate selected extensions before IPC, and await safe file deletion before removing state.
- [ ] Change the file input accept value to the exact six extensions without broad `audio/*`, and show the shared supported-format message for rejected files.
- [ ] Re-run playlist and music source tests.

### Task 4: Project package compatibility

**Files:**
- Modify: `electron/projectPackage.cjs`
- Modify: `tests/project-package.test.mjs`

- [ ] Add failing tests showing `originalPath` and `playbackPath` are both exported, imported, and hydrated as music assets.
- [ ] Run `node --test tests/project-package.test.mjs` and confirm failure on the new cache fields.
- [ ] Add the new path fields to the existing generic asset rewrite contract without changing unrelated project data.
- [ ] Re-run the focused package tests.

### Task 5: Audio-only FFmpeg release resources

**Files:**
- Create: `scripts/verify-audio-ffmpeg.cjs`
- Create: `scripts/build-audio-ffmpeg-macos-arm64.sh`
- Create: `scripts/build-audio-ffmpeg-windows-x64.sh`
- Modify: `package.json`

- [ ] Add a verifier that checks target architecture, required demuxers/decoders, `libmp3lame`, and absence of video encoders.
- [ ] Add reproducible minimal-build scripts with `--disable-everything`, explicit audio capabilities, network disabled, and platform-specific output paths.
- [ ] Add electron-builder `extraResources` entries scoped to the matching platform/architecture and verification scripts that fail before packaging if a required binary is missing or oversized.
- [ ] Run the verifier against the local Apple Silicon audio binary.

### Task 6: Full verification

**Files:**
- Verify only; fix only files already in scope if a regression is found.

- [ ] Run `npm test` and confirm zero failures.
- [ ] Run `npm run build` and confirm exit code 0.
- [ ] Start the desktop app with `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.
- [ ] In Electron, verify MP3, M4A, WAV, mixed batch upload, ordering, deletion, play/pause/next, host background music, projector background music, and explicit unsupported-file feedback.
- [ ] Confirm the main interface, Preview, Projection, dual-screen behavior, Dock dragging, split-bar dragging, lyric paging, rhythm background, and black projection background remain intact. Do not use browser evidence.
