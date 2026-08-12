# Projection Window Lazy Lifecycle Design

## Scope

Replace the startup-prewarmed Projection window with a lazily created singleton. Keep the existing Program / Projection payloads, renderer route, IPC names, close confirmation, and display-only focus behavior unchanged.

## Lifecycle

- Application startup and display connection events only refresh display status. They must not create, load, show, or reserve a Projection `BrowserWindow`.
- The first explicit `projector:open` request detects a current external display, creates the Projection window on that display, loads the existing `screen=projector` route once, waits for renderer readiness, applies the latest compact Program snapshot, and shows the window without taking focus.
- A normal close request resets projection-control flags, rejects in-flight acknowledgements, mutes the Projection window, and calls `hide()`. It does not clear the rendered React snapshot, close, destroy, reload, or recreate the window.
- A later open request reuses the existing window, updates its bounds while hidden, synchronizes the newest compact Program snapshot, and calls `showInactive()`. It does not call any page-loading API.
- Leaving the current project continues through the existing shared renderer `closeProjection()` path, so it performs the same hide-only close before navigating.
- Application shutdown sets `isAppQuitting` and is the only normal path that calls `destroy()`.

## Display and Failure Behavior

The absence of a Projection window is normal while projection is disabled and must not be reported as a runtime error. Display-added and display-metrics events never precreate a window. Display removal resets projection state and hides an existing window, leaving the main window responsive and the desktop visible.

On macOS, Projection uses a borderless window sized to the external display in the existing desktop Space instead of native fullscreen. This lets `hide()` reveal the desktop immediately rather than leaving macOS on a black fullscreen Space. Other platforms keep the existing fullscreen behavior.

If a Projection renderer is unexpectedly destroyed while the application remains open, Electron clears the stale reference and reports the failure. It does not create a replacement until the next explicit open request.

## Verification

Focused source-contract tests cover no startup/display-event creation, first-open creation, hidden-window reuse without reload, React snapshot retention on close, display removal hiding, project exit using the close helper, and shutdown-only destruction. The full test suite, production build, and Electron desktop app are then verified without browser testing.
