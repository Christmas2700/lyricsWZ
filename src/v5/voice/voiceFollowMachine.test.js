import test from "node:test";
import assert from "node:assert/strict";

import {
  VOICE_FOLLOW_EVENTS,
  VOICE_FOLLOW_STATES,
  createVoiceFollowMachine,
  transitionVoiceFollowMachine,
} from "./voiceFollowMachine.js";

function transition(machine, type, at, reason = "") {
  return transitionVoiceFollowMachine(machine, { type, at, reason });
}

test("exports all required transaction states", () => {
  assert.deepEqual(VOICE_FOLLOW_STATES, {
    IDLE: "IDLE",
    LISTENING: "LISTENING",
    MATCHED: "MATCHED",
    CONFIRMING: "CONFIRMING",
    PROJECTING: "PROJECTING",
    SUCCESS: "SUCCESS",
    FAILED: "FAILED",
  });
});

test("traces the full confirmed projection path", () => {
  let machine = createVoiceFollowMachine();
  assert.equal(machine.state, VOICE_FOLLOW_STATES.IDLE);

  machine = transition(machine, VOICE_FOLLOW_EVENTS.LISTEN, 100, "Microphone active");
  machine = transition(machine, VOICE_FOLLOW_EVENTS.MATCH, 110, "Lyric matched");
  machine = transition(machine, VOICE_FOLLOW_EVENTS.CONFIRM, 120, "Medium confidence");
  machine = transition(machine, VOICE_FOLLOW_EVENTS.READY, 130, "Candidate confirmed");
  machine = transition(machine, VOICE_FOLLOW_EVENTS.PROJECT_SUCCESS, 140, "Projection committed");

  assert.equal(machine.state, VOICE_FOLLOW_STATES.SUCCESS);
  assert.deepEqual(machine.history.map((entry) => entry.to), [
    "LISTENING",
    "MATCHED",
    "CONFIRMING",
    "PROJECTING",
    "SUCCESS",
  ]);
  assert.deepEqual(machine.history.at(-1), {
    from: "PROJECTING",
    to: "SUCCESS",
    event: "PROJECT_SUCCESS",
    at: 140,
    reason: "Projection committed",
  });
});

test("high-confidence matches may move directly from MATCHED to PROJECTING", () => {
  let machine = createVoiceFollowMachine();
  machine = transition(machine, VOICE_FOLLOW_EVENTS.LISTEN, 100);
  machine = transition(machine, VOICE_FOLLOW_EVENTS.MATCH, 110);
  machine = transition(machine, VOICE_FOLLOW_EVENTS.READY, 120, "High confidence");

  assert.equal(machine.state, VOICE_FOLLOW_STATES.PROJECTING);
  assert.equal(machine.history.at(-1).from, VOICE_FOLLOW_STATES.MATCHED);
});

test("projection failure is traceable and recognition can continue", () => {
  let machine = createVoiceFollowMachine(VOICE_FOLLOW_STATES.PROJECTING);
  machine = transition(
    machine,
    VOICE_FOLLOW_EVENTS.PROJECT_FAILURE,
    200,
    "Second screen unavailable",
  );

  assert.equal(machine.state, VOICE_FOLLOW_STATES.FAILED);
  assert.equal(machine.reason, "Second screen unavailable");

  machine = transition(machine, VOICE_FOLLOW_EVENTS.LISTEN, 210, "Recognition continues");
  assert.equal(machine.state, VOICE_FOLLOW_STATES.LISTENING);
  assert.deepEqual(machine.history.at(-1), {
    from: "FAILED",
    to: "LISTENING",
    event: "LISTEN",
    at: 210,
    reason: "Recognition continues",
  });
});

test("manual override wins immediately from every transaction state", () => {
  for (const state of Object.values(VOICE_FOLLOW_STATES)) {
    const machine = transition(
      createVoiceFollowMachine(state),
      VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE,
      300,
      "Operator control",
    );

    assert.equal(machine.state, VOICE_FOLLOW_STATES.IDLE, `manual override from ${state}`);
    assert.equal(machine.reason, "Operator control");
    assert.equal(machine.history.at(-1).from, state);
  }
});

test("reset returns the transaction to IDLE", () => {
  const machine = transition(
    createVoiceFollowMachine(VOICE_FOLLOW_STATES.SUCCESS),
    VOICE_FOLLOW_EVENTS.RESET,
    400,
    "Voice recognition stopped",
  );

  assert.equal(machine.state, VOICE_FOLLOW_STATES.IDLE);
});

test("history retains only the latest 20 trace records", () => {
  let machine = createVoiceFollowMachine();

  for (let index = 1; index <= 25; index += 1) {
    machine = transition(
      machine,
      VOICE_FOLLOW_EVENTS.LISTEN,
      index,
      `transition-${index}`,
    );
  }

  assert.equal(machine.history.length, 20);
  assert.equal(machine.history[0].at, 6);
  assert.equal(machine.history.at(-1).at, 25);
  assert.deepEqual(Object.keys(machine.history[0]), ["from", "to", "event", "at", "reason"]);
});

test("unknown events preserve state while remaining traceable", () => {
  const machine = transitionVoiceFollowMachine(
    createVoiceFollowMachine(VOICE_FOLLOW_STATES.LISTENING),
    { type: "UNRECOGNIZED_EVENT", at: 500, reason: "Ignored" },
  );

  assert.equal(machine.state, VOICE_FOLLOW_STATES.LISTENING);
  assert.equal(machine.history.at(-1).event, "UNRECOGNIZED_EVENT");
});
