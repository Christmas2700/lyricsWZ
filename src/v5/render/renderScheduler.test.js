import test from "node:test";
import assert from "node:assert/strict";
import { createGlobalRenderScheduler } from "./renderScheduler.js";
import {
  createGlobalRenderScheduler as createSchedulerFromIndex,
  ensureGlobalRenderScheduler,
  getGlobalRenderScheduler,
  setGlobalRenderScheduler
} from "../index.js";

function createSnapshot({ renderId, source, version = 1 }) {
  return Object.freeze({
    version,
    renderId,
    timestamp: version,
    source,
    stage: Object.freeze({ width: 1920, height: 1080 }),
    scene: Object.freeze({
      kind: "blank",
      request: Object.freeze({ kind: "blank" }),
      safeArea: Object.freeze({}),
      nodes: Object.freeze([])
    })
  });
}

test("scheduler prioritizes program over projection over preview and deduplicates same snapshot", async () => {
  const rendered = [];
  const scheduler = createGlobalRenderScheduler({
    render(snapshot) {
      rendered.push(snapshot.renderId);
      return {
        renderId: snapshot.renderId,
        source: snapshot.source
      };
    }
  });

  const preview = createSnapshot({
    renderId: "preview-1",
    source: "preview",
    version: 1
  });
  const projection = createSnapshot({
    renderId: "projection-1",
    source: "projection",
    version: 2
  });
  const program = createSnapshot({
    renderId: "program-1",
    source: "program",
    version: 3
  });

  const previewPromise = scheduler.enqueue(preview);
  const projectionPromise = scheduler.enqueue(projection);
  const programPromise = scheduler.enqueue(program);
  const duplicateProgram = scheduler.enqueue(program);
  const results = await Promise.all([
    previewPromise,
    projectionPromise,
    programPromise,
    duplicateProgram
  ]);

  assert.deepEqual(rendered, ["program-1", "projection-1", "preview-1"]);
  assert.equal(results[2], results[3]);
  assert.equal(scheduler.getStatus().completedCount, 3);

  const renderedAgain = await scheduler.enqueue(program);

  assert.equal(renderedAgain, results[2]);
  assert.deepEqual(rendered, ["program-1", "projection-1", "preview-1"]);
});

test("flush drains all queued work by priority and resolves after the queue settles", async () => {
  const rendered = [];
  const scheduler = createGlobalRenderScheduler({
    render(snapshot) {
      rendered.push(snapshot.renderId);

      return {
        renderId: snapshot.renderId,
        source: snapshot.source
      };
    }
  });

  scheduler.enqueue(
    createSnapshot({
      renderId: "preview-1",
      source: "preview",
      version: 1
    })
  );
  scheduler.enqueue(
    createSnapshot({
      renderId: "projection-1",
      source: "projection",
      version: 2
    })
  );
  scheduler.enqueue(
    createSnapshot({
      renderId: "program-1",
      source: "program",
      version: 3
    })
  );

  await scheduler.flush();

  assert.deepEqual(rendered, ["program-1", "projection-1", "preview-1"]);
  assert.deepEqual(scheduler.getStatus(), {
    queuedCount: 0,
    pendingCount: 0,
    completedCount: 3,
    inFlight: false
  });
});

test("flush waits for in-flight work before draining the rest of the queue", async () => {
  const started = [];
  const releaseQueue = [];
  const scheduler = createGlobalRenderScheduler({
    render(snapshot) {
      started.push(snapshot.renderId);

      return new Promise((resolve) => {
        releaseQueue.push(() =>
          resolve({
            renderId: snapshot.renderId,
            source: snapshot.source
          })
        );
      });
    }
  });

  const previewPromise = scheduler.enqueue(
    createSnapshot({
      renderId: "preview-1",
      source: "preview",
      version: 1
    })
  );

  await waitForMicrotask();

  assert.deepEqual(started, ["preview-1"]);
  assert.equal(scheduler.getStatus().inFlight, true);

  const projectionPromise = scheduler.enqueue(
    createSnapshot({
      renderId: "projection-1",
      source: "projection",
      version: 2
    })
  );
  const programPromise = scheduler.enqueue(
    createSnapshot({
      renderId: "program-1",
      source: "program",
      version: 3
    })
  );

  let flushSettled = false;
  const flushPromise = scheduler.flush().then(() => {
    flushSettled = true;
  });

  await waitForMicrotask();
  assert.equal(flushSettled, false);
  assert.deepEqual(started, ["preview-1"]);
  releaseQueue.shift()();
  await previewPromise;

  await waitForMicrotask();
  assert.deepEqual(started, ["preview-1", "program-1"]);

  releaseQueue.shift()();
  await programPromise;

  await waitForMicrotask();
  assert.deepEqual(started, ["preview-1", "program-1", "projection-1"]);

  releaseQueue.shift()();
  await projectionPromise;
  await flushPromise;

  assert.equal(flushSettled, true);
  assert.equal(scheduler.getStatus().inFlight, false);
});

