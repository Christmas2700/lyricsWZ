const test = require("node:test");
const assert = require("node:assert/strict");

const {
  NO_SECOND_DISPLAY_RESULT,
  PROJECTION_DISABLED_RESULT,
  PROJECTION_SUPERSEDED_RESULT,
  PROJECTION_WAITING_FOR_USER_RESULT,
  PROJECTOR_WINDOW_FAILED_RESULT,
  createProjectionSubmitter,
  selectSecondDisplay
} = require("../electron/projectionSubmit.cjs");

function createDeferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function createDisplay(id, bounds) {
  return {
    id,
    label: id === 1 ? "Built-in Retina Display" : "HDMI",
    bounds,
    size: { width: bounds.width, height: bounds.height }
  };
}

test("no second display returns NO_SECOND_DISPLAY without creating a window or sending content", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  let ensureCalls = 0;
  let sendCalls = 0;
  const submitProjection = createProjectionSubmitter({
    getAllDisplays: () => [primary],
    getPrimaryDisplay: () => primary,
    ensureProjectorWindow: async () => {
      ensureCalls += 1;
      return {};
    },
    sendPayload: async () => {
      sendCalls += 1;
    }
  });

  assert.deepEqual(await submitProjection({ mode: "lyric" }), NO_SECOND_DISPLAY_RESULT);
  assert.equal(ensureCalls, 0);
  assert.equal(sendCalls, 0);
});

test("selectSecondDisplay returns the original Electron display object", () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: -40, width: 1920, height: 1080 });

  assert.equal(selectSecondDisplay([primary, external], primary), external);
});

test("successful submit passes real external bounds and returns only after content delivery", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: -40, width: 1920, height: 1080 });
  const order = [];
  let receivedDisplay = null;
  const projectorWindow = { id: "projector-window" };
  const submitProjection = createProjectionSubmitter({
    getAllDisplays: () => [primary, external],
    getPrimaryDisplay: () => primary,
    ensureProjectorWindow: async (display) => {
      order.push("window-ready");
      receivedDisplay = display;
      return projectorWindow;
    },
    sendPayload: async (windowRef, payload) => {
      assert.equal(windowRef, projectorWindow);
      assert.deepEqual(payload, { mode: "slide", index: 3 });
      order.push("content-delivered");
    }
  });

  const result = await submitProjection({ mode: "slide", index: 3 });

  assert.equal(receivedDisplay, external);
  assert.deepEqual(receivedDisplay.bounds, { x: 1512, y: -40, width: 1920, height: 1080 });
  assert.deepEqual(order, ["window-ready", "content-delivered"]);
  assert.deepEqual(result, { success: true });
});

test("window creation or content delivery failure returns PROJECTOR_WINDOW_FAILED", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: 0, width: 1920, height: 1080 });

  for (const dependencies of [
    {
      ensureProjectorWindow: async () => {
        throw new Error("create failed");
      },
      sendPayload: async () => {}
    },
    {
      ensureProjectorWindow: async () => ({ id: "projector-window" }),
      sendPayload: async () => {
        throw new Error("send failed");
      }
    }
  ]) {
    const submitProjection = createProjectionSubmitter({
      getAllDisplays: () => [primary, external],
      getPrimaryDisplay: () => primary,
      ...dependencies
    });

    assert.deepEqual(await submitProjection({ mode: "countdown" }), PROJECTOR_WINDOW_FAILED_RESULT);
  }
});

test("a newer manual projection supersedes an automatic request waiting for the window", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: 0, width: 1920, height: 1080 });
  const firstWindow = createDeferred();
  const sentIntentIds = [];
  let ensureCalls = 0;
  const submitProjection = createProjectionSubmitter({
    getAllDisplays: () => [primary, external],
    getPrimaryDisplay: () => primary,
    ensureProjectorWindow: async () => {
      ensureCalls += 1;
      if (ensureCalls === 1) return firstWindow.promise;
      return { id: "manual-projector-window" };
    },
    sendPayload: async (_windowRef, payload) => {
      sentIntentIds.push(payload.projectionIntentId);
    }
  });

  const automaticResult = submitProjection({
    mode: "lyric",
    controlSource: "voice",
    projectionIntentId: 1
  });
  await Promise.resolve();

  const manualResult = await submitProjection({
    mode: "lyric",
    controlSource: "manual",
    projectionIntentId: 2
  });
  firstWindow.resolve({ id: "automatic-projector-window" });

  assert.deepEqual(manualResult, { success: true });
  assert.deepEqual(await automaticResult, PROJECTION_SUPERSEDED_RESULT);
  assert.deepEqual(sentIntentIds, [2]);
});

