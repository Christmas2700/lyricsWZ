# PowerPoint-Like Slide Page Management Design

## Goal

Incrementally improve the existing group-scoped slide workspace so page management feels closer to PowerPoint while preserving the unified `elements` runtime, the current Preview/Program/Projection architecture, and manual projection submission.

## Scope and constraints

- Keep `slideGroups[].pages[]` as the only slide-management structure.
- Do not add a separate reducer, controller, or parallel slide editor architecture.
- Keep `elements` as the only runtime content source for selection, editing, movement, rendering, Preview, Program, and Projection.
- Do not change background persistence, Program snapshots, Projection synchronization, automatic following, manual submission, or the second-screen protocol.
- Keep at least one valid page in every slide group. Deleting an entire group continues through the existing group-management path.

## Workspace layout

### Left dock: slide groups only

The Slides resource in the left dock renders only slide groups and the existing group-management operations. It must not render page cards, page titles, or child-page editing controls.

Selecting a group:

1. selects that group;
2. selects its first page;
3. rebuilds the center thumbnail list for that group;
4. updates Preview only;
5. does not submit content to Projection.

### Center dock: current-group page thumbnails

`SlidePageThumbnailDock` remains the single page-management surface. It renders every page in the selected group through the same Preview scene composition and render surface used for canonical `elements` and the resolved page background.

Thumbnail rendering treats `elements` plus the existing background resolver as its only primary content source. It must not compose thumbnail content directly from legacy `title`, `content`, or `image` fields. Those fields remain available only to the load-time compatibility migration that produces canonical elements.

Each page supports:

- click to select the page and update Preview;
- drag and drop to reorder within the current group;
- duplicate after the current page;
- delete when the group contains more than one page;
- manual projection through the existing projection action.

The selected page uses the existing visual language with a clearly highlighted border. Drag source and drop target states remain distinct from selection.

## New blank page behavior

The add action inserts one page immediately after the current page. The page:

- receives a fresh page ID;
- contains the standard canonical blank `elements` collection used by the unified editor;
- inherits the existing default-background resolution behavior and current editing environment;
- does not create a title layer;
- does not open a title prompt;
- does not ask for a page type;
- becomes the selected page and updates Preview without submitting Projection.

Legacy `title`, `content`, and `type` fields may remain for database compatibility, but they are not editing entry points and do not participate in runtime rendering when `elements` exists.

## Duplicate page behavior

Duplicating the current page creates a deep copy inserted immediately after it.

The copy preserves:

- every canonical element value;
- page background configuration;
- page style configuration;
- element ordering and image resources.

The copy regenerates:

- the page ID;
- every element ID, including text and image elements.

No nested `elements`, `style`, `background`, `position`, `size`, or `source` object may share mutable identity with the source page. After insertion, the copied page becomes selected and updates Preview only.

## Delete protection

When the selected group contains more than one page, deletion removes the target page and selects the nearest remaining page using the existing flat-index mapping.

When the selected group contains exactly one page, deletion is rejected and the UI displays:

> 至少需要保留一张幻灯片。

The remaining page stays a normal blank or edited slide. The application does not create a special empty-state page type.

Deleting an entire slide group remains governed by the existing group-management logic and is not blocked by the per-group page rule.

## Group-scoped page identity and status

The thumbnail selection, current page state, Preview request, and Projection status derive from the same `groupIndex/pageIndex` location resolved by existing flat-index helpers.

The displayed status is:

```text
幻灯片 <current page index + 1>/<current group page count>
```

For example, the fifth page of a ten-page group displays `幻灯片 5/10`. Selecting another group selects its first page and displays `幻灯片 1/N`. The denominator never includes pages from other groups.

The status is informational only and does not change the existing Program or Projection data contract.

## Keyboard navigation

Keyboard navigation applies only in console/workspace views while slide navigation is active.

- `ArrowLeft` and `ArrowUp`: previous page in the current group.
- `ArrowRight`, `ArrowDown`, and `Space`: next page in the current group.
- Navigation clamps at the first and last page and never crosses into another group.

If the event target is an `input`, `textarea`, `select`, or `contentEditable` element, ordinary typing takes priority and no page navigation occurs. The existing global keys that intentionally remain available during editing are not changed.

Page navigation continues through the existing Preview/Program/Projection control path. It does not introduce a new submission mechanism and does not make thumbnail selection automatically project content.

## Error and state handling

- Add, duplicate, delete, reorder, and group switching first resolve the active unified-editor text transaction by committing valid text or cancelling the transaction through the existing editor path.
- Only after the editor transaction is settled may the operation commit the active slide draft and mutate `slideGroups` or selection state.
- Reorder accepts source and target pages only when both belong to the selected group.
- After structural changes, selection is restored by stable page ID before falling back to a safe group-local index.
- Failed or blocked deletion does not mutate slide groups, Preview, Program, or Projection.

## Testing and verification

Automated tests cover:

- blank insertion after the current page with no title layer;
- duplicate-page deep copy and regenerated page/element IDs;
- last-page deletion rejection and exact message contract;
- normal deletion and nearest-page selection;
- within-group drag reorder without cross-group movement;
- group-scoped `current/total` status derivation;
- direction-key and Space navigation;
- input, textarea, select, and `contentEditable` keyboard isolation;
- thumbnail selection updating Preview without automatic Projection submission;
- existing shared `elements`, background, persistence, and projection contracts.

Electron-only verification covers:

- left group list and center thumbnails;
- add, select, drag, duplicate, and delete interactions;
- selected-border feedback;
- `幻灯片 X/N` status after page and group changes;
- text editing keyboard isolation;
- manual slide projection and the actual second-screen output;
- regression checks for lyrics, Preview, Program, Projection, backgrounds, automatic following, Dock/divider behavior, and black projection output.
