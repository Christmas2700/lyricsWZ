import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const appPath = resolve(process.cwd(), "src/v5/ui/V5AppShell.jsx");
const appCssPath = resolve(process.cwd(), "src/App.css");
const songLibraryDockPath = resolve(process.cwd(), "src/v5/ui/components/SongLibraryDock.jsx");
const lyricsControlDockPath = resolve(process.cwd(), "src/v5/ui/components/LyricsControlDock.jsx");
const outputWorkspacePath = resolve(process.cwd(), "src/v5/ui/components/OutputWorkspace.jsx");

test("console app keeps left song library dock before center controls and right output", () => {
  const appSource = readFileSync(appPath, "utf8");
  const songLibraryDockSource = readFileSync(songLibraryDockPath, "utf8");
  const lyricsControlDockSource = readFileSync(lyricsControlDockPath, "utf8");

  const leftSidebarIndex = appSource.indexOf("<SongLibraryDock");
  const centerControlIndex = appSource.indexOf("<LyricsControlDock");
  const outputWorkspaceIndex = appSource.indexOf('output="console"');

  assert.equal(leftSidebarIndex >= 0, true);
  assert.equal(centerControlIndex > leftSidebarIndex, true);
  assert.equal(outputWorkspaceIndex > centerControlIndex, true);
  assert.equal(songLibraryDockSource.includes("console-left-sidebar"), true);
  assert.equal(lyricsControlDockSource.includes("console-center-control-dock"), true);
  assert.equal(appSource.includes("console-right-sidebar"), false);
  assert.equal(appSource.includes("right-control-panel"), false);
});

test("console app mounts separate preview and projection stages in the right output area", () => {
  const appSource = readFileSync(appPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");

  assert.equal(outputWorkspaceSource.includes('output === "console"'), true);
  assert.equal(outputWorkspaceSource.includes("Preview 预览"), true);
  assert.equal(outputWorkspaceSource.includes("Projection 投影"), true);
  assert.equal(outputWorkspaceSource.includes("previewStageSnapshot"), true);
  assert.equal(outputWorkspaceSource.includes("programStageSnapshot"), true);
  assert.equal(appSource.includes('output="console"'), true);
  assert.equal(appSource.includes("previewStageSnapshot={effectivePreviewOutputRenderState.snapshot}"), true);
  assert.equal(appSource.includes("programStageSnapshot={programOutputRenderState.snapshot}"), true);
  assert.equal(appSource.includes("viewport={fixedOutputWorkspaceViewport}"), true);
});

test("three dock columns include draggable dividers and split preview over projection", () => {
  const cssSource = readFileSync(appCssPath, "utf8");
  const appSource = readFileSync(appPath, "utf8");
  const outputWorkspaceSource = readFileSync(outputWorkspacePath, "utf8");
  const outputWorkspaceBlocks = Array.from(
    cssSource.matchAll(/^\.fixed-output-workspace \{[\s\S]*?\n\}/gm),
    (match) => match[0]
  );
  const threeColumnLayoutCss = /\.console-three-column-layout \{[\s\S]*?\n\}/.exec(cssSource)?.[0] || "";
  const outputWorkspaceCss = outputWorkspaceBlocks.at(-1) || "";
  const stageSlotCss = /\.console-output-stage-slot \{[\s\S]*?\n\}/.exec(cssSource)?.[0] || "";
  const stageFrameCss = /\.console-output-stage-frame \{[\s\S]*?\n\}/.exec(cssSource)?.[0] || "";

  assert.equal(appSource.includes('data-divider="left"'), true);
  assert.equal(appSource.includes('data-divider="center"'), true);
  assert.equal(appSource.includes("handleConsoleDockDividerMouseDown"), true);
  assert.equal(threeColumnLayoutCss.includes("grid-template-columns:"), true);
  assert.equal(threeColumnLayoutCss.includes("var(--console-left-sidebar-width)"), true);
  assert.equal(threeColumnLayoutCss.includes("var(--console-dock-divider-width)"), true);
  assert.equal(threeColumnLayoutCss.includes("var(--console-center-control-width)"), true);
  assert.equal(threeColumnLayoutCss.includes("minmax(var(--console-output-dock-min-width), 1fr)"), true);
  assert.equal(cssSource.includes(".console-dock-divider"), true);
  assert.equal(cssSource.includes(".fixed-output-workspace,\n.console-preview-dock"), false);
  assert.equal(outputWorkspaceCss.includes("display: grid"), true);
  assert.equal(outputWorkspaceCss.includes("grid-template-rows: minmax(0, 1fr) minmax(0, 1fr)"), true);
  assert.equal(cssSource.includes(".console-output-panel + .console-output-panel"), false);
  assert.equal(cssSource.includes(".console-output-workspace::before"), true);
  assert.equal(outputWorkspaceSource.includes("console-output-stage-slot"), true);
  assert.equal(stageSlotCss.includes("container-type: size"), true);
  assert.equal(stageSlotCss.includes("place-items: center"), true);
  assert.equal(stageFrameCss.includes("aspect-ratio: 16 / 9"), true);
  assert.equal(stageFrameCss.includes("width: min(100cqw, calc(100cqh * 16 / 9))"), true);
  assert.equal(stageFrameCss.includes("height: auto"), true);
});

test("center lyrics control is wider and lyric page rows are easier to hit", () => {
  const appSource = readFileSync(appPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");
  const lyricPageCardCss = /\.lyric-page-card \{[\s\S]*?\n\}/.exec(cssSource)?.[0] || "";

  assert.equal(appSource.includes("const CONSOLE_CENTER_CONTROL_WIDTH_PX = 440"), true);
  assert.equal(appSource.includes("const CONSOLE_LEFT_SIDEBAR_WIDTH_PX = 300"), true);
  assert.equal(lyricPageCardCss.includes("grid-template-columns: 36px minmax(0, 1fr) auto"), true);
  assert.equal(lyricPageCardCss.includes("gap: 8px"), true);
  assert.equal(lyricPageCardCss.includes("padding: 8px 10px"), true);
  assert.equal(lyricPageCardCss.includes("min-height: 48px"), true);
});

test("fixed output workspace leaves stage sizing to v5 output shell and render root", () => {
  const appSource = readFileSync(appPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");

  assert.equal(appSource.includes("resolveFixedOutputWorkspaceViewport"), true);
  assert.equal(appSource.includes("resolveConsoleStageSceneLayout"), false);
  assert.equal(appSource.includes("buildStageSlotStyle"), false);
  assert.equal(cssSource.includes(".canvas-shell,\n.output-shell"), true);
  assert.equal(cssSource.includes(".canvas-stage,\n.stage-viewport"), true);
  assert.equal(cssSource.includes(".projection-frame"), true);
});
