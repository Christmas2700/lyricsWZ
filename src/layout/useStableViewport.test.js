import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  STABLE_CONSOLE_SLOT_BORDER_PX,
  STABLE_CONSOLE_SLOT_GAP_PX,
  calculateConsoleCanvasSlotViewport
} from "./useStableViewport.js";

const stableViewportHookPath = resolve(process.cwd(), "src/layout/useStableViewport.js");

test("stable viewport hook does not import or compute stage layout", () => {
  const source = readFileSync(stableViewportHookPath, "utf8");

  assert.equal(source.includes("calculateProjectionStageLayout"), false);
  assert.equal(source.includes("resolveStableViewportLayout"), false);
  assert.equal(source.includes("layout:"), false);
});

test("console slot viewport derives preview and program from one shared stable source", () => {
  const slotViewport = calculateConsoleCanvasSlotViewport({
    viewportWidth: 1440,
    viewportHeight: 900
  });

  assert.equal(STABLE_CONSOLE_SLOT_GAP_PX, 16);
  assert.equal(STABLE_CONSOLE_SLOT_BORDER_PX, 1);
  assert.deepEqual(slotViewport, {
    width: 1438,
    height: 440
  });
});
