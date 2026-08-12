# Preview Lyric Position Editing Regression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore direct lyric selection and live position dragging in the console Preview while keeping Projection output-only and preserving current-page versus whole-song synchronization.

**Architecture:** Keep the existing `PreviewPositionEditor` overlay and canonical lyric-element update path. Fix the Preview legacy-state adapter so a live page with the same identity supersedes its captured snapshot, enable Preview editing by default, and stop clearing selection/editing state merely because Preview content identity changes. Do not change Projection mounting or add a second drag implementation.

**Tech Stack:** React, Node test runner, Vite, Electron

---

### Task 1: Add regression coverage for live Preview page refresh

**Files:**
- Modify: `src/v5/ui/previewPositionEditor.test.js`
- Modify: `tests/preview-position-editor-source.test.mjs`

- [x] **Step 1: Write the failing live-page regression test**

Add a same-page case where the captured page and live page share an ID but have different canonical text positions:

```js
test("refreshes the captured Preview lyric page from the matching live resource", () => {
  const capturedPage = {
    id: "song-a-page-3",
    elements: [{
      id: "song-a-page-3-text",
      type: "text",
      role: "lyric",
      text: "Song A page 3",
      style: { xPercent: 25, yPercent: 30 }
    }]
  };
  const livePage = {
    ...capturedPage,
    elements: [{
      ...capturedPage.elements[0],
      style: { xPercent: 62, yPercent: 71 }
    }]
  };
  const previewState = {
    mode: "lyric",
    songId: "song-a",
    lyricPageIndex: 2,
    lyricLines: ["Song A page 3"],
    snapshot: { mode: "lyric", pagePayload: { lyricPage: capturedPage } }
  };

  const nextState = createPreviewPositionLegacyState(previewState, livePage);

  assert.deepEqual(nextState.snapshot.pagePayload.lyricPage, livePage);
  assert.notEqual(nextState.snapshot.pagePayload.lyricPage, livePage);
});
```

Keep the existing different-page isolation case to prove an unrelated editing resource cannot replace the captured Preview page.

- [x] **Step 2: Add source-contract assertions for direct editing and state retention**

Update the shell source test to require:

```js
assert.match(shellSource, /previewPositionEditing,\s*setPreviewPositionEditing\]\s*=\s*useState\(true\)/);
assert.doesNotMatch(
  shellSource,
  /setSelectedPreviewNodeId\(null\);[\s\S]*effectivePreviewState\.songId[\s\S]*effectivePreviewState\.lyricPageIndex/
);
```

Keep the existing assertions proving editor props only reach the console Preview `OutputWorkspace`.

- [x] **Step 3: Run the focused tests and verify RED**

Run:

```bash
node --test src/v5/ui/previewPositionEditor.test.js tests/preview-position-editor-source.test.mjs
```

Expected: FAIL because the matching live page is ignored, editing defaults to `false`, and the Preview identity effect still clears selection/editing state.

### Task 2: Apply the minimal Preview state fix

**Files:**
- Modify: `src/v5/ui/previewPositionEditor.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [x] **Step 1: Prefer the matching live lyric page**

Resolve the page placed into `snapshot.pagePayload.lyricPage` as follows:

```js
const capturedLyricPage =
  pagePayload.lyricPage && typeof pagePayload.lyricPage === "object"
    ? pagePayload.lyricPage
    : null;
const liveLyricPageMatchesCapture =
  capturedLyricPage
  && lyricPage
  && capturedLyricPage.id === lyricPage.id;
const previewLyricPage = liveLyricPageMatchesCapture
  ? lyricPage
  : capturedLyricPage || lyricPage;
```

Clone `previewLyricPage` into the outgoing snapshot. This keeps Preview/Projection resource isolation while allowing position edits on the currently previewed page to render immediately.

- [x] **Step 2: Make direct Preview editing available**

Initialize the existing mode as active:

```js
const [previewPositionEditing, setPreviewPositionEditing] = useState(true);
```

Keep the existing toggle so the operator can temporarily disable hit regions when needed.

- [x] **Step 3: Remove the content-identity reset effect**

Delete the effect that clears `selectedPreviewNodeId` and `editingPreviewNodeId` whenever `previewPositionEditing`, Preview mode, song, page, or slide changes. Keep explicit cleanup in destructive actions and explicit edit-mode handling.

- [x] **Step 4: Run the focused tests and verify GREEN**

Run:

```bash
node --test src/v5/ui/previewPositionEditor.test.js tests/preview-position-editor-source.test.mjs src/v5/ui/components/PreviewPositionEditor.test.js src/v5/outputs/outputContracts.test.js src/utils/projectionElements.test.js src/v5/stage/stageEngine.test.js
```

Expected: PASS with zero failures.

### Task 3: Verify build and Electron behavior

**Files:**
- No additional source files

- [x] **Step 1: Run the complete automated suite**

Run:

```bash
npm test
npm run build
```

Expected: both commands exit 0.

- [x] **Step 2: Start the actual Electron app**

Run:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Expected: Vite and Electron start, and the main console loads.

- [x] **Step 3: Verify the requested interaction matrix**

In Electron:

1. Open a lyric song and click its lyric page.
2. Click the lyric directly in Preview without first enabling a separate display layer; confirm a selection outline appears.
3. Drag the lyric; confirm Preview moves during the gesture and the saved canonical `xPercent/yPercent` match the visible center.
4. With whole-song synchronization enabled, confirm all lyric pages receive the position; disable it and confirm only the active page changes.
5. Send Preview to Projection and confirm the output position matches.
6. Switch songs and pages, then click and drag again; confirm editing remains available.
7. Confirm Projection has no selection outline, hit regions, or drag behavior.
8. Sanity-check Dock drag, split-bar drag, lyric paging, background rhythm, and pure black projection fallback.

- [x] **Step 4: Restore reproduction data**

Restore the lyric position changed during pre-fix reproduction to its recorded pre-test canonical values, then verify the restored position is visible and saved.
