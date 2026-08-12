import test from "node:test";
import assert from "node:assert/strict";

import {
  getRenderedTextRangeRects,
  measureRenderedElement,
  measureRenderedText,
  screenRectsToRelativeGlyphBounds
} from "./renderedTextMeasurement.js";

const stageRect = { left: 20, top: 30, width: 960, height: 540 };
const center = { x: 960, y: 540 };
const stage = { width: 1920, height: 1080 };

test("converts rendered ranges into center-relative logical bounds", () => {
  assert.deepEqual(
    screenRectsToRelativeGlyphBounds(
      [{ left: 440, top: 280, right: 560, bottom: 300 }],
      stageRect,
      center,
      stage
    ),
    { left: -120, top: -40, right: 120, bottom: 0 }
  );
});

test("unions multiple line ranges and ignores empty or invalid rectangles", () => {
  assert.deepEqual(
    screenRectsToRelativeGlyphBounds(
      [
        { left: 500, top: 200, right: 600, bottom: 240 },
        { left: 400, top: 260, right: 660, bottom: 300 },
        { left: 1, top: 1, right: 1, bottom: 1 },
        { left: Number.NaN, top: 0, right: 10, bottom: 10 }
      ],
      stageRect,
      center,
      stage
    ),
    { left: -200, top: -200, right: 320, bottom: 0 }
  );
});

test("returns null for empty, non-finite, or unmeasurable ranges", () => {
  assert.equal(screenRectsToRelativeGlyphBounds([], stageRect, center, stage), null);
  assert.equal(
    screenRectsToRelativeGlyphBounds(
      [{ left: Number.NaN, top: 0, right: 10, bottom: 10 }],
      stageRect,
      center,
      stage
    ),
    null
  );
  assert.equal(
    screenRectsToRelativeGlyphBounds(
      [{ left: 1, top: 1, right: 10, bottom: 10 }],
      { ...stageRect, width: 0 },
      center,
      stage
    ),
    null
  );
});

test("walks text nodes and measures only their rendered glyph ranges", () => {
  const textNodes = [{ key: "first" }, { key: "second" }];
  const rectsByNode = new Map([
    [textNodes[0], [{ left: 10, top: 20, right: 40, bottom: 50 }]],
    [textNodes[1], [{ left: 60, top: 70, right: 90, bottom: 100 }]]
  ]);
  let walkerIndex = 0;
  let selectedNode = null;
  const document = {
    createTreeWalker() {
      return {
        nextNode() {
          const node = textNodes[walkerIndex] ?? null;
          walkerIndex += 1;
          return node;
        }
      };
    },
    createRange() {
      return {
        selectNodeContents(node) {
          selectedNode = node;
        },
        getClientRects() {
          return rectsByNode.get(selectedNode) ?? [];
        },
        detach() {}
      };
    }
  };

  assert.deepEqual(
    getRenderedTextRangeRects({ ownerDocument: document }),
    [
      { left: 10, top: 20, right: 40, bottom: 50 },
      { left: 60, top: 70, right: 90, bottom: 100 }
    ]
  );
});

test("measures an element against its actual stage element", () => {
  const rect = { left: 440, top: 280, right: 560, bottom: 300 };
  const document = {
    createTreeWalker() {
      let used = false;
      return { nextNode: () => used ? null : (used = true, {}) };
    },
    createRange() {
      return {
        selectNodeContents() {},
        getClientRects: () => [rect],
        detach() {}
      };
    }
  };

  assert.deepEqual(
    measureRenderedText(
      { ownerDocument: document },
      { getBoundingClientRect: () => stageRect },
      center,
      stage
    ),
    { left: -120, top: -40, right: 120, bottom: 0 }
  );
});

test("measures an image from its actual DOM rectangle without glyph ranges", () => {
  const imageRect = { left: 620, top: 210, right: 860, bottom: 390 };
  assert.deepEqual(
    measureRenderedElement(
      { getBoundingClientRect: () => imageRect },
      { getBoundingClientRect: () => stageRect },
      center,
      stage,
      "image"
    ),
    { left: 240, top: -180, right: 720, bottom: 180 }
  );
});

test("shared element measurement keeps using DOM ranges for text", () => {
  const rect = { left: 440, top: 280, right: 560, bottom: 300 };
  const document = {
    createTreeWalker() {
      let used = false;
      return { nextNode: () => used ? null : (used = true, {}) };
    },
    createRange() {
      return {
        selectNodeContents() {},
        getClientRects: () => [rect],
        detach() {}
      };
    }
  };
  assert.deepEqual(
    measureRenderedElement(
      { ownerDocument: document },
      { getBoundingClientRect: () => stageRect },
      center,
      stage,
      "text"
    ),
    { left: -120, top: -40, right: 120, bottom: 0 }
  );
});
