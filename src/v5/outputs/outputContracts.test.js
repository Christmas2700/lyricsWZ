import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import {
  OUTPUT_STAGE_HEIGHT,
  OUTPUT_STAGE_WIDTH
} from "./outputScale.js";

const appPath = resolve(process.cwd(), "src/v5/ui/V5AppShell.jsx");
const outputDir = resolve(process.cwd(), "src/v5/outputs");
const outputWorkspacePath = resolve(process.cwd(), "src/v5/ui/components/OutputWorkspace.jsx");
const uiPreviewOutputPath = resolve(process.cwd(), "src/v5/ui/components/PreviewOutput.jsx");
const uiProgramOutputPath = resolve(process.cwd(), "src/v5/ui/components/ProgramOutput.jsx");
const uiProjectionOutputPath = resolve(process.cwd(), "src/v5/ui/components/ProjectionOutput.jsx");
const renderSurfacePath = resolve(process.cwd(), "src/v5/ui/components/V5RenderSurface.jsx");
const projectionOutputPath = resolve(outputDir, "ProjectionOutput.jsx");
const previewOutputPath = resolve(outputDir, "PreviewOutput.jsx");
const programOutputPath = resolve(outputDir, "ProgramOutput.jsx");
const stageOutputViewPath = resolve(outputDir, "StageOutputView.jsx");
const outputScalePath = resolve(outputDir, "outputScale.js");

async function loadOutputModule(modulePath) {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    esbuild: {
      jsx: "automatic"
    },
    optimizeDeps: {
      noDiscovery: true
    },
    server: {
      hmr: false,
      middlewareMode: true
    }
  });

  try {
    return await server.ssrLoadModule(modulePath);
  } finally {
    await server.close();
  }
}

