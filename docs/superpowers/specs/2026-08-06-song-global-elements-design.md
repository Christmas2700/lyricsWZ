# Song Global Elements Design

## Goal

Add a song-level shared projection-element layer so a lyric image can be stored once, inherited by every lyric page, edited consistently, and included in Preview, Projection, persistence, and projection snapshots without changing existing lyric text editing behavior.

## Scope

This change applies to lyric-page image elements. Slide-page images remain page-owned. Existing whole-song lyric-style synchronization remains responsible only for the primary lyric text element and is not reused as image storage.

The image tools in the Preview workspace gain two explicit operations:

- An add scope: `当前页面` saves the imported image to `page.elements`; `整首歌曲` saves it to `song.globalElements`.
- A selected-image action: `同步整首歌` copies the selected page-owned image into `song.globalElements`, assigns it a song-global ID, removes the page-owned source in the same state transition, and keeps the new global image selected.

## Data Model

Songs gain a canonical array:

```js
{
  id: "song-1",
  globalElements: [
    {
      id: "song-1-global-image-1",
      type: "image",
      source: { src: "project-asset://..." },
      position: { xPercent: 50, yPercent: 50 },
      size: { widthPercent: 35, heightPercent: null },
      scale: 1,
      rotation: 0,
      objectFit: "contain",
      visible: true
    }
  ],
  lyricPages: [
    {
      id: "page-1",
      elements: [],
      excludedGlobalElementIds: []
    }
  ]
}
```

`song.globalElements` and `page.elements` remain separate sources of truth. Shared images are not copied into every page. Global IDs use a song-scoped namespace so merged nodes do not collide with page-owned IDs.

`page.excludedGlobalElementIds` is an optional, normalized array reserved for per-page inheritance overrides. This task does not add an override UI, but the composition helper filters listed global IDs so a later “disable on this page” feature can be added without changing storage or rendering architecture.

## Normalization and Composition

A pure normalization helper accepts only canonical image elements for `song.globalElements`; malformed entries are discarded. Existing songs without the field normalize to an empty array.

A pure composition helper returns effective lyric elements in this order:

```js
[
  ...visibleInheritedSongGlobalElements,
  ...currentPage.elements
]
```

It never mutates either source array. It filters global elements named by `page.excludedGlobalElementIds`. Page elements remain independent, so local image and lyric-text edits retain their current semantics.

## Add and Synchronize Flows

When Preview is showing a lyric page, the image toolbar exposes a `当前页面 / 整首歌曲` scope selector. The default is `当前页面`.

- `当前页面`: image import appends canonical images only to the active page’s `elements`.
- `整首歌曲`: image import appends canonical images only to the active song’s `globalElements`.
- Slide Preview: the scope selector is unavailable and import continues to append to the slide page.

For a selected page-owned lyric image, `同步整首歌` performs one immutable update:

1. Clone and normalize the selected image with the next available song-global ID.
2. Append the clone to `song.globalElements`.
3. Remove the original from the active page’s `elements`.
4. Update both `songs` and the active `songForm` with the same resulting song data.
5. Refresh Preview and select the new global ID.

The original page image is removed before the effective render is published, so Preview and Projection never intentionally contain both copies.

## Editing and Deletion Ownership

Effective render nodes carry element ownership metadata in addition to the element ID:

```js
{ elementId, type: "image", adapterKey, elementLayer: "song-global" }
```

Page-owned nodes use `elementLayer: "page"`. Selection lookup resolves the target against the declared layer and records `songId`, `pageId`, and `pageIndex` as applicable.

- Geometry changes to a global element replace the entry in `song.globalElements`, updating position, size, scale, and rotation for every lyric page.
- Geometry changes to a page element replace only the entry in that page’s `elements`.
- Deleting a global element removes it from the song and therefore from every lyric page.
- Deleting a page element affects only the active page.

Text-element handlers keep their current page-owned path. Existing primary-lyric synchronization, XY editing, font size, alignment, and drag behavior are not broadened to global images.

## Preview, Projection, and Snapshots

Live lyric scene composition and snapshot lyric scene composition both use the same composition helper. They render `song.globalElements` first and `page.elements` second.

`createProjectionSongData` includes a cloned `globalElements` array. Consequently Preview snapshots, Program snapshots, Projection submissions, saved projection state, and snapshot re-rendering retain shared images after page changes.

Image state edits refresh Preview when it is showing the edited song. Existing Program and Projection isolation remains unchanged: editing Preview data does not silently replace already-sent Program or Projection content. The next normal projection action carries the updated snapshot, including `globalElements`.

## Persistence

Song normalization preserves `globalElements`, and project persistence writes it with the song. Reloading a project reconstructs the same global IDs and geometry. Legacy compatibility fields continue to derive from page-owned elements only; they are not used to duplicate global images into lyric pages.

## Tests

Automated regression coverage will prove:

1. Global and page elements compose in global-first order without mutation.
2. Per-page exclusion IDs filter inherited global images.
3. Adding page and song images writes only the selected layer.
4. Synchronizing a selected page image creates one global clone and removes the page copy.
5. Global geometry edits update the shared layer while page geometry edits remain local.
6. Scene composition renders a global image on multiple lyric pages with identical position, size, scale, and rotation.
7. Snapshot song data contains `globalElements`, and snapshot rendering includes it.
8. Project persistence and reload preserve shared elements.
9. Existing primary lyric text style synchronization tests remain unchanged and passing.

After focused tests and the production build, verification runs only in Electron with `npm run electron:dev`. The desktop check covers image scope, immediate inheritance across lyric pages, promotion without double rendering, global and local geometry editing, page switching, save/reload, Preview/Projection behavior, and the existing lyric-editing regression surface.
