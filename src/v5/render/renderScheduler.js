import { createRenderEngine } from "./renderEngine.js";

export const RENDER_PRIORITIES = {
  program: 0,
  projection: 1,
  preview: 2
};

export function createGlobalRenderScheduler(options = {}) {
  const render = normalizeRenderFunction(options);
  const maxCompletedResults = normalizeMaxCompletedResults(options.maxCompletedResults);
  const queue = [];
  const pendingBySnapshotKey = new Map();
  const completedBySnapshotKey = new Map();
  const latestCompletedBySource = new Map();
  const flushWaiters = new Set();
  let inFlight = null;
  let sequence = 0;
  let scheduled = false;

  function enqueue(snapshot) {
    assertSchedulableSnapshot(snapshot);

    const snapshotKey = createSnapshotKey(snapshot);
    const completedResult = completedBySnapshotKey.get(snapshotKey);

    if (completedBySnapshotKey.has(snapshotKey)) {
      return Promise.resolve(completedResult);
    }

    const pendingEntry = pendingBySnapshotKey.get(snapshotKey);

    if (pendingEntry) {
      return pendingEntry.promise;
    }

    const entry = createQueueEntry(snapshot, snapshotKey, sequence);
    sequence += 1;
    queue.push(entry);
    pendingBySnapshotKey.set(snapshotKey, entry);
    scheduleDrain();

    return entry.promise;
  }

  function flush() {
    if (isIdle()) {
      return Promise.resolve();
    }

    const flushPromise = new Promise((resolve, reject) => {
      flushWaiters.add({
        resolve,
        reject,
        firstError: null
      });
    });

    drainNext();

    return flushPromise;
  }

  function drainNext() {
    if (inFlight || queue.length === 0) {
      settleFlushWaitersIfIdle();

      return;
    }

    sortQueue(queue);

    const entry = queue.shift();
    inFlight = entry;

    let renderResult;

    try {
      renderResult = render(entry.snapshot);
    } catch (error) {
      finishEntryFailure(entry, error);
      entry.reject(error);

      return;
    }

    Promise.resolve(renderResult)
      .then((result) => {
        finishEntrySuccess(entry, result);
        entry.resolve(result);
      })
      .catch((error) => {
        finishEntryFailure(entry, error);
        entry.reject(error);
      });
  }

  function finishEntrySuccess(entry, result) {
    setCompletedResult(entry, result);
    pendingBySnapshotKey.delete(entry.snapshotKey);
    inFlight = null;

    if (queue.length > 0) {
      drainNext();
    } else {
      settleFlushWaitersIfIdle();
    }
  }

  function finishEntryFailure(entry, error) {
    pendingBySnapshotKey.delete(entry.snapshotKey);
    inFlight = null;
    markFlushWaitersFailed(error);

    if (queue.length > 0) {
      drainNext();
    } else {
      settleFlushWaitersIfIdle();
    }
  }

  function scheduleDrain() {
    if (scheduled) {
      return;
    }

    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      drainNext();
    });
  }

  function setCompletedResult(entry, result) {
    latestCompletedBySource.set(entry.snapshot.source, {
      snapshot: entry.snapshot,
      renderResult: result
    });

    if (maxCompletedResults <= 0) {
      return;
    }

    if (completedBySnapshotKey.has(entry.snapshotKey)) {
      completedBySnapshotKey.delete(entry.snapshotKey);
    }

    completedBySnapshotKey.set(entry.snapshotKey, result);

    while (completedBySnapshotKey.size > maxCompletedResults) {
      const oldestKey = completedBySnapshotKey.keys().next().value;
      completedBySnapshotKey.delete(oldestKey);
    }
  }

  function markFlushWaitersFailed(error) {
    for (const waiter of flushWaiters) {
      if (!waiter.firstError) {
        waiter.firstError = error;
      }
    }
  }

  function settleFlushWaitersIfIdle() {
    if (!isIdle()) {
      return;
    }

    const waiters = [...flushWaiters];
    flushWaiters.clear();

    for (const waiter of waiters) {
      if (waiter.firstError) {
        waiter.reject(waiter.firstError);
      } else {
        waiter.resolve();
      }
    }
  }

  function isIdle() {
    return queue.length === 0 && inFlight === null;
  }

  return {
    enqueue,
    flush,
    getStatus() {
      return {
        queuedCount: queue.length,
        pendingCount: pendingBySnapshotKey.size,
        completedCount: completedBySnapshotKey.size,
        inFlight: inFlight !== null
      };
    },
    getLatestCompleted(source = "program") {
      const latestCompleted = latestCompletedBySource.get(source);

      return latestCompleted
        ? { ...latestCompleted }
        : null;
    },
    getLatestResult(source = "program") {
      return latestCompletedBySource.get(source)?.renderResult ?? null;
    }
  };
}

export function createRenderSnapshotCacheKey(snapshot) {
  return JSON.stringify({
    generation: snapshot.generation,
    renderId: snapshot.renderId,
    version: snapshot.version,
    timestamp: snapshot.timestamp,
    source: snapshot.source
  });
}

function createQueueEntry(snapshot, snapshotKey, sequence) {
  let resolve;
  let reject;
  const promise = new Promise((entryResolve, entryReject) => {
    resolve = entryResolve;
    reject = entryReject;
  });

  return {
    snapshot,
    snapshotKey,
    sequence,
    promise,
    resolve,
    reject
  };
}

function sortQueue(queue) {
  queue.sort((first, second) => {
    const priorityDifference =
      getPriority(first.snapshot.source) - getPriority(second.snapshot.source);

    return priorityDifference === 0
      ? first.sequence - second.sequence
      : priorityDifference;
  });
}

function normalizeRenderFunction(options) {
  if (typeof options.render === "function") {
    return options.render;
  }

  if (options.renderEngine && typeof options.renderEngine.render === "function") {
    return (snapshot) => options.renderEngine.render(snapshot);
  }

  const renderEngine = createRenderEngine();

  return (snapshot) => renderEngine.render(snapshot);
}

function normalizeMaxCompletedResults(maxCompletedResults) {
  if (!Number.isInteger(maxCompletedResults)) {
    return 100;
  }

  return Math.max(0, maxCompletedResults);
}

function createSnapshotKey(snapshot) {
  return createRenderSnapshotCacheKey(snapshot);
}

function getPriority(source) {
  return RENDER_PRIORITIES[source] ?? RENDER_PRIORITIES.preview;
}

function assertSchedulableSnapshot(snapshot) {
  if (
    snapshot === null ||
    typeof snapshot !== "object" ||
    typeof snapshot.renderId !== "string" ||
    snapshot.renderId.length === 0
  ) {
    throw new TypeError("GlobalRenderScheduler requires a snapshot renderId.");
  }
}
