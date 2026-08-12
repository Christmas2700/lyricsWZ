# FloatingWindow Layering and Projection Focus Design

## Goal

Keep every FloatingWindow above the fixed console chrome while preserving dangerous confirmation modals above it, and make the main Electron window the sole control-input window during second-screen projection.

## Scope

This change is limited to FloatingWindow geometry/layering, Electron projection-window focus behavior, and the keyboard-control bridge between the Electron main process and the main renderer. It does not redesign projection content, change lyric/PPT navigation semantics, or refactor unrelated application modules.

## FloatingWindow design

The application will use one explicit layer scale:

1. Main content and Preview at the lowest application layer.
2. Header, Dock, and other fixed console chrome above main content.
3. FloatingWindow instances above every fixed console element, with their existing click-to-front order added within that layer.
4. Dangerous confirmation modals above FloatingWindow instances.

FloatingWindow remains rendered through a portal attached to `document.body`. This bypasses ancestor stacking contexts created by `position`, `z-index`, `transform`, `overflow`, or `opacity`. The window itself remains `position: fixed`, draggable from its title bar, optionally resizable, and persisted in local storage.

Geometry clamping will use a 20 px safe inset on the top, left, and right edges. The bottom edge will use the same inset for consistent viewport containment. Stored positions and positions produced during drag, resize, or viewport changes are reclamped through the same function, so old geometry cannot restore a title bar underneath the Header or outside the usable viewport.

## Projection focus design

The projection BrowserWindow is display-only:

- Its constructor explicitly sets `focusable: false`; this is a required invariant rather than an incidental result of inactive display.
- It ignores mouse input.
- It is shown with `showInactive()` rather than `show()` followed by `focus()`.
- Projection submission may create, show, resize, or update the projector, but may never activate it.

Focus recovery is reason-aware. The application will not install a blanket main-window `blur` handler that always calls `focus()`. Recovery runs only when Electron identifies the projector BrowserWindow as the focused window or when the projector emits an unexpected focus event. Native file pickers, save dialogs, permission windows, other Electron dialogs, and other applications are therefore allowed to own focus normally.

## Keyboard control design

The main BrowserWindow `webContents` will use Electron's `before-input-event` as the authoritative desktop keyboard entry point for the existing control keys. Recognized keys are forwarded to the main renderer over a dedicated IPC event and prevented from continuing as a second DOM keydown, so one physical key press produces one navigation action.

The renderer will keep the existing navigation decision function and action handlers. It will receive normalized Electron key data and pass it through the same handler used by the current DOM fallback. The DOM `keydown` listener remains available only when the Electron control-input subscription is unavailable, preserving non-Electron testability without duplicating events in the desktop app.

Keyboard events are registered only for the main control webContents. The projector renderer does not register as a control-input source.

## Future performance-mode boundary

The focus and keyboard-control code will keep a narrow, named policy boundary so a future performance mode can select a different control policy without rewriting projection-window creation or lyric/PPT navigation. This task does not expose a user-facing performance-mode switch, add settings, change default behavior, or implement any alternate policy. The only active policy remains: the main window owns control input and the projection window is display-only.

## Lyric click behavior

Lyric-page click handlers continue to update Preview or submit Program content through the existing state flow. They do not call window focus APIs. Because every projection submission now uses inactive display behavior, consecutive lyric clicks and an immediate arrow-key press retain the main window as the input owner.

## Testing

Automated tests will be written first and observed failing for:

- the 20 px FloatingWindow safe inset;
- the modal layer being above all FloatingWindow orders;
- projector creation being non-focusable and mouse-ignoring;
- projector display using `showInactive()` with no projector `focus()` call;
- reason-aware recovery that ignores ordinary main-window blur/dialog focus;
- the Electron main-window keyboard bridge and renderer fallback deduplication.

After implementation, the full automated test suite and production build must pass. Verification then uses only the real Electron desktop application started with `npm run electron:dev`. The Electron checks cover no-second-screen mouse/arrow operation; second-screen inactive projector creation; previous/next lyric and previous/next page navigation; consecutive lyric clicks; lyric click followed immediately by an arrow key; FloatingWindow use during projection; and regression checks for Header, Dock, Preview, Projection, resizing, dragging, pagination, and the pure-black projector background.

If a real second display is not present during verification, automated coverage and the available single-screen Electron checks will be reported separately, and the unavailable hardware checks will not be claimed as passed.