test("projection output is a function and never accepts scene request props", () => {
  const source = readFileSync(projectionOutputPath, "utf8");

  assert.match(source, /export function ProjectionOutput\(/);
  assert.doesNotMatch(source, /\bsceneRequest\b/);
  assert.doesNotMatch(source, /\bpreviewSceneRequest\b/);
  assert.doesNotMatch(source, /\bprogramSceneRequest\b/);
});

test("preview and program outputs are dedicated output clients", () => {
  assert.match(readFileSync(previewOutputPath, "utf8"), /export function PreviewOutput\(/);
  assert.match(readFileSync(programOutputPath, "utf8"), /export function ProgramOutput\(/);
  assert.match(readFileSync(stageOutputViewPath, "utf8"), /export function StageOutputView\(/);
});

test("output clients own display scale without stage or render layout computation", () => {
  const combinedSource = [
    readFileSync(stageOutputViewPath, "utf8"),
    readFileSync(previewOutputPath, "utf8"),
    readFileSync(programOutputPath, "utf8"),
    readFileSync(projectionOutputPath, "utf8")
  ].join("\n");

  assert.equal(combinedSource.includes("calculateOutputViewportMetrics"), true);
  assert.equal(combinedSource.includes("resolveConsoleStageSceneLayout"), false);
  assert.equal(combinedSource.includes("calculateProjectionStageLayout"), false);
  assert.equal(combinedSource.includes("resolveProjectionFontSize"), false);
  assert.equal(combinedSource.includes("renderProjectionCanvas"), false);
});

test("v5 output scale owns fixed stage constants independently from legacy canvas helpers", () => {
  const source = readFileSync(outputScalePath, "utf8");

  assert.equal(OUTPUT_STAGE_WIDTH, 1920);
  assert.equal(OUTPUT_STAGE_HEIGHT, 1080);
  assert.doesNotMatch(source, /LayoutEngineV3/);
  assert.doesNotMatch(source, /CANVAS_STAGE_WIDTH/);
  assert.doesNotMatch(source, /CANVAS_STAGE_HEIGHT/);
  assert.doesNotMatch(source, /canvasFrameConfig/);
});

test("StageOutputView renders a JS-sized output viewport and scale-only stage transform", async () => {
  const { StageOutputView } = await loadOutputModule("/src/v5/outputs/StageOutputView.jsx");
  const markup = renderToStaticMarkup(
    React.createElement(
      StageOutputView,
      {
        className: "custom-output",
        layoutRole: "preview-canvas-engine",
        viewport: {
          width: 960,
          height: 540
        }
      },
      "lyrics"
    )
  );

  assert.equal(markup.includes('class="canvas-engine v5-stage-output custom-output"'), true);
  assert.equal(markup.includes('data-layout-role="preview-canvas-engine"'), true);
  assert.equal(markup.includes('data-output-scale="0.5"'), true);
  assert.equal(markup.includes('class="canvas-shell output-shell"'), true);
  assert.equal(markup.includes('data-output-shell="true"'), true);
  assert.equal(markup.includes('class="canvas-stage stage-viewport"'), true);
  assert.equal(markup.includes('data-stage-viewport="true"'), true);
  assert.equal(markup.includes('style="width:960px;height:540px"'), true);
  assert.equal(markup.includes('class="projection-frame"'), true);
  assert.equal(markup.includes('style="width:1920px;height:1080px;transform:scale(0.5);transform-origin:top left"'), true);
  assert.equal(markup.includes("Stage:"), false);
  assert.equal(markup.includes("Viewport:"), false);
  assert.equal(markup.includes("Scale:"), false);
  assert.equal(markup.includes("lyrics"), true);
});

test("StageOutputView places an optional editor overlay inside the scaled stage", async () => {
  const { StageOutputView } = await loadOutputModule("/src/v5/outputs/StageOutputView.jsx");
  const markup = renderToStaticMarkup(
    React.createElement(
      StageOutputView,
      {
        viewport: { width: 960, height: 540 },
        stageOverlay: React.createElement("div", { "data-test-stage-overlay": true })
      },
      "lyrics"
    )
  );

  const frameMarkup = markup.match(/<div class="projection-frame"[\s\S]*?<\/div><\/div>/)?.[0] || "";
  assert.match(frameMarkup, /lyrics/);
  assert.match(frameMarkup, /data-test-stage-overlay="true"/);
});

test("OutputWorkspace mounts position editing only in the console Preview frame", () => {
  const source = readFileSync(outputWorkspacePath, "utf8");
  const previewPanel = source.match(/<article className="console-output-panel preview-output-panel"[\s\S]*?<\/article>/)?.[0] || "";
  const projectionPanel = source.match(/<article className="console-output-panel projection-output-panel"[\s\S]*?<\/article>/)?.[0] || "";

  assert.match(source, /PreviewPositionEditor/);
  assert.match(previewPanel, /位置编辑/);
  assert.match(previewPanel, /stageOverlay=\{/);
  assert.match(previewPanel, /<PreviewPositionEditor/);
  assert.doesNotMatch(projectionPanel, /PreviewPositionEditor|stageOverlay|位置编辑/);
});

test("OutputWorkspace owns only output container layout and output-client placement", () => {
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  assert.equal(outputWorkspaceSource.includes('from "../../outputs/PreviewOutput.jsx"'), true);
  assert.equal(outputWorkspaceSource.includes('from "../../outputs/ProgramOutput.jsx"'), true);
  assert.equal(outputWorkspaceSource.includes('from "../../outputs/ProjectionOutput.jsx"'), true);
  assert.equal(outputWorkspaceSource.includes("<PreviewOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProgramOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProjectionOutput"), true);
  assert.equal((outputWorkspaceSource.match(/rhythmSettings/g) || []).length >= 7, true);
  assert.match(
    outputWorkspaceSource,
    /<PreviewOutput[\s\S]*?rhythmSettings=\{previewRhythmSettings \?\? rhythmSettings\}/
  );
  assert.match(
    outputWorkspaceSource,
    /<ProgramOutput[\s\S]*?rhythmSettings=\{programRhythmSettings \?\? rhythmSettings\}/
  );
  assert.match(
    outputWorkspaceSource,
    /<ProjectionOutput[\s\S]*?rhythmSettings=\{programRhythmSettings \?\? rhythmSettings\}/
  );
  assert.doesNotMatch(outputWorkspaceSource, /\bV5RenderSurface\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\blegacyState\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bpreviewState\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bfallback\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bresources\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bwidth\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bheight\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bfontSize\b/);
  assert.doesNotMatch(outputWorkspaceSource, /\bscale\b/);
  assert.doesNotMatch(outputWorkspaceSource, /calculate|resolve.*Layout|stage size/i);
});

test("ui output clients receive StageSnapshot and hand render results to RenderRoot", () => {
  const combinedOutputClientSource = [
    readFileSync(uiPreviewOutputPath, "utf8"),
    readFileSync(uiProgramOutputPath, "utf8"),
    readFileSync(uiProjectionOutputPath, "utf8")
  ].join("\n");

  assert.equal((combinedOutputClientSource.match(/stageSnapshot/g) || []).length >= 3, true);
  assert.equal(combinedOutputClientSource.includes('from "../../render/RenderRoot.jsx"'), true);
  assert.equal(combinedOutputClientSource.includes('from "../../render/renderEngine.js"'), true);
  assert.equal(combinedOutputClientSource.includes("<RenderRoot"), true);
  assert.equal(combinedOutputClientSource.includes("renderSnapshot(stageSnapshot"), true);
  assert.equal((combinedOutputClientSource.match(/rhythmSettings/g) || []).length >= 6, true);
  assert.match(
    combinedOutputClientSource,
    /<RenderRoot[\s\S]*?rhythmSettings=\{rhythmSettings\}/
  );
  assert.doesNotMatch(combinedOutputClientSource, /\bviewport\b/);
  assert.doesNotMatch(combinedOutputClientSource, /\bclassName\b/);
  assert.doesNotMatch(combinedOutputClientSource, /\blegacyState\b/);
  assert.doesNotMatch(combinedOutputClientSource, /\bfallback\b/);
  assert.doesNotMatch(combinedOutputClientSource, /\bresources\b/);
  assert.doesNotMatch(combinedOutputClientSource, /\bV5RenderSurface\b/);
});

test("only the Preview output client forwards real-node interaction", () => {
  const previewSource = readFileSync(uiPreviewOutputPath, "utf8");
  const programSource = readFileSync(uiProgramOutputPath, "utf8");
  const projectionSource = readFileSync(uiProjectionOutputPath, "utf8");

  assert.match(previewSource, /nodeInteraction/);
  assert.match(previewSource, /<RenderRoot[\s\S]*?nodeInteraction=\{nodeInteraction\}/);
  assert.doesNotMatch(programSource, /nodeInteraction/);
  assert.doesNotMatch(projectionSource, /nodeInteraction/);
});

test("v5 visible render surface lives outside output scale and legacy canvas contracts", () => {
  const source = readFileSync(renderSurfacePath, "utf8");

  assert.equal(source.includes("calculateOutputScale"), false);
  assert.equal(source.includes("calculateProjectionStageLayout"), false);
  assert.equal(source.includes("renderProjectionCanvas"), false);
});

test("app output branches do not directly mount the legacy canvas renderer as the visible output", () => {
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");
  const previewMount = outputWorkspaceSource.match(/<PreviewOutput[\s\S]*?<\/PreviewOutput>/)?.[0] || "";
  const programMount = outputWorkspaceSource.match(/<ProgramOutput[\s\S]*?<\/ProgramOutput>/)?.[0] || "";
  const projectionMount = outputWorkspaceSource.match(/<ProjectionOutput[\s\S]*?<\/ProjectionOutput>/)?.[0] || "";

  assert.equal(previewMount.includes("renderProjectionCanvas("), false);
  assert.equal(programMount.includes("renderProjectionCanvas("), false);
  assert.equal(projectionMount.includes("renderProjectionCanvas("), false);
});

test("V5AppShell passes StageSnapshot output props instead of legacy render-surface props", () => {
  const appSource = readFileSync(appPath, "utf8");
  const outputWorkspaceMounts = appSource.match(/<OutputWorkspace[\s\S]*?\/>/g) || [];

  assert.equal(outputWorkspaceMounts.length, 2);
  for (const outputWorkspaceMount of outputWorkspaceMounts) {
    assert.match(outputWorkspaceMount, /stageSnapshot=\{/);
    assert.doesNotMatch(outputWorkspaceMount, /\blegacyState=/);
    assert.doesNotMatch(outputWorkspaceMount, /\bfallback=/);
    assert.doesNotMatch(outputWorkspaceMount, /\bresources=/);
  }
});

test("app no longer keeps local output scale variables for preview program or projector", () => {
  const appSource = readFileSync(appPath, "utf8");

  assert.equal(/\bconst previewCanvasScale\b/.test(appSource), false);
  assert.equal(/\bconst programCanvasScale\b/.test(appSource), false);
  assert.equal(/\bconst projectorCanvasScale\b/.test(appSource), false);
});
