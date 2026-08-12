# Song Global Elements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent song-level shared image layer that every lyric page inherits while retaining independent page elements and existing lyric text editing behavior.

**Architecture:** Keep normalization, composition, promotion, and ownership-sensitive immutable updates in `src/utils/projectionElements.js`. Feed the composed global-first element array through the existing v5 scene composer, carry ownership metadata into Preview editing, and persist `song.globalElements` through existing song and snapshot boundaries. The existing whole-song text-style synchronization remains unchanged.

**Tech Stack:** React 19, JavaScript ES modules, Node.js built-in test runner, Vite, Electron.

**Working-tree constraint:** The checkout already contains extensive user-owned uncommitted work, including the feature-owning files. Modify only the scoped files below, do not reset unrelated changes, and do not create production-code commits that would capture pre-existing user changes.

---

### Task 1: Define the shared-element data contract

**Files:**
- Modify: `src/utils/projectionElements.test.js`
- Modify: `src/utils/projectionElements.js`

- [ ] **Step 1: Write failing normalization and composition tests**

Extend the imports in `src/utils/projectionElements.test.js` with:

```js
composeLyricProjectionElements,
normalizeSongGlobalElements,
promotePageImageToSongGlobal
```

Add tests using a song-global image, a page lyric text element, and a page image. Assert that:

```js
const globalElements = normalizeSongGlobalElements([
  { id: "song-1-global-image-1", type: "image", source: { src: "global.png" }, position: { xPercent: 25, yPercent: 35 }, size: { widthPercent: 20 }, rotation: 17 },
  { id: "invalid-global-text", type: "text", text: "must not become global" }
], { songId: "song-1" });
assert.equal(globalElements.length, 1);
assert.equal(globalElements[0].rotation, 17);

const page = {
  id: "page-1",
  elements: [
    { id: "page-1-text", type: "text", role: "lyric", text: "Line", style: {} },
    { id: "page-1-image-1", type: "image", source: { src: "local.png" } }
  ]
};
assert.deepEqual(
  composeLyricProjectionElements({ id: "song-1", globalElements }, page).map((element) => element.id),
  ["song-1-global-image-1", "page-1-text", "page-1-image-1"]
);
```

Add a second assertion with `excludedGlobalElementIds: ["song-1-global-image-1"]` and expect only page IDs. Confirm neither source array is mutated.

- [ ] **Step 2: Write a failing promotion test**

Create a page-owned image containing position, size, scale, rotation, opacity, object fit, visibility, and source metadata. Call:

```js
const promoted = promotePageImageToSongGlobal({
  songId: "song-1",
  globalElements: [{ id: "song-1-global-image-1", type: "image", source: { src: "existing.png" } }],
  pageElements: [lyricText, localImage],
  elementId: localImage.id
});
```

Expect `promoted.globalElementId === "song-1-global-image-2"`, the global clone to preserve all image geometry and source fields, the original ID to be absent from `promoted.pageElements`, and the lyric text element to remain unchanged. Also assert unknown IDs and text IDs return `null` without mutation.

- [ ] **Step 3: Run the focused test and verify RED**

Run:

```bash
node --test src/utils/projectionElements.test.js
```

Expected: FAIL because the three new helpers are not exported.

- [ ] **Step 4: Implement minimal pure helpers**

In `src/utils/projectionElements.js`:

```js
export function normalizeSongGlobalElements(elements = [], { songId = "song" } = {}) {
  const resourceId = `${stableResourceId(songId, "song")}-global`;
  return normalizeCanonicalElements(Array.isArray(elements) ? elements : [], {
    resourceId,
    fallbackRole: "lyric"
  }).filter((element) => element.type === "image");
}

export function composeLyricProjectionElements(song = {}, page = {}) {
  const excludedIds = new Set(
    Array.isArray(page?.excludedGlobalElementIds)
      ? page.excludedGlobalElementIds.filter((id) => typeof id === "string" && id)
      : []
  );
  const inherited = normalizeSongGlobalElements(song?.globalElements, { songId: song?.id })
    .filter((element) => !excludedIds.has(element.id));
  return [...inherited, ...(Array.isArray(page?.elements) ? page.elements : [])];
}
```

Implement `promotePageImageToSongGlobal` by finding an image in `pageElements`, generating the next free `${stableResourceId(songId)}-global-image-N` ID, normalizing a cloned image with that ID, appending it to normalized global elements, and filtering only the source image from the page array. Return `{ globalElements, pageElements, globalElementId }` or `null`.

- [ ] **Step 5: Run the focused test and verify GREEN**

Run:

```bash
node --test src/utils/projectionElements.test.js
```

Expected: PASS with zero failures.

### Task 2: Render and snapshot the shared layer

**Files:**
- Modify: `src/v5/stage/stageEngine.test.js`
- Modify: `src/v5/stage/sceneComposer.js`
- Modify: `src/utils/projectionSnapshot.test.js`
- Modify: `src/utils/projectionSnapshot.js`
- Modify: `src/utils/projectPersistence.test.js`

