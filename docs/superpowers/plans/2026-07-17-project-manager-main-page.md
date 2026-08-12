# Project Manager Main Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the editor-local project manager floating window with a full-main-window React route that saves only dirty project content before releasing the editor context, without changing either Electron window state or projection output.

**Architecture:** Extend the existing dirty-save coordinator with an explicit `saveIfDirty()` drain operation, then add one `enterProjectManager()` transition in `V5AppShell`. The transition captures only persistable content drafts, waits for genuine dirty work, clears editor-local context, and changes `appRoute` to `APP_ROUTES.PROJECT_MANAGER`; the existing `ProjectHomePanel` remains the full-page project UI and `openProject()` remains the hydration path back to the console.

**Tech Stack:** React 19, Electron, Vite, Node.js built-in test runner, source-contract tests, CSS.

---

## File Structure

- Modify `src/utils/dirtySaveCoordinator.js`: expose the concurrency-safe `saveIfDirty()` operation.
- Modify `src/utils/dirtySaveCoordinator.test.js`: prove clean zero-write, in-flight reuse, and draining of edits made during a save.
- Modify `src/v5/ui/V5AppShell.jsx`: replace floating project-manager state with the top-level route transition and render the software-level project page navigation.
- Modify `src/App.css`: add the project-page app navigation styles and remove project-manager floating-window-only styles.
- Modify `tests/floating-window-migrations-source.test.mjs`: remove the obsolete project-manager floating-window expectation.
- Create `tests/project-manager-main-page-source.test.mjs`: enforce routing, persistence boundary, projection isolation, and Electron main-window geometry invariants.

### Task 1: Add explicit dirty-only save draining

**Files:**
- Modify: `src/utils/dirtySaveCoordinator.test.js`
- Modify: `src/utils/dirtySaveCoordinator.js`

- [ ] **Step 1: Write failing coordinator tests**

Append tests that require `saveIfDirty()` to return whether work was present, avoid clean writes, reuse an in-flight save, and drain a new dirty version before resolving:

```js
test("saveIfDirty reports clean state without writing", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  assert.equal(await coordinator.saveIfDirty(), false);
  assert.equal(saveCount, 0);
});

test("saveIfDirty reuses an in-flight save and drains the latest dirty version", async () => {
  const timers = createFakeTimers();
  const firstSave = deferred();
  const savedSnapshots = [];
  let snapshot = { version: 1 };
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => snapshot,
    save: async (data) => {
      savedSnapshots.push(data);
      if (savedSnapshots.length === 1) await firstSave.promise;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  const automaticSave = timers.runLatest();
  await Promise.resolve();
  const leaveSave = coordinator.saveIfDirty();
  snapshot = { version: 2 };
  coordinator.markDirty();
  firstSave.resolve();

  await Promise.all([automaticSave, leaveSave]);

  assert.deepEqual(savedSnapshots, [{ version: 1 }, { version: 2 }]);
  assert.equal(coordinator.getState().isDirty, false);
  assert.equal(coordinator.getState().isSaving, false);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
node --test src/utils/dirtySaveCoordinator.test.js
```

Expected: FAIL because `coordinator.saveIfDirty` is not defined.

- [ ] **Step 3: Implement the minimal coordinator operation**

Add this function next to `flush()` and return it from the coordinator:

```js
async function saveIfDirty() {
  const hadPendingWork = Boolean(inFlight || isDirty);
  clearPendingTimer();

  while (inFlight || isDirty) {
    if (inFlight) {
      await inFlight;
      clearPendingTimer();
      continue;
    }
    await startSave();
    clearPendingTimer();
  }

  return hadPendingWork;
}

return { markDirty, reset, flush, saveIfDirty, dispose, getState };
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run:

```bash
node --test src/utils/dirtySaveCoordinator.test.js
```

Expected: all coordinator tests pass with zero failures.

- [ ] **Step 5: Commit the focused change**

```bash
git add src/utils/dirtySaveCoordinator.js src/utils/dirtySaveCoordinator.test.js
git commit -m "feat: add dirty-only save drain"
```

### Task 2: Lock the project-manager route contract with failing tests

**Files:**
- Create: `tests/project-manager-main-page-source.test.mjs`
- Modify: `tests/floating-window-migrations-source.test.mjs`

- [ ] **Step 1: Write the main-page source contract test**

Create `tests/project-manager-main-page-source.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

function functionSource(name) {
  const start = shellSource.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const nextFunction = shellSource.indexOf("\n  async function ", start + 1);
  return shellSource.slice(start, nextFunction === -1 ? shellSource.length : nextFunction);
}

test("project manager uses the main React route and no floating shell", () => {
  assert.match(shellSource, /async function enterProjectManager\(\)/);
  assert.match(shellSource, /setAppRoute\(APP_ROUTES\.PROJECT_MANAGER\)/);
  assert.match(shellSource, /onClick=\{enterProjectManager\}/);
  assert.doesNotMatch(shellSource, /showProjectManager/);
  assert.doesNotMatch(shellSource, /windowId="project-manager"/);
  assert.doesNotMatch(shellSource, /project-manager-floating-window/);
  assert.doesNotMatch(cssSource, /\.project-manager-floating-window/);
  assert.doesNotMatch(cssSource, /\.project-manager-window-content/);
});

