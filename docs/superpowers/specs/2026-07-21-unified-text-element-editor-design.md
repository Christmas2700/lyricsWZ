# Unified Text Element Editor Design

## Goal

Replace the fixed-size Preview position hit boxes with one shared editor for all author-editable text elements. The editor must support selection, center-anchored movement, inline content editing, real DOM text measurement, and content-aware edge limits without adding resize handles or persisted width and height fields.

The same interaction model applies to lyrics, PowerPoint-style slide text, notification slide text, song and group titles, and future static text nodes that register a writable content adapter.

## Scope and constraints

The change is limited to Preview-side editing and the data adapters required to update the existing in-memory resource state.

- Keep `xPercent` and `yPercent` as the persisted center position.
- Do not persist measured width or height.
- Do not add corner handles, edge handles, or manual width and height controls.
- Do not create a separate projection-text data copy.
- Do not change Program state, Projection state, projection control, automatic following, the lyric state machine, or the database schema.
- Continue to use the existing project persistence path. Text editing changes when that path is allowed to serialize a pending text transaction, but does not create a second save system.
- Verify UI behavior only in Electron.

Runtime-generated text without an authoritative writable resource field is not content-editable. This includes the changing countdown number. A future text type becomes editable by registering the same adapter contract; it does not receive a separate editor implementation.

## Chosen approach

Use the actual rendered DOM to measure text. The Preview render and editor use the same content, font family, font size, line height, weight, alignment, and line-break behavior. A `ResizeObserver` and an immediate layout measurement keep an ephemeral geometry record for each editable node.

Canvas estimation and character-count estimation are rejected because their results can diverge from Electron's actual glyph layout, especially for mixed Chinese and Latin text, late-loaded fonts, multiple lines, and non-default line heights.

## Shared editor architecture

The current Preview position editor evolves into one shared text element editor. It owns interaction and runtime geometry but not song, slide, or project data.

Its state model is:

1. `idle`: no text element is selected.
2. `selected`: the element boundary is visible and pointer movement can start a drag.
3. `dragging`: the element center follows the pointer, with center guides and transient snapping.
4. `editing`: the rendered text shows a caret and accepts content changes; drag initiation is disabled.

Every supported element uses this state model. There are no lyric-specific or slide-specific interaction components.

The shared editor receives normalized descriptors containing:

- stable node ID
- node kind and semantic role
- current text
- center `xPercent/yPercent`
- editability flag and adapter key
- DOM measurement identity

The editor emits semantic events such as selection change, drag start/change/end, edit start, text input, edit commit, and edit cancel. Application-specific adapters translate those events into existing song, lyric-page, slide, group, or title state updates.

## Selection, movement, and editing interaction

### Selection and movement

- A single click selects an element.
- A pointer move beyond a small drag threshold starts movement. A simple click never enters content editing.
- The selected element displays one outline around the measured text bounds.
- No resize handles or manual size affordances are rendered.
- During dragging, the editor updates center `xPercent/yPercent` in memory and Preview.

### Content editing

- A double click enters content editing for the selected element.
- Editing displays the text caret and suppresses drag initiation and position history shortcuts.
- Input updates the authoritative in-memory resource state and Preview immediately.
- `Ctrl+Enter` on Windows or `Command+Enter` on macOS ends editing.
- Clicking outside the element ends editing.
- Selecting another element or switching content ends editing before the switch.
- Ending editing does not by itself require a database write unless the action is also a defined save boundary.

### Cancel

Entering editing captures the current adapter value as the session's rollback value. `Esc` restores that value through the same adapter used for live input. It then:

1. updates the song, slide, group, form, or other authoritative in-memory state;
2. updates Preview from that state;
3. requests a fresh DOM measurement;
4. restores the runtime text bounds while keeping the element center unchanged;
5. exits editing without creating a committed content history entry.

If there were unrelated dirty project changes before the text session, canceling the text session must not clear them.

## Real DOM sizing and center anchoring

Editable text has intrinsic DOM size. Width follows the longest rendered line, and height follows the actual rendered line boxes and line spacing. Explicit line breaks are preserved. The measurement includes visible rendered content but excludes transparent editor padding and decorative outlines.

Measurement runs:

