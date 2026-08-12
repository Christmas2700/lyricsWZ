import test from "node:test";
import assert from "node:assert/strict";

import {
  SONG_END_PENDING_DURATIONS,
  WORSHIP_FLOW_EVENTS,
  WORSHIP_FLOW_STATES,
  createWorshipFlowState,
  transitionWorshipFlowState,
} from "./worshipFlowState.js";

function event(flow, type, at, values = {}) {
  return transitionWorshipFlowState(flow, {
    type,
    at,
    ...values,
  });
}

function activeSong(values = {}) {
  return createWorshipFlowState({
    state: WORSHIP_FLOW_STATES.SONG,
    songId: "song-1",
    enteredAt: 100,
    ...values,
  });
}

function pendingSong(values = {}) {
  return createWorshipFlowState({
    state: WORSHIP_FLOW_STATES.SONG_END_PENDING,
    songId: "song-1",
    enteredAt: 1000,
    pendingDeadline: 16000,
    songEndPendingDuration: 15000,
    ...values,
  });
}

test("exports all worship flow states and allowed pending durations", () => {
  assert.deepEqual(WORSHIP_FLOW_STATES, {
    SONG: "SONG",
    SONG_END_PENDING: "SONG_END_PENDING",
    SONG_END: "SONG_END",
    PRAYER: "PRAYER",
    TRANSITION: "TRANSITION",
  });
  assert.deepEqual(SONG_END_PENDING_DURATIONS, [10000, 15000, 20000, 30000]);
});

test("defaults pending duration to 15 seconds and rejects unsupported values", () => {
  assert.equal(createWorshipFlowState().songEndPendingDuration, 15000);
  assert.equal(
    createWorshipFlowState({ songEndPendingDuration: 5000 }).songEndPendingDuration,
    15000,
  );
});

test("accepts each supported 10, 15, 20, and 30 second duration", () => {
  for (const duration of SONG_END_PENDING_DURATIONS) {
    assert.equal(
      createWorshipFlowState({ songEndPendingDuration: duration }).songEndPendingDuration,
      duration,
    );
  }
});

test("a successfully projected final lyric enters SONG_END_PENDING", () => {
  const flow = event(
    activeSong(),
    WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED,
    1000,
    { reason: "Final lyric projection succeeded" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(flow.songId, "song-1");
  assert.equal(flow.enteredAt, 1000);
  assert.equal(flow.pendingDeadline, 16000);
  assert.equal(flow.reason, "Final lyric projection succeeded");
});

test("final-lyric events outside SONG do not open an end-pending window", () => {
  const flow = event(
    createWorshipFlowState({ state: WORSHIP_FLOW_STATES.PRAYER, songId: "song-1" }),
    WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED,
    1000,
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.PRAYER);
  assert.equal(flow.pendingDeadline, null);
});

test("a same-song lyric before the deadline restores SONG", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH,
    5000,
    { songId: "song-1", reason: "Final lyric repeated" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG);
  assert.equal(flow.songId, "song-1");
  assert.equal(flow.pendingDeadline, null);
  assert.equal(flow.reason, "Final lyric repeated");
});

test("a same-song match at or after the deadline cannot restore SONG", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH,
    16000,
    { songId: "song-1" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(flow.pendingDeadline, 16000);
});

test("a different-song match never changes the current pending song", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH,
    5000,
    { songId: "song-2" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(flow.songId, "song-1");
  assert.equal(flow.pendingDeadline, 16000);
});

test("pending timeout enters SONG_END and preserves the current song", () => {
  const early = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.PENDING_TIMEOUT,
    15999,
  );
  const expired = event(
    early,
    WORSHIP_FLOW_EVENTS.PENDING_TIMEOUT,
    16000,
    { reason: "Pending window expired" },
  );

  assert.equal(early.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(expired.state, WORSHIP_FLOW_STATES.SONG_END);
  assert.equal(expired.songId, "song-1");
  assert.equal(expired.pendingDeadline, null);
});

test("SONG_END waits for manual flow control instead of selecting another song", () => {
  const flow = event(
    createWorshipFlowState({
      state: WORSHIP_FLOW_STATES.SONG_END,
      songId: "song-1",
    }),
    WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH,
    20000,
    { songId: "song-2" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END);
  assert.equal(flow.songId, "song-1");
});

test("manual prayer immediately overrides SONG_END_PENDING", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.ENTER_PRAYER,
    6000,
    { reason: "Operator entered prayer" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.PRAYER);
  assert.equal(flow.pendingDeadline, null);
});

test("manual song selection enters TRANSITION without starting the song", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.SELECT_SONG,
    6000,
    { songId: "song-2", reason: "Operator selected next song" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.TRANSITION);
  assert.equal(flow.songId, "song-2");
  assert.equal(flow.pendingDeadline, null);
});

test("manual start is required to enter SONG for the selected song", () => {
  const selected = event(
    createWorshipFlowState({ state: WORSHIP_FLOW_STATES.TRANSITION }),
    WORSHIP_FLOW_EVENTS.SELECT_SONG,
    1000,
    { songId: "song-2" },
  );
  const started = event(
    selected,
    WORSHIP_FLOW_EVENTS.START_SONG,
    1200,
    { songId: "song-2" },
  );

  assert.equal(selected.state, WORSHIP_FLOW_STATES.TRANSITION);
  assert.equal(started.state, WORSHIP_FLOW_STATES.SONG);
  assert.equal(started.songId, "song-2");
});

test("pending duration can be changed only to a supported value", () => {
  const configured = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.SET_PENDING_DURATION,
    2000,
    { duration: 30000 },
  );
  const rejected = event(
    configured,
    WORSHIP_FLOW_EVENTS.SET_PENDING_DURATION,
    2100,
    { duration: 5000 },
  );

  assert.equal(configured.songEndPendingDuration, 30000);
  assert.equal(configured.pendingDeadline, 31000);
  assert.equal(rejected.songEndPendingDuration, 30000);
  assert.equal(rejected.pendingDeadline, 31000);
});

test("new-song assistance stores only a suggestion", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.SUGGEST_NEW_SONG,
    7000,
    { songId: "song-2", reason: "High-confidence new song detected" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(flow.songId, "song-1");
  assert.equal(flow.suggestedSongId, "song-2");
  assert.equal(flow.pendingDeadline, 16000);
});

test("invalid manual states are ignored", () => {
  const flow = event(
    pendingSong(),
    WORSHIP_FLOW_EVENTS.MANUAL_SET,
    8000,
    { state: "INVALID_STATE" },
  );

  assert.equal(flow.state, WORSHIP_FLOW_STATES.SONG_END_PENDING);
  assert.equal(flow.pendingDeadline, 16000);
});

test("worship flow history is traceable and retains the latest 20 entries", () => {
  let flow = activeSong();

  for (let index = 1; index <= 25; index += 1) {
    flow = event(flow, "UNKNOWN_EVENT", index, { reason: `event-${index}` });
  }

  assert.equal(flow.history.length, 20);
  assert.equal(flow.history[0].at, 6);
  assert.equal(flow.history.at(-1).at, 25);
  assert.deepEqual(Object.keys(flow.history[0]), ["from", "to", "event", "at", "reason"]);
});
