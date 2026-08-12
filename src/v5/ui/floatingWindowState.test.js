import test from "node:test";
import assert from "node:assert/strict";

import {
  allocateFloatingWindowZIndex,
  clampFloatingWindowGeometry,
  createDefaultFloatingWindowGeometry,
  createFloatingWindowStorageKey,
  loadFloatingWindowGeometry,
  saveFloatingWindowGeometry,
  updateFloatingWindowGeometry
} from "./floatingWindowState.js";

function createStorage(initialValue) {
  const values = new Map();
  if (initialValue !== undefined) {
    values.set("lyrics-projection:floating-window:song-editor", initialValue);
  }
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, value);
    }
  };
}

test("creates a namespaced storage key for each floating window", () => {
  assert.equal(
    createFloatingWindowStorageKey("song-editor"),
    "lyrics-projection:floating-window:song-editor"
  );
  assert.notEqual(
    createFloatingWindowStorageKey("song-editor"),
    createFloatingWindowStorageKey("settings")
  );
});

test("loads and saves finite x y width and height values", () => {
  const storage = createStorage(JSON.stringify({ x: 40, y: 60, width: 520, height: 640 }));
  assert.deepEqual(loadFloatingWindowGeometry(storage, "song-editor"), {
    x: 40,
    y: 60,
    width: 520,
    height: 640
  });

  saveFloatingWindowGeometry(storage, "settings", { x: 12, y: 24, width: 460, height: 420 });
  assert.deepEqual(loadFloatingWindowGeometry(storage, "settings"), {
    x: 12,
    y: 24,
    width: 460,
    height: 420
  });
});

test("ignores malformed, incomplete, or inaccessible persisted geometry", () => {
  assert.equal(loadFloatingWindowGeometry(createStorage("not json"), "song-editor"), null);
  assert.equal(
    loadFloatingWindowGeometry(createStorage(JSON.stringify({ x: 1, y: 2, width: 3 })), "song-editor"),
    null
  );
  assert.equal(loadFloatingWindowGeometry({ getItem() { throw new Error("denied"); } }, "song-editor"), null);
  assert.doesNotThrow(() => saveFloatingWindowGeometry({ setItem() { throw new Error("denied"); } }, "song-editor", {
    x: 1,
    y: 2,
    width: 300,
    height: 200
  }));
});

test("places first-open windows toward the right with cascading offsets", () => {
  const first = createDefaultFloatingWindowGeometry({
    viewportWidth: 1440,
    viewportHeight: 900,
    defaultWidth: 520,
    defaultHeight: 640,
    cascadeIndex: 0
  });
  const second = createDefaultFloatingWindowGeometry({
    viewportWidth: 1440,
    viewportHeight: 900,
    defaultWidth: 520,
    defaultHeight: 640,
    cascadeIndex: 1
  });

  assert.ok(first.x > 720);
  assert.ok(first.y >= 12);
  assert.ok(second.x !== first.x || second.y !== first.y);
});

test("places a first-open window beside the preview workspace when space allows", () => {
  const geometry = createDefaultFloatingWindowGeometry({
    viewportWidth: 1500,
    viewportHeight: 950,
    defaultWidth: 520,
    defaultHeight: 640,
    cascadeIndex: 0,
    avoidRect: { left: 930, right: 1488, top: 76, bottom: 938 }
  });

  assert.ok(geometry.x + geometry.width <= 918);
});

test("clamps restored geometry and dimensions into the viewport", () => {
  assert.deepEqual(clampFloatingWindowGeometry(
    { x: -200, y: 900, width: 1200, height: 900 },
    { viewportWidth: 800, viewportHeight: 600, minWidth: 320, minHeight: 240, margin: 12 }
  ), {
    x: 12,
    y: 12,
    width: 776,
    height: 576
  });

  assert.deepEqual(clampFloatingWindowGeometry(
    { x: 790, y: 590, width: 100, height: 80 },
    { viewportWidth: 800, viewportHeight: 600, minWidth: 320, minHeight: 240, margin: 12 }
  ), {
    x: 468,
    y: 348,
    width: 320,
    height: 240
  });
});

test("keeps the default floating window inset at least 20px from every viewport edge", () => {
  assert.deepEqual(clampFloatingWindowGeometry(
    { x: -200, y: -100, width: 360, height: 260 },
    { viewportWidth: 800, viewportHeight: 600, minWidth: 320, minHeight: 240 }
  ), {
    x: 20,
    y: 20,
    width: 360,
    height: 260
  });

  assert.deepEqual(clampFloatingWindowGeometry(
    { x: 790, y: 590, width: 360, height: 260 },
    { viewportWidth: 800, viewportHeight: 600, minWidth: 320, minHeight: 240 }
  ), {
    x: 420,
    y: 320,
    width: 360,
    height: 260
  });
});

test("allocates increasing floating window order values for click-to-front", () => {
  const first = allocateFloatingWindowZIndex();
  const second = allocateFloatingWindowZIndex();
  assert.ok(first >= 1);
  assert.ok(second > first);
});

test("dragging changes position while resizing changes dimensions", () => {
  const start = { x: 100, y: 120, width: 520, height: 430 };
  assert.deepEqual(updateFloatingWindowGeometry(start, 30, 40, "dragging"), {
    x: 130,
    y: 160,
    width: 520,
    height: 430
  });
  assert.deepEqual(updateFloatingWindowGeometry(start, 30, 40, "resizing"), {
    x: 100,
    y: 120,
    width: 550,
    height: 470
  });
});