test("disabled projection rejects content before display detection or window creation", async () => {
  let displayReads = 0;
  let ensureCalls = 0;
  const submitProjection = createProjectionSubmitter({
    getProjectionControlState: () => ({
      projectionEnabled: false,
      projectionContentActive: false,
      generation: 4
    }),
    getAllDisplays: () => {
      displayReads += 1;
      return [];
    },
    getPrimaryDisplay: () => null,
    ensureProjectorWindow: async () => {
      ensureCalls += 1;
      return {};
    },
    sendPayload: async () => {}
  });

  assert.deepEqual(
    await submitProjection({ mode: "lyric", activateProjectionContent: true }),
    PROJECTION_DISABLED_RESULT
  );
  assert.equal(displayReads, 0);
  assert.equal(ensureCalls, 0);
});

test("standby projection ignores automatic traffic until a user explicitly activates content", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: 0, width: 1920, height: 1080 });
  const controlState = {
    projectionEnabled: true,
    projectionContentActive: false,
    generation: 7
  };
  const sentModes = [];
  const submitProjection = createProjectionSubmitter({
    getProjectionControlState: () => ({ ...controlState }),
    markProjectionContentActive: () => {
      controlState.projectionContentActive = true;
    },
    getAllDisplays: () => [primary, external],
    getPrimaryDisplay: () => primary,
    ensureProjectorWindow: async () => ({ id: "projector-window" }),
    sendPayload: async (_windowRef, payload) => sentModes.push(payload.mode)
  });

  assert.deepEqual(
    await submitProjection({ mode: "lyric", controlSource: "voice" }),
    PROJECTION_WAITING_FOR_USER_RESULT
  );
  assert.deepEqual(sentModes, []);

  assert.deepEqual(
    await submitProjection({
      mode: "slide",
      controlSource: "manual",
      activateProjectionContent: true
    }),
    { success: true }
  );
  assert.equal(controlState.projectionContentActive, true);
  assert.deepEqual(sentModes, ["slide"]);

  assert.deepEqual(
    await submitProjection({ mode: "lyric", controlSource: "voice" }),
    { success: true }
  );
  assert.deepEqual(sentModes, ["slide", "lyric"]);
});

test("a priority close invalidates a submission waiting for the projector window", async () => {
  const primary = createDisplay(1, { x: 0, y: 0, width: 1512, height: 982 });
  const external = createDisplay(2, { x: 1512, y: 0, width: 1920, height: 1080 });
  const windowReady = createDeferred();
  const controlState = {
    projectionEnabled: true,
    projectionContentActive: false,
    generation: 10
  };
  let sendCalls = 0;
  const submitProjection = createProjectionSubmitter({
    getProjectionControlState: () => ({ ...controlState }),
    markProjectionContentActive: () => {
      controlState.projectionContentActive = true;
    },
    getAllDisplays: () => [primary, external],
    getPrimaryDisplay: () => primary,
    ensureProjectorWindow: async () => windowReady.promise,
    sendPayload: async () => {
      sendCalls += 1;
    }
  });

  const resultPromise = submitProjection({
    mode: "slide",
    controlSource: "manual",
    activateProjectionContent: true
  });
  await Promise.resolve();
  controlState.projectionEnabled = false;
  controlState.generation += 1;
  windowReady.resolve({ id: "projector-window" });

  assert.deepEqual(await resultPromise, PROJECTION_DISABLED_RESULT);
  assert.equal(sendCalls, 0);
  assert.equal(controlState.projectionContentActive, false);
});
