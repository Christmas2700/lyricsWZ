import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
const preloadSource = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

test("main process owns disabled and inactive projection defaults", () => {
  assert.match(mainSource, /let projectionEnabled\s*=\s*false/);
  assert.match(mainSource, /let projectionContentActive\s*=\s*false/);
  assert.match(mainSource, /projectionControlGeneration/);
  assert.match(mainSource, /projectionEnabled/);
  assert.match(mainSource, /projectionContentActive/);
});

test("normal projection close hides the existing window while retaining renderer state", () => {
  const closeStart = mainSource.indexOf("function closeProjectorWindow()");
  const closeEnd = mainSource.indexOf("function destroyProjectorWindowForShutdown", closeStart);
  const closeSource = mainSource.slice(closeStart, closeEnd);

  assert.notEqual(closeStart, -1);
  assert.match(closeSource, /resetProjectionOutputState/);
  assert.match(closeSource, /projectorWindow\.hide\(\)/);
  assert.doesNotMatch(closeSource, /clearProjectorOutput|projector:update/);
  assert.doesNotMatch(closeSource, /projectorWindow\.(?:destroy|close)\(\)/);
  assert.ok(closeSource.indexOf("resetProjectionOutputState") < closeSource.indexOf("projectorWindow.hide()"));
});

test("startup does not create or load a hidden projector", () => {
  const mainWindowStart = mainSource.indexOf("function createMainWindow()");
  const mainWindowEnd = mainSource.indexOf("function handleProjectorRuntimeFailure", mainWindowStart);
  const mainWindowSource = mainSource.slice(mainWindowStart, mainWindowEnd);

  assert.notEqual(mainWindowStart, -1);
  assert.match(mainWindowSource, /refreshProjectionDisplayStatus\(\)/);
  assert.doesNotMatch(mainWindowSource, /prepareProjectorWindow|createProjectorWindow|screen=projector/);
});

test("first open creates on demand and later open reuses without reloading", () => {
  const openStart = mainSource.indexOf("async function openProjectorWindowWithStandby");
  const openEnd = mainSource.indexOf("async function showProjectionStandby", openStart);
  const openSource = mainSource.slice(openStart, openEnd);
  const prepareStart = mainSource.indexOf("async function prepareProjectorWindow");
  const prepareEnd = mainSource.indexOf("function waitForProjectorWindowReady", prepareStart);
  const prepareSource = mainSource.slice(prepareStart, prepareEnd);

  assert.notEqual(openStart, -1);
  assert.match(openSource, /selectSecondDisplay/);
  assert.match(openSource, /prepareProjectorWindow\(targetDisplay\)/);
  assert.match(openSource, /getLatestProjectionPayload/);
  assert.match(openSource, /showInactive\(\)/);
  assert.doesNotMatch(openSource, /new BrowserWindow|loadURL|loadFile|reload/);
  assert.match(prepareSource, /updateHiddenProjectorBounds\(targetDisplay\)/);
  assert.match(prepareSource, /createProjectorWindow\(targetDisplay\)/);
});

test("only application shutdown deliberately destroys the projector", () => {
  const shutdownStart = mainSource.indexOf("function destroyProjectorWindowForShutdown");
  const shutdownEnd = mainSource.indexOf("function", shutdownStart + 10);
  const shutdownSource = mainSource.slice(shutdownStart, shutdownEnd);

  assert.notEqual(shutdownStart, -1);
  assert.match(shutdownSource, /isAppQuitting/);
  assert.match(shutdownSource, /projectorWindow\.destroy\(\)/);
  assert.match(mainSource, /app:confirm-close[\s\S]{0,800}?app\.quit\(\)/);
});

test("open and standby IPC use a supplied default-background payload instead of current program", () => {
  assert.match(mainSource, /ipcMain\.handle\("projector:open"/);
  assert.match(mainSource, /standbyPayload/);
  assert.match(mainSource, /projection:show-standby/);
  assert.match(preloadSource, /openProjectorWindow:\s*\(standbyPayload\)/);
  assert.match(preloadSource, /showProjectionStandby/);
  assert.doesNotMatch(
    shellSource,
    /async function toggleProjectorWindow\(\)[\s\S]{0,1800}?commitProgramState\(programState\)/
  );
  assert.match(shellSource, /fallbackBackground:\s*emptyBackground/);
});

test("native close confirmation and missing-display message use the required copy", () => {
  assert.match(mainSource, /projection:confirm-close/);
  assert.match(mainSource, /⚠ 关闭投影/);
  assert.match(mainSource, /当前正在向第二屏输出内容。/);
  assert.match(mainSource, /关闭后第二屏将恢复电脑桌面。/);
  assert.match(mainSource, /buttons:\s*\["取消",\s*"关闭投影"\]/);
  assert.match(mainSource, /未检测到外接投影屏幕，请连接第二屏幕后重新打开投影。/);
  assert.match(preloadSource, /confirmCloseProjection/);
});

test("top Dock and Projection settings expose exact switch and waiting states", () => {
  const headerStart = shellSource.indexOf('<div className="header-status">');
  const headerEnd = shellSource.indexOf("</header>", headerStart);
  const headerSource = shellSource.slice(headerStart, headerEnd);

  assert.match(shellSource, /🟢 投影开启/);
  assert.match(shellSource, /⚪ 投影关闭/);
  assert.match(shellSource, /🔴 投影异常/);
  assert.match(shellSource, /className=\{`projection-switch-control projection-switch-control--\$\{projectionIndicator\.status\}`\}/);
  assert.match(shellSource, /⚪ 等待内容发送/);
  assert.doesNotMatch(headerSource, /className=\{`projection-status/);
  assert.match(shellSource, /关闭投影保护/);
  assert.match(shellSource, /点击确认关闭/);
  assert.match(shellSource, /立即关闭投影/);
  assert.doesNotMatch(shellSource, /长按关闭/);
});
