import test from "node:test";
import assert from "node:assert/strict";

import { executeVoiceProjection } from "./voiceProjectionController.js";

function createDeferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function createDependencies(overrides = {}) {
  return {
    isControlRevisionCurrent: () => true,
    projectMatchedLyric: async () => ({ success: true, pagePayload: { lyricIndex: 4 } }),
    syncPreview: () => {},
    ...overrides,
  };
}

test("skips requests that are not ADVANCE decisions", async () => {
  let projected = false;
  const result = await executeVoiceProjection(
    { decision: "HIGHLIGHT", controlRevision: 3 },
    createDependencies({
      projectMatchedLyric: async () => {
        projected = true;
        return { success: true };
      },
    }),
  );

  assert.deepEqual(result, { status: "SKIPPED" });
  assert.equal(projected, false);
});

test("does not project an ADVANCE request whose control revision is already stale", async () => {
  let projected = false;
  const result = await executeVoiceProjection(
    { decision: "ADVANCE", controlRevision: 3 },
    createDependencies({
      isControlRevisionCurrent: () => false,
      projectMatchedLyric: async () => {
        projected = true;
        return { success: true };
      },
    }),
  );

  assert.deepEqual(result, { status: "SUPERSEDED", reason: "Manual override" });
  assert.equal(projected, false);
});

test("awaits projection success before synchronizing Preview", async () => {
  const projection = createDeferred();
  const events = [];
  const request = { decision: "ADVANCE", controlRevision: 7, matchedIndex: 4 };
  const execution = executeVoiceProjection(
    request,
    createDependencies({
      projectMatchedLyric: async (receivedRequest) => {
        events.push(["project", receivedRequest]);
        return projection.promise;
      },
      syncPreview: (receivedRequest, pagePayload) => {
        events.push(["preview", receivedRequest, pagePayload]);
      },
    }),
  );

  await Promise.resolve();
  assert.deepEqual(events, [["project", request]]);

  const pagePayload = { lyricIndex: 4, text: "祢是我的力量盾牌" };
  projection.resolve({ success: true, pagePayload });

  assert.deepEqual(await execution, { status: "SUCCESS", pagePayload });
  assert.deepEqual(events, [
    ["project", request],
    ["preview", request, pagePayload],
  ]);
});

test("returns FAILED without synchronizing Preview when projection fails", async () => {
  let previewSyncCount = 0;
  const result = await executeVoiceProjection(
    { decision: "ADVANCE", controlRevision: 2 },
    createDependencies({
      projectMatchedLyric: async () => ({
        success: false,
        code: "PROJECTION_DISCONNECTED",
        message: "Second screen unavailable",
      }),
      syncPreview: () => {
        previewSyncCount += 1;
      },
    }),
  );

  assert.deepEqual(result, { status: "FAILED", reason: "Second screen unavailable" });
  assert.equal(previewSyncCount, 0);
});

test("maps a stale projector submission to SUPERSEDED without synchronizing Preview", async () => {
  let previewSyncCount = 0;
  const result = await executeVoiceProjection(
    { decision: "ADVANCE", controlRevision: 4 },
    createDependencies({
      projectMatchedLyric: async () => ({
        success: false,
        code: "PROJECTION_SUPERSEDED",
        message: "Projection request was superseded",
      }),
      syncPreview: () => {
        previewSyncCount += 1;
      },
    }),
  );

  assert.deepEqual(result, {
    status: "SUPERSEDED",
    reason: "Projection request was superseded",
  });
  assert.equal(previewSyncCount, 0);
});

test("does not synchronize Preview when manual control supersedes an in-flight projection", async () => {
  const projection = createDeferred();
  let currentRevision = 9;
  let previewSyncCount = 0;
  const execution = executeVoiceProjection(
    { decision: "ADVANCE", controlRevision: 9 },
    createDependencies({
      isControlRevisionCurrent: (revision) => revision === currentRevision,
      projectMatchedLyric: async () => projection.promise,
      syncPreview: () => {
        previewSyncCount += 1;
      },
    }),
  );

  await Promise.resolve();
  currentRevision = 10;
  projection.resolve({ success: true, pagePayload: { lyricIndex: 5 } });

  assert.deepEqual(await execution, { status: "SUPERSEDED", reason: "Manual override" });
  assert.equal(previewSyncCount, 0);
});
