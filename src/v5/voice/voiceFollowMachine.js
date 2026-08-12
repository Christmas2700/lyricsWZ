export const VOICE_FOLLOW_STATES = Object.freeze({
  IDLE: "IDLE",
  LISTENING: "LISTENING",
  MATCHED: "MATCHED",
  CONFIRMING: "CONFIRMING",
  PROJECTING: "PROJECTING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
});

export const VOICE_FOLLOW_EVENTS = Object.freeze({
  LISTEN: "LISTEN",
  MATCH: "MATCH",
  CONFIRM: "CONFIRM",
  READY: "READY",
  PROJECT_SUCCESS: "PROJECT_SUCCESS",
  PROJECT_FAILURE: "PROJECT_FAILURE",
  RESET: "RESET",
  MANUAL_OVERRIDE: "MANUAL_OVERRIDE",
});

const EVENT_DESTINATIONS = Object.freeze({
  [VOICE_FOLLOW_EVENTS.LISTEN]: VOICE_FOLLOW_STATES.LISTENING,
  [VOICE_FOLLOW_EVENTS.MATCH]: VOICE_FOLLOW_STATES.MATCHED,
  [VOICE_FOLLOW_EVENTS.CONFIRM]: VOICE_FOLLOW_STATES.CONFIRMING,
  [VOICE_FOLLOW_EVENTS.READY]: VOICE_FOLLOW_STATES.PROJECTING,
  [VOICE_FOLLOW_EVENTS.PROJECT_SUCCESS]: VOICE_FOLLOW_STATES.SUCCESS,
  [VOICE_FOLLOW_EVENTS.PROJECT_FAILURE]: VOICE_FOLLOW_STATES.FAILED,
  [VOICE_FOLLOW_EVENTS.RESET]: VOICE_FOLLOW_STATES.IDLE,
  [VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE]: VOICE_FOLLOW_STATES.IDLE,
});

function normalizeState(state) {
  return Object.values(VOICE_FOLLOW_STATES).includes(state)
    ? state
    : VOICE_FOLLOW_STATES.IDLE;
}

export function createVoiceFollowMachine(initialState = VOICE_FOLLOW_STATES.IDLE) {
  return {
    state: normalizeState(initialState),
    reason: "",
    history: [],
  };
}

export function transitionVoiceFollowMachine(machine, event = {}) {
  const from = normalizeState(machine?.state);
  const eventType = event.type || "UNKNOWN";
  const to = EVENT_DESTINATIONS[eventType] || from;
  const reason = event.reason || "";
  const at = event.at ?? Date.now();
  const previousHistory = Array.isArray(machine?.history) ? machine.history : [];
  const history = [
    ...previousHistory,
    {
      from,
      to,
      event: eventType,
      at,
      reason,
    },
  ].slice(-20);

  return {
    state: to,
    reason,
    history,
  };
}
