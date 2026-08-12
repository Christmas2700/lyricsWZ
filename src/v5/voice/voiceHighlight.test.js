import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_VOICE_HIGHLIGHT_TIMEOUT,
  createVoiceHighlightController,
  isValidVoiceHighlightMatch,
} from "./voiceHighlight.js";

function createFakeClock() {
  let nextTimerId = 1;
  const timers = new Map();
  const cancelled = [];

  return {
    timers,
    cancelled,
    schedule(callback, timeoutMs) {
      const timerId = nextTimerId;
      nextTimerId += 1;
      timers.set(timerId, { callback, timeoutMs });
      return timerId;
    },
    cancel(timerId) {
      cancelled.push(timerId);
      timers.delete(timerId);
    },
    fire(timerId) {
      const timer = timers.get(timerId);
      timers.delete(timerId);
      timer?.callback();
    },
  };
}

test("validates lyric index and the 0.60 confidence boundary", () => {
  assert.equal(isValidVoiceHighlightMatch({ matchedIndex: 0, confidence: 0.6 }), true);
  assert.equal(isValidVoiceHighlightMatch({ matchedIndex: "8", confidence: 0.75 }), true);
  assert.equal(isValidVoiceHighlightMatch({ matchedIndex: -1, confidence: 0.9 }), false);
  assert.equal(isValidVoiceHighlightMatch({ matchedIndex: 1.5, confidence: 0.9 }), false);
  assert.equal(isValidVoiceHighlightMatch({ matchedIndex: 8, confidence: 0.599 }), false);
});

test("a valid match highlights immediately and clears after the default 3000ms", () => {
  const clock = createFakeClock();
  const changes = [];
  const controller = createVoiceHighlightController({
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange: (value) => changes.push(value),
  });

  assert.equal(DEFAULT_VOICE_HIGHLIGHT_TIMEOUT, 3000);
  assert.equal(controller.show({ matchedIndex: 8, confidence: 0.6 }), true);
  assert.deepEqual(changes, [8]);
  assert.equal(clock.timers.size, 1);
  assert.equal(clock.timers.get(1).timeoutMs, 3000);

  clock.fire(1);
  assert.deepEqual(changes, [8, null]);
  assert.equal(clock.timers.size, 0);
});

test("a new valid match replaces the index and cancels the previous timer", () => {
  const clock = createFakeClock();
  const changes = [];
  const controller = createVoiceHighlightController({
    timeoutMs: 1200,
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange: (value) => changes.push(value),
  });

  controller.show({ matchedIndex: 3, confidence: 0.8 });
  controller.show({ matchedIndex: 4, confidence: 0.9 });

  assert.deepEqual(changes, [3, 4]);
  assert.deepEqual(clock.cancelled, [1]);
  assert.equal(clock.timers.has(1), false);
  assert.equal(clock.timers.get(2).timeoutMs, 1200);

  clock.fire(2);
  assert.deepEqual(changes, [3, 4, null]);
});

test("an invalid low-confidence match does not refresh or cancel the active timer", () => {
  const clock = createFakeClock();
  const changes = [];
  const controller = createVoiceHighlightController({
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange: (value) => changes.push(value),
  });

  controller.show({ matchedIndex: 5, confidence: 0.8 });
  assert.equal(controller.show({ matchedIndex: 6, confidence: 0.59 }), false);

  assert.deepEqual(changes, [5]);
  assert.deepEqual(clock.cancelled, []);
  assert.equal(clock.timers.size, 1);
  assert.equal(clock.timers.has(1), true);
});

test("clear removes the active timer and clears only highlight state", () => {
  const clock = createFakeClock();
  const changes = [];
  const controller = createVoiceHighlightController({
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange: (value) => changes.push(value),
  });

  controller.show({ matchedIndex: 2, confidence: 0.8 });
  controller.clear();

  assert.deepEqual(clock.cancelled, [1]);
  assert.deepEqual(changes, [2, null]);
  assert.equal(clock.timers.size, 0);
});

test("dispose cancels its timer without changing the rendered highlight", () => {
  const clock = createFakeClock();
  const changes = [];
  const controller = createVoiceHighlightController({
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange: (value) => changes.push(value),
  });

  controller.show({ matchedIndex: 2, confidence: 0.8 });
  controller.dispose();

  assert.deepEqual(clock.cancelled, [1]);
  assert.deepEqual(changes, [2]);
});
