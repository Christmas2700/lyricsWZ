# Slide Group And Page Workspace Design

## Goal

Align the slide workspace with the lyric workflow: the left dock owns only slide groups, the center dock owns the selected group's page thumbnails, and the right Preview remains the single place for direct content selection, movement, DOM-measured positioning, inline editing, boundary clamping, and projection review.

## Scope

- Keep the current three-column console shell and resizable dividers.
- Move page-list ownership out of `SongLibraryDock`; do not duplicate it.
- Keep the existing `slideGroups[].pages[]` model and flat-index helpers.
- Keep the current shared Preview text editor, background renderer, persistence coordinator, Program/Projection snapshots, automatic following, projection window control, and database schema.
- Opening a group or page changes Preview only. Only the existing projection action may submit content and activate `projectionContentActive`.

## Chosen structure

### Left dock: groups only

The Slides tab renders a vertically scrollable slide-group list, a create-group action, and existing group operations for rename, projection of the optional title page, reorder, and delete. A group card never renders any child page content.

Selecting a group selects its first page as the editor resource, displays that group's page thumbnails in the center dock, and keeps the existing group-title Preview behavior. It does not submit to Projection.

### Center dock: selected-group page thumbnails

A focused `SlidePageThumbnailDock` component renders the selected group's pages as one scrollable list. Every page owns one 16:9 thumbnail rendered through the existing V5 slide/background pipeline, so image, video, default background, text, and image elements do not gain a second rendering implementation.

- Single click selects the page and updates Preview without opening Projection.
- Drag and drop reuses the existing within-group reorder handlers.
- `新增页面` uses the existing insertion handler.
- `删除` uses the existing guarded delete handler.
- `投影` uses the existing manual projection handler.
- `详细设置` opens the existing floating slide form for background, image, type, and style controls.

Selecting a thumbnail does not automatically open the floating form. Direct title/body movement and double-click editing remain in the right-hand shared Preview editor.

### Right dock and projection state

The right Preview/Projection workspace is unchanged. Slide Preview continues through the same scene composition and `PreviewPositionEditor` used by lyric text. Manual projection continues through `commitProgramState` and the existing Electron submission acknowledgement; only a successful manual submission may set `projectionContentActive=true`. Closing Projection keeps the current reset path.

## Data and rendering flow

```text
left group selection
  -> selectedSlideGroupId + first page resource
  -> center thumbnail list + Preview state

center thumbnail click
  -> existing slide draft commit/select path
  -> Preview scene composition
  -> shared RenderRoot/background layers

right Preview edit
  -> shared DOM measurement/editor adapter
  -> existing slideGroups resource state
  -> existing dirty-save coordinator

manual Projection action
  -> frozen Program snapshot
  -> projection submit acknowledgement
  -> projectionContentActive=true
  -> second screen
```

## Verification

- Source/component contracts prove pages no longer render in the left dock and the center dock owns one page list.
- Existing slide group/page unit tests continue to prove insert, delete, flat-index mapping, and reorder behavior.
- Existing shared editor, background, and projection-switch suites remain green.
- Build the app and verify the complete behavior in Electron only.

