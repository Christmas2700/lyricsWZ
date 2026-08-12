# FloatingWindow and Projection Focus Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep FloatingWindow above console chrome with a 20 px safe inset, and make the main Electron window the only control-input owner while the projector remains display-only.

**Architecture:** Preserve the current React/Electron structure. Add a small CommonJS control-policy module that owns testable projection-focus decisions and main-window keyboard routing; wire it into `electron/main.cjs` and expose one renderer subscription plus input-context reporting through preload. Keep the existing renderer navigation functions and make Electron IPC authoritative in desktop mode, with DOM keydown retained only as a non-Electron fallback.

**Tech Stack:** Electron BrowserWindow/webContents/IPC, React 19, CSS custom properties, Node.js built-in test runner.

---

## File map

- Create `electron/windowControlPolicy.cjs`: default display-only projector policy, reason-aware focus recovery, recognized control-key routing, and typing-context state.
- Create `tests/window-control-policy.test.cjs`: behavior tests for focus recovery and control-key routing.
- Modify `electron/main.cjs`: apply projector policy, show inactive, ignore mouse, install focus guards, and register the main-window keyboard bridge.
- Modify `electron/preload.cjs`: expose control-input subscription and typing-context update APIs.
- Modify `src/v5/ui/V5AppShell.jsx`: share the existing hotkey handler with Electron IPC, disable duplicate DOM handling in Electron, and report editing focus.
- Modify `src/v5/ui/floatingWindowState.js`: make 20 px the default safe inset for restored, dragged, resized, and initial geometry.
- Modify `src/v5/ui/floatingWindowState.test.js`: cover the new default safe inset.
- Modify `src/v5/ui/layering.test.js`: require a dangerous-modal layer above FloatingWindow.
- Modify `src/v5/ui/components/FloatingWindow.test.js`: retain portal, drag, resize, persistence, and stacking-context regression assertions.
- Modify `src/App.css`: define the complete layer scale and assign dangerous modals to the top layer.
- Create `tests/projection-window-focus-source.test.mjs`: verify the BrowserWindow options and inactive-display wiring at the integration source boundary.

### Task 1: FloatingWindow safe geometry

**Files:**
- Modify: `src/v5/ui/floatingWindowState.test.js`
- Modify: `src/v5/ui/floatingWindowState.js`

- [ ] **Step 1: Write the failing 20 px default-inset test**

Add a test that calls `clampFloatingWindowGeometry` without a `margin` option and expects `{ x: 20, y: 20 }` for negative coordinates. Add a second assertion that an oversized window is contained at least 20 px from the right and bottom edges.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/v5/ui/floatingWindowState.test.js`

Expected: FAIL because the current default is 12 px.

- [ ] **Step 3: Implement the minimal safe-inset change**

Change `DEFAULT_MARGIN` from `12` to `20`. Preserve explicit margins passed by existing callers and keep the shared clamp path used by initial load, drag, resize, and viewport resize.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test src/v5/ui/floatingWindowState.test.js src/v5/ui/components/FloatingWindow.test.js`

Expected: PASS.

### Task 2: Explicit layer scale

**Files:**
- Modify: `src/v5/ui/layering.test.js`
- Modify: `src/App.css`

- [ ] **Step 1: Write the failing layer-order test**

Require these variables and assignments:

```css
--z-main-content: 0;
--z-main-chrome: 100;
--z-floating-window: 1000;
--z-danger-modal: 2000000000;
```

