import { cloneProjectionData } from "./projectionSnapshot.js";

function getSafePerformanceNow(performanceNow) {
  if (typeof performanceNow === "function") {
    return performanceNow();
  }

  if (typeof globalThis.performance?.now === "function") {
    return globalThis.performance.now();
  }

  return Date.now();
}

function getSafeDateNow(dateNow) {
  return typeof dateNow === "function" ? dateNow() : Date.now();
}

export function createProjectorPayload(programState, extras = {}) {
  const baseState = cloneProjectionData(programState) || {};
  const extraState = cloneProjectionData(extras) || {};

  return {
    ...baseState,
    ...extraState
  };
}

export function commitProjectorProgramState(nextProgramState, options = {}) {
  const {
    applyProgramState,
    sendProjectorState,
    extras = {},
    performanceNow,
    dateNow,
    logger
  } = options;
  const committedState = createProjectorPayload(nextProgramState);
  const commitId = committedState?.snapshot?.renderedAt || getSafeDateNow(dateNow);

  logger?.log?.("[projector latency commit]", {
    mode: committedState?.mode,
    sentAt: getSafePerformanceNow(performanceNow),
    id: commitId
  });

  applyProgramState?.(committedState);

  if (typeof sendProjectorState === "function") {
    const payload = createProjectorPayload(nextProgramState, extras);

    logger?.log?.("[projector latency send ipc]", {
      sentAt: getSafePerformanceNow(performanceNow),
      mode: payload?.mode
    });
    sendProjectorState(payload);
  }

  return committedState;
}

export async function submitProjectorProgramState(nextProgramState, options = {}) {
  const {
    applyProgramState,
    submitProjection,
    extras = {}
  } = options;
  const committedState = createProjectorPayload(nextProgramState);

  if (typeof submitProjection !== "function") {
    return {
      success: false,
      code: "PROJECTOR_WINDOW_FAILED",
      message: "投影窗口创建失败，请重试。"
    };
  }

  const result = await submitProjection(createProjectorPayload(nextProgramState, extras));
  if (result?.success === true) {
    applyProgramState?.(committedState);
  }
  return result;
}
