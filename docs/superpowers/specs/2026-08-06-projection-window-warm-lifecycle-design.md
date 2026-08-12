# Projection Window Warm Lifecycle Design

## Scope

Remove the normal open-projection delay without changing the existing Program / Projection architecture or projection payload shapes. Electron keeps one hidden Projection `BrowserWindow` warm for the lifetime of the application, the main window remains the only state source, and the Projection renderer remains display-only.

The normal projection switch must never reload or recreate the Projection page. Only application shutdown may deliberately destroy the Projection window.

## Ownership and State Flow

The main renderer owns the current Program state. It publishes only the compact current Projection snapshot already used by the projection submit path; it does not publish the full song library, complete PPT collection, project database, or editor state.

The main process owns:

- the warm Projection `BrowserWindow` reference;
- the selected external display identity and bounds;
- `projectionEnabled` and `projectionContentActive`;
- the latest compact Projection snapshot;
- the standby/clear payload;
- pending renderer acknowledgements and lifecycle generation.

The Projection renderer owns no authoritative application state. It receives a snapshot from the main process and renders it. The intended flow is:

```text
Main renderer Program state
          |
          v
Main process Projection state cache
          |
          v
Warm Projection renderer
```

## Warm Window Lifecycle

After the main window finishes loading, Electron checks for an external display. When one exists, it creates the Projection `BrowserWindow` with `show: false`, loads the Projection route once, waits for renderer readiness, applies the standby state, and keeps the window hidden and audio-muted.

If no external display exists at startup, the main window continues normally. A later `display-added` event prepares the hidden Projection window in the background. Display bounds are selected and applied during startup/display events, not during a normal projection-button click. Existing Electron logical `display.bounds` values are used directly; no manual DPI or `scaleFactor` conversion is introduced.

Normal switch behavior:

- Close projection: invalidate in-flight output, send the clear/standby state, hide the window, mute it, and reset enabled/content-active flags. Do not call `destroy()`, `close()`, `loadURL()`, `loadFile()`, or `reload()`.
- Open projection: verify that the prepared external display and warm renderer are available, synchronize the latest compact Projection snapshot (or standby when no current content exists), wait only for the content-first acknowledgement, unmute, and call `showInactive()`. Do not recreate or reload the page.

The existing close-confirmation behavior and display-only focus policy remain unchanged.

## Display and Window Failure Handling

Electron continues listening to `display-added`, `display-removed`, and `display-metrics-changed`.

When the selected external display is removed or no external display remains:

1. invalidate the current projection generation;
2. reject and clear pending acknowledgements;
3. set `projectionEnabled` and `projectionContentActive` to `false`;
4. clear the active output to standby when the renderer is still reachable;
5. hide and mute the Projection window;
6. clear cached active-output status while retaining the main renderer's current compact Program snapshot;
7. report the existing disconnected status to the main window.

The main window must remain responsive and must not close.

When a display is added or its metrics change, Electron refreshes the selected display and prepares/repositions the hidden window before the next open. A metrics event must not reload the renderer.

For Projection window failures:

- A user or operating-system close request while the app is running is intercepted and converted to the same clear-and-hide operation.
- An unexpected `closed` event clears the stale reference, resets output status, and leaves the main window running. If an external display is still present, Electron may create one new hidden replacement in the background because the old window no longer exists; this is exceptional recovery, not normal switch behavior.
- `render-process-gone`, `did-fail-load`, and `unresponsive` reset output status, hide the window when possible, and publish the existing Projection error status. They must not block or terminate the main window.
- Recovery attempts are generation-guarded so an old asynchronous completion cannot show the window or restore stale content.

## Application Shutdown

An explicit application-quitting flag distinguishes shutdown from an ordinary Projection close request. During application shutdown Electron:

1. stops further Projection preparation and synchronization;
2. rejects pending acknowledgements and removes display listeners;
3. mutes and closes/destroys the Projection window;
4. releases its reference and remaining lifecycle resources.

This is the only normal path allowed to deliberately destroy the Projection `BrowserWindow`.

## Projection Renderer Initialization

The Projection route must not call `loadSavedState()` or use localStorage as its primary recovery path. It starts with a minimal blank render state, registers its IPC listeners, announces readiness, and waits for the main process snapshot.

The existing localStorage/project hydration remains available only to the main window. The Projection window must not list projects, read project databases, normalize the complete song/PPT collections, or poll storage.

The current IPC payload schema remains intact. Snapshot creation should continue using the existing projection builders so the renderer receives only the current song/page or current slide plus the settings required to display it.

## Content-First Rendering Order

The Projection renderer uses a fixed 1920 x 1080 design canvas immediately. Its viewport scale and lyric/PPT positions are calculated before optional visual resources are mounted.

For each new snapshot, rendering proceeds in this order:

1. mount the fixed canvas and render lyric/PPT text and positioned content;
2. acknowledge the content-first commit to the main process;
3. mount/load the image or video background;
4. after the content frame, start rhythm animation and other optional visual effects.

Background media failures must leave the foreground content visible on the safe black background. Rhythm failures or disabled animation must not affect text/PPT rendering or IPC acknowledgement. Existing output resolution, text positioning, background semantics, and rhythm settings remain unchanged.

## Data Synchronization Rules

The main process always caches the newest compact Projection snapshot received from the main renderer, even while the Projection window is hidden. When the hidden renderer is healthy, Electron may keep it synchronized without marking projection enabled or making it visible.

Clearing the visible output on close does not discard the main renderer's latest Program snapshot. Reopening applies that latest snapshot, then shows the already-loaded window. No song library, full lyric list, complete PPT set, database state, or editor state is retransmitted.

Only a generation-current manual submission may activate visible projection content. Voice-follow or delayed background/rhythm traffic cannot reopen a hidden window.

## Verification

Add focused tests for:

- warm window creation after startup or `display-added`;
- close using clear plus `hide()` and never `destroy()`;
- reopen using the existing window without `loadURL`, `loadFile`, or `reload`;
- app shutdown being the only deliberate destroy path;
- display removal and abnormal window closure resetting output while preserving the main window;
- Projection initialization bypassing localStorage/project hydration;
- compact state caching while hidden;
- content-first acknowledgement and delayed background/rhythm phases;
- generation guards preventing stale asynchronous work from showing the window.

Run focused Node tests, the full test suite, the production build, and finally `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`. Verification must use the Electron desktop app and a real second display; browser testing is not permitted.