The test must assert that `.modal-backdrop` uses `var(--z-danger-modal)` while `.floating-window` continues using its base plus click-to-front order.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/v5/ui/layering.test.js`

Expected: FAIL because `.modal-backdrop` currently uses numeric `1000` and no dangerous-modal token exists.

- [ ] **Step 3: Implement the minimal CSS change**

Add `--z-danger-modal` to `:root` and replace `.modal-backdrop`'s numeric z-index. Do not change FloatingWindow portal, backdrop behavior, Header/Dock layout, transform, opacity, or overflow rules.

- [ ] **Step 4: Run focused layering and component tests**

Run: `node --test src/v5/ui/layering.test.js src/v5/ui/components/FloatingWindow.test.js`

Expected: PASS.

### Task 3: Testable projection focus and keyboard policy

**Files:**
- Create: `tests/window-control-policy.test.cjs`
- Create: `electron/windowControlPolicy.cjs`

- [ ] **Step 1: Write failing policy tests**

Tests must specify:

```js
assert.deepEqual(DEFAULT_PROJECTOR_CONTROL_POLICY, {
  focusable: false,
  ignoreMouseEvents: true,
  showInactive: true
});
```

Use fake main/projector windows to prove `restoreMainFocusIfProjectorFocused` calls `mainWindow.focus()` only when `getFocusedWindow()` returns the projector. It must not focus for `null`, the main window, a dialog window, or another application represented by no focused Electron window.

Use a fake webContents EventEmitter to prove the keyboard bridge:

- forwards `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Space`, and `F4` on `keyDown`;
- prevents the original event only when it forwards;
- ignores `keyUp` and unrelated keys;
- while typing, forwards F4 but leaves arrows and Space to the focused editor;
- sends normalized key/code/repeat/modifier data to the supplied callback.

- [ ] **Step 2: Run policy tests and verify RED**

Run: `node --test tests/window-control-policy.test.cjs`

Expected: FAIL because `electron/windowControlPolicy.cjs` does not exist.

- [ ] **Step 3: Implement the minimal policy module**

Export:

```js
DEFAULT_PROJECTOR_CONTROL_POLICY
restoreMainFocusIfProjectorFocused(options)
createMainWindowControlInputBridge(options)
```

Keep the default policy object as the named extension boundary for a future performance mode. Do not implement another mode, settings, or user-facing behavior.

- [ ] **Step 4: Run policy tests and verify GREEN**

Run: `node --test tests/window-control-policy.test.cjs`

Expected: PASS.

### Task 4: Wire display-only Projection and reason-aware recovery

**Files:**
- Create: `tests/projection-window-focus-source.test.mjs`
- Modify: `electron/main.cjs`

- [ ] **Step 1: Write the failing integration-source test**

The test must assert that the active projector constructor includes `focusable: false`, projector creation calls `setIgnoreMouseEvents(true)`, inactive display calls `showInactive()`, and the active projector path contains no `windowRef.focus()` call. It must also assert that focus recovery compares `BrowserWindow.getFocusedWindow()` with the projector rather than blindly focusing the main window on every blur.

- [ ] **Step 2: Run the source test and verify RED**

Run: `node --test tests/projection-window-focus-source.test.mjs`

Expected: FAIL on the current `show()` and `focus()` implementation.

- [ ] **Step 3: Apply the projector policy in `electron/main.cjs`**

Import the policy helpers. Pass `focusable: DEFAULT_PROJECTOR_CONTROL_POLICY.focusable` to the projector BrowserWindow. After creation, call `setIgnoreMouseEvents(true)` when the policy requests it. Replace `show()` plus `focus()` with `showInactive()`.

Register a projector `focus` listener and a main-window `blur` listener that defer one tick, then invoke `restoreMainFocusIfProjectorFocused` with `BrowserWindow.getFocusedWindow`. Do not call `mainWindow.focus()` if the focused Electron window is a dialog, the main window, `null`, or anything other than the projector.

- [ ] **Step 4: Run focus tests and verify GREEN**

Run: `node --test tests/window-control-policy.test.cjs tests/projection-window-focus-source.test.mjs tests/projection-submit.test.cjs`

Expected: PASS.

### Task 5: Wire Electron-owned keyboard input without duplicates

**Files:**
- Modify: `electron/main.cjs`
- Modify: `electron/preload.cjs`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Create or modify: `tests/projection-window-focus-source.test.mjs`

- [ ] **Step 1: Extend the failing integration test**

Require `main.cjs` to install `createMainWindowControlInputBridge` only on `mainWindow.webContents`, preload to expose `onControlInput` and `setControlInputTyping`, and the renderer to choose the Electron subscription instead of installing a simultaneous DOM listener.

- [ ] **Step 2: Run the integration test and verify RED**

Run: `node --test tests/projection-window-focus-source.test.mjs`

Expected: FAIL because the bridge APIs are not wired.

- [ ] **Step 3: Wire main and preload**

In the main process, maintain the main renderer's current typing-context flag, update it only from IPC sent by `mainWindow.webContents`, and send recognized control input back only to that webContents. Clean up the bridge when the main window closes.

Expose preload methods:

```js
onControlInput(callback)
setControlInputTyping(isTyping)
```

Both APIs must return or use scoped IPC listeners and must not be exposed to the projector as a control source.

- [ ] **Step 4: Wire the renderer**

Reuse `handleGlobalHotkeys`. For Electron payloads, provide `document.activeElement` as the target and a no-op `preventDefault` because the main process already prevented recognized control keys. Install the DOM `keydown` listener only when `onControlInput` is unavailable.

Add `focusin` and `focusout` listeners that report whether `document.activeElement` satisfies the existing `isTypingTarget` predicate. This preserves text editing while keeping F4 available.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `node --test tests/window-control-policy.test.cjs tests/projection-window-focus-source.test.mjs src/v5/ui/V5AppShellMigration.test.js`

Expected: PASS.

### Task 6: Full automated verification

**Files:**
- Verify all modified files.

- [ ] **Step 1: Run all tests**

Run: `npm test`

Expected: all tests pass with zero failures.

- [ ] **Step 2: Run lint**

Run: `npm run lint`

Expected: exit 0, or document only pre-existing unrelated errors after confirming changed files are clean.

- [ ] **Step 3: Build production assets**

Run: `npm run build`

Expected: Vite build succeeds.

- [ ] **Step 4: Inspect the final diff**

Run: `git diff --check` and a path-scoped `git diff` for all task files. Confirm no unrelated user changes were overwritten.

### Task 7: Real Electron verification

**Files:**
- No source changes unless Electron verification exposes a tested defect.

- [ ] **Step 1: Start the required desktop app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Expected: Vite and Electron start successfully. Do not use a browser or browser screenshots as evidence.

- [ ] **Step 2: Verify without a second screen**

Check consecutive lyric selection, previous/next keyboard control, FloatingWindow drag/resize/position restoration, 20 px edge protection, Header/Dock layering, and dangerous modal ordering.

- [ ] **Step 3: Verify with a second screen when hardware is available**

Open Projection and confirm the main window remains active. Test previous/next lyric, previous/next page, three consecutive lyric projections, lyric click followed immediately by an arrow key, and FloatingWindow use during projection. Confirm the projector ignores clicks and never becomes the focused Electron window.

- [ ] **Step 4: Run regression checks**

Check main interface, background rhythm, Preview, Projection, Dock, Dock dragging, split-bar dragging, lyrics paging, and pure-black projection background.

- [ ] **Step 5: Record honest hardware limits**

If no real external display is connected, report the second-screen items as unavailable rather than passed. Include automated coverage and the completed single-screen Electron checks separately.
