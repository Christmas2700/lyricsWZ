# Projection Image Contain Editor Design

## Goal

New projection images use their intrinsic dimensions to fit within 95% of the 1920×1080 logical stage, remain centered and undistorted, and can be moved or proportionally resized in Preview while Preview, Program, and Projection consume the same canonical element geometry.

## Data and compatibility

The existing canonical projection element remains the source of truth:

```js
{
  type: "image",
  position: { xPercent, yPercent },
  size: { widthPercent, heightPercent },
  source: { src, naturalWidth, naturalHeight },
  scale: 1,
  rotation: 0,
  objectFit: "contain"
}
```

New images receive both width and height percentages calculated once from their intrinsic size. Existing images that only contain `widthPercent: 35` continue through the current normalization fallback and derive their rendered height from the image ratio; no destructive migration rewrites stored projects.

## Initial geometry

For a 1920×1080 stage:

```js
scale = Math.min(1920 * 0.95 / naturalWidth, 1080 * 0.95 / naturalHeight)
width = naturalWidth * scale
height = naturalHeight * scale
x = (1920 - width) / 2
y = (1080 - height) / 2
```

The persisted center is `(x + width / 2, y + height / 2)`, represented as percentages. Width and height are also persisted as stage percentages. Invalid or unavailable intrinsic dimensions use the old 35% width behavior so imports never disappear.

## Editing

Double-clicking a Preview image selects image-edit mode. The selected image shows four corner handles, four edge handles, and a center move target. Every resize handle computes one uniform scale factor, so the aspect ratio is always locked. Resize updates the canonical element `position` and `size`; normal dragging continues to update `position`.

## Rendering and isolation

The scene composer converts canonical geometry into one render node used by all output renderers. The image renderer uses the original source and `object-fit: contain`. Image update code patches only the selected image element. Lyric text style (`xPercent`, `yPercent`, `fontSize`, `lineHeight`), slide text, slide backgrounds, rhythm settings, and projection snapshots are unchanged.

## Verification

Automated tests cover 1920×1080, 1080×1920, and 4:3 contain geometry, legacy width-only images, proportional resizing from every handle family, and image-only patch isolation. Build and the complete test suite must pass. Electron verification must add representative landscape and portrait images, resize and move them, switch lyric pages, and compare Preview with the projection window.
