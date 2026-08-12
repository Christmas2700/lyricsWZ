import test from "node:test";
import assert from "node:assert/strict";

import { createDirtySaveCoordinator } from "./dirtySaveCoordinator.js";

function createFakeTimers() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimer(callback, delay) {
      const id = nextId++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    get pending() {
      return [...timers.entries()];
    },
    async runLatest() {
      const entry = [...timers.entries()].at(-1);
      assert.ok(entry, "expected a pending timer");
      timers.delete(entry[0]);
      return entry[1].callback();
    }
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("dirty edits use a 1000 ms trailing debounce and save only the latest snapshot", async () => {
  const timers = createFakeTimers();
  const saves = [];
  const statuses = [];
  let snapshot = { text: "first" };
  const coordinator = createDirtySaveCoordinator({
    debounceMs: 1000,
    getSnapshot: () => snapshot,
    save: async (data) => saves.push(data),
    onStatusChange: (status) => statuses.push(status),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  assert.deepEqual(timers.pending.map(([, timer]) => timer.delay), [1000]);
  snapshot = { text: "latest" };
  coordinator.markDirty();
  assert.equal(timers.pending.length, 1);
  assert.equal(saves.length, 0);

  await timers.runLatest();

  assert.deepEqual(saves, [{ text: "latest" }]);
  assert.deepEqual(statuses, ["pending", "pending", "saving", "saved"]);
  assert.equal(coordinator.getState().isDirty, false);
});

test("clean flush performs no write", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  await coordinator.flush();

  assert.equal(saveCount, 0);
  assert.equal(timers.pending.length, 0);
});

test("an edit during an in-flight save remains dirty and schedules exactly one follow-up save", async () => {
  const timers = createFakeTimers();
  const firstSave = deferred();
  const savedSnapshots = [];
  let snapshot = { version: 1 };
  const coordinator = createDirtySaveCoordinator({
    debounceMs: 1000,
    getSnapshot: () => snapshot,
    save: async (data) => {
      savedSnapshots.push(data);
      if (savedSnapshots.length === 1) await firstSave.promise;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  const firstRun = timers.runLatest();
  await Promise.resolve();
  assert.equal(coordinator.getState().isSaving, true);

  snapshot = { version: 2 };
  coordinator.markDirty();
  assert.equal(timers.pending.length, 1);
  firstSave.resolve();
  await firstRun;

  assert.equal(coordinator.getState().isDirty, true);
  assert.equal(timers.pending.length, 1);
  await timers.runLatest();

  assert.deepEqual(savedSnapshots, [{ version: 1 }, { version: 2 }]);
  assert.equal(coordinator.getState().isDirty, false);
  assert.equal(coordinator.getState().isSaving, false);
});

test("save failure keeps dirty state and flush can retry", async () => {
  const timers = createFakeTimers();
  const statuses = [];
  let shouldFail = true;
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({ value: 1 }),
    save: async () => {
      saveCount += 1;
      if (shouldFail) throw new Error("disk full");
    },
    onStatusChange: (status) => statuses.push(status),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  await assert.rejects(timers.runLatest(), /disk full/);
  assert.equal(coordinator.getState().isDirty, true);
  assert.equal(coordinator.getState().status, "failed");

  shouldFail = false;
  await coordinator.flush();

  assert.equal(saveCount, 2);
  assert.equal(coordinator.getState().isDirty, false);
  assert.deepEqual(statuses.slice(-3), ["failed", "saving", "saved"]);
});

test("reset clears pending work and establishes a clean baseline", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  coordinator.reset();
  await coordinator.flush();

  assert.equal(timers.pending.length, 0);
  assert.equal(saveCount, 0);
  assert.deepEqual(coordinator.getState(), {
    isDirty: false,
    isSaving: false,
    status: "saved",
    version: 2,
    deferredDirtyKeys: []
  });
});

test("saveIfDirty reports clean state without writing", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  assert.equal(await coordinator.saveIfDirty(), false);
  assert.equal(saveCount, 0);
});

test("saveIfDirty reuses an in-flight save and drains the latest dirty version", async () => {
  const timers = createFakeTimers();
  const firstSave = deferred();
  const savedSnapshots = [];
  let snapshot = { version: 1 };
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => snapshot,
    save: async (data) => {
      savedSnapshots.push(data);
      if (savedSnapshots.length === 1) await firstSave.promise;
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDirty();
  const automaticSave = timers.runLatest();
  await Promise.resolve();
  const leaveSave = coordinator.saveIfDirty();
  snapshot = { version: 2 };
  coordinator.markDirty();
  firstSave.resolve();

  await Promise.all([automaticSave, leaveSave]);

  assert.deepEqual(savedSnapshots, [{ version: 1 }, { version: 2 }]);
  assert.equal(coordinator.getState().isDirty, false);
  assert.equal(coordinator.getState().isSaving, false);
});

test("deferred text marks pending state without scheduling a write", () => {
  const timers = createFakeTimers();
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => {},
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");

  assert.equal(timers.pending.length, 0);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["preview-text"]);
  assert.equal(coordinator.getState().isDirty, true);
  assert.equal(coordinator.getState().status, "pending");
});

test("ordinary dirtiness still autosaves while text remains deferred", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");
  coordinator.markDirty();
  assert.equal(timers.pending.length, 1);
  await timers.runLatest();

  assert.equal(saveCount, 1);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["preview-text"]);
  assert.equal(coordinator.getState().isDirty, true);
  assert.equal(coordinator.getState().status, "pending");
  assert.equal(timers.pending.length, 0);
});

test("committing deferred text converts only that key into normal dirty work", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");
  coordinator.markDeferredDirty("other-text");
  coordinator.commitDeferredDirty("preview-text", { schedule: false });

  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["other-text"]);
  assert.equal(timers.pending.length, 0);
  await coordinator.flush();
  assert.equal(saveCount, 1);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["other-text"]);
});

test("cancel clears only its deferred key without writing", async () => {
  const timers = createFakeTimers();
  let saveCount = 0;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => { saveCount += 1; },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");
  coordinator.markDeferredDirty("other-text");
  coordinator.clearDeferredDirty("preview-text");
  await coordinator.flush();

  assert.equal(saveCount, 0);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, ["other-text"]);
});

test("reset and dispose clear deferred keys", () => {
  const timers = createFakeTimers();
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({}),
    save: async () => {},
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");
  coordinator.reset();
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, []);

  coordinator.markDeferredDirty("preview-text");
  coordinator.dispose();
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, []);
});

test("failed committed text remains normal dirty and retryable", async () => {
  const timers = createFakeTimers();
  let shouldFail = true;
  const coordinator = createDirtySaveCoordinator({
    getSnapshot: () => ({ text: "live" }),
    save: async () => {
      if (shouldFail) throw new Error("write failed");
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer
  });

  coordinator.markDeferredDirty("preview-text");
  coordinator.commitDeferredDirty("preview-text", { schedule: false });
  await assert.rejects(coordinator.flush(), /write failed/);
  assert.equal(coordinator.getState().isDirty, true);
  assert.deepEqual(coordinator.getState().deferredDirtyKeys, []);

  shouldFail = false;
  await coordinator.flush();
  assert.equal(coordinator.getState().isDirty, false);
});
