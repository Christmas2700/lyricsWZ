# Exit Project Closes Projection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make exiting a project save pending work first, then run the same close-projection path used by the top projection switch, leaving projection disabled when the project manager and next project open.

**Architecture:** Keep `electron/main.cjs` as the single owner of the real projector shutdown behavior. Extract the existing close branch of `toggleProjectorWindow()` into one renderer helper, then call that same helper from both the top switch and `runProjectManagerTransition()` after dirty persistence succeeds but before project context is cleared and the route changes.

**Tech Stack:** React 19, Electron 42 IPC, Node.js built-in test runner.

---

### Task 1: Lock the required exit ordering with failing tests

**Files:**
- Modify: `src/utils/projectManagerTransition.test.js`
- Modify: `tests/project-manager-main-page-source.test.mjs`

- [ ] **Step 1: Add a transition behavior test**

Add a test which records `prepare`, `save`, `close`, `clear`, and `navigate`, then requires exactly this order:

```js
test("saves before closing projection and closes before leaving the project", async () => {
  const events = [];
  const result = await runProjectManagerTransition({
    transitionRef: { current: null },
    prepare: () => events.push("prepare"),
    saveIfDirty: async () => events.push("save"),
    closeProjection: async () => {
      events.push("close");
      return true;
    },
    clearEditorContext: () => events.push("clear"),
    navigate: () => events.push("navigate")
  });

  assert.deepEqual(result, { entered: true });
  assert.deepEqual(events, ["prepare", "save", "close", "clear", "navigate"]);
});
```

- [ ] **Step 2: Add a close-cancellation safety test**

Require the existing close confirmation cancellation to keep the user in the current project after saving:

```js
test("projection close cancellation keeps project context and route intact", async () => {
  let clearCount = 0;
  let navigateCount = 0;
  let cancelCount = 0;
  const result = await runProjectManagerTransition({
    transitionRef: { current: null },
    prepare: () => {},
    saveIfDirty: async () => {},
    closeProjection: async () => false,
    clearEditorContext: () => { clearCount += 1; },
    navigate: () => { navigateCount += 1; },
    onCancel: () => { cancelCount += 1; }
  });

  assert.deepEqual(result, { entered: false, canceled: true });
  assert.equal(clearCount, 0);
  assert.equal(navigateCount, 0);
  assert.equal(cancelCount, 1);
});
```

- [ ] **Step 3: Replace the obsolete source assertion**

Replace the test that forbids projection changes during exit with assertions that `enterProjectManager()` passes `closeProjection` into the transition, `runProjectManagerTransition()` awaits saving before closing, and `toggleProjectorWindow()` also calls the same helper. Continue forbidding direct projector IPC or new Electron window manipulation inside `enterProjectManager()`.

- [ ] **Step 4: Run the focused tests and verify RED**

Run:

```bash
node --test src/utils/projectManagerTransition.test.js tests/project-manager-main-page-source.test.mjs
```

Expected: FAIL because `runProjectManagerTransition()` does not yet invoke `closeProjection`, and the exit source does not pass the shared helper.

### Task 2: Reuse one renderer close-projection path

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Extract the current top-button close branch**

Create a local `closeProjection()` helper directly beside `toggleProjectorWindow()` by moving, without redesigning, the current close-only behavior:

```js
async function closeProjection() {
  if (!projectionEnabled) return true;
  if (outputSettings.projectionCloseProtection === "confirm") {
    const confirmation = await window.electronAPI?.confirmCloseProjection?.();
    if (confirmation?.confirmed !== true) return false;
  }
  const state = await window.electronAPI?.closeProjectorWindow?.();
  setIsProjectorWindowOpen(state?.isOpen === true);
  setProjectionEnabled(false);
  setProjectionContentActive(false);
  setHasSuccessfulProjectionOutput(false);
  return true;
}
```

- [ ] **Step 2: Keep the top switch on the shared helper**

Replace only the existing `projectionEnabled` close branch in `toggleProjectorWindow()` with:

```js
if (projectionEnabled) {
  await closeProjection();
} else {
  // Existing open-projection branch remains unchanged.
}
```

- [ ] **Step 3: Pass the same helper to project exit**

In `enterProjectManager()`, retain `saveIfDirty` and add `closeProjection` immediately after it in the transition options. No direct IPC close call or exit-only projection reset may be added.

### Task 3: Put close projection into the existing save-and-leave transition

**Files:**
- Modify: `src/utils/projectManagerTransition.js`

- [ ] **Step 1: Extend the transition contract**

Accept `closeProjection = async () => true` and `onCancel = () => {}` so existing callers and tests remain compatible.

- [ ] **Step 2: Preserve the required order**

Immediately after `await saveIfDirty()`, call the shared close function and stop before clearing project state if the existing close confirmation is canceled:

```js
const didCloseProjection = await closeProjection();
if (didCloseProjection === false) {
  onCancel();
  return { entered: false, canceled: true };
}
```

- [ ] **Step 3: Run focused tests and verify GREEN**

Run:

```bash
node --test src/utils/projectManagerTransition.test.js tests/project-manager-main-page-source.test.mjs tests/projection-switch-source.test.mjs
```

Expected: all focused tests PASS.

### Task 4: Verify build and Electron behavior

**Files:**
- Verify only; no additional files unless a test exposes a scoped defect.

- [ ] **Step 1: Run the full automated test suite**

Run `npm test` and require zero failures.

- [ ] **Step 2: Compile production assets**

Run `npm run build` and require exit code 0.

- [ ] **Step 3: Start the actual Electron desktop app**

Run:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Do not use browser pages or browser screenshots as evidence.

- [ ] **Step 4: Exercise the requested flow in Electron**

Open a project, enable projection, output lyrics or slides, exit the project, and confirm the second display returns to the desktop, the header reports projection closed, and no old project content remains. Reopen a project and confirm projection remains closed until the user explicitly enables it.

- [ ] **Step 5: Review scope and regressions**

Inspect the final diff, confirm `electron/main.cjs` close logic is unchanged, and sanity-check the main interface, background rhythm, Preview, Projection, dual-screen behavior, Dock and split-bar interactions, lyrics paging, and black projection background behavior.