test("project page exposes only software-level navigation before project content", () => {
  assert.match(shellSource, /className="project-manager-app-nav"/);
  assert.match(shellSource, /className="project-manager-brand"/);
  assert.match(shellSource, /className="project-manager-nav-item is-active"/);
  assert.match(cssSource, /\.project-manager-app-nav\s*\{/);
});

test("leaving the editor uses dirty-only persistence and releases project references", () => {
  const source = functionSource("enterProjectManager");
  assert.match(source, /markProjectDirty\(workspaceState\)/);
  assert.match(source, /await saveIfDirty\(\)/);
  assert.match(source, /setCurrentProjectId\(null\)/);
  assert.match(source, /setCurrentProject\(null\)/);
  assert.match(source, /persistenceProjectIdRef\.current = null/);
  assert.doesNotMatch(source, /flushProjectSave\(/);
});

test("leaving the editor does not mutate projection or Electron window state", () => {
  const source = functionSource("enterProjectManager");
  for (const forbidden of [
    "commitProgramState", "clearProjection", "openProjectorWindow", "closeProjectorWindow",
    "setSize", "setBounds", "setPosition", "center", "maximize", "unmaximize", "setFullScreen"
  ]) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});
```

- [ ] **Step 2: Update the floating-window migration expectation**

Remove `"project-manager"` from the floating-window ID list and replace the old project-manager test with:

```js
test("project selector and project manager remain full-page routes", () => {
  assert.match(shellSource, /projectViewMode === "booting"/);
  assert.match(shellSource, /shouldShowProjectGate/);
  assert.match(shellSource, /APP_ROUTES\.PROJECT_MANAGER/);
  assert.doesNotMatch(shellSource, /windowId="project-manager"/);
});
```

- [ ] **Step 3: Run the new tests and verify RED**

Run:

```bash
node --test tests/project-manager-main-page-source.test.mjs tests/floating-window-migrations-source.test.mjs
```

Expected: FAIL because the shell still contains `showProjectManager`, the project-manager `FloatingWindow`, and no `enterProjectManager()`.

- [ ] **Step 4: Commit tests after they correctly fail**

Do not commit production code in this step. Keep the failing tests in the working tree until Task 3 turns them green.

### Task 3: Replace the floating window with the main-page transition

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Remove project-manager floating state and embedded rendering**

Delete:

```js
const [showProjectManager, setShowProjectManager] = useState(false);
```

Delete the entire conditional block whose root is:

```jsx
{showProjectManager && (
  <FloatingWindow windowId="project-manager">
```

Keep the `FloatingWindow` import because settings and the other independent editors still use it.

- [ ] **Step 2: Add a dirty-only shell wrapper**

Place next to `flushProjectSave()`:

```js
async function saveIfDirty() {
  return ensureDirtySaveCoordinator().saveIfDirty();
}
```

- [ ] **Step 3: Add the editor-exit transition**

Place before `openProject()`:

```js
async function enterProjectManager() {
  if (!currentProjectId || appRoute !== APP_ROUTES.CONSOLE) return;

  setProjectActionText("正在离开当前项目…");
  try {
    const updatedSongs = commitDraftSongToSongs(songs, { allowOutsideModal: true });
    const updatedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const workspaceState = createPersistableWorkspaceState(
      buildPersistedState(updatedSongs, updatedSlideGroups, editingSlideIndex)
    );

    if (updatedSongs !== songs) setSongs(updatedSongs);
    if (updatedSlideGroups !== slideGroups) setSlideGroups(updatedSlideGroups);
    markProjectDirty(workspaceState);
    await saveIfDirty();

    setShowSongEditModal(false);
    setShowSlideEditor(false);
    setShowOutputSettingsModal(false);
    setShowJiyanPanel(false);
    setEditingLyricPage(null);
    setCurrentProjectId(null);
    setCurrentProject(null);
    setHasProjectUndo(false);
    persistenceProjectIdRef.current = null;
    projectContentBaselineRef.current = null;
    projectSaveSnapshotRef.current = null;
    ensureDirtySaveCoordinator().reset();
    setProjectActionText("");
    setAppRoute(APP_ROUTES.PROJECT_MANAGER);
  } catch (error) {
    console.error("进入项目管理前保存失败", error);
    setSaveStatusText("保存失败");
    setProjectActionText(error?.message || "保存项目失败，仍停留在当前项目");
  }
}
```

The function must not call any projection API or Electron window-control API.

- [ ] **Step 4: Wire the header button to the route transition**

Replace:

```jsx
onClick={() => setShowProjectManager(true)}
```

with:

```jsx
onClick={enterProjectManager}
```

- [ ] **Step 5: Add software-level navigation to the full-page project panel**

For the non-embedded project page, render this before the existing `main` element:

```jsx
{!embedded && (
  <header className="project-manager-app-nav">
    <div className="project-manager-brand">
      <span className="project-manager-brand-mark" aria-hidden="true">词</span>
      <strong>歌词投影控制台</strong>
    </div>
    <nav aria-label="软件主导航">
      <span className="project-manager-nav-item is-active">项目管理</span>
    </nav>
  </header>
)}
```

Do not add project status, current project name, projection status, media controls, or custom window geometry controls.

- [ ] **Step 6: Run route tests and verify GREEN**

Run:

```bash
node --test tests/project-manager-main-page-source.test.mjs tests/floating-window-migrations-source.test.mjs src/utils/dirtySaveCoordinator.test.js src/utils/projectPersistence.test.js
```

Expected: all tests pass. The persistence tests prove runtime lyric/preview/projection/music/countdown state is excluded.

- [ ] **Step 7: Commit the route implementation and tests**

```bash
git add src/v5/ui/V5AppShell.jsx tests/project-manager-main-page-source.test.mjs tests/floating-window-migrations-source.test.mjs
git commit -m "feat: route project manager as main page"
```

### Task 4: Style the software-level project page and remove floating-only CSS

**Files:**
- Modify: `src/App.css`

- [ ] **Step 1: Add full-page software navigation styles**

Add project-page scoped rules near the existing project-home styles:

```css
.project-manager-app-nav {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  min-height: 64px;
  padding: 12px 24px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(2, 6, 23, 0.96);
}

.project-manager-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #f8fafc;
}

.project-manager-brand-mark {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #7c3aed);
  color: #fff;
  font-weight: 800;
}

.project-manager-nav-item {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  color: #cbd5e1;
}

.project-manager-nav-item.is-active {
  background: rgba(59, 130, 246, 0.16);
  color: #eff6ff;
}
```

Ensure `.project-home-screen` remains a full-height flex column so the app navigation and content fill the existing Electron main window without changing window geometry.

- [ ] **Step 2: Remove obsolete floating-only rules**

Delete:

```css
.project-manager-floating-window > .floating-window-body { ... }
.project-manager-window-content { ... }
.project-manager-window-content .project-home-content { ... }
.project-manager-window-content .project-home-header { ... }
```

- [ ] **Step 3: Run source tests**

Run:

```bash
node --test tests/project-manager-main-page-source.test.mjs tests/project-background-source.test.mjs tests/project-import-export-ui-source.test.mjs tests/project-delete-source.test.mjs
```

Expected: all project-page source/style tests pass.

- [ ] **Step 4: Commit the styles**

```bash
git add src/App.css
git commit -m "style: add project manager app navigation"
```

### Task 5: Full verification and Electron acceptance

**Files:**
- Verify only; modify scoped files only if a test exposes a defect.

- [ ] **Step 1: Scan for obsolete project-manager window code**

Run:

```bash
rg -n -i 'showProjectManager|windowId="project-manager"|project-manager-floating-window|project-manager-window-content|project manager window' src electron tests
```

Expected: no obsolete project-manager window implementation matches. Generic `BrowserWindow`, `dialog`, modal, and `FloatingWindow` code may remain only for projection, file operations, confirmations, settings, and other still-used features.

- [ ] **Step 2: Run the complete automated test suite**

Run the repository test command from `package.json`:

```bash
npm test
```

Expected: exit code 0 and zero failures.

- [ ] **Step 3: Build production assets**

Run:

```bash
npm run build
```

Expected: exit code 0.

- [ ] **Step 4: Start and verify the Electron desktop app**

Run exactly:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Verify in Electron, not a browser:

1. Start on the project management main page.
2. Open a project and confirm the complete editor Dock returns.
3. Edit lyrics, PPT content, project settings, a background resource, and the music list; confirm these create dirty work and restore after reopening.
4. Change only lyric position/page/selection, Preview/Program page, music playback time, and countdown progress; confirm leaving does not create a project database write.
5. Send content to the second-screen projector, enter project management, and confirm the projector window remains open with unchanged content and IPC responsiveness.
6. Confirm the project page fills the existing main window and has no editor Dock, current project name, projection state, Preview/Program, media controls, floating title bar, or modal backdrop.
7. Confirm the main window size, position, maximized state, and fullscreen state are unchanged across both directions.
8. Reopen the project and confirm lyrics, PPT, music list, background resources, and project settings restore.
9. Sanity-check Preview, Projection, dual-screen behavior, Dock dragging, split-bar dragging, lyric paging, background rhythm, and pure black projection background.

- [ ] **Step 5: Review the final diff and report only scoped changes**

Run:

```bash
git diff --check
git status --short
git diff -- src/utils/dirtySaveCoordinator.js src/utils/dirtySaveCoordinator.test.js src/v5/ui/V5AppShell.jsx src/App.css tests/floating-window-migrations-source.test.mjs tests/project-manager-main-page-source.test.mjs
```

Expected: no whitespace errors; only planned feature files differ from their pre-task state, while unrelated pre-existing user changes remain untouched.
