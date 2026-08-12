import test from "node:test";
import assert from "node:assert/strict";
import {
  OUTPUT_STAGE_HEIGHT,
  OUTPUT_STAGE_WIDTH,
  buildOutputGeometryDebugText,
  calculateOutputScale,
  calculateOutputViewportMetrics
} from "./outputScale.js";

test("output scale fits a 1600x900 viewport into the 1920x1080 stage", () => {
  assert.equal(
    calculateOutputScale({ width: 1600, height: 900 }),
    1600 / 1920
  );
});

test("output scale fits a 1024x768 viewport by width", () => {
  assert.equal(
    calculateOutputScale({ width: 1024, height: 768 }),
    1024 / 1920
  );
});

test("output scale fits a height-limited viewport by height", () => {
  assert.equal(
    calculateOutputScale({ width: 1920, height: 540 }),
    540 / 1080
  );
});

test("output scale returns zero for empty or invalid viewport dimensions", () => {
  assert.equal(calculateOutputScale({ width: 0, height: 1080 }), 0);
  assert.equal(calculateOutputScale({ width: 1920, height: 0 }), 0);
  assert.equal(calculateOutputScale({ width: "wide", height: 1080 }), 0);
  assert.equal(calculateOutputScale({ width: 1920, height: Number.NaN }), 0);
  assert.equal(calculateOutputScale(), 0);
});

test("output viewport metrics keep stage geometry fixed inside a 1366x768 shell", () => {
  const metrics = calculateOutputViewportMetrics({
    width: 1366,
    height: 768
  });

  assert.equal(metrics.stageWidth, 1920);
  assert.equal(metrics.stageHeight, 1080);
  assert.ok(Math.abs(metrics.scale - (768 / 1080)) < 1e-9);
  assert.ok(Math.abs(metrics.viewportWidth - (1920 * metrics.scale)) < 1e-9);
  assert.ok(Math.abs(metrics.viewportHeight - 768) < 1e-9);
});

test("output viewport metrics keep stage geometry fixed inside a 1920x1080 shell", () => {
  const metrics = calculateOutputViewportMetrics({
    width: 1920,
    height: 1080
  });

  assert.equal(metrics.stageWidth, 1920);
  assert.equal(metrics.stageHeight, 1080);
  assert.equal(metrics.scale, 1);
  assert.equal(metrics.viewportWidth, 1920);
  assert.equal(metrics.viewportHeight, 1080);
});

test("output viewport metrics use a true 4K logical stage while fitting the local viewport", () => {
  const metrics = calculateOutputViewportMetrics(
    { width: 960, height: 540 },
    { width: 3840, height: 2160 }
  );

  assert.equal(metrics.stageWidth, 3840);
  assert.equal(metrics.stageHeight, 2160);
  assert.equal(metrics.viewportWidth, 960);
  assert.equal(metrics.viewportHeight, 540);
  assert.equal(metrics.scale, 0.25);
});

test("output viewport metrics keep stage geometry fixed inside a 2560x1440 shell", () => {
  const metrics = calculateOutputViewportMetrics({
    width: 2560,
    height: 1440
  });

  assert.equal(metrics.stageWidth, 1920);
  assert.equal(metrics.stageHeight, 1080);
  assert.equal(metrics.scale, 2560 / 1920);
  assert.equal(metrics.viewportWidth, 2560);
  assert.equal(metrics.viewportHeight, 1440);
});

test("output geometry debug text reports fixed stage size, visible viewport size, and scale", () => {
  assert.equal(
    buildOutputGeometryDebugText({
      stageWidth: 1920,
      stageHeight: 1080,
      viewportWidth: 960,
      viewportHeight: 540,
      scale: 0.5
    }),
    "Stage:\n1920x1080\n\nViewport:\n960x540\n\nScale:\n0.5"
  );
});

test("v5 output scale owns the 1920x1080 output stage constants", () => {
  assert.equal(OUTPUT_STAGE_WIDTH, 1920);
  assert.equal(OUTPUT_STAGE_HEIGHT, 1080);
});
