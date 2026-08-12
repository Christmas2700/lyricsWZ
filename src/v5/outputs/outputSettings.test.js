import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_OUTPUT_SETTINGS,
  OUTPUT_RESOLUTION_PRESETS,
  normalizeOutputSettings
} from "./outputSettings.js";

test("output settings default to hidden debug information and 1080p", () => {
  assert.deepEqual(normalizeOutputSettings(), DEFAULT_OUTPUT_SETTINGS);
  assert.equal(DEFAULT_OUTPUT_SETTINGS.showRenderDebugInfo, false);
  assert.equal(DEFAULT_OUTPUT_SETTINGS.projectionCloseProtection, "confirm");
  assert.deepEqual(DEFAULT_OUTPUT_SETTINGS.outputResolution, {
    width: 1920,
    height: 1080,
    label: "1080p"
  });
});

test("output settings expose the four supported 16:9 presets through 4K UHD", () => {
  assert.deepEqual(OUTPUT_RESOLUTION_PRESETS, [
    { width: 1280, height: 720, label: "720p" },
    { width: 1920, height: 1080, label: "1080p" },
    { width: 2560, height: 1440, label: "1440p" },
    { width: 3840, height: 2160, label: "4K UHD" }
  ]);
});

test("output settings preserve valid saved choices and reject unsupported geometry", () => {
  assert.deepEqual(normalizeOutputSettings({
    showRenderDebugInfo: true,
    projectionCloseProtection: "immediate",
    outputResolution: { width: 3840, height: 2160, label: "wrong label" }
  }), {
    showRenderDebugInfo: true,
    projectionCloseProtection: "immediate",
    outputResolution: { width: 3840, height: 2160, label: "4K UHD" }
  });

  assert.deepEqual(
    normalizeOutputSettings({
      projectionCloseProtection: "unsupported",
      outputResolution: { width: 4096, height: 2160 }
    }),
    DEFAULT_OUTPUT_SETTINGS
  );
});
