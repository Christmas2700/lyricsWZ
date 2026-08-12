# PowerPoint-Compatible Slide Pages Design

## Goal

Make the slide workspace page-first: a slide group is only an optional classification container, and every slide is an independently editable page. Creating a slide must immediately create a blank page and open that page for editing without asking for a title or page type.

## Compatibility boundary

- Keep the existing `slideGroups[].pages[]` container and flat-index helpers.
- Keep legacy `title`, `content`, `type`, group `title`, and title-page snapshot fields readable so old projects do not lose data.
- Normalize legacy page `title` and `content` into persisted ordinary `textElements` on load. The ordinary elements become the rendering and editing source; the legacy fields are retained as compatibility data and are not exposed as title concepts.
- Do not introduce arbitrary image layers, z-order controls, resize handles, or a complete PowerPoint object model.

## Page model

Each normalized slide page owns a bounded `textElements` array. Existing pages receive one element for each non-empty legacy `title` and `content` value, with their former visual styles copied into the element. A new page receives one empty ordinary text element so Preview can show an editing-only placeholder while Projection remains visually blank.

An ordinary text element contains:

```js
{
  id: "<slide-id>-text-1",
  text: "",
  style: {
    xPercent: 50,
    yPercent: 58,
    fontSize: 34,
    color: "#e5e7eb",
    fontFamily: "Microsoft YaHei",
    textAlign: "center"
  }
}
```

The compatibility implementation supports the existing two-text-element ceiling. It does not expose an add-another-layer system in this change.

## Group behavior

Groups remain visible as classification containers and may keep a display name for organization. Selecting a group selects and previews its first page; it never creates or previews a separate title page. Group context actions are limited to classification management such as rename, move, and delete. No group-title projection action or group-title editing adapter remains reachable.

## Creation and editing flow

The center slide-page dock exposes one `+ 新增幻灯片` action. It inserts a blank page after the selected page in the selected group, selects it, updates Preview, opens the existing floating slide editor, and enables the current shared Preview text editor.

The floating editor contains page-level controls only:

- save and project this page;
- shared background picker;
- the existing single-image controls;
- ordinary text-element font controls;
- page add/delete actions.

It does not contain group title, page type, title/content inputs, or title/content display-mode controls. Text content is edited by double-clicking the actual Preview text element. Position continues to be changed by single-click selection and drag.

For a new empty element, Preview renders an editor-only `双击编辑文字` placeholder with measurable bounds. Program, Projection, and thumbnails never render that placeholder.

## Save behavior

The slide editor save action follows this order:

1. commit any pending inline Preview text transaction;
2. copy the current slide draft into `slideGroups`;
3. mark the normalized workspace dirty;
4. await the existing project save coordinator flush;
5. close the slide editor only after the flush succeeds.

On failure, the editor stays open, the in-memory edit remains available, and the existing save-failure status is shown.

## Rendering and background flow

Preview, Program, Projection, and thumbnails continue through the existing V5 scene/render pipeline. Slide scene nodes are built from ordinary `textElements`, retain center-based `xPercent/yPercent`, use actual DOM glyph measurement, and keep the current glyph-intersection boundary clamp. Page background data continues through the same normalized background and projection-resource path used by lyrics; no independent slide background system is introduced.

## Legacy title-page state

New UI and navigation never create `slideGroupTitle` Preview or Program state. If a saved project contains that legacy mode, loading falls back to the first slide page (or blank when no page exists). Low-level snapshot readers may remain tolerant of old data, but title-page projection is not an available behavior.

## Verification

Automated tests cover:

- legacy title/content migration into ordinary text elements;
- a new slide being blank and immediately selected for editing;
- absence of title-page projection and page-type/title controls from slide UI;
- ordinary text scene-node positioning and legacy fallback;
- editor-only empty-text placeholder behavior;
- save awaiting persistence and closing the slide editor only on success;
- the shared background and Preview/Projection paths remaining in use.

Final UI verification is performed only in the Electron desktop app with `npm run electron:dev`. Browser testing is not used.
