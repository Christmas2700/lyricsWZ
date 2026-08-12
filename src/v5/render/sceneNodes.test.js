import test from "node:test";
import assert from "node:assert/strict";

import { createGeometryStyle, createRenderNode } from "./sceneNodes.js";

test("intrinsic text geometry is centered without fixed dimensions", () => {
  assert.deepEqual(
    createGeometryStyle({ centerX: 480, centerY: 810, autoSize: true }),
    {
      position: "absolute",
      left: "480px",
      top: "810px",
      width: "max-content",
      height: "max-content",
      transform: "translate(-50%, -50%)"
    }
  );
});

test("render nodes keep intrinsic flags and editable metadata out of geometry", () => {
  const node = createRenderNode({
    id: "lyric-1",
    kind: "lyric",
    centerX: 960,
    centerY: 540,
    autoSize: true,
    editableText: { adapterKey: "lyric", text: "A lyric" },
    lines: ["A lyric"]
  });

  assert.equal(node.autoSize, true);
  assert.deepEqual(node.props.editableText, { adapterKey: "lyric", text: "A lyric" });
  assert.equal(node.props.centerX, undefined);
  assert.equal(node.props.centerY, undefined);
  assert.equal(node.props.autoSize, undefined);
});

test("fixed countdown geometry remains unchanged", () => {
  assert.deepEqual(
    createGeometryStyle({ x: 0, y: 0, width: 1920, height: 1080 }),
    {
      position: "absolute",
      left: "0px",
      top: "0px",
      width: "1920px",
      height: "1080px"
    }
  );
});

test("centered image geometry keeps its intrinsic aspect ratio without resize APIs", () => {
  const node = createRenderNode({
    id: "image-1",
    kind: "image",
    centerX: 1440,
    centerY: 540,
    width: 480,
    editableElement: { elementId: "image-1", type: "image" },
    source: { src: "image.png" }
  });

  assert.deepEqual(node.style, {
    position: "absolute",
    left: "1440px",
    top: "540px",
    width: "480px",
    height: "auto",
    transform: "translate(-50%, -50%)"
  });
  assert.deepEqual(node.props.editableElement, { elementId: "image-1", type: "image" });
});

test("centered image geometry preserves a migrated fixed height when present", () => {
  assert.deepEqual(
    createGeometryStyle({
      kind: "image",
      centerX: 960,
      centerY: 540,
      width: 640,
      height: 810
    }),
    {
      position: "absolute",
      left: "960px",
      top: "540px",
      width: "640px",
      height: "810px",
      transform: "translate(-50%, -50%)"
    }
  );
});

test("render nodes map canonical layerIndex to z-index without duplicating it in props", () => {
  const node = createRenderNode({
    id: "layered-image",
    kind: "image",
    layerIndex: 120,
    centerX: 960,
    centerY: 540,
    width: 480,
    source: { src: "layered.png" }
  });

  assert.equal(node.style.zIndex, 120);
  assert.equal(node.props.layerIndex, undefined);
});
