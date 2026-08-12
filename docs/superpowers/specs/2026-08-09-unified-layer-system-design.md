# Unified Layer System Design

## Goal

Add one compatible `layerIndex` contract to every renderable projection element, make Preview, Program, and the physical Projection window share the same stable layer ordering, preserve song-global image ownership, and retain existing editing and persistence behavior.

## Layer Contract

The canonical field is `layerIndex`. Finite legacy `zIndex` values are accepted as an input alias but normalized to `layerIndex`. Values are clamped to the reserved range `0..299`.

Reserved bands:

- `0..49` background: background color, image, video, and rhythm.
- `50..149` decoration: images, logos, watermarks, and graphic elements.
- `150..249` content: lyrics, slide/PPT text, and scripture text.
- `250..299` foreground: countdown, highlight, and temporary prompt elements.

Migration defaults for values without `layerIndex` or `zIndex`:

- background: `0`
- image/logo/watermark: `100`
- lyric/slide/PPT text: `200`
- countdown and foreground notices: `250`

Normalization is immutable. Opening a legacy project does not rewrite the source project document in place. Runtime models receive defaults, and a later normal save persists the normalized field with all existing geometry and styles intact.

## Architecture

`src/utils/projectionElements.js` owns the layer constants and pure data operations. Element normalization adds the canonical field without reordering the stored `elements` arrays. A stable sort helper returns a new render list ordered by ascending `layerIndex`, using original array order as the tie breaker.

Lyric scene composition builds the effective list from `song.globalElements` and `currentPage.elements`, filters page exclusions, then applies the stable layer sort. Slide scene composition uses the same sorting helper. Background remains the dedicated RenderRoot background layer and is emitted first at layer `0`; canonical content nodes render above it and carry their normalized `layerIndex` into scene and render snapshots.

This is preferred over render-only defaults because snapshots and saves must contain layer metadata, and over eager document migration because existing project files must not be destructively rewritten merely by opening them.

## Shared Song Elements

`song.globalElements` stays the sole source of truth for whole-song images. Promotion from a page preserves `source`, `position`, `size`, `scale`, `rotation`, `opacity`, `objectFit`, `visible`, and `layerIndex`, then removes the page-owned source element. Nothing is copied into other lyric pages.

The final lyric render list is conceptually:

```text
background layer
+ song.globalElements
+ currentPage.elements
-> stable ascending layerIndex sort for element content
```

Background remains first when an element also uses `layerIndex: 0`. Equal element indices retain their original global-then-page order, preventing duplicate or nondeterministic output.

## Layer Data APIs

Pure interfaces support future UI without adding a complex layer panel now:

- set an explicit layer index;
- move one visual step forward;
- move one visual step backward;
- bring to front;
- send to back;
- stable sort for rendering.

The APIs return new arrays and new changed elements, never mutate caller data, preserve every non-layer property, and keep all indices within `0..299`.

## Snapshots and Persistence

Scene nodes carry `layerIndex`; render-node styles use it as child `z-index` inside the existing content stacking context. Projection snapshots already deep-clone canonical song, page, slide, and global-element data; tests will explicitly prove layer metadata survives these boundaries.

Project persistence continues through `createPersistableWorkspaceState` and the existing Electron project package. No project schema reset or page duplication is introduced. Save/reload tests will confirm `globalElements`, `layerIndex`, and image geometry survive a round trip.

## Compatibility and Testing

Automated tests cover migration defaults and aliasing, stable ordering and ties, layer APIs, lyric and slide scene ordering, global-image promotion, render-node z-index propagation, snapshots, persistence, and unchanged lyric-style synchronization.

Desktop verification uses only:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

The Electron regression covers lyric typography/position/alignment; image drag, scale, rotation, and deletion; whole-song lyric-style synchronization; global image synchronization without duplicates; Preview/Program/Projection consistency; snapshot behavior while switching lyrics; save/reopen; project switching; and second-display behavior where an Electron-visible display is available. Browser evidence is not used.