- immediately after the node mounts;
- after text input;
- after font family, font size, font weight, line height, letter spacing, or alignment changes;
- after a font finishes loading;
- when `ResizeObserver` reports a content-size change;
- after `Esc` restores the prior content.

Measured width, height, and glyph bounds live only in component/runtime state. They are never written to songs, slides, project JSON, or the database.

The persisted position is always the center:

```text
centerX = stageWidth * xPercent / 100
centerY = stageHeight * yPercent / 100
left = centerX - measuredWidth / 2
top = centerY - measuredHeight / 2
```

When content or style changes, `centerX/centerY` remains unchanged and the measured box expands or contracts in all directions around that center.

## Glyph-based edge limits

Dragging is not clamped against the old fixed `1600x480`, `1600x160`, or `1600x520` rectangles. It is not clamped against transparent padding, an invisible hit region, or an auto-sized container that extends beyond visible text.

The editor measures the union of visible glyph/rendered-content rectangles. A proposed center is valid while that union still intersects the logical `1920x1080` stage. The clamp only prevents the final visible glyph union from becoming completely disjoint from the stage.

Consequences:

- text can touch any stage edge;
- text can move near all four corners;
- most of a text element can extend beyond an edge;
- a center percentage may be below `0` or above `100` when the measured glyphs remain partly visible;
- the persisted fields remain `xPercent/yPercent`; only their former hard `0..100` movement clamp is removed;
- an element cannot be dragged until every visible glyph is outside the stage.

The minimum intersection epsilon is one logical stage pixel. Center snapping uses the measured center and the existing screen-pixel threshold converted to logical pixels. Snapping releases as soon as the pointer leaves the threshold, so it cannot act as a movement barrier.

## Content adapter contract

All content types implement the same semantic adapter operations:

- `read(target)`: return the current editable text.
- `apply(target, text)`: update authoritative in-memory state and Preview.
- `restore(target, beforeText)`: call the same update path with the rollback value.
- `createPersistencePatch(target, beforeText)`: describe how pending text is masked from non-boundary persistence without changing live UI state.
- `commit(target)`: make the current text eligible for the next persistence flush.

Adapters contain data mapping only. Pointer handling, content-editable behavior, DOM measurement, selection, drag thresholds, keyboard handling, cancel, and boundary clamping remain entirely shared.

### Lyrics adapter

The lyric adapter edits the currently displayed lyric page against the song's existing `lyrics` array and page references.

- Live input updates `songForm.lyricsText`, the matching song in `songs`, the active page payload, and Preview.
- Adding or removing line breaks replaces the lyric segment referenced by the current page.
- The lyric-page array is mapped without regeneration, preserving every page ID and page order.
- Only `lineIndexes` and derived `startIndex` values are adjusted when line count changes.
- The active Preview lyric-page index and all existing Program/Projection indexes remain stable.
- Existing page style, side image, and all unrelated page fields remain unchanged.
- Pages are not regenerated and `buildDefaultLyricPages` is not used for inline editing.

The mapping operation computes the index delta caused by the edited segment, assigns the edited page its replacement indexes, and shifts later references by that delta. Earlier page references remain unchanged. It preserves the existing page object identity where no reference values change and creates a shallow replacement only for pages whose `lineIndexes/startIndex` must change.

### Slide and notification adapters

Slide title and body adapters update the current `slideForm` and the matching slide inside `slideGroups` through the existing slide replacement path. Notification slides already use slide text fields, so they use these same adapters and receive no notification-specific interaction implementation.

### Other static text adapters

Song titles, song tags, slide-group titles, and other user-authored static text nodes use the same adapter contract when they have an existing authoritative resource field. Unsupported or runtime-only text nodes remain visible but do not expose an editing caret.

## Preview, Program, and Projection data flow

The live flow is:

```text
DOM input
  -> shared editor event
  -> content adapter
  -> existing in-memory resource and form state
  -> existing Preview scene composition
  -> actual DOM render
  -> fresh measurement
```

Preview is derived from the same in-memory song or slide data. The editor does not store a second projected string. Program and Projection continue to use their existing frozen snapshots and are not updated by Preview editing unless the operator performs the existing projection action.

Automatic following and lyric state-machine events are not dispatched by text editing or movement.

## Text-transaction persistence

The existing dirty-save coordinator currently schedules ordinary project changes using its existing debounce. That behavior remains unchanged for non-text changes.

