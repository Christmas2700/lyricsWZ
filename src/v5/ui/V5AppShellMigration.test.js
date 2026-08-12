import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const appPath = resolve(process.cwd(), "src/App.jsx");
const v5AppShellPath = resolve(process.cwd(), "src/v5/ui/V5AppShell.jsx");
const componentsDir = resolve(process.cwd(), "src/v5/ui/components");
const consoleRhythmBackgroundPath = resolve(componentsDir, "ConsoleRhythmBackground.jsx");
const renderRootPath = resolve(process.cwd(), "src/v5/render/RenderRoot.jsx");
const appCssPath = resolve(process.cwd(), "src/App.css");
const lyricsControlDockPath = resolve(componentsDir, "LyricsControlDock.jsx");

test("App delegates UI ownership to V5AppShell only", () => {
  const appSource = readFileSync(appPath, "utf8");

  assert.match(appSource, /import\s+V5AppShell\s+from\s+["']\.\/v5\/ui\/V5AppShell\.jsx["'];/);
  assert.match(appSource, /return\s+\(\s*<V5AppShell\s*\/>\s*\)/);
  assert.doesNotMatch(appSource, /<ProgramOutput\b/);
  assert.doesNotMatch(appSource, /<ProjectionOutput\b/);
  assert.doesNotMatch(appSource, /fixed-output-workspace/);
  assert.doesNotMatch(appSource, /console-left-sidebar/);
  assert.doesNotMatch(appSource, /console-center-control-dock/);
});

test("V5AppShell delegates docks and output workspace to extracted components", () => {
  assert.equal(existsSync(v5AppShellPath), true);
  assert.equal(existsSync(resolve(componentsDir, "SongLibraryDock.jsx")), true);
  assert.equal(existsSync(resolve(componentsDir, "LyricsControlDock.jsx")), true);
  assert.equal(existsSync(resolve(componentsDir, "OutputWorkspace.jsx")), true);
  assert.equal(existsSync(resolve(componentsDir, "PreviewOutput.jsx")), true);
  assert.equal(existsSync(resolve(componentsDir, "ProgramOutput.jsx")), true);
  assert.equal(existsSync(resolve(componentsDir, "ProjectionOutput.jsx")), true);

  const shellSource = readFileSync(v5AppShellPath, "utf8");

  assert.match(shellSource, /export\s+default\s+function\s+V5AppShell\(/);
  assert.match(shellSource, /from\s+["']\.\/components\/SongLibraryDock\.jsx["'];/);
  assert.match(shellSource, /from\s+["']\.\/components\/LyricsControlDock\.jsx["'];/);
  assert.match(shellSource, /from\s+["']\.\/components\/OutputWorkspace\.jsx["'];/);
  assert.doesNotMatch(shellSource, /function\s+OutputWorkspace\(/);
  assert.equal((shellSource.match(/<SongLibraryDock\b/g) || []).length, 1);
  assert.equal((shellSource.match(/<LyricsControlDock\b/g) || []).length, 1);
  assert.equal((shellSource.match(/<OutputWorkspace\b/g) || []).length, 2);
  const consoleLayoutIndex = shellSource.indexOf('className="console-three-column-layout"');
  const consoleLayoutSource = consoleLayoutIndex >= 0
    ? shellSource.slice(consoleLayoutIndex, shellSource.indexOf("<OutputWorkspace", consoleLayoutIndex) + 320)
    : "";
  assert.match(consoleLayoutSource, /output="console"/);
  assert.match(shellSource, /previewStageSnapshot=\{effectivePreviewOutputRenderState\.snapshot\}/);
  assert.match(shellSource, /programStageSnapshot=\{programOutputRenderState\.snapshot\}/);
  assert.match(shellSource, /sendPreviewToProjection:\s*sendCurrentSelectionToPreview/);
  assert.match(shellSource, /function\s+sendCurrentSelectionToPreview\(/);
  assert.doesNotMatch(shellSource, /["']console-left-sidebar["']/);
  assert.doesNotMatch(shellSource, /["']console-center-control-dock["']/);
});

test("V5AppShell ignores keyboard events that do not map to navigation actions", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");

  assert.match(shellSource, /if\s+\(!keyboardAction\)\s*\{\s*return;\s*\}/);
});

test("整首歌样式同步只保留自动同步开关", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");
  const dockSource = readFileSync(lyricsControlDockPath, "utf8");

  assert.equal((dockSource.match(/整首歌样式同步/g) || []).length, 1);
  assert.doesNotMatch(dockSource, /应用样式到整首歌/);
  assert.doesNotMatch(dockSource, /applyCurrentLyricPageStyleToAllSongPages/);
  assert.doesNotMatch(shellSource, /function\s+applyCurrentLyricPageStyleToAllSongPages\s*\(/);
  assert.match(shellSource, /function\s+handleToggleFollowingLyricPosition\s*\(/);
  assert.match(
    shellSource,
    /followFollowingLyricPosition\s*&&\s*isLyricStyleSyncField\(section, field\)/
  );
});

test("every blank-page button uses the shared clearProjection action", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");
  const dockSource = readFileSync(lyricsControlDockPath, "utf8");
  const clearProjectionSource = shellSource.match(
    /async function clearProjection\(\) \{[\s\S]*?\n\s{2}\}/
  )?.[0] || "";
  assert.match(clearProjectionSource, /showProjectionStandby/);
  assert.match(clearProjectionSource, /createProjectionStandbyPayload\(\)/);
  assert.match(clearProjectionSource, /clearPreview\(\)/);
  assert.equal(
    clearProjectionSource.indexOf("clearPreview()")
      < clearProjectionSource.indexOf("await window.electronAPI?.showProjectionStandby"),
    true,
    "local Preview content must clear even when no second display is connected"
  );
  assert.match(shellSource, /clearProjection,\s*[\s\S]*?<LyricsControlDock/);
  assert.match(shellSource, /onClick=\{clearProjection\}>\u7a7a\u767d\u9875<\/button>/);
  assert.equal((dockSource.match(/onClick=\{clearProjection\}/g) || []).length, 2);
  assert.doesNotMatch(shellSource, /showBlankProjection/);
  assert.doesNotMatch(dockSource, /showBlankProjection/);
});

test("keyboard navigation updates Preview first and only then optionally syncs active Projection content", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");
  const navigationSource = shellSource.match(
    /function navigateKeyboardContent\([\s\S]*?\n\s{2}\}/
  )?.[0] || "";

  assert.match(navigationSource, /movePreviewAdjacent\(direction, navigationMode\)/);
  assert.match(navigationSource, /if \(!projectionContentActive\) return/);
  assert.equal(
    navigationSource.indexOf("movePreviewAdjacent(direction, navigationMode)")
      < navigationSource.indexOf("if (!projectionContentActive) return"),
    true,
    "Preview navigation must happen before optional Projection synchronization"
  );
  assert.match(shellSource, /editingPreviewNodeId\s*\|\|\s*isTypingTarget\(event\.target\)/);
  assert.match(shellSource, /keyboardAction\.type === "navigateNext"/);
  assert.match(shellSource, /keyboardAction\.type === "navigatePrevious"/);
});

test("clearProjection marks the visible V5 Preview as explicitly blank", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");
  const clearPreviewSource = shellSource.match(
    /function clearPreview\(\) \{[\s\S]*?\n\s{2}\}/
  )?.[0] || "";
  const effectivePreviewSource = shellSource.match(
    /const effectivePreviewState = \(\(\) => \{[\s\S]*?\n\s{2}\}\)\(\);/
  )?.[0] || "";

  assert.match(clearPreviewSource, /explicitlyCleared:\s*true/);
  assert.match(effectivePreviewSource, /previewState\.explicitlyCleared === true/);
});

test("shared 1920x1080 render root owns rhythm background instead of the main console shell", () => {
  assert.equal(existsSync(consoleRhythmBackgroundPath), true);

  const shellSource = readFileSync(v5AppShellPath, "utf8");
  const backgroundSource = readFileSync(consoleRhythmBackgroundPath, "utf8");
  const renderRootSource = readFileSync(renderRootPath, "utf8");
  const cssSource = readFileSync(appCssPath, "utf8");
  const consoleShellSource = shellSource.match(/<div className="app console-shell">[\s\S]*?<\/div>\s*\);/)?.[0] || "";

  assert.doesNotMatch(shellSource, /import\s+\{\s*ConsoleRhythmBackground\s*\}/);
  assert.match(backgroundSource, /export function ConsoleRhythmBackground\(/);
  assert.match(backgroundSource, /className=\{rhythmClassName\}/);
  assert.equal((backgroundSource.match(/className="rhythm-orb /g) || []).length, 4);
  assert.doesNotMatch(consoleShellSource, /ConsoleRhythmBackground|lyric-rhythm-bg|rhythm-orb/);
  assert.match(consoleShellSource, /<div className="app console-shell">\s*<div\s+className="console-ui-overlay"\s+ref=\{consoleViewport\.viewportRef\}\s+style=\{consoleOverlayStyle\}/);
  assert.doesNotMatch(consoleShellSource, /<main[\s\S]*?className="console-main-shell"|className="console-main-shell"[\s\S]*?<main/);
  assert.match(renderRootSource, /import\s+\{\s*ConsoleRhythmBackground\s*\}/);
  assert.match(renderRootSource, /data-render-layer="background"/);
  assert.match(renderRootSource, /data-render-layer="content"/);
  assert.match(renderRootSource, /<ConsoleRhythmBackground[\s\S]*?className=\{stageBackground\.className\}[\s\S]*?\/>/);

  const rootRule = cssSource.match(/html,\s*body,\s*#root\s*\{[\s\S]*?\}/)?.[0] || "";
  const shellRule = cssSource.match(/\.app\.console-shell\s*\{[\s\S]*?\}/)?.[0] || "";
  const rhythmBackgroundRule = cssSource.match(/\.lyric-rhythm-bg\s*\{[\s\S]*?\}/)?.[0] || "";
  const overlayRule = cssSource.match(/\.console-ui-overlay\s*\{[\s\S]*?\}/)?.[0] || "";
  const consoleOutputWorkspaceRule = cssSource.match(/\.console-output-workspace\s*\{[\s\S]*?\}/)?.[0] || "";
  const consoleOutputPanelRule = cssSource.match(/\.console-output-panel\s*\{[\s\S]*?\}/)?.[0] || "";
  const consoleOutputStageSlotRule = cssSource.match(/\.console-output-stage-slot\s*\{[\s\S]*?\}/)?.[0] || "";
  const consoleOutputStageFrameRule = cssSource.match(/\.console-output-stage-frame\s*\{[\s\S]*?\}/)?.[0] || "";
  const projectionStageRule = cssSource.match(/\.projection-stage\s*\{[\s\S]*?\}/)?.[0] || "";
  const consoleOutputProjectionFrameRule = cssSource.match(/\.console-output-panel\s+\.projection-frame\s*\{[\s\S]*?\}/)?.[0] || "";
  const projectorOutputRule = cssSource.match(/\.projector-only-page\s+\.projection-frame\s*\{[\s\S]*?\}/)?.[0] || "";
  const projectorDebugRule = cssSource.match(/\.projector-only-page\s+\.layout-debug-overlay\s*\{[\s\S]*?\}/)?.[0] || "";

  assert.match(rootRule, /width:\s*100%/);
  assert.match(rootRule, /height:\s*100%/);
  assert.match(rootRule, /margin:\s*0/);
  assert.match(shellRule, /position:\s*relative/);
  assert.match(shellRule, /width:\s*100%/);
  assert.match(shellRule, /height:\s*100vh/);
  assert.match(shellRule, /min-height:\s*100vh/);
  assert.match(shellRule, /overflow:\s*hidden/);
  assert.match(rhythmBackgroundRule, /position:\s*absolute/);
  assert.match(rhythmBackgroundRule, /inset:\s*0/);
  assert.match(rhythmBackgroundRule, /width:\s*100%/);
  assert.match(rhythmBackgroundRule, /height:\s*100%/);
  assert.match(rhythmBackgroundRule, /z-index:\s*0/);
  assert.match(rhythmBackgroundRule, /pointer-events:\s*none/);
  assert.doesNotMatch(cssSource, /\.console-shell\s*>\s*\.lyric-rhythm-bg/);
  assert.match(overlayRule, /position:\s*relative/);
  assert.match(overlayRule, /z-index:\s*1/);
  assert.match(overlayRule, /width:\s*100%/);
  assert.match(overlayRule, /height:\s*100%/);
  assert.match(overlayRule, /pointer-events:\s*none/);
  assert.match(cssSource, /\.fixed-output-workspace\s*\{[\s\S]*?background:\s*transparent[\s\S]*?\}/);
  assert.match(consoleOutputWorkspaceRule, /background:\s*transparent/);
  assert.match(consoleOutputPanelRule, /background:\s*transparent/);
  assert.match(consoleOutputStageSlotRule, /background:\s*transparent/);
  assert.match(consoleOutputStageFrameRule, /background:\s*#000/);
  assert.match(projectionStageRule, /background:\s*#000/);
  assert.match(consoleOutputProjectionFrameRule, /background:\s*#000/);
  assert.match(projectorOutputRule, /background:\s*#000/);
  assert.match(projectorOutputRule, /border:\s*0/);
  assert.match(projectorDebugRule, /display:\s*none/);
});

test("Preview and Projection use the same full-width 16:9 console stage viewport", () => {
  const outputWorkspaceSource = readFileSync(
    resolve(componentsDir, "OutputWorkspace.jsx"),
    "utf8"
  );
  const cssSource = readFileSync(appCssPath, "utf8");
  const stageSlotCount = (outputWorkspaceSource.match(/className="console-output-stage-slot"/g) || []).length;
  const stageFrameCount = (outputWorkspaceSource.match(/className="console-output-stage-frame"/g) || []).length;
  const panelRule = cssSource.match(/\.console-output-panel\s*\{[\s\S]*?\}/)?.[0] || "";
  const adjacentPanelRule = cssSource.match(/\.console-output-panel\s*\+\s*\.console-output-panel\s*\{[\s\S]*?\}/)?.[0] || "";
  const stageSlotRule = cssSource.match(/\.console-output-stage-slot\s*\{[\s\S]*?\}/)?.[0] || "";
  const stageFrameRule = cssSource.match(/\.console-output-stage-frame\s*\{[\s\S]*?\}/)?.[0] || "";

  assert.equal(stageSlotCount, 2);
  assert.equal(stageFrameCount, 2);
  assert.match(panelRule, /width:\s*100%/);
  assert.match(panelRule, /padding:\s*0/);
  assert.match(panelRule, /margin:\s*0/);
  assert.doesNotMatch(adjacentPanelRule, /padding-(?:left|right|top|bottom)|padding:/);
  assert.doesNotMatch(adjacentPanelRule, /margin-(?:left|right)|margin:/);
  assert.match(stageSlotRule, /width:\s*100%/);
  assert.match(stageSlotRule, /padding:\s*0/);
  assert.match(stageSlotRule, /margin:\s*0/);
  assert.match(stageFrameRule, /aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(stageFrameRule, /box-sizing:\s*border-box/);
});

test("V5AppShell owns one rhythm settings state and isolates Preview and Program background props", () => {
  const shellSource = readFileSync(v5AppShellPath, "utf8");

  assert.match(
    shellSource,
    /const \[rhythmSettings, setRhythmSettings\] = useState/
  );
  assert.doesNotMatch(
    shellSource,
    /const \[lyricRhythmSpeed, setLyricRhythmSpeed\]/
  );
  assert.match(shellSource, /previewOutputRhythmSettings/);
  assert.match(shellSource, /programOutputRhythmSettings/);
  assert.match(shellSource, /previewRhythmSettings=\{previewOutputRhythmSettings\}/);
  assert.match(shellSource, /programRhythmSettings=\{programOutputRhythmSettings\}/);
  assert.match(shellSource, /updateProjectorRhythm\(rhythmSettings\)/);
  assert.doesNotMatch(shellSource, /sendProgramToProjectorNow\(undefined,\s*\{\s*rhythmSettings\s*\}\)/);
  assert.match(shellSource, /setRhythmSettings\(\s*normalizeRhythmSettings/);
});

test("rhythm CSS keeps the stage background and exposes four speed-adjustable modes", () => {
  const cssSource = readFileSync(appCssPath, "utf8");

  assert.match(cssSource, /\.rhythm-mode-flow/);
  assert.match(cssSource, /\.rhythm-mode-pulse/);
  assert.match(cssSource, /\.rhythm-mode-wave/);
  assert.match(cssSource, /\.rhythm-mode-ambient/);
  assert.match(cssSource, /--rhythm-speed/);
  assert.match(cssSource, /\/\s*var\(--rhythm-speed/);
  assert.match(cssSource, /\.rhythm-settings-panel/);
  assert.doesNotMatch(cssSource, /\.lyric-rhythm-bg\.rhythm-speed-slow/);
  assert.doesNotMatch(cssSource, /\.lyric-rhythm-bg\.rhythm-speed-medium/);
  assert.doesNotMatch(cssSource, /\.lyric-rhythm-bg\.rhythm-speed-fast/);
});
