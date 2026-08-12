import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { getEditablePreviewNodes } from "../previewPositionEditor.js";

const editorPath = resolve(process.cwd(), "src/v5/ui/components/PreviewPositionEditor.jsx");
const outputWorkspacePath = resolve(process.cwd(), "src/v5/ui/components/OutputWorkspace.jsx");

async function loadEditorModule() {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    esbuild: { jsx: "automatic" },
    optimizeDeps: { noDiscovery: true },
    server: { hmr: false, middlewareMode: true }
  });

  try {
    return await server.ssrLoadModule(
      "/src/v5/ui/components/PreviewPositionEditor.jsx"
    );
  } finally {
    await server.close();
  }
}

const stageSnapshot = {
  stage: { width: 1920, height: 1080 },
  scene: {
    nodes: [
      {
        id: "lyric-1",
        kind: "lyric",
        centerX: 960,
        centerY: 540,
        autoSize: true,
        editableElement: { elementId: "lyric-text", type: "text", adapterKey: "lyric-element:lyric-text" },
        editableText: { adapterKey: "lyric", text: "A lyric" },
        lines: ["A lyric"]
      },
      {
        id: "image-1",
        kind: "image",
        centerX: 1440,
        centerY: 540,
        width: 480,
        editableElement: { elementId: "image-1", type: "image", adapterKey: "lyric-element:image-1" },
        source: { src: "image.png" }
      },
      { id: "countdown", kind: "countdown", x: 0, y: 0, width: 1920, height: 1080 }
    ]
  }
};

test("disabled shared editor keeps Preview mounted without an overlay", async () => {
  const { PreviewPositionEditor } = await loadEditorModule();
  const markup = renderToStaticMarkup(
    React.createElement(PreviewPositionEditor, {
      enabled: false,
      stageSnapshot,
      children({ nodeInteraction, stageOverlay }) {
        return React.createElement(
          "section",
          { "data-interaction-enabled": nodeInteraction.enabled },
          "preview",
          stageOverlay
        );
      }
    })
  );

  assert.match(markup, /data-interaction-enabled="false"/);
  assert.doesNotMatch(markup, /data-preview-position-editor/);
});

test("enabled shared editor supplies real-node interaction and the measured overlay", async () => {
  const { PreviewPositionEditor } = await loadEditorModule();
  const markup = renderToStaticMarkup(
    React.createElement(PreviewPositionEditor, {
      enabled: true,
      stageSnapshot,
      children({ nodeInteraction, stageOverlay }) {
        const nodeProps = nodeInteraction.getNodeProps({
          id: "lyric-1",
          props: {
            editableElement: { elementId: "lyric-text", type: "text", adapterKey: "lyric-element:lyric-text" },
            editableText: { adapterKey: "lyric", text: "A lyric" }
          }
        });
        return React.createElement(
          "section",
          {
            "data-interaction-enabled": nodeInteraction.enabled,
            "data-real-node-interactive": nodeProps["data-preview-text-node"]
          },
          stageOverlay
        );
      }
    })
  );

  assert.match(markup, /data-interaction-enabled="true"/);
  assert.match(markup, /data-real-node-interactive="true"/);
  assert.match(markup, /class="preview-position-editor"/);
  assert.match(markup, /data-preview-position-editor="true"/);
});

test("shared Preview interaction identifies an empty ordinary slide text element", async () => {
  const { PreviewPositionEditor } = await loadEditorModule();
  let emptyMarker;
  renderToStaticMarkup(React.createElement(PreviewPositionEditor, {
    enabled: true,
    stageSnapshot: {
      stage: { width: 1920, height: 1080 },
      scene: {
        nodes: [{
          id: "slide-slide-1-text-text-1",
          kind: "text",
          centerX: 960,
          centerY: 626,
          autoSize: true,
          editableElement: { elementId: "text-1", type: "text", adapterKey: "slide-element:text-1" },
          editableText: { adapterKey: "slide-text:text-1", text: "" },
          text: ""
        }]
      }
    },
    children({ nodeInteraction }) {
      emptyMarker = nodeInteraction.getNodeProps({
        id: "slide-slide-1-text-text-1",
        props: {
          editableElement: { elementId: "text-1", type: "text", adapterKey: "slide-element:text-1" },
          editableText: { adapterKey: "slide-text:text-1", text: "" }
        }
      })["data-preview-empty-text"];
      return null;
    }
  }));

  assert.equal(emptyMarker, true);
});

test("controller source owns text editing and shared four-corner resize handles", () => {
  const source = readFileSync(editorPath, "utf8");

  for (const required of [
    "ResizeObserver",
    "document.fonts",
    "onDoubleClick",
    "contentEditable",
    "onInput",
    "onKeyDown",
    "onBlur",
    "requestAnimationFrame",
    "PREVIEW_DRAG_THRESHOLD_SCREEN_PX",
    "measureRenderedElement",
    "calculateProportionalElementResize",
    "preview-element-resize-handle",
    "data-element-resize-handle",
    "onElementGeometryChange",
    "Element Resize Debug",
    "activeHandle"
  ]) {
    assert.match(source, new RegExp(required.replace(".", "\\.")));
  }
  for (const handle of ["nw", "ne", "se", "sw"]) {
    assert.match(source, new RegExp(`"${handle}"`));
  }
});

test("shared resize handles are rendered for any selected editable element", () => {
  const source = readFileSync(editorPath, "utf8");

  assert.match(source, /selected && \["nw", "ne", "se", "sw"\]\.map/);
  assert.doesNotMatch(source, /selected && getEditableElementType\(node\) === "image"/);
});

test("OutputWorkspace uses one render-prop editor around console Preview only", () => {
  const source = readFileSync(outputWorkspacePath, "utf8");
  const previewPanel = source.match(/<article className="console-output-panel preview-output-panel"[\s\S]*?<\/article>/)?.[0] || "";
  const projectionPanel = source.match(/<article className="console-output-panel projection-output-panel"[\s\S]*?<\/article>/)?.[0] || "";

  assert.match(previewPanel, /<PreviewPositionEditor/);
  assert.match(previewPanel, /\{\(\{ nodeInteraction, stageOverlay \}\) => \(/);
  assert.match(previewPanel, /nodeInteraction=\{nodeInteraction\}/);
  assert.match(previewPanel, /stageOverlay=\{stageOverlay\}/);
  assert.doesNotMatch(projectionPanel, /PreviewPositionEditor|nodeInteraction|stageOverlay/);
});

test("editable node extraction uses adapter metadata instead of element roles", () => {
  assert.deepEqual(
    getEditablePreviewNodes(stageSnapshot).map((node) => node.id),
    ["lyric-1", "image-1"]
  );
});

test("shared Preview interaction enables image double-click without text input handlers", async () => {
  const { PreviewPositionEditor } = await loadEditorModule();
  let imageProps;
  renderToStaticMarkup(React.createElement(PreviewPositionEditor, {
    enabled: true,
    stageSnapshot,
    children({ nodeInteraction }) {
      imageProps = nodeInteraction.getNodeProps({
        id: "image-1",
        kind: "image",
        props: {
          editableElement: { elementId: "image-1", type: "image", adapterKey: "lyric-element:image-1" },
          source: { src: "image.png" }
        }
      });
      return null;
    }
  }));

  assert.equal(imageProps["data-preview-element-node"], true);
  assert.equal(imageProps.contentEditable, undefined);
  assert.equal(typeof imageProps.onDoubleClick, "function");
  assert.equal(imageProps.onInput, undefined);
});
