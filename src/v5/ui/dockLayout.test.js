import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSOLE_DOCK_LAYOUT_LIMITS,
  clampConsoleDockWidths,
  resizeConsoleDockWidths
} from "./dockLayout.js";

test("clampConsoleDockWidths keeps requested widths when the right dock has enough room", () => {
  const layout = clampConsoleDockWidths({
    availableWidth: 1324,
    leftWidth: 320,
    centerWidth: 440
  });

  assert.deepEqual(layout, {
    leftWidth: 320,
    centerWidth: 440,
    outputWidth: 540
  });
});

test("resizeConsoleDockWidths clamps the left dock and preserves center and output minimums", () => {
  const layout = resizeConsoleDockWidths({
    availableWidth: 1124,
    divider: "left",
    deltaX: 900,
    leftWidth: 300,
    centerWidth: 440
  });

  assert.equal(layout.leftWidth, 380);
  assert.equal(layout.centerWidth, CONSOLE_DOCK_LAYOUT_LIMITS.minCenterWidth);
  assert.equal(layout.outputWidth, CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth);
});

test("resizeConsoleDockWidths clamps the center dock against the right output minimum", () => {
  const layout = resizeConsoleDockWidths({
    availableWidth: 1224,
    divider: "center",
    deltaX: 900,
    leftWidth: 300,
    centerWidth: 440
  });

  assert.equal(layout.leftWidth, 300);
  assert.equal(layout.centerWidth, 540);
  assert.equal(layout.outputWidth, CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth);
});

test("clampConsoleDockWidths recovers reasonable widths after the window narrows", () => {
  const layout = clampConsoleDockWidths({
    availableWidth: 1044,
    leftWidth: 420,
    centerWidth: 520
  });

  assert.equal(layout.leftWidth, 300);
  assert.equal(layout.centerWidth, CONSOLE_DOCK_LAYOUT_LIMITS.minCenterWidth);
  assert.equal(layout.outputWidth, CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth);
});
