import test from "node:test";
import assert from "node:assert/strict";

import { runProjectManagerTransition } from "./projectManagerTransition.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("waits for the dirty save before clearing context and navigating", async () => {
  const save = deferred();
  const events = [];
  const transitionRef = { current: null };

  const transition = runProjectManagerTransition({
    transitionRef,
    prepare: () => events.push("prepare"),
    saveIfDirty: async () => {
      events.push("save:start");
      await save.promise;
      events.push("save:end");
    },
    clearEditorContext: () => events.push("clear"),
    navigate: () => events.push("navigate")
  });

  await Promise.resolve();
  assert.deepEqual(events, ["prepare", "save:start"]);
  save.resolve();

  assert.deepEqual(await transition, { entered: true });
  assert.deepEqual(events, ["prepare", "save:start", "save:end", "clear", "navigate"]);
  assert.equal(transitionRef.current, null);
});

test("saves before closing projection and closes before leaving the project", async () => {
  const events = [];
  const result = await runProjectManagerTransition({
    transitionRef: { current: null },
    prepare: () => events.push("prepare"),
    saveIfDirty: async () => events.push("save"),
    closeProjection: async () => {
      events.push("close");
      return true;
    },
    clearEditorContext: () => events.push("clear"),
    navigate: () => events.push("navigate")
  });

  assert.deepEqual(result, { entered: true });
  assert.deepEqual(events, ["prepare", "save", "close", "clear", "navigate"]);
});

test("projection close cancellation keeps project context and route intact", async () => {
  let clearCount = 0;
  let navigateCount = 0;
  let cancelCount = 0;
  const result = await runProjectManagerTransition({
    transitionRef: { current: null },
    prepare: () => {},
    saveIfDirty: async () => {},
    closeProjection: async () => false,
    clearEditorContext: () => { clearCount += 1; },
    navigate: () => { navigateCount += 1; },
    onCancel: () => { cancelCount += 1; }
  });

  assert.deepEqual(result, { entered: false, canceled: true });
  assert.equal(clearCount, 0);
  assert.equal(navigateCount, 0);
  assert.equal(cancelCount, 1);
});

test("duplicate entry requests share one transition", async () => {
  const save = deferred();
  const transitionRef = { current: null };
  let prepareCount = 0;
  let saveCount = 0;
  let clearCount = 0;
  let navigateCount = 0;
  const options = {
    transitionRef,
    prepare: () => { prepareCount += 1; },
    saveIfDirty: async () => {
      saveCount += 1;
      await save.promise;
    },
    clearEditorContext: () => { clearCount += 1; },
    navigate: () => { navigateCount += 1; }
  };

  const first = runProjectManagerTransition(options);
  const second = runProjectManagerTransition(options);
  save.resolve();
  const results = await Promise.all([first, second]);

  assert.deepEqual(results, [{ entered: true }, { entered: true }]);
  assert.deepEqual(
    { prepareCount, saveCount, clearCount, navigateCount },
    { prepareCount: 1, saveCount: 1, clearCount: 1, navigateCount: 1 }
  );
});

test("save failure keeps the editor context and route intact", async () => {
  const transitionRef = { current: null };
  const error = new Error("disk full");
  let clearCount = 0;
  let navigateCount = 0;
  let reportedError = null;

  const result = await runProjectManagerTransition({
    transitionRef,
    prepare: () => {},
    saveIfDirty: async () => { throw error; },
    clearEditorContext: () => { clearCount += 1; },
    navigate: () => { navigateCount += 1; },
    onError: (caught) => { reportedError = caught; }
  });

  assert.equal(result.entered, false);
  assert.equal(result.error, error);
  assert.equal(reportedError, error);
  assert.equal(clearCount, 0);
  assert.equal(navigateCount, 0);
  assert.equal(transitionRef.current, null);
});
