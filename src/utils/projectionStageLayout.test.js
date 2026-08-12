import test from "node:test";
import assert from "node:assert/strict";
import { calculateProjectionStageLayout } from "./projectionStageLayout.js";

test("fills a matching 16:9 container edge to edge", () => {
  const layout = calculateProjectionStageLayout({
    containerWidth: 640,
    containerHeight: 360
  });

  assert.equal(layout.scale, 1 / 3);
  assert.equal(layout.renderedWidth, 640);
  assert.equal(layout.renderedHeight, 360);
  assert.equal(layout.offsetX, 0);
  assert.equal(layout.offsetY, 0);
  assert.equal(layout.ratio, 640 / 360);
});

test("keeps a perfect 1920x1080 viewport at scale 1", () => {
  const layout = calculateProjectionStageLayout({
    containerWidth: 1920,
    containerHeight: 1080
  });

  assert.equal(layout.scale, 1);
  assert.equal(layout.renderedWidth, 1920);
  assert.equal(layout.renderedHeight, 1080);
  assert.equal(layout.offsetX, 0);
  assert.equal(layout.offsetY, 0);
});

test("centers the stage inside a taller container while preserving 16:9", () => {
  const layout = calculateProjectionStageLayout({
    containerWidth: 640,
    containerHeight: 420
  });

  assert.equal(layout.scale, 1 / 3);
  assert.equal(layout.renderedWidth, 640);
  assert.equal(layout.renderedHeight, 360);
  assert.equal(layout.offsetX, 0);
  assert.equal(layout.offsetY, 30);
});

test("returns a safe empty layout when the container has no size", () => {
  const layout = calculateProjectionStageLayout({
    containerWidth: 0,
    containerHeight: 0
  });

  assert.deepEqual(layout, {
    containerWidth: 0,
    containerHeight: 0,
    scale: 0,
    renderedWidth: 0,
    renderedHeight: 0,
    offsetX: 0,
    offsetY: 0,
    ratio: 0
  });
});
