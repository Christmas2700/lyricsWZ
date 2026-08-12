import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const appPath = resolve(process.cwd(), "src/v5/ui/V5AppShell.jsx");
const appCssPath = resolve(process.cwd(), "src/App.css");
const songLibraryDockPath = resolve(process.cwd(), "src/v5/ui/components/SongLibraryDock.jsx");
const lyricsControlDockPath = resolve(process.cwd(), "src/v5/ui/components/LyricsControlDock.jsx");
const outputWorkspacePath = resolve(process.cwd(), "src/v5/ui/components/OutputWorkspace.jsx");
const canvasFrameConfigPath = resolve(process.cwd(), "src/layout/canvasFrameConfig.js");
const canvasFrameConfigTestPath = resolve(process.cwd(), "src/layout/canvasFrameConfig.test.js");
const legacyHookPath = resolve(process.cwd(), "src/layout/useCanvasLayout.js");
const perCanvasScaleHookPath = resolve(process.cwd(), "src/layout/useCanvasScale.js");
const legacyLayoutEnginePath = resolve(process.cwd(), "src/layout/LayoutEngineV3.js");
const stableViewportHookPath = resolve(process.cwd(), "src/layout/useStableViewport.js");

test("projection canvas no longer renders legacy sizing wrappers", () => {
  const appSource = readFileSync(appPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");

  assert.equal(appSource.includes("projection-canvas-frame"), false);
  assert.equal(cssSource.includes(".projection-canvas-frame"), false);
});

test("legacy viewport layout hook is removed from the canvas pipeline", () => {
  assert.equal(existsSync(legacyHookPath), false);
});

test("per-canvas scale hook is removed from the runtime pipeline", () => {
  assert.equal(existsSync(perCanvasScaleHookPath), false);
});

test("legacy viewport layout engine exports are removed", () => {
  const legacyLayoutSource = readFileSync(legacyLayoutEnginePath, "utf8");

  assert.equal(legacyLayoutSource.includes("calculateLayoutEngineV3"), false);
  assert.equal(legacyLayoutSource.includes("calculateCanvasLayout"), false);
  assert.equal(legacyLayoutSource.includes("LAYOUT_V3_CONSTANTS"), false);
});

test("app uses one stable viewport source instead of measuring each canvas", () => {
  const appSource = readFileSync(appPath, "utf8");

  assert.equal(existsSync(stableViewportHookPath), true);
  assert.equal(appSource.includes('from "../../layout/useStableViewport.js"'), true);
  assert.equal(appSource.includes("useCanvasScale("), false);
  assert.equal(appSource.includes("shellRef"), false);
  assert.equal(appSource.includes("ResizeObserver"), false);
  assert.equal(
    (appSource.match(/useStableViewport\(/g) || []).length >= 2,
    true
  );
});

test("program output uses the fixed right workspace with v5 output shell", () => {
  const appSource = readFileSync(appPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  assert.equal(appSource.includes("const consoleViewport = useStableViewport("), true);
  assert.equal(appSource.includes("const fixedOutputWorkspaceViewport = resolveFixedOutputWorkspaceViewport("), true);
  assert.equal(outputWorkspaceSource.includes('className="fixed-output-workspace"'), true);
  assert.equal(appSource.includes("consoleStageSceneLayout"), false);
  assert.equal(appSource.includes("buildStageSlotStyle("), false);
  assert.equal(outputWorkspaceSource.includes("<PreviewOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProgramOutput"), true);
  assert.equal(appSource.includes("viewport={fixedOutputWorkspaceViewport}"), true);
  assert.equal(appSource.includes("scale={previewCanvasScale}"), false);
  assert.equal(appSource.includes("scale={programCanvasScale}"), false);
});

test("app no longer mounts CanvasEngine directly in output branches", () => {
  const appSource = readFileSync(appPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  assert.equal(outputWorkspaceSource.includes("<PreviewOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProgramOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProjectionOutput"), true);
  assert.equal(appSource.includes('from "../../layout/canvasFrameConfig.js"'), false);
  assert.equal(appSource.includes("function CanvasEngine("), false);
  assert.equal(appSource.includes("buildCanvasFrameConfig("), false);
  assert.equal(appSource.includes("<CanvasEngine\n              className=\"preview-canvas-engine\""), false);
  assert.equal(appSource.includes("<CanvasEngine\n              className=\"program-canvas-engine\""), false);
  assert.equal(appSource.includes("<CanvasEngine\n          className=\"projector-canvas-engine\""), false);
});

test("dead CanvasEngine frame config helper is removed after v5 output routing", () => {
  assert.equal(existsSync(canvasFrameConfigPath), false);
  assert.equal(existsSync(canvasFrameConfigTestPath), false);
});

test("canvas css does not contain responsive stage sizing rules", () => {
  const cssSource = readFileSync(appCssPath, "utf8");
  const canvasSizingBlock = cssSource.match(
    /\.canvas-engine \{[\s\S]*?\.layout-debug-overlay \{/
  )?.[0] || "";

  assert.equal(canvasSizingBlock.includes(".canvas-stage {\n  width: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".canvas-stage {\n  height: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".output-shell {\n  width: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".output-shell {\n  height: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".projection-frame {\n  width: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".projection-frame {\n  height: 100%;"), false);
  assert.equal(canvasSizingBlock.includes(".stage-viewport"), true);
  assert.equal(canvasSizingBlock.includes("aspect-ratio"), false);
  assert.equal(canvasSizingBlock.includes("max-height"), false);
  assert.equal(canvasSizingBlock.includes("max-width"), false);
  assert.equal(canvasSizingBlock.includes(".projection-frame > *"), false);
});

test("console fixed output workspace replaces legacy center stage scene", () => {
  const appSource = readFileSync(appPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");
  const lyricsControlDockSource = readFileSync(lyricsControlDockPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  assert.equal(appSource.includes('className="console-ui-overlay"'), true);
  assert.equal(appSource.includes('className="console-stage-scene"'), false);
  assert.equal(appSource.includes('className="console-stage-slot preview-stage-slot"'), false);
  assert.equal(appSource.includes('className="console-stage-slot program-stage-slot"'), false);
  assert.equal(outputWorkspaceSource.includes('className="fixed-output-workspace"'), true);
  assert.equal(lyricsControlDockSource.includes("console-center-control-dock"), true);
  assert.equal(appSource.includes('className="layout-center-area"'), false);
  assert.equal(appSource.includes('className="workspace-panel"'), false);
  assert.equal(appSource.includes('className="preview-section center-preview-program-panel"'), false);
  assert.equal(cssSource.includes(".console-stage-scene {"), false);
  assert.equal(cssSource.includes(".fixed-output-workspace {"), true);
  assert.equal(cssSource.includes(".console-ui-overlay {"), true);
});

test("console keeps song library left, lyric controls center, and fixed output workspace right", () => {
  const appSource = readFileSync(appPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");
  const songLibraryDockSource = readFileSync(songLibraryDockPath, "utf8");
  const lyricsControlDockSource = readFileSync(lyricsControlDockPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  const leftSidebarIndex = appSource.indexOf("<SongLibraryDock");
  const centerDockIndex = appSource.indexOf("<LyricsControlDock");
  const outputWorkspaceIndex = appSource.indexOf('output="console"');

  assert.equal(leftSidebarIndex >= 0, true);
  assert.equal(centerDockIndex > leftSidebarIndex, true);
  assert.equal(outputWorkspaceIndex > centerDockIndex, true);
  assert.equal(songLibraryDockSource.includes("console-left-sidebar"), true);
  assert.equal(lyricsControlDockSource.includes("console-center-control-dock"), true);
  assert.equal(outputWorkspaceSource.includes("<PreviewOutput"), true);
  assert.equal(outputWorkspaceSource.includes("<ProgramOutput"), true);
  assert.equal(outputWorkspaceSource.includes("right-control-panel"), false);
  assert.equal(appSource.includes("consoleStageSceneLayout"), false);
  assert.equal(appSource.includes("buildStageSlotStyle("), false);
  assert.equal(cssSource.includes(".console-center-control-dock {"), true);
  assert.equal(cssSource.includes(".fixed-output-workspace {"), true);
  assert.equal(
    /\.fixed-output-workspace \{[\s\S]*?\n\}/.exec(cssSource)?.[0].includes("display: flex"),
    false
  );
});