A text editing session adds a narrowly scoped deferred-text transaction:

1. On edit start, capture the adapter target and its original value for rollback and persistence masking.
2. On input, update live authoritative memory and mark the project dirty without scheduling a save for that text mutation.
3. If an unrelated existing state change autosaves before a text save boundary, serialize that unrelated change while masking the pending text field back to its pre-transaction value. This keeps the existing autosave behavior intact without prematurely persisting text.
4. On a text save boundary, remove the mask, update the current project snapshot, and use the existing coordinator's flush path.
5. On `Esc`, restore the live value and discard the mask. Reconcile only the text transaction's dirty contribution; preserve unrelated dirty state.

The persistence mask is never used by Preview, Program, Projection, editor rendering, or content adapters. It is only an inverse patch applied while building a database-bound snapshot. It therefore does not create an independent projection text copy.

Text save boundaries are:

- the existing user-initiated save action for the relevant resource or project;
- switching song, slide, notification, group, or another editable content target;
- switching project;
- exiting the project or application.

Clicking empty UI merely ends caret editing and keeps the text transaction pending in memory. Selecting another text element is a content switch, so it commits and flushes before activating the new target. If a boundary flush fails, the switch or exit is blocked using the existing error/status surface and the in-memory edit remains available for retry.

Movement uses the existing project position fields and history. Text input does not create one history entry per character. A committed editing session may create one semantic content entry if the existing history surface supports it; cancel creates none.

## Error and lifecycle handling

- If a DOM node cannot be measured, retain its last valid runtime measurement and retry after the next layout or font event. Do not replace it with a fixed persisted size.
- If no prior valid measurement exists, the element remains selectable through its rendered DOM node but movement waits until glyph bounds are available.
- If the edited resource disappears during a switch, end editing safely and do not write to a different resource.
- If persistence fails at a save boundary, retain the current in-memory content, keep the project dirty, show the existing failure status, and block destructive navigation or exit.
- Pointer capture is released on pointer up, cancel, mode switch, element switch, and component unmount.
- `ResizeObserver`, font listeners, outside-click listeners, and transaction references are cleaned up on unmount.

## Testing strategy

### Pure unit tests

- shared interaction transitions distinguish click, drag threshold, double click, editing, commit, and cancel;
- measured center remains constant when width or height changes;
- glyph-intersection clamping reaches all four edges and corners without the old 20-pixel wall;
- negative and greater-than-100 center percentages round-trip through position conversion;
- center snapping releases outside its threshold;
- lyric segment replacement preserves page IDs, page order, active index, styles, and side images while changing only required `lineIndexes/startIndex` references;
- deferred text persistence masks only the active text target and does not suppress unrelated autosave changes;
- `Esc` restores the adapter value without clearing unrelated dirty work.

### Component tests

- every supported descriptor renders through one shared editor component;
- no resize handles or width/height controls exist;
- single-click and drag do not enter content editing;
- double-click displays a caret and disables dragging;
- DOM content, font, size, and line-height changes trigger fresh measurement;
- `Esc` restores text, Preview-facing state, and runtime dimensions;
- outside click and `Ctrl/Cmd+Enter` end editing;
- switching elements commits through the content-switch boundary before selecting the new element.

### Integration tests

- lyric input updates the song editor text, song lyrics, page payload, and Preview from one resource state;
- slide and notification input update their existing slide fields and Preview;
- Program and Projection snapshots remain unchanged during Preview editing;
- no database call occurs for individual input events;
- user save, content switch, project switch, and application close flush through the existing persistence API;
- save failure blocks the pending switch or exit.

### Electron verification

Run the full automated suite and build, then start the app with:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

In Electron, verify lyrics, slide title/body, and notification text with the following checks:

- select, drag, double-click edit, outside-click end, `Ctrl/Cmd+Enter`, and `Esc`;
- move short and long text near all four edges and corners;
- change text length, line count, font, font size, and line height while the center remains fixed;
- confirm no resize handles or invisible movement wall;
- confirm the song editor or slide editor reflects inline changes;
- save, reopen, and confirm text and center position persist;
- confirm Program, Projection, second-screen output, automatic following, lyric paging index, Dock dragging, split-bar dragging, and pure black projection output remain unchanged.

Browser testing and browser screenshots are not valid verification evidence.
