# Projection Metadata Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep song and slide classification metadata visible in the control UI while preventing it from entering or rendering in Preview and Projection.

**Architecture:** Preserve the existing song and slide objects used by the control interface. Add explicit projection-only allowlists at the program snapshot and Preview runtime-resource boundaries, then keep the shared scene composer defensive by rendering only the song title on title pages.

**Tech Stack:** React, Electron, Vite, Node.js built-in test runner

---

### Task 1: Reproduce the metadata leak

**Files:**
- Modify: `src/utils/projectionSnapshot.test.js`
- Modify: `src/v5/runtime/projectionRuntimeAdapter.test.js`
- Modify: `src/v5/stage/stageEngine.test.js`

- [ ] **Step 1: Add failing snapshot-boundary tests**

Add a welcome-song fixture containing `title`, `type`, `category`, `tag`, `tags`, management notes, and `lyrics`. Assert that song-title and lyric program snapshots keep the title, lyrics, page data, styles, and visual fields but contain none of the metadata markers. Add a fixed-slide fixture and assert that its `type` is absent while title and content remain.

- [ ] **Step 2: Add failing Preview and Projection rendering tests**

Render the welcome-song fixture through both `source: "preview"` and `source: "program"`. Assert that title scenes contain only `欢迎新朋友`, lyric scenes contain only the lyric lines, and no rendered node contains `新人欢迎歌曲`. Repeat the metadata exclusion assertion for offering songs and notification slides.

- [ ] **Step 3: Verify the tests fail for the reported reason**

Run:

```bash
node --test src/utils/projectionSnapshot.test.js src/v5/runtime/projectionRuntimeAdapter.test.js src/v5/stage/stageEngine.test.js
```

Expected: assertion failures show metadata fields remain in snapshots and `song.tag` still creates a second title-page node.

### Task 2: Establish projection-only data boundaries

**Files:**
- Modify: `src/utils/projectionSnapshot.js`
- Modify: `src/v5/runtime/projectionRuntimeAdapter.js`
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Add allowlisted projection data builders**

Export helpers that create cloned projection-only song, slide, and lyric-page payloads. Song projection data may include only operational identity, `title`, `lyrics`, lyric pages/styles, backgrounds, images, and title style. Slide projection data may include only operational identity, title/content, page elements, styles, backgrounds, images, and display mode.

- [ ] **Step 2: Apply the builders to program snapshots**

Use the helpers in `buildSongTitleProgramState`, `buildLyricProgramState`, and `buildSlideProgramState`. Do not mutate the original objects used by `SongLibraryDock` or the editing controls.

- [ ] **Step 3: Apply the builders to Preview runtime resources and external-song requests**

Map runtime `songs` and `slides` through the projection-only builders before the Preview scene store is created. Sanitize snapshot/external song and slide inputs as a second entry-point guard.

- [ ] **Step 4: Make the shared scene composer metadata-blind**

Remove the `song.tag` node from song-title scene composition. Keep title, lyric, slide text, page elements, images, and backgrounds unchanged. Remove the legacy JSX fallback that could still render `song.tag`.

- [ ] **Step 5: Verify the focused tests pass**

Run:

```bash
node --test src/utils/projectionSnapshot.test.js src/v5/runtime/projectionRuntimeAdapter.test.js src/v5/stage/stageEngine.test.js
```

Expected: all focused tests pass.

### Task 3: Verify all fixed-template and regression paths

**Files:**
- Test: `src/**/*.test.js`
- Test: `tests/*.test.mjs`
- Test: `tests/*.test.cjs`

- [ ] **Step 1: Run the full automated suite**

```bash
npm test
npm run lint
npm run build
```

Expected: every command exits with status 0.

- [ ] **Step 2: Start and inspect the Electron app**

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Verify in Electron that the control interface still shows song name plus type/tag, while Preview and Projection render only the title/lyrics for welcome and offering songs and only title/content for notification slides. Confirm the metadata text is absent, then sanity-check Preview/Projection parity, lyric paging, dual-screen projection, Dock dragging, divider dragging, and black blank output.
