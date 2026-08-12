const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

test("one display reports projection unavailable", () => {
  const { buildProjectionDisplayStatus } = require("../electron/projectionDisplays.cjs");
  const primary = {
    id: 1,
    label: "Built-in Retina Display",
    size: { width: 1512, height: 982 },
    bounds: { x: 0, y: 0, width: 1512, height: 982 }
  };

  assert.deepEqual(buildProjectionDisplayStatus([primary], primary), {
    detecting: false,
    detectError: null,
    connected: false,
    status: "warning",
    code: "NO_SECONDARY_DISPLAY",
    label: "未连接投影屏幕",
    reason: "未检测到第二显示器，请连接投影设备后重试。",
    canSend: false,
    displayCount: 1,
    displayInfo: null
  });
});

test("external display reports its label and resolution", () => {
  const { buildProjectionDisplayStatus } = require("../electron/projectionDisplays.cjs");
  const primary = {
    id: 1,
    label: "Built-in Retina Display",
    size: { width: 1512, height: 982 },
    bounds: { x: 0, y: 0, width: 1512, height: 982 }
  };
  const external = {
    id: 2,
    label: "HDMI",
    size: { width: 1920, height: 1080 },
    bounds: { x: 1512, y: 0, width: 1920, height: 1080 }
  };

  assert.deepEqual(buildProjectionDisplayStatus([primary, external], primary), {
    detecting: false,
    detectError: null,
    connected: true,
    status: "normal",
    code: "READY",
    label: "投影已连接",
    reason: "投影窗口已就绪，可以发送内容",
    canSend: true,
    displayCount: 2,
    displayInfo: {
      id: 2,
      name: "HDMI",
      width: 1920,
      height: 1080,
      x: 1512,
      y: 0
    }
  });
});

test("runtime failures override display availability with actionable errors", () => {
  const { buildProjectionDisplayStatus } = require("../electron/projectionDisplays.cjs");
  const primary = { id: 1, size: { width: 1512, height: 982 }, bounds: { x: 0, y: 0 } };
  const external = {
    id: 2,
    label: "HDMI",
    size: { width: 1920, height: 1080 },
    bounds: { x: 1512, y: 0 }
  };

  assert.deepEqual(
    buildProjectionDisplayStatus([primary, external], primary, {
      code: "WINDOW_CREATE_FAILED",
      reason: "投影窗口创建失败，请重新启动软件"
    }),
    {
      detecting: false,
      detectError: null,
      connected: true,
      status: "error",
      code: "WINDOW_CREATE_FAILED",
      label: "投影窗口错误",
      reason: "投影窗口创建失败，请重新启动软件",
      canSend: false,
      displayCount: 2,
      displayInfo: {
        id: 2,
        name: "HDMI",
        width: 1920,
        height: 1080,
        x: 1512,
        y: 0
      }
    }
  );

  assert.equal(
    buildProjectionDisplayStatus([primary, external], primary, {
      code: "COMMUNICATION_FAILED"
    }).label,
    "投影通信异常"
  );
  const detectionFailure = buildProjectionDisplayStatus([], null, {
    code: "DISPLAY_DETECTION_FAILED",
    reason: "原始系统错误"
  });
  assert.equal(detectionFailure.status, "error");
  assert.equal(detectionFailure.connected, false);
  assert.equal(detectionFailure.detectError, "显示器检测失败，请检查系统权限。");
  assert.equal(detectionFailure.code, "DISPLAY_DETECTION_FAILED");
  assert.equal(detectionFailure.displayInfo, null);
});

test("main and preload expose live projection display status and warning", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const preloadSource = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

  assert.match(mainSource, /projection:get-display-status/);
  assert.match(mainSource, /projection:display-status-changed/);
  assert.match(mainSource, /projection:show-unavailable-dialog/);
  assert.match(mainSource, /projection:show-status-dialog/);
  assert.match(mainSource, /projection:submit/);
  assert.match(mainSource, /projector:applied/);
  assert.match(mainSource, /pendingProjectionAcks/);
  assert.match(mainSource, /WINDOW_CREATE_FAILED/);
  assert.match(mainSource, /COMMUNICATION_FAILED/);
  assert.match(mainSource, /RENDER_FAILED/);
  assert.match(mainSource, /display-added/);
  assert.match(mainSource, /display-removed/);
  assert.match(mainSource, /display-metrics-changed/);
  assert.match(preloadSource, /getProjectionDisplayStatus/);
  assert.match(preloadSource, /onProjectionDisplayStatusChange/);
  assert.match(preloadSource, /showProjectionUnavailableDialog/);
  assert.match(preloadSource, /showProjectionStatusDialog/);
  assert.match(preloadSource, /submitProjection/);
  assert.match(preloadSource, /acknowledgeProjectionApplied/);
  assert.ok(packageJson.build.files.includes("electron/projectionSubmit.cjs"));
  assert.ok(packageJson.build.files.includes("electron/projectionDisplays.cjs"));
});

test("main publishes detecting before every display event refresh and after initial load", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.match(mainSource, /function getProjectionDetectingStatus\(\)/);
  assert.match(mainSource, /function refreshProjectionDisplayStatus\([^)]*\)/);
  assert.match(
    mainSource,
    /function refreshProjectionDisplayStatus\([^)]*\)[\s\S]{0,800}?getProjectionDetectingStatus\(\)[\s\S]{0,800}?getProjectionDisplayStatus\(\)/
  );
  assert.match(mainSource, /screen\.on\("display-added", refreshProjectionDisplayStatus\)/);
  assert.match(mainSource, /screen\.on\("display-removed", refreshProjectionDisplayStatus\)/);
  assert.match(mainSource, /screen\.on\("display-metrics-changed", refreshProjectionDisplayStatus\)/);
  assert.match(
    mainSource,
    /mainWindow\.webContents\.on\("did-finish-load",[\s\S]{0,300}?refreshProjectionDisplayStatus\(\)/
  );
});

