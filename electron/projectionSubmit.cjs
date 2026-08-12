const NO_SECOND_DISPLAY_RESULT = Object.freeze({
  success: false,
  code: "NO_SECOND_DISPLAY",
  message: "未检测到第二显示器，请连接投影设备后重试。"
});

const PROJECTOR_WINDOW_FAILED_RESULT = Object.freeze({
  success: false,
  code: "PROJECTOR_WINDOW_FAILED",
  message: "投影窗口创建失败，请重试。"
});

const PROJECTION_SUPERSEDED_RESULT = Object.freeze({
  success: false,
  code: "PROJECTION_SUPERSEDED",
  message: "投影请求已被较新的人工操作覆盖。"
});

const PROJECTION_DISABLED_RESULT = Object.freeze({
  success: false,
  code: "PROJECTION_DISABLED",
  message: "投影已关闭，请先打开投影。"
});

const PROJECTION_WAITING_FOR_USER_RESULT = Object.freeze({
  success: false,
  code: "PROJECTION_WAITING_FOR_USER",
  message: "投影已开启，正在等待用户发送内容。"
});

function selectSecondDisplay(displays = [], primaryDisplay = null) {
  if (!Array.isArray(displays) || !primaryDisplay) return null;
  return displays.find((display) => display?.id !== primaryDisplay.id) || null;
}

function createProjectionSubmitter({
  getAllDisplays,
  getPrimaryDisplay,
  ensureProjectorWindow,
  sendPayload,
  getProjectionControlState = () => ({
    projectionEnabled: true,
    projectionContentActive: true,
    generation: 0
  }),
  markProjectionContentActive = () => {}
}) {
  let latestProjectionIntentId = Number.NEGATIVE_INFINITY;

  return async function submitProjection(payload) {
    try {
      const initialControlState = getProjectionControlState();
      if (initialControlState?.projectionEnabled === false) {
        return { ...PROJECTION_DISABLED_RESULT };
      }

      const activatesContent = payload?.activateProjectionContent === true;
      if (initialControlState?.projectionContentActive === false && !activatesContent) {
        return { ...PROJECTION_WAITING_FOR_USER_RESULT };
      }
      const initialControlGeneration = Number(initialControlState?.generation) || 0;
      const projectionIntentId = Number(payload?.projectionIntentId);
      const hasProjectionIntent = Number.isFinite(projectionIntentId);
      if (hasProjectionIntent) {
        if (projectionIntentId < latestProjectionIntentId) {
          return { ...PROJECTION_SUPERSEDED_RESULT };
        }
        latestProjectionIntentId = projectionIntentId;
      }

      const displays = getAllDisplays();
      const primaryDisplay = getPrimaryDisplay();
      const targetDisplay = selectSecondDisplay(displays, primaryDisplay);

      if (!targetDisplay) return { ...NO_SECOND_DISPLAY_RESULT };

      const windowRef = await ensureProjectorWindow(targetDisplay);
      if (!windowRef) return { ...PROJECTOR_WINDOW_FAILED_RESULT };

      const readyControlState = getProjectionControlState();
      if (
        readyControlState?.projectionEnabled === false
        || (Number(readyControlState?.generation) || 0) !== initialControlGeneration
      ) {
        return { ...PROJECTION_DISABLED_RESULT };
      }

      if (hasProjectionIntent && projectionIntentId < latestProjectionIntentId) {
        return { ...PROJECTION_SUPERSEDED_RESULT };
      }

      await sendPayload(windowRef, payload);
      const deliveredControlState = getProjectionControlState();
      if (
        deliveredControlState?.projectionEnabled === false
        || (Number(deliveredControlState?.generation) || 0) !== initialControlGeneration
      ) {
        return { ...PROJECTION_DISABLED_RESULT };
      }
      if (activatesContent && deliveredControlState?.projectionContentActive !== true) {
        markProjectionContentActive();
      }
      return { success: true };
    } catch (error) {
      if (getProjectionControlState()?.projectionEnabled === false) {
        return { ...PROJECTION_DISABLED_RESULT };
      }
      return { ...PROJECTOR_WINDOW_FAILED_RESULT };
    }
  };
}

module.exports = {
  NO_SECOND_DISPLAY_RESULT,
  PROJECTION_DISABLED_RESULT,
  PROJECTION_SUPERSEDED_RESULT,
  PROJECTION_WAITING_FOR_USER_RESULT,
  PROJECTOR_WINDOW_FAILED_RESULT,
  createProjectionSubmitter,
  selectSecondDisplay
};
