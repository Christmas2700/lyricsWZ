const PROJECTION_STATUS = Object.freeze({
  NORMAL: "normal",
  WARNING: "warning",
  ERROR: "error"
});

const PROJECTION_STATE_DETAILS = Object.freeze({
  READY: {
    status: PROJECTION_STATUS.NORMAL,
    label: "投影已连接",
    reason: "投影窗口已就绪，可以发送内容",
    canSend: true
  },
  NO_SECONDARY_DISPLAY: {
    status: PROJECTION_STATUS.WARNING,
    label: "未连接投影屏幕",
    reason: "未检测到第二显示器，请连接投影设备后重试。",
    canSend: false
  },
  WINDOW_NOT_READY: {
    status: PROJECTION_STATUS.WARNING,
    label: "投影窗口未打开",
    reason: "投影窗口尚未打开，请先打开投影窗口",
    canSend: false
  },
  DISPLAY_DETECTION_FAILED: {
    status: PROJECTION_STATUS.ERROR,
    label: "显示器检测失败",
    reason: "显示器检测失败，请检查系统权限。",
    canSend: false
  },
  WINDOW_CREATE_FAILED: {
    status: PROJECTION_STATUS.ERROR,
    label: "投影窗口错误",
    reason: "投影窗口创建失败，请重新启动软件",
    canSend: false
  },
  COMMUNICATION_FAILED: {
    status: PROJECTION_STATUS.ERROR,
    label: "投影通信异常",
    reason: "控制台与投影窗口连接异常",
    canSend: false
  },
  RENDER_FAILED: {
    status: PROJECTION_STATUS.ERROR,
    label: "投影窗口错误",
    reason: "投影窗口渲染异常，请重新启动软件",
    canSend: false
  }
});

function buildProjectionDisplayStatus(displays = [], primaryDisplay = null, runtimeState = null) {
  const normalizedDisplays = Array.isArray(displays) ? displays : [];
  const externalDisplay = normalizedDisplays.find((display) => display?.id !== primaryDisplay?.id);
  const displayInfo = externalDisplay
    ? {
        id: externalDisplay.id,
        name: String(externalDisplay.label || "外接显示器"),
        width: Number(externalDisplay.size?.width || externalDisplay.bounds?.width || 0),
        height: Number(externalDisplay.size?.height || externalDisplay.bounds?.height || 0),
        x: Number(externalDisplay.bounds?.x || 0),
        y: Number(externalDisplay.bounds?.y || 0)
      }
    : null;
  const runtimeCode = PROJECTION_STATE_DETAILS[runtimeState?.code]
    ? runtimeState.code
    : null;

  if (runtimeCode === "DISPLAY_DETECTION_FAILED") {
    return {
      ...PROJECTION_STATE_DETAILS.DISPLAY_DETECTION_FAILED,
      detecting: false,
      detectError: PROJECTION_STATE_DETAILS.DISPLAY_DETECTION_FAILED.reason,
      connected: false,
      code: runtimeCode,
      displayCount: normalizedDisplays.length,
      displayInfo: null
    };
  }

  if (!externalDisplay || normalizedDisplays.length <= 1) {
    return {
      ...PROJECTION_STATE_DETAILS.NO_SECONDARY_DISPLAY,
      detecting: false,
      detectError: null,
      connected: false,
      code: "NO_SECONDARY_DISPLAY",
      displayCount: normalizedDisplays.length,
      displayInfo: null
    };
  }

  const resolvedRuntimeCode = runtimeCode || "READY";
  const stateDetails = PROJECTION_STATE_DETAILS[resolvedRuntimeCode];

  return {
    ...stateDetails,
    detecting: false,
    detectError: null,
    connected: true,
    code: resolvedRuntimeCode,
    reason: runtimeState?.reason || stateDetails.reason,
    displayCount: normalizedDisplays.length,
    displayInfo
  };
}

module.exports = {
  PROJECTION_STATUS,
  PROJECTION_STATE_DETAILS,
  buildProjectionDisplayStatus
};