test("a connected second display is available before a projector window exists", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const statusStart = mainSource.indexOf("function getProjectionDisplayStatus()");
  const statusEnd = mainSource.indexOf("function getProjectionDetectingStatus()", statusStart);
  const statusSource = mainSource.slice(statusStart, statusEnd);

  assert.notEqual(statusStart, -1);
  assert.match(statusSource, /buildProjectionDisplayStatus\(displays, primaryDisplay, projectionRuntimeState\)/);
  assert.doesNotMatch(statusSource, /hasReadyWindow|WINDOW_NOT_READY/);
});

test("projector creation requires a main-process-selected Electron display", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const createStart = mainSource.indexOf("function createProjectorWindow(targetDisplay)");
  const createEnd = mainSource.indexOf("function waitForProjectorWindowReady", createStart);
  const createSource = mainSource.slice(createStart, createEnd);
  const eventStart = mainSource.indexOf("function registerProjectionDisplayEvents()");
  const eventEnd = mainSource.indexOf("function forwardProjectorStateToWindow()", eventStart);
  const eventSource = mainSource.slice(eventStart, eventEnd);

  assert.match(createSource, /if \(!targetDisplay\?\.bounds\)/);
  assert.match(createSource, /x:\s*targetDisplay\.bounds\.x/);
  assert.match(createSource, /y:\s*targetDisplay\.bounds\.y/);
  assert.match(createSource, /width:\s*targetDisplay\.bounds\.width/);
  assert.match(createSource, /height:\s*targetDisplay\.bounds\.height/);
  assert.doesNotMatch(createSource, /externalDisplay \|\| primaryDisplay/);
  assert.doesNotMatch(eventSource, /projectorWindow\.(?:close|destroy|hide)\(/);
});

test("main process blocks legacy forwarding while disconnected and never auto-replays on reconnect", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const forwardStart = mainSource.indexOf("function forwardProjectorStateToWindow()");
  const forwardEnd = mainSource.indexOf("const bundledModelNames", forwardStart);
  const forwardSource = mainSource.slice(forwardStart, forwardEnd);
  const refreshStart = mainSource.indexOf("function refreshProjectionDisplayStatus()");
  const refreshEnd = mainSource.indexOf("function registerProjectionDisplayEvents()", refreshStart);
  const refreshSource = mainSource.slice(refreshStart, refreshEnd);

  assert.match(forwardSource, /const displayStatus = getProjectionDisplayStatus\(\)/);
  assert.match(forwardSource, /if \(!displayStatus\.connected \|\| displayStatus\.detectError\)/);
  assert.match(refreshSource, /if \(!status\.connected\)/);
  assert.doesNotMatch(refreshSource, /forwardProjectorStateToWindow\(\)/);
});

test("display removal clears and hides the warm projector instead of destroying it", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const refreshStart = mainSource.indexOf("function refreshProjectionDisplayStatus");
  const refreshEnd = mainSource.indexOf("function registerProjectionDisplayEvents", refreshStart);
  const refreshSource = mainSource.slice(refreshStart, refreshEnd);

  assert.match(refreshSource, /resetProjectionOutputState/);
  assert.match(refreshSource, /projectorWindow\.hide\(\)/);
  assert.doesNotMatch(refreshSource, /projectorWindow\.(?:close|destroy)\(\)/);
  assert.doesNotMatch(refreshSource, /mainWindow\.(?:close|destroy)\(\)/);
  assert.doesNotMatch(refreshSource, /forwardProjectorStateToWindow/);
});

test("display events never create or prepare a projector window", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const refreshStart = mainSource.indexOf("function refreshProjectionDisplayStatus");
  const refreshEnd = mainSource.indexOf("function registerProjectionDisplayEvents", refreshStart);
  const refreshSource = mainSource.slice(refreshStart, refreshEnd);

  assert.doesNotMatch(refreshSource, /createProjectorWindow|prepareProjectorWindow|updateHiddenProjectorBounds/);
  assert.doesNotMatch(refreshSource, /scaleFactor|devicePixelRatio/);
});

test("projector failures reset and hide without recreating until the next manual open", () => {
  const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
  const createStart = mainSource.indexOf("function createProjectorWindow(targetDisplay)");
  const createEnd = mainSource.indexOf("function getExternalProjectionDisplay", createStart);
  const createSource = mainSource.slice(createStart, createEnd);

  assert.match(createSource, /render-process-gone[\s\S]{0,500}?handleProjectorRuntimeFailure/);
  assert.match(createSource, /unresponsive[\s\S]{0,500}?handleProjectorRuntimeFailure/);
  assert.match(createSource, /windowRef\.on\("closed"/);
  assert.doesNotMatch(createSource, /windowRef\.on\("closed"[\s\S]{0,1200}?prepareProjectorWindow/);

  const failureStart = mainSource.indexOf("function handleProjectorRuntimeFailure");
  const failureEnd = mainSource.indexOf("function registerAppLifecycleIpc", failureStart);
  const failureSource = mainSource.slice(failureStart, failureEnd);
  assert.match(failureSource, /resetProjectionOutputState/);
  assert.match(failureSource, /windowRef\.hide\(\)/);
  assert.doesNotMatch(failureSource, /projectorWindow\.(?:close|destroy)\(\)/);
  assert.doesNotMatch(failureSource, /mainWindow\.(?:close|destroy)\(\)/);
});
