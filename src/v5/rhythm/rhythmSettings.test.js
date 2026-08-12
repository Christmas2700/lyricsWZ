import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RHYTHM_SETTINGS,
  RHYTHM_MODES,
  normalizeRhythmSettings
} from "./rhythmSettings.js";

test("rhythm settings default to enabled Flow at 1x", () => {
  assert.deepEqual(normalizeRhythmSettings(), DEFAULT_RHYTHM_SETTINGS);
  assert.deepEqual(RHYTHM_MODES, ["flow", "pulse", "wave", "ambient"]);
});

test("rhythm settings preserve valid mode and clamp numeric speed", () => {
  assert.deepEqual(
    normalizeRhythmSettings({ enabled: false, mode: "wave", speed: 4 }),
    { enabled: false, mode: "wave", speed: 3 }
  );
  assert.deepEqual(
    normalizeRhythmSettings({ enabled: true, mode: "unknown", speed: 0.1 }),
    { enabled: true, mode: "flow", speed: 0.5 }
  );
});

test("rhythm settings use 1x for non-numeric speed", () => {
  assert.equal(normalizeRhythmSettings({ speed: "invalid" }).speed, 1);
});

test("legacy rhythm speed migrates without creating duplicate state", () => {
  assert.deepEqual(normalizeRhythmSettings(undefined, "off"), {
    enabled: false,
    mode: "flow",
    speed: 1
  });
  assert.equal(normalizeRhythmSettings(undefined, "slow").speed, 0.5);
  assert.equal(normalizeRhythmSettings(undefined, "medium").speed, 1);
  assert.equal(normalizeRhythmSettings(undefined, "fast").speed, 2);
});
