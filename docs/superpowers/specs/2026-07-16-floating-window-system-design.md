# Unified Floating Window System Design

## Goal

Replace fixed secondary editing dialogs and drawers with one non-blocking floating-window system. Users can move and resize editing windows, keep several open, continue operating the main console, and observe Preview updates while editing.

## Scope

The shared system will be used by these ordinary editing surfaces:

- Song editor (`song-editor`)
- Output settings (`settings`)
- In-console project manager (`project-manager`)
- Slide/PPT editor (`slide-editor`)
- Lyric page editor (`lyric-page-editor`)
- External song library search (`song-library-search`)

The startup project-selection route remains a full-page gate. Background image and video controls remain inside the song and slide editors; they are not split into separate workflows.

Destructive and irreversible confirmations remain modal. Existing `window.confirm` calls and Electron system dialogs are not converted to non-blocking floating windows.

## Architecture

Create a reusable `FloatingWindow` React component and a focused `floatingWindowState` utility. No third-party window-management library will be added.

`FloatingWindow` owns presentation and interaction:

- fixed positioning above the console without a backdrop
- title bar and close control
- title-bar-only pointer dragging
- optional bottom action area
- independently scrolling content area
- click-to-front stacking
- viewport boundary correction
- optional bottom-right resize handle
- persistence after dragging or resizing ends

`floatingWindowState` owns deterministic state behavior:

- localStorage key generation per stable `windowId`
- safe parsing and validation of persisted state
- default placement near the right-side free area
- cascading initial positions for concurrently opened windows
- coordinate and size clamping
- `{ x, y, width, height }` serialization
- shared monotonic z-index allocation

Each business window continues to own its existing React form state, save handlers, file selection, Preview synchronization, and destructive confirmations. Migration changes the container, not the business workflow.

## Public Component Contract

`FloatingWindow` accepts:

- `windowId`: required stable persistence identity
- `open`: whether the window is mounted and visible
- `title`, `subtitle`, and optional title metadata
- `onClose`: closes only this window
- `children`: scrollable content
- `footer`: optional fixed action area
- `defaultWidth` and `defaultHeight`: preserve the current surface's approximate size
- `minWidth` and `minHeight`: prevent unusable layouts
- `resizable`: enables the bottom-right resize handle when true
- `className`: permits existing window-specific styling

The component renders no full-screen click-catching layer. Only the visible window receives pointer input, so the console, Preview, and other floating windows remain interactive.

## Position, Size, and Stacking

The persisted localStorage value for every window is:

```json
{
  "x": 0,
  "y": 0,
  "width": 520,
  "height": 640
}
```

Keys use the prefix `lyrics-projection:floating-window:` followed by the `windowId`.

On first open, the system measures the viewport and requested default size, then places the window toward the right-side available region. New windows receive a small cascade offset so first-open windows are not perfectly stacked. Persisted or default geometry is clamped so the title bar and resize handle remain reachable.

Dragging begins only from the title bar. Pointer movement is tracked at window scope so dragging remains stable if the pointer leaves the header. Resizing begins only from the bottom-right handle when `resizable=true`. Geometry is updated live, but localStorage is written only when dragging or resizing ends.

Opening or pressing a floating window allocates the next shared z-index. Stacking state is session-only; geometry is persistent. Viewport resize re-clamps open windows.

## Window Migration

### Song editor

Replace the fixed right drawer shell with `FloatingWindow`. Keep song metadata, lyrics, background image/video, right-side lyric image, style controls, save, delete, and live Preview synchronization unchanged. The window remains mounted independently of the active resource tab so another editor may open beside it.

### Output settings

Remove the backdrop and place the existing settings content in `FloatingWindow`. Existing immediate output-setting updates remain unchanged.

### Project manager

Keep the startup project selector unchanged. In the console, the Project Manager button opens a `project-manager` floating window instead of exiting the current project. Reuse the existing project panel operations for create, open, import, export, rename, thumbnail management, and delete. Opening another project may still perform the existing project transition.

### Slide/PPT editor

Keep the slide group and page lists in the resource sidebar. Move the current selected-slide editing form from the fixed control dock into `slide-editor`. Selecting a slide opens or refreshes this window. Slide state, Preview updates, media selection, save, duplicate, projection, and delete behavior remain unchanged.

### Other editors

Move the lyric-page editor and external song-library search into their own floating windows. Preserve their existing form and Preview behavior. Embedded background controls stay inside their owning editor.

## Accessibility and Error Handling

- The visible shell uses dialog semantics without `aria-modal=true` because the window is non-blocking.
- The title bar exposes a clear drag affordance and maintains a normal close button.
- Form controls and scrolling never initiate dragging.
- Malformed or unavailable localStorage data falls back to default geometry without breaking window opening.
- Minimum sizes prevent content from collapsing; maximum geometry remains within the viewport.
- Dangerous operations keep explicit modal confirmation.

## Testing

Unit tests cover storage parsing, independent keys, geometry persistence, default placement, clamping, z-index allocation, and resize constraints. Component/source-contract tests cover title-bar-only dragging, optional resizing, click-to-front behavior, and required window migrations.

Run the complete automated suite and production build. Then start the actual Electron application with `npm run electron:dev` and verify:

1. Song, settings, project manager, and slide editor dragging.
2. Bottom-right resizing and remembered size for resizable windows.
3. Independent geometry restoration after close and reopen.
4. Multiple windows open, click-to-front, and independent closing.
5. Main console and Preview interaction outside floating-window bounds.
6. Song background image/video and side-image edits updating Preview live.
7. Destructive confirmations remaining modal.
8. Main interface, Projection, dual-screen behavior, Dock and split-bar dragging, lyric paging, and pure-black projection background regression checks.

Browser behavior and browser screenshots are not accepted as verification evidence; UI verification is performed in Electron.
