# Projection Window Warm Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep one hidden Projection BrowserWindow warm, make the main window the only projection-state source, and render foreground content before background media and rhythm effects.

**Architecture:** Electron continues to own the physical Projection window and projection enable/content gates, but normal close becomes clear-plus-hide and startup/display events prepare the window before the operator clicks. The main renderer publishes one compact current Program snapshot to the main process; the Projection renderer starts blank, never hydrates project data from localStorage, and acknowledges after its fixed content canvas commits.

**Tech Stack:** Electron 42 CommonJS main/preload, React 19, existing V5 render pipeline, Node test runner, Vite build.

---

## File Structure

- Modify `electron/main.cjs`: warm-window preparation, display recovery, hide/clear, snapshot cache, shutdown-only destruction.
- Modify `electron/preload.cjs`: compact state synchronization and renderer-ready IPC.
- Modify `src/v5/ui/V5AppShell.jsx`: skip Projection storage hydration, publish Program state, acknowledge content commit.
- Modify `src/v5/ui/components/ProjectionOutput.jsx`: stage content, background, and rhythm mounting.
- Modify `src/v5/render/RenderRoot.jsx`: gate optional visual layers without changing fixed geometry.
- Modify `tests/projection-switch-source.test.mjs`, `tests/projection-displays.test.cjs`, and `tests/projector-current-program-source.test.mjs`: lifecycle and state-source contracts.
- Modify `src/v5/render/RenderRoot.test.js` and create `src/v5/ui/components/ProjectionOutput.test.js`: content-first rendering tests.

### Task 1: Warm Window Lifecycle

**Files:**
- Modify: `tests/projection-switch-source.test.mjs`
- Modify: `tests/projection-displays.test.cjs`
- Modify: `electron/main.cjs`

- [ ] **Step 1: Write failing warm-lifecycle tests**

Replace the obsolete destroy-on-close contract with:

```js
test("normal projection close clears and hides without destroying", () => {
  const start = mainSource.indexOf("function closeProjectorWindow()");
  const end = mainSource.indexOf("async function", start);
  const source = mainSource.slice(start, end);
  assert.match(source, /clearProjectorOutput/);
  assert.match(source, /projectorWindow\.hide\(\)/);
  assert.doesNotMatch(source, /projectorWindow\.(?:destroy|close)\(\)/);
});

test("startup prepares the hidden projector and open never reloads it", () => {
  assert.match(mainSource, /did-finish-load[\s\S]{0,500}?prepareProjectorWindow/);
  const start = mainSource.indexOf("async function openProjectorWindowWithStandby");
  const end = mainSource.indexOf("async function showProjectionStandby", start);
  const source = mainSource.slice(start, end);
  assert.match(source, /getLatestProjectionPayload/);
  assert.match(source, /showInactive\(\)/);
  assert.doesNotMatch(source, /new BrowserWindow|loadURL|loadFile|reload/);
});

test("only application shutdown deliberately destroys the projector", () => {
  const start = mainSource.indexOf("function destroyProjectorWindowForShutdown");
  const end = mainSource.indexOf("function", start + 10);
  const source = mainSource.slice(start, end);
  assert.match(source, /isAppQuitting/);
  assert.match(source, /projectorWindow\.destroy\(\)/);
});
```

- [ ] **Step 2: Verify RED**

Run:

```bash
node --test tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs
```

Expected: FAIL because close currently destroys, startup does not prewarm, and disconnect closes the window.

- [ ] **Step 3: Implement preparation, hide, and shutdown-only destruction**

Add lifecycle state beside the existing projector globals:

```js
let isAppQuitting = false;
let projectorWindowReady = false;
let preparedProjectionDisplayId = null;
let standbyProjectorStatePayload = null;
let latestProgramProjectionPayload = null;
let projectorPreparationPromise = null;
```

Add `getExternalProjectionDisplay()` and a deduplicated `prepareProjectorWindow(targetDisplay)` that calls `createProjectorWindow`, waits for `did-finish-load`, marks ready, mutes, and keeps the window hidden. Invoke it after the main window's `did-finish-load` display refresh and from later display-add events.

Normal close must reject pending acknowledgements, set enabled/content-active false, send standby when reachable, mute, and call `hide()`. It must retain `latestProgramProjectionPayload`.

Add the only deliberate destroy path:

```js
function destroyProjectorWindowForShutdown() {
  if (!isAppQuitting || !projectorWindow || projectorWindow.isDestroyed()) return;
  projectorWindow.webContents?.setAudioMuted(true);
  projectorWindow.destroy();
}
```

Set `isAppQuitting = true` during `before-quit`. Intercept normal Projection close requests:

```js
projectorWindow.on("close", (event) => {
  if (isAppQuitting) return;
  event.preventDefault();
  closeProjectorWindow();
});
```

- [ ] **Step 4: Verify GREEN**

Run:

```bash
node --test tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs tests/projection-window-focus-source.test.mjs
```

Expected: PASS and the existing display-only focus policy remains intact.

### Task 2: Display and Window Failure Handling