- [ ] **Step 1: Write failing live and snapshot scene tests**

In `src/v5/stage/stageEngine.test.js`, add one song with two lyric pages, one `globalElements` image, and distinct page lyric text elements. Compute both pages and assert each scene contains the same global image ID before the page text ID, with identical geometry and:

```js
assert.deepEqual(globalNode.editableElement, {
  elementId: "song-1-global-image-1",
  type: "image",
  adapterKey: "lyric-element:song-1-global-image-1",
  elementLayer: "song-global"
});
```

Assert page nodes carry `elementLayer: "page"`. Add a snapshot-mode lyric case whose `snapshot.song.globalElements` is rendered with the same ownership metadata. Add an exclusion on the second page and assert that page omits the global image while the first page retains it.

- [ ] **Step 2: Write failing snapshot and persistence tests**

In `src/utils/projectionSnapshot.test.js`, add `globalElements` to the source song passed to `createProjectionSongData` or `buildLyricProgramState`. Assert the output retains a deep-cloned global image and later source mutation cannot change the snapshot.

In `src/utils/projectPersistence.test.js`, add `globalElements` and `excludedGlobalElementIds` to the canonical-elements fixture. Assert `createPersistableWorkspaceState` preserves both fields and does not insert the global image into any page `elements` array.

- [ ] **Step 3: Run the focused tests and verify RED**

Run:

```bash
node --test src/v5/stage/stageEngine.test.js src/utils/projectionSnapshot.test.js src/utils/projectPersistence.test.js
```

Expected: FAIL because scene composition ignores global elements, ownership metadata is absent, and snapshot song fields omit `globalElements`.

- [ ] **Step 4: Implement global-first scene composition**

Import `composeLyricProjectionElements` and `normalizeSongGlobalElements` in `src/v5/stage/sceneComposer.js`. For live and snapshot lyrics:

1. Normalize the current page as today.
2. Normalize the song global array.
3. Compose `song.globalElements + page.elements` through the pure helper.
4. Pass a `globalElementIds` set into `createProjectionElementNodes`.

Extend `createProjectionElementNodes` to add:

```js
elementLayer: globalElementIds?.has(elementId) ? "song-global" : "page"
```

to lyric `editableElement` metadata. Preserve slide behavior and existing adapter keys.

- [ ] **Step 5: Include global elements in projection song snapshots**

Add `"globalElements"` to the cloned fields in `createProjectionSongData` in `src/utils/projectionSnapshot.js`. Do not add global elements to page snapshots and do not modify Program/Projection isolation rules.

- [ ] **Step 6: Run the focused tests and verify GREEN**

Run:

```bash
node --test src/v5/stage/stageEngine.test.js src/utils/projectionSnapshot.test.js src/utils/projectPersistence.test.js
```

Expected: PASS with zero failures.

### Task 3: Wire layer-aware adding, promotion, editing, and deletion