test("flush surfaces render failures and scheduler continues after failures", async () => {
  const attempts = new Map();
  const scheduler = createGlobalRenderScheduler({
    render(snapshot) {
      const nextAttempt = (attempts.get(snapshot.renderId) ?? 0) + 1;
      attempts.set(snapshot.renderId, nextAttempt);

      if (snapshot.renderId === "fail-1" && nextAttempt === 1) {
        throw new Error("render failed");
      }

      return {
        renderId: snapshot.renderId,
        attempt: nextAttempt
      };
    }
  });

  const failedSnapshot = createSnapshot({
    renderId: "fail-1",
    source: "program",
    version: 1
  });
  const failedRender = scheduler.enqueue(failedSnapshot).catch((error) => error);

  await assert.rejects(() => scheduler.flush(), /render failed/);
  assert.match((await failedRender).message, /render failed/);
  assert.equal(scheduler.getStatus().inFlight, false);

  const successSnapshot = createSnapshot({
    renderId: "success-1",
    source: "program",
    version: 2
  });
  const successRender = scheduler.enqueue(successSnapshot);

  await scheduler.flush();
  assert.deepEqual(await successRender, {
    renderId: "success-1",
    attempt: 1
  });

  const retryRender = scheduler.enqueue(failedSnapshot);

  await scheduler.flush();
  assert.deepEqual(await retryRender, {
    renderId: "fail-1",
    attempt: 2
  });
});

test("completed result cache is bounded and keyed by snapshot metadata", async () => {
  const rendered = [];
  const scheduler = createGlobalRenderScheduler({
    maxCompletedResults: 2,
    render(snapshot) {
      const result = {
        renderId: snapshot.renderId,
        version: snapshot.version,
        timestamp: snapshot.timestamp,
        source: snapshot.source,
        renderIndex: rendered.length + 1
      };
      rendered.push(result);

      return result;
    }
  });

  const first = createSnapshot({
    renderId: "reuse-1",
    source: "program",
    version: 1,
  });
  const incompatibleReuse = createSnapshot({
    renderId: "reuse-1",
    source: "program",
    version: 2,
  });

  const firstResult = await scheduler.enqueue(first);
  const cachedFirstResult = await scheduler.enqueue(first);
  const incompatibleResult = await scheduler.enqueue(incompatibleReuse);

  await scheduler.enqueue(
    createSnapshot({
      renderId: "other-1",
      source: "projection",
      version: 3
    })
  );
  await scheduler.flush();

  const rerenderedFirstResult = await scheduler.enqueue(first);

  assert.equal(cachedFirstResult, firstResult);
  assert.notEqual(incompatibleResult, firstResult);
  assert.notEqual(rerenderedFirstResult, firstResult);
  assert.equal(scheduler.getStatus().completedCount, 2);
  assert.deepEqual(
    rendered.map((result) => `${result.renderId}:${result.version}`),
    ["reuse-1:1", "reuse-1:2", "other-1:3", "reuse-1:1"]
  );
});

test("latest completed result is tracked by source for projection recovery", async () => {
  const rendered = [];
  const scheduler = createGlobalRenderScheduler({
    maxCompletedResults: 0,
    render(snapshot) {
      const result = {
        renderId: snapshot.renderId,
        source: snapshot.source,
        renderIndex: rendered.length + 1
      };
      rendered.push(result);

      return result;
    }
  });
  const program = createSnapshot({
    renderId: "program-live",
    source: "program",
    version: 1
  });
  const preview = createSnapshot({
    renderId: "preview-sandbox",
    source: "preview",
    version: 2
  });

  assert.equal(scheduler.getLatestCompleted("program"), null);

  const programResult = await scheduler.enqueue(program);
  const previewResult = await scheduler.enqueue(preview);
  const latestProgram = scheduler.getLatestCompleted("program");
  const latestPreview = scheduler.getLatestCompleted("preview");
  const latestProgramResult = scheduler.getLatestResult("program");

  assert.deepEqual(scheduler.getStatus(), {
    queuedCount: 0,
    pendingCount: 0,
    completedCount: 0,
    inFlight: false
  });
  assert.equal(latestProgram.snapshot, program);
  assert.equal(latestProgram.renderResult, programResult);
  assert.equal(latestPreview.snapshot, preview);
  assert.equal(latestPreview.renderResult, previewResult);
  assert.equal(latestProgramResult, programResult);
  assert.deepEqual(
    rendered.map((result) => result.renderId),
    ["program-live", "preview-sandbox"]
  );
});

test("v5 index exposes memoized global render scheduler helpers", () => {
  setGlobalRenderScheduler(null);

  const createdScheduler = createSchedulerFromIndex();

  assert.equal(typeof createdScheduler.enqueue, "function");
  assert.equal(typeof createdScheduler.flush, "function");
  assert.equal(getGlobalRenderScheduler(), null);

  const ensuredScheduler = ensureGlobalRenderScheduler();
  const secondEnsure = ensureGlobalRenderScheduler({
    render() {
      throw new Error("must not replace memoized scheduler");
    }
  });

  assert.equal(getGlobalRenderScheduler(), ensuredScheduler);
  assert.equal(secondEnsure, ensuredScheduler);

  setGlobalRenderScheduler(null);
});

function waitForMicrotask() {
  return Promise.resolve();
}