**Files:**
- Modify: `tests/projection-displays.test.cjs`
- Modify: `tests/projection-window-focus-source.test.mjs`
- Modify: `electron/main.cjs`

- [ ] **Step 1: Write failing failure-path tests**

```js
test("display removal resets and hides while main stays alive", () => {
  const start = mainSource.indexOf("function refreshProjectionDisplayStatus");
  const end = mainSource.indexOf("function registerProjectionDisplayEvents", start);
  const source = mainSource.slice(start, end);
  assert.match(source, /resetProjectionOutputState/);
  assert.match(source, /projectorWindow\.hide\(\)/);
  assert.doesNotMatch(source, /projectorWindow\.(?:close|destroy)\(\)/);
  assert.doesNotMatch(source, /mainWindow\.(?:close|destroy)\(\)/);
});

test("unexpected projector closure resets and schedules hidden recovery", () => {
  assert.match(mainSource, /projectorWindow\.on\("closed"/);
  assert.match(mainSource, /if \(!isAppQuitting\)[\s\S]{0,500}?prepareProjectorWindow/);
  assert.match(mainSource, /render-process-gone[\s\S]{0,500}?hide/);
  assert.match(mainSource, /unresponsive[\s\S]{0,500}?hide/);
});
```

- [ ] **Step 2: Verify RED**

Run `node --test tests/projection-displays.test.cjs tests/projection-window-focus-source.test.mjs`.

Expected: FAIL because the existing disconnect path calls `close()` and does not prepare recovery.

- [ ] **Step 3: Implement generation-guarded reset and recovery**

Add:

```js
function resetProjectionOutputState(reason = "projection unavailable") {
  projectionEnabled = false;
  projectionContentActive = false;
  projectionControlGeneration += 1;
  for (const pending of pendingProjectionAcks.values()) pending.reject(new Error(reason));
  pendingProjectionAcks.clear();
}
```

On disconnect, reset, send standby only if reachable, hide/mute, clear ready/display identity, retain the latest compact Program snapshot, and notify the main renderer. On display add/metrics change, apply logical `display.bounds` while hidden and prepare without reload or scale-factor conversion.

On unexpected `closed`, clear the stale reference and reset; if not quitting and a second display exists, schedule one generation-current hidden replacement. On `did-fail-load`, `render-process-gone`, and `unresponsive`, reset, hide if possible, and publish the existing runtime error without touching the main window.

- [ ] **Step 4: Verify GREEN**

Run:

```bash
node --test tests/projection-displays.test.cjs tests/projection-window-focus-source.test.mjs tests/window-control-policy.test.cjs
```

Expected: PASS; no failure path closes the main window.

### Task 3: Main Window as the Only State Source

**Files:**
- Modify: `tests/projector-current-program-source.test.mjs`
- Modify: `tests/projection-switch-source.test.mjs`
- Modify: `electron/preload.cjs`
- Modify: `electron/main.cjs`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write failing state-source tests**

```js
test("projector skips saved workspace hydration and storage polling", () => {
  assert.match(shell, /const saved = isProjectorWindow \? null : loadSavedState\(\)/);
  const start = shell.indexOf("if (!isProjectorWindow) return;");
  const end = shell.indexOf("}, [isProjectorWindow]);", start);
  const source = shell.slice(start, end);
  assert.doesNotMatch(source, /localStorage|getItem|setInterval|storage/);
});

test("main publishes only the current compact Program snapshot", () => {
  assert.match(shell, /syncProjectorState/);
  assert.match(shell, /createProjectorPayload\(programState/);
  assert.doesNotMatch(shell, /syncProjectorState\([^)]*songs/);
  assert.doesNotMatch(shell, /syncProjectorState\([^)]*slideGroups/);
});
```

Require preload methods `syncProjectorState` and `notifyProjectorReady`, plus main handlers `projector:sync-state` and `projector:ready`.

- [ ] **Step 2: Verify RED**

Run `node --test tests/projector-current-program-source.test.mjs tests/projection-switch-source.test.mjs`.

Expected: FAIL because Projection currently loads the saved workspace and installs a storage fallback.

- [ ] **Step 3: Implement compact synchronization**

Expose:

```js
syncProjectorState: (payload) => ipcRenderer.send("projector:sync-state", payload),
notifyProjectorReady: () => ipcRenderer.send("projector:ready")
```

Cache `latestProgramProjectionPayload` on `projector:sync-state` even while hidden. Forward it to a healthy warm renderer without showing or activating it. Make open send `latestProgramProjectionPayload || standbyProjectorStatePayload || {}`, wait for content ACK, then show the existing window.

In `V5AppShell.jsx` use:

```js
const saved = isProjectorWindow ? null : loadSavedState();
```

Delete Projection `syncFromMainWindow()`, storage polling, and storage event fallback. Register only projector IPC listeners, announce readiness, and start blank.

Memoize and publish the existing compact payload from the main route:

