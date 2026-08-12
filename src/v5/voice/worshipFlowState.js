export const SONG_END_PENDING_DURATIONS = Object.freeze([
  10000,
  15000,
  20000,
  30000,
]);

export const WORSHIP_FLOW_STATES = Object.freeze({
  SONG: "SONG",
  SONG_END_PENDING: "SONG_END_PENDING",
  SONG_END: "SONG_END",
  PRAYER: "PRAYER",
  TRANSITION: "TRANSITION",
});

export const WORSHIP_FLOW_EVENTS = Object.freeze({
  START_SONG: "START_SONG",
  FINAL_LYRIC_PROJECTED: "FINAL_LYRIC_PROJECTED",
  CURRENT_SONG_MATCH: "CURRENT_SONG_MATCH",
  PENDING_TIMEOUT: "PENDING_TIMEOUT",
  ENTER_PRAYER: "ENTER_PRAYER",
  SELECT_SONG: "SELECT_SONG",
  MANUAL_SET: "MANUAL_SET",
  SET_PENDING_DURATION: "SET_PENDING_DURATION",
  SUGGEST_NEW_SONG: "SUGGEST_NEW_SONG",
});

const DEFAULT_SONG_END_PENDING_DURATION = 15000;

function isWorshipFlowState(value) {
  return Object.values(WORSHIP_FLOW_STATES).includes(value);
}

function isPendingDuration(value) {
  return SONG_END_PENDING_DURATIONS.includes(Number(value));
}

function normalizeDuration(value) {
  return isPendingDuration(value)
    ? Number(value)
    : DEFAULT_SONG_END_PENDING_DURATION;
}

function finiteNumberOr(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function eventTimestamp(value) {
  return finiteNumberOr(value, Date.now());
}

export function createWorshipFlowState(options = {}) {
  return {
    state: isWorshipFlowState(options.state)
      ? options.state
      : WORSHIP_FLOW_STATES.TRANSITION,
    songId: options.songId ?? null,
    enteredAt: finiteNumberOr(options.enteredAt, 0),
    pendingDeadline: finiteNumberOr(options.pendingDeadline, null),
    songEndPendingDuration: normalizeDuration(options.songEndPendingDuration),
    suggestedSongId: options.suggestedSongId ?? null,
    reason: options.reason || "",
    history: Array.isArray(options.history) ? options.history.slice(-20) : [],
  };
}

export function transitionWorshipFlowState(flowInput, event = {}) {
  const flow = createWorshipFlowState(flowInput);
  const at = eventTimestamp(event.at);
  const eventType = event.type || "UNKNOWN";
  let next = { ...flow };

  if (eventType === WORSHIP_FLOW_EVENTS.START_SONG) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.SONG,
      songId: event.songId ?? flow.songId,
      pendingDeadline: null,
      suggestedSongId: null,
    };
  } else if (
    eventType === WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED
    && flow.state === WORSHIP_FLOW_STATES.SONG
  ) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.SONG_END_PENDING,
      songId: event.songId ?? flow.songId,
      pendingDeadline: at + flow.songEndPendingDuration,
    };
  } else if (
    eventType === WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH
    && flow.state === WORSHIP_FLOW_STATES.SONG_END_PENDING
    && event.songId === flow.songId
    && flow.pendingDeadline !== null
    && at < flow.pendingDeadline
  ) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.SONG,
      pendingDeadline: null,
    };
  } else if (
    eventType === WORSHIP_FLOW_EVENTS.PENDING_TIMEOUT
    && flow.state === WORSHIP_FLOW_STATES.SONG_END_PENDING
    && flow.pendingDeadline !== null
    && at >= flow.pendingDeadline
  ) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.SONG_END,
      pendingDeadline: null,
    };
  } else if (eventType === WORSHIP_FLOW_EVENTS.ENTER_PRAYER) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.PRAYER,
      pendingDeadline: null,
    };
  } else if (eventType === WORSHIP_FLOW_EVENTS.SELECT_SONG) {
    next = {
      ...flow,
      state: WORSHIP_FLOW_STATES.TRANSITION,
      songId: event.songId ?? flow.songId,
      pendingDeadline: null,
      suggestedSongId: null,
    };
  } else if (
    eventType === WORSHIP_FLOW_EVENTS.MANUAL_SET
    && isWorshipFlowState(event.state)
  ) {
    next = {
      ...flow,
      state: event.state,
      pendingDeadline: null,
    };
  } else if (
    eventType === WORSHIP_FLOW_EVENTS.SET_PENDING_DURATION
    && isPendingDuration(event.duration)
  ) {
    const songEndPendingDuration = Number(event.duration);
    next = {
      ...flow,
      songEndPendingDuration,
      pendingDeadline: flow.state === WORSHIP_FLOW_STATES.SONG_END_PENDING
        ? flow.enteredAt + songEndPendingDuration
        : flow.pendingDeadline,
    };
  } else if (eventType === WORSHIP_FLOW_EVENTS.SUGGEST_NEW_SONG) {
    next = {
      ...flow,
      suggestedSongId: event.songId ?? null,
    };
  }

  const reason = event.reason || "";
  const stateChanged = next.state !== flow.state;

  return {
    ...next,
    enteredAt: stateChanged ? at : flow.enteredAt,
    reason,
    history: [
      ...flow.history,
      {
        from: flow.state,
        to: next.state,
        event: eventType,
        at,
        reason,
      },
    ].slice(-20),
  };
}
