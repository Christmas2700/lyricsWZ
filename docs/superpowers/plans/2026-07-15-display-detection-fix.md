# Dynamic Display Detection Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Electron detect an extended second display at startup and after hardware changes, synchronize a non-cached three-state header indicator, and block new projection output while no usable second display exists.

**Architecture:** Electron main owns display discovery and sends normalized snapshots through the existing preload IPC boundary. A pure CommonJS helper normalizes Electron display objects; the React shell subscribes to snapshots and performs a fresh query before projection actions. Existing projection windows remain alive when HDMI is removed, but all new sends are frozen until a second display is detected again.

**Tech Stack:** Electron CommonJS, React JSX, CSS, Node built-in test runner, Vite.

---

### Task 1: Normalize the required display status contract

**Files:**
- Modify: `tests/projection-displays.test.cjs`
- Modify: `electron/projectionDisplays.cjs`

- [ ] **Step 1: Write failing tests for the new fields**

Update expectations to require `detecting`, `detectError`, `connected`, `displayCount`, and `displayInfo: { id, name, width, height, x, y }`. Add an error case that passes `{ code: "DISPLAY_DETECTION_FAILED" }` and asserts `detectError` is non-null while the result is not classified as an ordinary disconnected state.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/projection-displays.test.cjs`

Expected: FAIL because the current helper returns legacy `projectionConnected`, `displayName`, `width`, and `height` fields and has no `detectError` contract.

- [ ] **Step 3: Implement the minimal normalized snapshot**

Change `buildProjectionDisplayStatus()` so every branch returns:

```js
{
  detecting: false,
  detectError: null,
  connected: Boolean(externalDisplay),
  displayCount: normalizedDisplays.length,
  displayInfo: externalDisplay ? {
    id: externalDisplay.id,
    name: String(externalDisplay.label || "外接显示器"),
    width: Number(externalDisplay.size?.width || externalDisplay.bounds?.width || 0),
    height: Number(externalDisplay.size?.height || externalDisplay.bounds?.height || 0),
    x: Number(externalDisplay.bounds?.x || 0),
    y: Number(externalDisplay.bounds?.y || 0)
  } : null
}
```

For detection failures, set `detectError` to `"显示器检测失败，请检查系统权限。"`, `connected` to `false`, and keep the runtime error code so the renderer can distinguish it from no secondary display.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/projection-displays.test.cjs`

Expected: all projection display tests pass.

### Task 2: Make main-process detection live and authoritative

**Files:**
- Modify: `tests/projection-displays.test.cjs`
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`

- [ ] **Step 1: Add failing source-contract tests**

Assert that display registration occurs inside `app.whenReady()`, that an initial status notification occurs after the main window finishes loading, and that all three display events publish a detecting snapshot followed by a fresh result. Assert that `createProjectorWindow()` returns without creating a `BrowserWindow` when `connected` is false or `detectError` is present.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/projection-displays.test.cjs`

Expected: FAIL because no explicit detecting transition or initial post-load notification exists and window creation currently falls back to the primary display.

- [ ] **Step 3: Implement authoritative refresh and event handling**

Add one refresh function that optionally emits `{ detecting: true, detectError: null, connected: false, displayCount: 0, displayInfo: null }`, calls `screen.getAllDisplays()` only after ready, stores no persistent cache, and sends the normalized result to the main window. Register `display-added`, `display-removed`, and `display-metrics-changed` inside `app.whenReady()` and invoke the refresh after the control window finishes loading.

- [ ] **Step 4: Guard projector window creation without closing an existing window**

Before creating a new projector window, perform a fresh detection. If unusable, show the exact warning `未检测到第二显示器，请连接投影设备后重试。` and return `null`. If an existing projector window is alive, leave it alive when `display-removed` fires; only publish the disconnected state and freeze subsequent sends.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `node --test tests/projection-displays.test.cjs`

Expected: all tests pass.

### Task 3: Synchronize renderer state and freeze projection sends

**Files:**
- Modify: `tests/projection-availability-source.test.mjs`
- Modify: `tests/header-status-indicator-source.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/StatusIndicator.jsx` only if the existing status API cannot express the required three states
- Modify: `src/App.css` only if an existing status class cannot express the required color

- [ ] **Step 1: Write failing renderer contract tests**

Require the initial state to be detecting, the event subscription to replace the entire display snapshot, and the shared projection guard to await a fresh `getProjectionDisplayStatus()` result. Require detection errors to display `显示器检测失败，请检查系统权限。`, disconnected state to display `未连接投影屏幕`, connected state to display `已连接第二屏`, and connected details to include name, resolution, and coordinates.

- [ ] **Step 2: Run renderer tests and verify RED**

Run: `node --test tests/projection-availability-source.test.mjs tests/header-status-indicator-source.test.mjs`

Expected: FAIL because the renderer uses legacy connection fields and does not model `detecting` or `detectError`.

- [ ] **Step 3: Implement whole-snapshot synchronization**

Initialize React state with:

```js
{
  detecting: true,
  detectError: null,
  connected: false,
  displayCount: 0,
  displayInfo: null
}
```

Hydrate through the existing IPC query, replace the entire state on every subscription callback, and remove the listener on unmount.

- [ ] **Step 4: Make projection guards query fresh state**

Convert `checkProjectionAvailable()` to await `getProjectionDisplayStatus()`. Update local state from the response. Return false and show the detection-error dialog for `detectError`; return false and show the HDMI warning when disconnected; return true only when `connected` is true. Apply the async guard before every existing projection mutation/send entry point.

- [ ] **Step 5: Map header states and metadata**

Map detecting to warning/yellow and `正在检测`; connected to normal/green and `已连接第二屏`; `detectError` or disconnected to error/red with their distinct messages. Render `displayInfo.name`, `width×height`, and `(x, y)` only when connected.

- [ ] **Step 6: Run renderer tests and verify GREEN**

Run: `node --test tests/projection-availability-source.test.mjs tests/header-status-indicator-source.test.mjs`

Expected: all focused renderer tests pass.

### Task 4: Regression and Electron verification

**Files:**
- Verify only.

- [ ] **Step 1: Run the complete automated suite**

Run: `npm test`

Expected: all tests pass with no new errors.

- [ ] **Step 2: Compile the production renderer**

Run: `npm run build`

Expected: Vite build succeeds.

- [ ] **Step 3: Start the actual Electron desktop app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Expected: the Electron control window loads without startup exceptions. Browser pages and browser screenshots are not verification evidence.

- [ ] **Step 4: Verify no-display and error behavior**

Confirm yellow while detecting, then red disconnected state with no external display. Confirm opening or sending does not create a new projector window and shows `未检测到第二显示器，请连接投影设备后重试。` Confirm simulated/deterministic detection failure uses the separate system-permission error message.

- [ ] **Step 5: Verify hardware-dependent behavior when available**

With an extended HDMI display attached, confirm green `已连接第二屏`, correct name/resolution/position, and successful preview send. Remove HDMI and confirm the header becomes disconnected while the existing projector window remains alive and new sends are blocked. Reconnect and confirm sending automatically becomes available again. If physical HDMI state cannot be changed in the test environment, report those steps as not executed.