```js
const latestCompactProjectionPayload = useMemo(
  () => createProjectorPayload(programState, {
    showCountdownOverlay,
    music: normalizeMusicState(musicState),
    outputSettings,
    rhythmSettings
  }),
  [programState, showCountdownOverlay, musicState, outputSettings, rhythmSettings]
);

useEffect(() => {
  if (isProjectorWindow) return;
  window.electronAPI?.syncProjectorState?.(latestCompactProjectionPayload);
}, [isProjectorWindow, latestCompactProjectionPayload]);
```

Memoize Program fields so unrelated UI renders do not resend.

- [ ] **Step 4: Verify GREEN**

Run:

```bash
node --test tests/projector-current-program-source.test.mjs tests/projection-switch-source.test.mjs tests/projection-snapshot.test.mjs src/utils/projectorSync.test.js
```

Expected: PASS with no Projection storage hydration and unchanged snapshot schema.

### Task 4: Content-First Projection Rendering

**Files:**
- Create: `src/v5/ui/components/ProjectionOutput.test.js`
- Modify: `src/v5/ui/components/ProjectionOutput.jsx`
- Modify: `src/v5/render/RenderRoot.jsx`
- Modify: `src/v5/render/RenderRoot.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write failing phase-order tests**

Add a RenderRoot test that passes `visualPhases: { background: false, effects: false }` and asserts the fixed 1920 x 1080 content layer remains while `<video>` and `lyric-rhythm-bg` are absent.

Create `ProjectionOutput.test.js`:

```js
test("physical Projection stages background then effects after content", () => {
  assert.match(source, /setVisualPhases\(\{ background: false, effects: false \}\)/);
  assert.match(source, /requestAnimationFrame[\s\S]{0,500}?background: true[\s\S]{0,500}?requestAnimationFrame[\s\S]{0,500}?effects: true/);
  assert.match(source, /visualPhases=\{visualPhases\}/);
});
```

Add a source assertion that `acknowledgeProjectionApplied` is not called directly inside the IPC callback and is called after `programOutputRenderState.snapshot` updates.

- [ ] **Step 2: Verify RED**

Run:

```bash
node --test src/v5/render/RenderRoot.test.js src/v5/ui/components/ProjectionOutput.test.js tests/projection-availability-source.test.mjs
```

Expected: FAIL because all layers mount together and ACK occurs before React commits.

- [ ] **Step 3: Implement staged layers and content-first ACK**

In `ProjectionOutput.jsx`, start each new snapshot with content only, schedule background on the first animation frame, then effects on the next frame. Cancel both frames on snapshot replacement/unmount. Pass `visualPhases` into `RenderRoot`.

In `RenderRoot.jsx`, always render content; render media only when `visualPhases.background !== false`; render static/rhythm effects only when `visualPhases.effects !== false`. Do not change the black background, fixed stage size, or positioning.

In `V5AppShell.jsx`, hold the received submission id pending, apply Program state, and acknowledge from a layout/effect boundary after the corresponding `programOutputRenderState.snapshot` exists. Clear the id after sending so re-renders cannot duplicate ACK.

- [ ] **Step 4: Verify GREEN**

Run:

```bash
node --test src/v5/render/RenderRoot.test.js src/v5/ui/components/ProjectionOutput.test.js tests/projection-availability-source.test.mjs src/v5/ui/components/V5RenderShadowLayer.test.js
```

Expected: PASS; text/PPT content is independent of media and rhythm phases.

### Task 5: Full Verification

**Files:**
- Modify only files required to correct failures introduced by Tasks 1-4.

- [ ] **Step 1: Run all tests**

Run `npm test`.

Expected: exit 0 with zero failed tests.

- [ ] **Step 2: Run lint and build**

Run:

```bash
npm run lint
npm run build
```

Expected: both exit 0 without suppressing new errors.

- [ ] **Step 3: Start Electron**

Run:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Expected: one hidden Projection page load occurs during preparation before the operator opens projection.

- [ ] **Step 4: Verify second-screen lifecycle and timing**

Using Electron only, verify:

1. first and repeated opens produce no new Projection `did-finish-load`, Vite connection, or React initialization log;
2. close clears/hides without `closed`;
3. click-to-open latency improves from the approximately 2.9 second baseline;
4. lyrics/PPT content precedes background media and rhythm;
5. disconnect hides and resets while main remains usable;
6. reconnect prepares hidden output and can reopen;
7. app exit destroys the Projection window and terminates cleanly.

- [ ] **Step 5: Verify regression surface**

Check main interface, background rhythm, Preview, Projection, dual-screen behavior, Dock, Dock dragging, split-bar dragging, lyrics paging, and pure-black Projection background. Do not use browser testing or browser screenshots.

- [ ] **Step 6: Inspect final scope**

Run:

```bash
git diff --check
git diff -- electron/main.cjs electron/preload.cjs src/v5/ui/V5AppShell.jsx src/v5/ui/components/ProjectionOutput.jsx src/v5/render/RenderRoot.jsx tests/projection-switch-source.test.mjs tests/projection-displays.test.cjs tests/projector-current-program-source.test.mjs src/v5/ui/components/ProjectionOutput.test.js src/v5/render/RenderRoot.test.js
```

Expected: no whitespace errors, unrelated modules, normal-toggle destruction/reload, or Projection localStorage hydration.
