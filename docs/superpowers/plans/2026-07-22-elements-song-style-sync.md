# Elements-Based Whole-Song Lyric Style Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make whole-song lyric style synchronization copy the selected page's canonical primary lyric text-element layout to every lyric page without changing content, images, playback, Program, or Projection state.

**Architecture:** Keep canonical element rules in `src/utils/projectionElements.js` as a pure immutable helper. `V5AppShell.jsx` will use that helper for the explicit sync action, sync-toggle activation, and subsequent primary-lyric Preview movement; React song/form state remains the only immediate mutation and the existing debounced project save boundary handles persistence.

**Tech Stack:** React, JavaScript ES modules, Node.js built-in test runner, Electron.

---

### Task 1: Lock the canonical synchronization contract

**Files:**
- Modify: `src/utils/projectionElements.test.js`
- Modify: `src/utils/projectionElements.js`

- [ ] **Step 1: Write the failing pure-helper tests**

Add tests which call `synchronizePrimaryLyricTextElementLayout(pages, sourcePage)` and assert that it:

```js
const synchronized = synchronizePrimaryLyricTextElementLayout(pages, pages[1]);
assert.deepEqual(synchronized[0].elements[0].style, pages[1].elements[1].style);
assert.equal(synchronized[0].elements[0].text, "First lyric");
assert.equal(synchronized[0].elements[1].source.src, "first.png");
assert.deepEqual(synchronized[0].elements[2].style, { color: "#00ff00" });
```

The fixture must put a non-primary text element before the `role: "lyric"` source element, include an image, and include a secondary text element. Also assert that page IDs, line indexes, background fields, and unrelated page metadata are unchanged, and that pages without a `role: "lyric"` text fall back to their first text element.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/utils/projectionElements.test.js`

Expected: FAIL because `synchronizePrimaryLyricTextElementLayout` is not exported.

- [ ] **Step 3: Implement the minimal immutable helper**

Add a primary-element selector which prefers `type === "text" && role === "lyric"`, then falls back to the first text element. Add `synchronizePrimaryLyricTextElementLayout(pages, sourcePage)` which clones only the source primary text element's canonical `style` onto each target page's primary text element. Preserve target `id`, `type`, `role`, `text`, every image element, secondary text elements, page content/index/background metadata, and source array/object identity where no synchronization is possible.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test src/utils/projectionElements.test.js`

Expected: PASS with zero failures.

### Task 2: Wire React state to canonical elements

**Files:**
- Modify: `tests/projection-elements-runtime-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write the failing integration guard**

Require `V5AppShell.jsx` to import and call `getPrimaryLyricTextElement` and `synchronizePrimaryLyricTextElementLayout`. Extract `syncCurrentLyricPageStyleToAllSongPages` and assert it calls the canonical helper and does not call `extractLyricPageSyncStyle` or write `lyricStyle`. Extract the toggle handler and assert enabling calls the canonical sync action.

- [ ] **Step 2: Run the focused integration test and verify RED**

Run: `node --test tests/projection-elements-runtime-source.test.mjs`

Expected: FAIL because the shell still synchronizes legacy `lyricStyle` fields.

- [ ] **Step 3: Replace the legacy synchronization path**

Import the two helpers. Delegate `syncCurrentLyricPageStyleToAllSongPages` to the pure canonical helper. When the sync toggle changes from off to on, immediately synchronize from `currentSongFormLyricPage`. When a primary lyric text element is moved while sync is enabled, synchronize the updated source page across the song before updating `songs` and `songForm`. Do not call Program/Projection setters and do not copy text or image elements.

- [ ] **Step 4: Run focused regression tests and verify GREEN**

Run: `node --test src/utils/projectionElements.test.js tests/projection-elements-runtime-source.test.mjs tests/preview-position-editor-source.test.mjs src/v5/stage/stageEngine.test.js src/utils/projectPersistence.test.js src/utils/projectorSync.test.js`

Expected: PASS with zero failures.

### Task 3: Build and verify the Electron workflow

**Files:**
- Verify only; no planned additional source files.

- [ ] **Step 1: Run the production build**

Run: `npm run build`

Expected: Vite build exits 0.

- [ ] **Step 2: Start the required desktop application**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Expected: Electron console and desktop window start without runtime errors.

- [ ] **Step 3: Verify behavior in Electron**

Move the third lyric page's primary lyric text, enable whole-song synchronization, and verify all lyric pages share the same primary text position/style while retaining their own lyric text, indexes, backgrounds, and images. Save, restart Electron, and confirm the synchronized element styles persist. Confirm Preview updates immediately, Program and Projection do not change until their existing explicit flow, automatic following still advances normally, and the main interface, rhythm, Dock/dividers, lyric paging, second-screen behavior, and pure-black projection background remain operational.

- [ ] **Step 4: Record limitations honestly**

If a real second display or deterministic saved sample song is unavailable, report exactly which Electron checks were completed and which could not be exercised; do not substitute browser evidence.
