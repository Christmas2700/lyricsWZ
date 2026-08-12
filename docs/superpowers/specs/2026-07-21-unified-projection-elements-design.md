# Unified Projection Elements Design

## Goal

Use one persistent `elements[]` model for lyric pages and slide pages so text and images share selection, movement, editing, rendering, Preview, Projection, and persistence behavior without changing Program state, automatic lyric following, background rendering, projection submission, or the second-screen lifecycle.

## Canonical model

Every editable lyric page and slide page owns an `elements` array. Runtime editing and rendering read only this array.

```js
{
  id: "stable-page-scoped-id",
  type: "text",
  text: "Rendered text",
  role: "lyric" | "slide",
  style: {
    xPercent: 50,
    yPercent: 50,
    fontFamily: "...",
    fontSize: 64,
    lineHeight: 1.2
  }
}

{
  id: "stable-page-scoped-id",
  type: "image",
  source: {
    src: "project-asset://...",
    name: "image.png",
    filePath: "...",
    relativePath: "..."
  },
  position: {
    xPercent: 75,
    yPercent: 50
  },
  size: {
    widthPercent: 35,
    heightPercent: null
  },
  opacity: 1,
  objectFit: "contain",
  visible: true
}
```

Text width and height are never persisted and have no manual controls. They are measured from rendered DOM glyphs after fonts, font size, line height, wrapping, and content are applied. Images keep the existing size policy and expose no resize handles.

## Progressive migration

Project loading normalizes legacy records before they enter React state:

- A lyric page without canonical elements receives one stable lyric text element and, when present, one stable image element derived from `sideImage`.
- A song-level legacy lyric image is resolved into page image elements only when a page has no page-level image. This preserves the existing fallback result while making the page's runtime `elements` authoritative.
- A slide without canonical elements receives stable text elements converted from `textElements` and one stable image element converted from `slide.image`.
- Legacy title/content slide data remains an input fallback when `textElements` is absent.
- Existing canonical elements are normalized in place. Generated IDs are deterministic from page ID, element type, legacy role, and index, so repeated loading is idempotent and does not duplicate elements.

Legacy `sideImage`, song-level lyric-image fields, `slide.image`, and existing text compatibility fields are not runtime render inputs after normalization.

## Compatibility persistence

Saves write canonical `elements` as the primary data. Before serialization, compatibility mapping also:

- writes the first lyric image element to `sideImage`;
- writes the first slide image element to `slide.image`;
- writes an empty disabled legacy image record when no image elements remain;
- preserves additional image elements only in `elements` because old versions cannot represent them;
- keeps lyric text synchronized with the existing `lyrics` and lyric-page index data so automatic following and older data consumers remain valid.

Reloading a saved project runs the same idempotent normalization path.

## Shared editing controller

The existing Preview editor becomes element-generic rather than text-specific.

- A single selection state identifies an element by stable ID.
- A single pointer-drag path converts screen deltas to logical-stage center percentages, applies center guides, clamps against measured element bounds, updates the page element, and saves through the current dirty-save coordinator.
- Text bounds come from DOM `Range` measurement of rendered glyphs. Text edits occur on the real rendered node through `contentEditable`; input updates both the text element and existing lyric data where the element role is `lyric`. Measurement is scheduled again without changing the stored center.
- Image bounds come from the rendered image DOM rectangle. Images use the same selection, drag, center-position, clamp, history, and save path but never enter text-edit mode.
- Neither element type receives corner handles, edge handles, width/height drag APIs, or resize callbacks.

## Rendering and state flow

Scene composition maps every canonical text or image element to the same scene-node contract. Preview and Program/Projection use the same scene composer and RenderRoot node rendering. Preview alone enables the shared interaction adapter; Program and Projection stay non-interactive.

```text
project load
  -> idempotent page element normalization
  -> React resource state with elements only as runtime content
  -> shared scene composer
  -> Preview / Program / Projection RenderRoot

Preview edit
  -> shared element controller
  -> page.elements update
  -> lyric data synchronization when applicable
  -> current dirty-save coordinator
  -> canonical save plus legacy compatibility writeback
```

Program snapshots, manual projection submission acknowledgements, projection connection state, automatic lyric following, background selection/effects, and second-screen window behavior remain unchanged. Snapshots merely carry pages that now include canonical elements.

## Image import

One generic project-image import IPC accepts both one file and multiple files. The renderer uses one insertion function for lyric and slide pages; the target page is an argument, not a separate image implementation. Repeated imports append more image elements. Existing project-asset copying and URL resolution remain in use.

## Boundary and error behavior

- Text remains draggable while at least one measured glyph pixel stays visible, preserving the current glyph-based rule.
- Images are clamped using their actual rendered rectangle so at least one logical pixel remains visible.
- An image whose DOM bounds are not available can be selected after load but does not start a drag until measured.
- Invalid or missing legacy image sources do not create visible image elements.
- Failed or canceled imports do not mutate the page.
- Failed saves retain the existing retry and save-status behavior.

## Verification

Automated tests cover:

- lyric and slide legacy migration;
- deterministic IDs and repeated-normalization idempotency;
- canonical save and legacy first-image writeback;
- save/reload retention of multiple images;
- shared text/image element extraction, selection, dragging, and bounds;
- DOM text measurement and center preservation after edits;
- lyric text synchronization with existing lyrics/page indexes;
- Preview and Projection scene parity;
- absence of resize controls and resize APIs.

The project is then built and launched only with:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Electron verification covers old-project loading, save/reopen, multiple image import, lyric and slide movement/editing, Program/Projection output, automatic following, background rendering, manual projection submission, second-screen behavior, Dock/dividers, lyric paging, and black projection output.
