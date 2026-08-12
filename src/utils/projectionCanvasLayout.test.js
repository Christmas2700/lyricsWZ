import test from "node:test";
import assert from "node:assert/strict";
import { calculateProjectionLayerLayout } from "./projectionCanvasLayout.js";

test("contain keeps the full 16:9 content visible inside a wider console viewport", () => {
  const layout = calculateProjectionLayerLayout({
    containerWidth: 900,
    containerHeight: 300,
    scaleMode: "contain"
  });

  assert.equal(layout.scale, 300 / 1080);
  assert.equal(layout.renderedHeight, 300);
  assert.equal(layout.renderedWidth, 1920 * (300 / 1080));
  assert.equal(layout.offsetY, 0);
  assert.equal(layout.offsetX, (900 - layout.renderedWidth) / 2);
});

test("cover expands the background layer to remove side black bars in a wide console viewport", () => {
  const layout = calculateProjectionLayerLayout({
    containerWidth: 900,
    containerHeight: 300,
    scaleMode: "cover"
  });

  assert.equal(layout.scale, 900 / 1920);
  assert.equal(layout.renderedWidth, 900);
  assert.equal(layout.renderedHeight, 1080 * (900 / 1920));
  assert.equal(layout.offsetX, 0);
  assert.equal(layout.offsetY, (300 - layout.renderedHeight) / 2);
});

test("empty containers fall back to a safe zero layout", () => {
  assert.deepEqual(
    calculateProjectionLayerLayout({
      containerWidth: 0,
      containerHeight: 0,
      scaleMode: "cover"
    }),
    {
      containerWidth: 0,
      containerHeight: 0,
      scaleMode: "cover",
      scale: 0,
      renderedWidth: 0,
      renderedHeight: 0,
      offsetX: 0,
      offsetY: 0,
      ratio: 0
    }
  );
});