**Files:**
- Modify: `tests/projection-elements-runtime-source.test.mjs`
- Create: `tests/song-global-elements-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/OutputWorkspace.jsx`
- Modify: `src/v5/ui/components/PreviewPositionEditor.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Write failing integration-source guards**

In `tests/song-global-elements-source.test.mjs`, load `V5AppShell.jsx`, `OutputWorkspace.jsx`, `sceneComposer.js`, and `projectionSnapshot.js`. Assert the source contains:

```js
normalizeSongGlobalElements
composeLyricProjectionElements
promotePageImageToSongGlobal
projectionImageScope
handleSyncSelectedProjectionImageToSong
elementLayer
globalElements
excludedGlobalElementIds
```

Extract `handleAddProjectionImages`, `getPreviewProjectionElementTarget`, `updatePreviewProjectionElement`, `handleDeleteSelectedProjectionImage`, and `handleSyncSelectedProjectionImageToSong`. Require the add handler to branch on `projectionImageScope === "song-global"`; require lookup, update, and delete handlers to branch on `target.elementLayer === "song-global"`; require promotion to call the pure helper and update both `setSongs` and `setSongForm`.

Require `OutputWorkspace.jsx` to expose controls labeled `当前页面`, `整首歌曲`, and `同步整首歌`, and to disable the sync action unless the selected element is a page-owned lyric image.

Extend `tests/projection-elements-runtime-source.test.mjs` to keep asserting that `syncCurrentLyricPageStyleToAllSongPages` delegates only to `synchronizePrimaryLyricTextElementLayout` and does not reference `globalElements`, preserving text-style behavior.

- [ ] **Step 2: Run the integration guard and verify RED**

Run:

```bash
node --test tests/song-global-elements-source.test.mjs tests/projection-elements-runtime-source.test.mjs
```

Expected: FAIL because UI scope, promotion, and global ownership branches do not exist.

- [ ] **Step 3: Normalize and expose song global state**

In `src/v5/ui/V5AppShell.jsx`:

- Import the three pure helpers from `projectionElements.js`.
- Preserve normalized `globalElements` in `createSongForm` and `withNormalizedSong`.
- Add `songFormGlobalElements = normalizeSongGlobalElements(songForm.globalElements, { songId: songForm.id })`.
- Include `globalElements: songFormGlobalElements` when constructing the active entry in `songsForSequence`.
- Preserve `excludedGlobalElementIds` while normalizing lyric pages as a unique string array.
- Add `const [projectionImageScope, setProjectionImageScope] = useState("page")`.

- [ ] **Step 4: Make selection and geometry updates ownership-aware**

Update `getPreviewProjectionElementTarget` to inspect `payload.elementLayer`, search the current song’s normalized global elements when the layer is `song-global`, and otherwise search the current page. Return `elementLayer` with every projection-element target.

Preserve `editableElement.elementLayer` in Preview drag and geometry payloads so ownership metadata crosses the editor component boundary without changing its drag or resize calculations.

Update `updatePreviewProjectionElement`:

- For `song-global`, replace the element in the matching song’s `globalElements` in both `songs` and `songForm`.
- For `page`, retain the current page replacement and primary lyric text synchronization behavior.
- Leave slide handling unchanged.

Update delete handling to remove from `globalElements` when global and from the active page only when local.

- [ ] **Step 5: Add layer-aware import and promotion**

Extend `getActiveProjectionPageTarget` to include the active song and its global elements. In `handleAddProjectionImages`:

- For lyric mode plus `projectionImageScope === "song-global"`, append imported sources to normalized `song.globalElements` using resource ID `${songId}-global`, update `songs` and `songForm`, and select the final global ID.
- Otherwise preserve the current page/slide append path.

Implement `handleSyncSelectedProjectionImageToSong` for a page-owned lyric image. Call `promotePageImageToSongGlobal`, apply the returned arrays to the same song/page in both React states, select `globalElementId`, and retain position-edit mode. Do not call Program or Projection setters.

- [ ] **Step 6: Add scoped toolbar controls**

Pass these props to `OutputWorkspace`:

```jsx
projectionImageScope={projectionImageScope}
onProjectionImageScopeChange={setProjectionImageScope}
canUseSongGlobalImageScope={effectivePreviewState.mode === "lyric"}
onSyncSelectedImageToSong={handleSyncSelectedProjectionImageToSong}
canSyncSelectedImageToSong={selectedTarget?.scope === "lyric" && selectedTarget?.elementType === "image" && selectedTarget?.elementLayer === "page"}
```

Render a compact two-button scope group and a `同步整首歌` button beside the existing image controls. Use existing secondary/small-button styling and add only narrowly scoped CSS for active state and grouping. When Preview is not lyric mode, force additions through the page/slide path and disable the song scope control.

- [ ] **Step 7: Run focused integration and helper tests and verify GREEN**

Run:

```bash
node --test src/utils/projectionElements.test.js src/utils/projectionSnapshot.test.js src/utils/projectPersistence.test.js src/v5/stage/stageEngine.test.js tests/song-global-elements-source.test.mjs tests/projection-elements-runtime-source.test.mjs tests/preview-position-editor-source.test.mjs tests/editing-output-isolation-source.test.mjs
```

Expected: PASS with zero failures.

### Task 4: Full verification in the required desktop runtime

**Files:**
- Verify only unless a failure requires a scoped fix.

- [ ] **Step 1: Run the complete automated suite**

Run:

```bash
npm test
```

Expected: exit 0 with zero failed tests. If pre-existing unrelated failures appear, record them separately and still run every focused test above.

- [ ] **Step 2: Run lint and build**

Run:

```bash
npm run lint
npm run build
```

Expected: both exit 0. Do not treat lint alone as proof of build success.

- [ ] **Step 3: Start Electron using the required command**

Run:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Expected: Vite and Electron start without runtime errors. Do not use a browser or browser screenshots.

- [ ] **Step 4: Verify image-layer behavior in Electron**

Using a multi-page song:

1. Add an image with `当前页面`; verify only the active lyric page shows it.
2. Select it and click `同步整首歌`; verify it appears immediately on every lyric page and only once on the source page.
3. Move, resize, and rotate the global image; switch pages and verify identical geometry everywhere.
4. Add another page-owned image and verify its geometry changes remain local.
5. Add an image directly with `整首歌曲` and verify immediate inheritance.
6. Save, change pages, restart Electron, and verify global images and geometry persist.
7. Send the lyric page through the normal projection flow and verify Projection contains the inherited image from the snapshot.

- [ ] **Step 5: Verify regression surface**

Confirm lyric drag, XY position controls, font size, alignment, lyric paging, Preview/Program separation, Projection, dual-screen status where available, background rhythm, Dock dragging, split-bar dragging, and pure-black blank projection behavior. Report any hardware-limited checks explicitly rather than substituting browser evidence.
