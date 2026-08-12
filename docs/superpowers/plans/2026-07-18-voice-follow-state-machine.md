# Voice Follow State Machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect Vosk and simulated recognition to a guarded, traceable lyric-following state machine that highlights matched lyrics, updates the existing Program/Preview/projector path only after safe decisions, and always yields to manual control.

**Architecture:** Add pure decision, transaction-state, worship-flow, highlight-lifecycle, and projection-control modules under `src/v5/voice/`. Stages 1 and 2 create and test those modules without touching `V5AppShell.jsx`; stages 3 and 4 connect them to the existing recognition UI and projection functions with small, source-tested edits. `WorshipFlowState` remains separate from the per-recognition `voiceFollowState`, and the existing projector IPC remains the only output path.

**Tech Stack:** React 19, Electron 36, Vite 6, Node `node:test`, existing Vosk Python worker, existing projector IPC.

---

## File map

- Create `src/v5/voice/voiceFollowDecision.js` and `.test.js`: pure confidence, sequence, duplicate, stay-time, revision, and worship-flow decisions.
- Create `src/v5/voice/voiceFollowMachine.js` and `.test.js`: seven-state recognition transaction reducer and bounded debug history.
- Create `src/v5/voice/worshipFlowState.js` and `.test.js`: `SONG`, `SONG_END_PENDING`, `SONG_END`, `PRAYER`, and `TRANSITION` reducer.
- Create `src/v5/voice/voiceHighlight.js` and `.test.js`: isolated 3000ms highlight lifecycle.
- Create `src/v5/voice/voiceProjectionController.js` and `.test.js`: orchestration around the existing projection callback.
- Create `src/v5/ui/components/VoiceFollowDebugPanel.jsx`: settings-only debug readout.
- Create `src/v5/ui/components/WorshipFlowControls.jsx`: operator-facing flow controls.
- Create `tests/voice-follow-ui-source.test.mjs`: source integration and output-isolation assertions.
- Modify `src/utils/projectPersistence.js` and `.test.js`: new project-level settings and legacy migration.
- Modify `src/v5/ui/V5AppShell.jsx`: thin recognition/control integration after stages 1 and 2 pass.
- Modify `src/v5/ui/components/LyricsControlDock.jsx` and `src/App.css`: exact-line highlight and compact controls.
- Modify `electron/projectionSubmit.cjs`, `tests/projection-submit.test.cjs`, `src/utils/projectorSync.js`, and `.test.js`: stale-intent guard on the existing IPC path.

## Stage 1: Independent Decision Engine

### Task 1: Build the pure Voice Follow Decision Engine

**Files:**
- Create: `src/v5/voice/voiceFollowDecision.test.js`
- Create: `src/v5/voice/voiceFollowDecision.js`

- [ ] **Step 1: Write the failing decision tests**

Create `src/v5/voice/voiceFollowDecision.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { VOICE_FOLLOW_DECISIONS, evaluateVoiceFollowDecision } from "./voiceFollowDecision.js";

function input(overrides = {}) {
  return {
    recognizedText: "祢是我的力量盾牌",
    matchedIndex: 8,
    confidence: 0.8,
    currentProjectedIndex: 7,
    currentProjectedPageLineIndexes: [7],
    currentSongId: "song-1",
    candidateSongId: "song-1",
    lastLyricIndex: 12,
    voiceFollowAutoMode: true,
    worshipFlowState: "SONG",
    previousCandidate: null,
    lastSuccessfulProjectionAt: 0,
    now: 2000,
    minimumStayTime: 1000,
    controlRevision: 4,
    candidateControlRevision: 4,
    ...overrides
  };
}

test("high confidence advances once", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ confidence: 0.86 })).decision, "ADVANCE");
});

test("medium confidence needs the same index twice", () => {
  const first = evaluateVoiceFollowDecision(input({ confidence: 0.68 }));
  assert.equal(first.decision, "CONFIRM");
  assert.equal(evaluateVoiceFollowDecision(input({
    confidence: 0.68,
    previousCandidate: first.nextCandidate
  })).decision, "ADVANCE");
});

test("low confidence is ignored", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ confidence: 0.59 })).decision, "IGNORE");
});

test("large jumps use stricter confirmation tiers", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ matchedIndex: 12, confidence: 0.91 })).decision, "ADVANCE");
  const high = evaluateVoiceFollowDecision(input({ matchedIndex: 12, confidence: 0.8 }));
  assert.equal(high.decision, "CONFIRM");
  assert.equal(evaluateVoiceFollowDecision(input({
    matchedIndex: 12,
    confidence: 0.8,
    previousCandidate: high.nextCandidate
  })).decision, "ADVANCE");
  const medium1 = evaluateVoiceFollowDecision(input({ matchedIndex: 12, confidence: 0.68 }));
  const medium2 = evaluateVoiceFollowDecision(input({
    matchedIndex: 12,
    confidence: 0.68,
    previousCandidate: medium1.nextCandidate
  }));
  assert.equal(medium2.decision, "CONFIRM");
  assert.equal(evaluateVoiceFollowDecision(input({
    matchedIndex: 12,
    confidence: 0.68,
    previousCandidate: medium2.nextCandidate
  })).decision, "ADVANCE");
});

test("duplicates highlight without resending", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ matchedIndex: 7 })).decision, "HIGHLIGHT");
  assert.equal(evaluateVoiceFollowDecision(input({
    matchedIndex: 8,
    currentProjectedPageLineIndexes: [7, 8]
  })).decision, "HIGHLIGHT");
});

test("manual mode highlights only", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ voiceFollowAutoMode: false })).decision, "HIGHLIGHT");
});

test("minimum stay time holds automatic movement", () => {
  const result = evaluateVoiceFollowDecision(input({
    lastSuccessfulProjectionAt: 1500,
    now: 2000,
    minimumStayTime: 1000
  }));
  assert.equal(result.decision, "HOLD");
  assert.equal(result.remainingStayTime, 500);
});

test("manual revision invalidates old candidate", () => {
  assert.equal(evaluateVoiceFollowDecision(input({ candidateControlRevision: 3 })).decision, "HOLD");
});

test("non-song stages never directly advance", () => {
  for (const state of ["SONG_END", "PRAYER", "TRANSITION"]) {
    assert.notEqual(evaluateVoiceFollowDecision(input({ worshipFlowState: state })).decision, "ADVANCE");
  }
});

test("pending restores only a valid same-song match", () => {
  const restored = evaluateVoiceFollowDecision(input({ worshipFlowState: "SONG_END_PENDING" }));
  assert.equal(restored.restoreSong, true);
  assert.equal(evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    candidateSongId: "song-2"
  })).restoreSong, false);
  assert.equal(evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    confidence: 0.59
  })).decision, "IGNORE");
});
```

- [ ] **Step 2: Run the test and verify RED**

```bash
node --test src/v5/voice/voiceFollowDecision.test.js
```

Expected: `ERR_MODULE_NOT_FOUND` for `voiceFollowDecision.js`.

- [ ] **Step 3: Implement the pure engine**

Create `src/v5/voice/voiceFollowDecision.js` with frozen decision constants and `evaluateVoiceFollowDecision(input)`. Apply rules in this order:

1. Empty/invalid/`confidence < 0.60` returns `IGNORE` and clears the candidate.
2. `SONG_END_PENDING` confirms only the same song using one match at 0.75 or two at 0.60–0.75, returning `restoreSong:true` without `ADVANCE`.
3. `SONG_END`, `PRAYER`, and `TRANSITION` return `IGNORE`, `HIGHLIGHT`, or `HOLD`, never `ADVANCE`.
4. Auto mode off returns `HIGHLIGHT`.
5. Current lyric or current page returns `HIGHLIGHT` with reason `Already projected`.
6. Stale revision returns `HOLD`.
7. Normal distance 1–3 requires one confirmation at 0.75 or two at 0.60–0.75.
8. Backward or over-three jump requires one at 0.90, two at 0.75–0.90, or three at 0.60–0.75.
9. Unexpired `minimumStayTime` returns `HOLD` with `remainingStayTime`.
10. Otherwise return `ADVANCE` and `isFinalLyric` metadata.

The returned object must always contain:

```js
{
  decision,
  reason,
  nextCandidate,
  confirmationCount,
  requiredConfirmations,
  remainingStayTime,
  restoreSong,
  isFinalLyric
}
```

Implement that contract with this control flow:

```js
export const VOICE_FOLLOW_DECISIONS = Object.freeze({
  IGNORE: "IGNORE", HIGHLIGHT: "HIGHLIGHT", CONFIRM: "CONFIRM",
  HOLD: "HOLD", ADVANCE: "ADVANCE"
});

function output(decision, reason, values = {}) {
  return {
    decision, reason, nextCandidate: null, confirmationCount: 0,
    requiredConfirmations: 0, remainingStayTime: 0,
    restoreSong: false, isFinalLyric: false, ...values
  };
}

function nextCandidate(previous, matchedIndex, controlRevision) {
  return {
    matchedIndex,
    confirmationCount: previous?.matchedIndex === matchedIndex
      ? previous.confirmationCount + 1
      : 1,
    controlRevision
  };
}

function requiredConfirmations(confidence, distance) {
  if (distance < 0 || distance > 3) {
    if (confidence >= 0.9) return 1;
    if (confidence >= 0.75) return 2;
    return 3;
  }
  return confidence >= 0.75 ? 1 : 2;
}

export function evaluateVoiceFollowDecision(input = {}) {
  const text = String(input.recognizedText || "").trim();
  const matchedIndex = Number(input.matchedIndex);
  const confidence = Number(input.confidence) || 0;
  const currentIndex = Number(input.currentProjectedIndex);
  const pageIndexes = Array.isArray(input.currentProjectedPageLineIndexes)
    ? input.currentProjectedPageLineIndexes
    : [];
  const revision = Number(input.controlRevision) || 0;
  const candidateRevision = Number(input.candidateControlRevision ?? revision);
  const isFinalLyric = matchedIndex === Number(input.lastLyricIndex);

  if (!text || !Number.isInteger(matchedIndex) || matchedIndex < 0 || confidence < 0.6) {
    return output("IGNORE", "Low confidence or invalid match");
  }

  if (input.worshipFlowState === "SONG_END_PENDING") {
    if (input.candidateSongId !== input.currentSongId) {
      return output("HIGHLIGHT", "Different song requires manual confirmation", { isFinalLyric });
    }
    const candidate = nextCandidate(input.previousCandidate, matchedIndex, revision);
    const required = confidence >= 0.75 ? 1 : 2;
    const confirmed = candidate.confirmationCount >= required;
    return output(confirmed ? "HIGHLIGHT" : "CONFIRM", confirmed
      ? "Current song resumed during end pending"
      : "Confirming current song during end pending", {
      nextCandidate: candidate,
      confirmationCount: candidate.confirmationCount,
      requiredConfirmations: required,
      restoreSong: confirmed,
      isFinalLyric
    });
  }

  if (["SONG_END", "PRAYER", "TRANSITION"].includes(input.worshipFlowState)) {
    if (input.worshipFlowState === "SONG_END" && confidence < 0.75) {
      return output("IGNORE", "Song end ignores low confidence");
    }
    return output("HIGHLIGHT", `Worship flow ${input.worshipFlowState} blocks advance`, {
      isFinalLyric
    });
  }

  if (input.voiceFollowAutoMode !== true) {
    return output("HIGHLIGHT", "Auto follow disabled", { isFinalLyric });
  }
  if (matchedIndex === currentIndex || pageIndexes.includes(matchedIndex)) {
    return output("HIGHLIGHT", "Already projected", { isFinalLyric });
  }
  if (candidateRevision !== revision) {
    return output("HOLD", "Manual override invalidated candidate", { isFinalLyric });
  }

  const candidate = nextCandidate(input.previousCandidate, matchedIndex, revision);
  const distance = matchedIndex - currentIndex;
  const protectedJump = Number.isFinite(distance) && (distance < 0 || distance > 3);
  const required = requiredConfirmations(confidence, distance);
  if (candidate.confirmationCount < required) {
    return output("CONFIRM", "Waiting for repeated lyric confirmation", {
      nextCandidate: candidate,
      confirmationCount: candidate.confirmationCount,
      requiredConfirmations: required,
      isFinalLyric
    });
  }

  const minimumStayTime = Math.max(0, Number(input.minimumStayTime) || 0);
  const elapsed = Math.max(0, Number(input.now) - Number(input.lastSuccessfulProjectionAt || 0));
  if (Number(input.lastSuccessfulProjectionAt) > 0 && elapsed < minimumStayTime) {
    return output("HOLD", "Minimum stay time active", {
      nextCandidate: candidate,
      confirmationCount: candidate.confirmationCount,
      requiredConfirmations: required,
      remainingStayTime: minimumStayTime - elapsed,
      isFinalLyric
    });
  }
  return output("ADVANCE", protectedJump ? "Protected jump confirmed" : "Normal forward movement", {
    nextCandidate: candidate,
    confirmationCount: candidate.confirmationCount,
    requiredConfirmations: required,
    isFinalLyric
  });
}
```

- [ ] **Step 4: Run and verify GREEN**

```bash
node --test src/v5/voice/voiceFollowDecision.test.js
```

Expected: all tests pass with `fail 0`.

- [ ] **Step 5: Commit phase 1**

```bash
git add src/v5/voice/voiceFollowDecision.js src/v5/voice/voiceFollowDecision.test.js
git commit -m "feat: add voice follow decision engine"
```

## Stage 2: Independent State Machines

### Task 2: Build the recognition transaction state machine

**Files:**
- Create: `src/v5/voice/voiceFollowMachine.test.js`
- Create: `src/v5/voice/voiceFollowMachine.js`

- [ ] **Step 1: Write failing tests**

Test `IDLE → LISTENING → MATCHED → CONFIRMING → PROJECTING → SUCCESS`, `PROJECTING → FAILED → LISTENING`, manual override from every state to `IDLE`, and a latest-20 transition history. Each history entry is `{from,to,event,at,reason}`.

- [ ] **Step 2: Run and verify RED**

```bash
node --test src/v5/voice/voiceFollowMachine.test.js
```

Expected: `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: Implement exact public API**

```js
export const VOICE_FOLLOW_STATES = Object.freeze({
  IDLE: "IDLE", LISTENING: "LISTENING", MATCHED: "MATCHED",
  CONFIRMING: "CONFIRMING", PROJECTING: "PROJECTING",
  SUCCESS: "SUCCESS", FAILED: "FAILED"
});
export const VOICE_FOLLOW_EVENTS = Object.freeze({
  LISTEN: "LISTEN", MATCH: "MATCH", CONFIRM: "CONFIRM", READY: "READY",
  PROJECT_SUCCESS: "PROJECT_SUCCESS", PROJECT_FAILURE: "PROJECT_FAILURE",
  RESET: "RESET", MANUAL_OVERRIDE: "MANUAL_OVERRIDE"
});
const EVENT_DESTINATIONS = Object.freeze({
  LISTEN: "LISTENING",
  MATCH: "MATCHED",
  CONFIRM: "CONFIRMING",
  READY: "PROJECTING",
  PROJECT_SUCCESS: "SUCCESS",
  PROJECT_FAILURE: "FAILED",
  RESET: "IDLE",
  MANUAL_OVERRIDE: "IDLE"
});
export function createVoiceFollowMachine(initialState = "IDLE") {
  return { state: initialState, reason: "", history: [] };
}
export function transitionVoiceFollowMachine(machine, event) {
  const from = machine?.state || VOICE_FOLLOW_STATES.IDLE;
  const to = EVENT_DESTINATIONS[event?.type] || from;
  const reason = event?.reason || "";
  const history = [
    ...(Array.isArray(machine?.history) ? machine.history : []),
    { from, to, event: event?.type || "UNKNOWN", at: event?.at ?? Date.now(), reason }
  ].slice(-20);
  return { state: to, reason, history };
}
```

Map events to the required destination state and retain the latest 20 history records.

- [ ] **Step 4: Verify GREEN and commit**

```bash
node --test src/v5/voice/voiceFollowMachine.test.js
git add src/v5/voice/voiceFollowMachine.js src/v5/voice/voiceFollowMachine.test.js
git commit -m "feat: add voice follow transaction state machine"
```

### Task 3: Build `WorshipFlowState`

**Files:**
- Create: `src/v5/voice/worshipFlowState.test.js`
- Create: `src/v5/voice/worshipFlowState.js`

- [ ] **Step 1: Write failing tests**

Test these exact behaviors: allowed durations are `[10000,15000,20000,30000]` with default 15000; successful final lyric moves `SONG → SONG_END_PENDING`; same-song match before deadline restores `SONG`; other-song match remains pending; timeout moves pending to `SONG_END` without changing `songId`; manual prayer and song selection override pending; `SUGGEST_NEW_SONG` stores `suggestedSongId` without changing or projecting flow state.

- [ ] **Step 2: Run and verify RED**

```bash
node --test src/v5/voice/worshipFlowState.test.js
```

Expected: `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: Implement exact record and events**

```js
export const SONG_END_PENDING_DURATIONS = Object.freeze([10000, 15000, 20000, 30000]);
export const WORSHIP_FLOW_STATES = Object.freeze({
  SONG: "SONG", SONG_END_PENDING: "SONG_END_PENDING", SONG_END: "SONG_END",
  PRAYER: "PRAYER", TRANSITION: "TRANSITION"
});
export const WORSHIP_FLOW_EVENTS = Object.freeze({
  START_SONG: "START_SONG", FINAL_LYRIC_PROJECTED: "FINAL_LYRIC_PROJECTED",
  CURRENT_SONG_MATCH: "CURRENT_SONG_MATCH", PENDING_TIMEOUT: "PENDING_TIMEOUT",
  ENTER_PRAYER: "ENTER_PRAYER", SELECT_SONG: "SELECT_SONG", MANUAL_SET: "MANUAL_SET",
  SUGGEST_NEW_SONG: "SUGGEST_NEW_SONG"
});
function normalizeDuration(value) {
  const number = Number(value);
  return SONG_END_PENDING_DURATIONS.includes(number) ? number : 15000;
}
export function createWorshipFlowState(options = {}) {
  return {
    state: options.state || WORSHIP_FLOW_STATES.TRANSITION,
    songId: options.songId || null,
    enteredAt: Number(options.enteredAt) || 0,
    pendingDeadline: Number.isFinite(options.pendingDeadline) ? options.pendingDeadline : null,
    songEndPendingDuration: normalizeDuration(options.songEndPendingDuration),
    suggestedSongId: options.suggestedSongId || null,
    reason: options.reason || "",
    history: Array.isArray(options.history) ? options.history.slice(-20) : []
  };
}
export function transitionWorshipFlowState(flowInput, event = {}) {
  const flow = createWorshipFlowState(flowInput);
  const at = Number(event.at) || Date.now();
  let next = { ...flow };
  if (event.type === WORSHIP_FLOW_EVENTS.START_SONG) {
    next = { ...flow, state: "SONG", songId: event.songId || flow.songId, pendingDeadline: null };
  } else if (event.type === WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED && flow.state === "SONG") {
    next = {
      ...flow,
      state: "SONG_END_PENDING",
      songId: event.songId || flow.songId,
      pendingDeadline: at + flow.songEndPendingDuration
    };
  } else if (
    event.type === WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH
    && flow.state === "SONG_END_PENDING"
    && event.songId === flow.songId
  ) {
    next = { ...flow, state: "SONG", pendingDeadline: null };
  } else if (
    event.type === WORSHIP_FLOW_EVENTS.PENDING_TIMEOUT
    && flow.state === "SONG_END_PENDING"
    && at >= flow.pendingDeadline
  ) {
    next = { ...flow, state: "SONG_END", pendingDeadline: null };
  } else if (event.type === WORSHIP_FLOW_EVENTS.ENTER_PRAYER) {
    next = { ...flow, state: "PRAYER", pendingDeadline: null };
  } else if (event.type === WORSHIP_FLOW_EVENTS.SELECT_SONG) {
    next = { ...flow, state: "TRANSITION", songId: event.songId || flow.songId, pendingDeadline: null };
  } else if (
    event.type === WORSHIP_FLOW_EVENTS.MANUAL_SET
    && Object.values(WORSHIP_FLOW_STATES).includes(event.state)
  ) {
    next = { ...flow, state: event.state, pendingDeadline: null };
  } else if (event.type === WORSHIP_FLOW_EVENTS.SUGGEST_NEW_SONG) {
    next = { ...flow, suggestedSongId: event.songId || null };
  }
  const reason = event.reason || "";
  return {
    ...next,
    enteredAt: next.state === flow.state ? flow.enteredAt : at,
    reason,
    history: [
      ...flow.history,
      { from: flow.state, to: next.state, event: event.type || "UNKNOWN", at, reason }
    ].slice(-20)
  };
}
```

The state record is `{state,songId,enteredAt,pendingDeadline,songEndPendingDuration,suggestedSongId,reason,history}`. Manual events clear `pendingDeadline`; `SUGGEST_NEW_SONG` records a prompt candidate without changing flow state; history is capped at 20.

- [ ] **Step 4: Verify the mandatory phase-2 gate**

```bash
node --test src/v5/voice/voiceFollowDecision.test.js src/v5/voice/voiceFollowMachine.test.js src/v5/voice/worshipFlowState.test.js
```

Expected: all pass.

```bash
git diff --name-only 7fa8277..HEAD -- src/v5/ui/V5AppShell.jsx electron/projectionSubmit.cjs
```

Expected: no output, proving stages 1 and 2 did not modify the shell or projection flow.

- [ ] **Step 5: Commit the worship-flow module**

```bash
git add src/v5/voice/worshipFlowState.js src/v5/voice/worshipFlowState.test.js
git commit -m "feat: add worship flow state machine"
```

## Stage 3: Connect Recognition to Existing Lyric State

### Task 4: Build the isolated highlight lifecycle

**Files:**
- Create: `src/v5/voice/voiceHighlight.test.js`
- Create: `src/v5/voice/voiceHighlight.js`

- [ ] **Step 1: Write failing fake-clock tests**

Test `isValidVoiceHighlightMatch` and `createVoiceHighlightController` with injected `schedule`, `cancel`, and `onChange`. Assert that confidence 0.60 highlights immediately, a new match replaces the index and cancels the previous timer, the active timer clears only highlight state after 3000ms, and confidence 0.59 does not refresh the timer.

- [ ] **Step 2: Run and verify RED**

```bash
node --test src/v5/voice/voiceHighlight.test.js
```

Expected: `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: Implement the controller**

```js
export const DEFAULT_VOICE_HIGHLIGHT_TIMEOUT = 3000;
export function isValidVoiceHighlightMatch({ matchedIndex, confidence }) {
  return Number.isInteger(Number(matchedIndex))
    && Number(matchedIndex) >= 0
    && Number(confidence) >= 0.6;
}
export function createVoiceHighlightController({
  timeoutMs = DEFAULT_VOICE_HIGHLIGHT_TIMEOUT,
  schedule,
  cancel,
  onChange
}) {
  let timer = null;
  function cancelTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }
  return {
    show(match) {
      if (!isValidVoiceHighlightMatch(match)) return false;
      cancelTimer();
      onChange(Number(match.matchedIndex));
      timer = schedule(() => {
        timer = null;
        onChange(null);
      }, timeoutMs);
      return true;
    },
    clear() {
      cancelTimer();
      onChange(null);
    },
    dispose() {
      cancelTimer();
    }
  };
}
```

The timer handle stays private. `show` rejects invalid matches, immediately calls `onChange(matchedIndex)`, cancels the prior timer, and schedules `onChange(null)`. `clear` and `dispose` cancel only this timer and never touch machine, Preview, Program, or projector state.

- [ ] **Step 4: Verify GREEN and commit**

```bash
node --test src/v5/voice/voiceHighlight.test.js
git add src/v5/voice/voiceHighlight.js src/v5/voice/voiceHighlight.test.js
git commit -m "feat: add expiring voice match highlight"
```

### Task 5: Migrate project-level voice settings

**Files:**
- Modify: `src/utils/projectPersistence.test.js`
- Modify: `src/utils/projectPersistence.js`

- [ ] **Step 1: Extend persistence tests first**

Add `voiceFollowAutoMode:false`, `minimumStayTime:1000`, and `songEndPendingDuration:15000` to the workspace fixture and assert they survive `createPersistableWorkspaceState`. Add a separate assertion that `worshipFlowState`, `voiceFollowState`, `voiceHighlightedIndex`, `showVoiceFollowDebugInfo`, and `voiceFollowDebugSnapshot` do not appear in persisted output.

- [ ] **Step 2: Run and verify RED**

```bash
node --test src/utils/projectPersistence.test.js
```

Expected: new persistent-setting assertions fail.

- [ ] **Step 3: Add exactly three persistent keys**

Append to `PROJECT_SETTING_KEYS`:

```js
"voiceFollowAutoMode",
"minimumStayTime",
"songEndPendingDuration",
```

Keep legacy `autoFollowEnabled`, `voiceFollowMode`, and `minAutoProjectIntervalMs` as migration inputs. Do not add runtime flow, transaction, highlight, or debug data.

- [ ] **Step 4: Verify GREEN and commit**

```bash
node --test src/utils/projectPersistence.test.js
git add src/utils/projectPersistence.js src/utils/projectPersistence.test.js
git commit -m "feat: persist voice follow settings"
```

### Task 6: Connect decisions and exact-line highlighting to Lyrics Control

**Files:**
- Create: `tests/voice-follow-ui-source.test.mjs`
- Create: `src/v5/ui/components/WorshipFlowControls.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx:1-70,2640-2720,3180-3200,5990-6130,6670-6960,7280-7420,9840-10020`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx:1-190,581-630,850-1120`
- Modify: `src/App.css:4690-4710,4910-5350`

- [ ] **Step 1: Write failing source assertions**

Create `tests/voice-follow-ui-source.test.mjs` and assert:

```js
assert.match(shell, /evaluateVoiceFollowDecision/);
assert.match(shell, /createVoiceHighlightController/);
assert.match(shell, /const \[voiceFollowAutoMode, setVoiceFollowAutoMode\]/);
assert.match(shell, /const \[voiceHighlightedIndex, setVoiceHighlightedIndex\]/);
assert.match(shell, /createVoiceFollowMachine/);
assert.match(shell, /createWorshipFlowState/);
assert.doesNotMatch(shell, /const \[autoFollowEnabled, setAutoFollowEnabled\]/);
assert.doesNotMatch(shell, /const \[voiceFollowMode, setVoiceFollowMode\]/);
assert.match(dock, /lineIndex === voiceHighlightedIndex/);
assert.match(dock, /is-voice-match/);
assert.match(dock, /<WorshipFlowControls/);
assert.match(css, /\.lyric-page-line\.is-voice-match/);
```

- [ ] **Step 2: Run and verify RED**

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

Expected: assertions fail because the engine is not connected.

- [ ] **Step 3: Add runtime state without changing projection functions**

Import the four pure modules. Replace the two parallel auto states with:

```js
const [voiceFollowAutoMode, setVoiceFollowAutoMode] = useState(() => (
  saved?.voiceFollowAutoMode === true
  || saved?.voiceFollowMode === "auto"
  || saved?.autoFollowEnabled === true
));
const [minimumStayTime, setMinimumStayTime] = useState(() => {
  const migratedValue = Number(saved?.minimumStayTime ?? saved?.minAutoProjectIntervalMs);
  return [800, 1000, 1200].includes(migratedValue) ? migratedValue : 1000;
});
const [voiceFollowMachine, setVoiceFollowMachine] = useState(() => createVoiceFollowMachine());
const [worshipFlowState, setWorshipFlowState] = useState(() => createWorshipFlowState({
  state: "TRANSITION",
  songEndPendingDuration: saved?.songEndPendingDuration
}));
const [voiceHighlightedIndex, setVoiceHighlightedIndex] = useState(null);
const [voiceCandidate, setVoiceCandidate] = useState(null);
const voiceHighlightTimeout = DEFAULT_VOICE_HIGHLIGHT_TIMEOUT;
const controlRevisionRef = useRef(0);
const lastSuccessfulProjectionAtRef = useRef(0);
const voiceHighlightControllerRef = useRef(null);
```

Initialize the highlight controller once with `timeoutMs:voiceHighlightTimeout` and `window.setTimeout/window.clearTimeout`, dispose it on unmount, and clear it on song change and `clearVoiceRecognition`.

- [ ] **Step 4: Route recognition through the pure engine**

Keep Vosk, simulation, buffer, grammar, and `matchRecognizedTextToLyrics`. Remove the unconditional `previewMatchedLyricLine` call from `processRecognizedVoiceText`. For a valid match call `voiceHighlightControllerRef.current.show({matchedIndex,confidence:score})`, then call `evaluateVoiceFollowDecision` using current Program/page/flow/revision values. Store `nextCandidate`, transition `voiceFollowMachine`, and add `decision`, `reason`, confirmation fields, `remainingStayTime`, and `worshipFlowState.state` to `voiceMatchResult`. At this stage, record `ADVANCE` without submitting projection.

- [ ] **Step 5: Render exact-line highlight and flow controls**

Pass new state through `lyricsControlDockProps`. Preserve the original line index:

```jsx
const lineIndex = page.lineIndexes[lineOffset];
<span
  key={`${page.id || pageIndex}-${lineIndex ?? lineOffset}`}
  className={[
    "lyric-page-line",
    "compact-line-text",
    lineIndex === voiceHighlightedIndex ? "is-voice-match" : ""
  ].filter(Boolean).join(" ")}
>
```

Create `WorshipFlowControls.jsx` with operator buttons for `SONG`, `PRAYER`, and `TRANSITION`, status badges for pending/end, and a `[10000,15000,20000,30000]` select. Every operator action uses one `onManualStateChange` callback.

- [ ] **Step 6: Add scoped styles**

```css
.lyrics-pages-list .lyric-page-line.is-voice-match {
  color: #fef3c7;
  background: rgba(245, 158, 11, 0.2);
  box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.55), 0 0 18px rgba(245, 158, 11, 0.22);
  border-radius: 6px;
}
```

Add compact `.worship-flow-controls` rules without changing Dock dimensions.

- [ ] **Step 7: Run stage-3 tests and commit**

```bash
node --test src/v5/voice/voiceFollowDecision.test.js src/v5/voice/voiceFollowMachine.test.js src/v5/voice/worshipFlowState.test.js src/v5/voice/voiceHighlight.test.js tests/voice-follow-ui-source.test.mjs
```

Expected: all pass; auto-off and simulated input only update feedback.

```bash
git add src/v5/ui/V5AppShell.jsx src/v5/ui/components/LyricsControlDock.jsx src/v5/ui/components/WorshipFlowControls.jsx src/App.css tests/voice-follow-ui-source.test.mjs
git commit -m "feat: connect voice matches to lyric controls"
```

## Stage 4: Connect the Existing Projection Path

### Task 7: Build the pure projection controller

**Files:**
- Create: `src/v5/voice/voiceProjectionController.test.js`
- Create: `src/v5/voice/voiceProjectionController.js`

- [ ] **Step 1: Write failing tests**

Test that `ADVANCE` awaits `projectMatchedLyric`, calls `syncPreview` only after `{success:true}`, returns `FAILED` without syncing on second-screen failure, and returns `SUPERSEDED` without projecting when `isControlRevisionCurrent` is false.

- [ ] **Step 2: Run and verify RED**

```bash
node --test src/v5/voice/voiceProjectionController.test.js
```

- [ ] **Step 3: Implement the injected controller**

```js
export async function executeVoiceProjection(request, dependencies) {
  if (request.decision !== "ADVANCE") return { status: "SKIPPED" };
  if (!dependencies.isControlRevisionCurrent(request.controlRevision)) {
    return { status: "SUPERSEDED", reason: "Manual override" };
  }
  const result = await dependencies.projectMatchedLyric(request);
  if (result?.success !== true) {
    return { status: "FAILED", reason: result?.message || result?.code || "Projection failed" };
  }
  if (!dependencies.isControlRevisionCurrent(request.controlRevision)) {
    return { status: "SUPERSEDED", reason: "Manual override" };
  }
  dependencies.syncPreview(request);
  return { status: "SUCCESS", pagePayload: result.pagePayload };
}
```

- [ ] **Step 4: Verify GREEN and commit**

```bash
node --test src/v5/voice/voiceProjectionController.test.js
git add src/v5/voice/voiceProjectionController.js src/v5/voice/voiceProjectionController.test.js
git commit -m "feat: add voice projection controller"
```

### Task 8: Guard the existing projector submitter against stale intents

**Files:**
- Modify: `tests/projection-submit.test.cjs`
- Modify: `electron/projectionSubmit.cjs`
- Modify: `src/utils/projectorSync.test.js`
- Modify: `src/utils/projectorSync.js`

- [ ] **Step 1: Write failing stale-intent tests**

Create a deferred `ensureProjectorWindow`: auto intent 1 waits, manual intent 2 starts, then intent 1 resumes. Assert only intent 2 reaches `sendPayload` and intent 1 returns `{success:false,code:"PROJECTION_SUPERSEDED"}`. Assert projector sync never applies local Program state for that result.

- [ ] **Step 2: Run and verify RED**

```bash
node --test tests/projection-submit.test.cjs src/utils/projectorSync.test.js
```

- [ ] **Step 3: Add a latest-intent check without adding IPC**

Keep `latestProjectionIntentId` inside `createProjectionSubmitter`. Read `payload.projectionIntentId`, update latest at request start, and recheck after `ensureProjectorWindow` before `sendPayload`. Export `PROJECTION_SUPERSEDED_RESULT`. `submitProjectorProgramState` continues applying only on `success === true` and passes superseded through unchanged. Do not add a handler, channel, window, or renderer.

- [ ] **Step 4: Verify GREEN and commit**

```bash
node --test tests/projection-submit.test.cjs src/utils/projectorSync.test.js
git add electron/projectionSubmit.cjs tests/projection-submit.test.cjs src/utils/projectorSync.js src/utils/projectorSync.test.js
git commit -m "fix: prevent stale projection intents"
```

### Task 9: Integrate projection, manual revision, and pending timer

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx:4129-4160,4833-5135,5618-5638,6250-6335,6621-6960,7319-7605,9322-9425`
- Modify: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Add failing source assertions**

Assert the shell calls `executeVoiceProjection`, makes `projectMatchedLyricLine` async, passes `controlSource:"voice"` automatically, increments both `controlRevisionRef.current` and `projectionIntentSequenceRef.current` for manual entry, dispatches `PENDING_TIMEOUT`, and does not call `previewMatchedLyricLine` before projection success.

- [ ] **Step 2: Run and verify RED**

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

- [ ] **Step 3: Return real status from the existing lyric projector**

Add a final options argument to `projectLyricPage` containing `{controlSource="manual",controlRevision,projectionIntentId}`. Return `{success:false,...}` when `commitProgramState` fails and `{success:true,pagePayload}` after existing local updates. Make `projectMatchedLyricLine` async and return the awaited result; remove optimistic `projected:true` returns.

- [ ] **Step 4: Centralize manual control precedence**

Add:

```js
const projectionIntentSequenceRef = useRef(0);

function nextProjectionIntentId() {
  projectionIntentSequenceRef.current += 1;
  return projectionIntentSequenceRef.current;
}

function beginManualProjectionControl(reason, nextWorshipEvent = null) {
  controlRevisionRef.current += 1;
  const projectionIntentId = nextProjectionIntentId();
  resetVoiceConfirmation();
  setVoiceCandidate(null);
  setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
    type: VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE,
    at: Date.now(),
    reason
  }));
  if (nextWorshipEvent) {
    setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
      ...nextWorshipEvent,
      at: Date.now()
    }));
  }
  return {
    controlRevision: controlRevisionRef.current,
    projectionIntentId
  };
}
```

Call it from existing manual `projectLyricPage`, `projectSongTitle`, `projectCountdown`, `projectSlide`, `projectSlideGroupTitle`, and `clearProjection`. Pass both returned values into `commitProgramState`, so every manual request receives a newer intent id and supersedes any in-flight automatic request. Navigation, buttons, Preview send, Space, and keyboard actions already route through these functions. Automatic projection passes `controlSource:"voice"` so it cannot register a manual override. Song projection enters `SONG`; different-song selection enters `TRANSITION`.

- [ ] **Step 5: Execute `ADVANCE` through existing functions**

Transition to `PROJECTING`, allocate `projectionIntentId` with the same `nextProjectionIntentId`, and call `executeVoiceProjection` with `projectMatchedLyricLine` and `previewMatchedLyricLine`. On success update `lastSuccessfulProjectionAtRef`, transition to `SUCCESS`, and enter `SONG_END_PENDING` only for a final lyric. On failure transition to `FAILED`, retain highlight, keep Preview unchanged, and keep recognition listening. Treat `PROJECTION_SUPERSEDED` as manual override without opening a status dialog.

- [ ] **Step 6: Add pending timeout and recovery**

Schedule from `worshipFlowState.pendingDeadline`; expiry dispatches `PENDING_TIMEOUT` without changing outputs. When a decision returns `restoreSong:true`, dispatch `CURRENT_SONG_MATCH`, rerun the same recognition under `SONG`, and let the normal controller handle it. If it is still the final lyric, reopen a fresh pending interval after handling without resending the current page.

- [ ] **Step 7: Verify and commit**

```bash
node --test src/v5/voice/*.test.js tests/voice-follow-ui-source.test.mjs tests/projection-submit.test.cjs src/utils/projectorSync.test.js
git add src/v5/ui/V5AppShell.jsx tests/voice-follow-ui-source.test.mjs
git commit -m "feat: connect automatic voice projection"
```

## Developer Debug UI

### Task 10: Add settings-only Voice Follow Debug

**Files:**
- Create: `src/v5/ui/components/VoiceFollowDebugPanel.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx:2790-2800,10185-10250`
- Modify: `src/App.css:3380-3430`
- Modify: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Add failing isolation assertions**

Assert `showVoiceFollowDebugInfo` defaults false, the toggle text appears under existing `开发工具`, `VoiceFollowDebugPanel` is rendered only inside `showOutputSettingsModal`, and neither `OutputWorkspace` nor projector payload construction receives debug state.

- [ ] **Step 2: Run and verify RED**

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

- [ ] **Step 3: Implement the ephemeral panel**

Add `const [showVoiceFollowDebugInfo, setShowVoiceFollowDebugInfo] = useState(false);` without adding it to persistence or projector extras. Render the toggle and pass this object to the panel:

```js
{
  state: voiceFollowMachine.state,
  previousState: voiceFollowMachine.history.at(-1)?.from,
  worshipFlowState: worshipFlowState.state,
  recognizedText: voiceMatchResult?.recognizedText,
  matchedIndex: voiceMatchResult?.matchedIndex,
  confidence: voiceMatchResult?.score,
  currentProjectedIndex: currentLyricIndex,
  decision: voiceMatchResult?.decision,
  reason: voiceMatchResult?.reason,
  confirmationCount: voiceMatchResult?.confirmationCount,
  requiredConfirmations: voiceMatchResult?.requiredConfirmations,
  remainingStayTime: voiceMatchResult?.remainingStayTime,
  songEndPendingRemaining: Math.max(0, worshipFlowState.pendingDeadline - Date.now()),
  history: voiceFollowMachine.history
}
```

`VoiceFollowDebugPanel.jsx` renders label/value rows and the latest 20 history entries. It imports no output, render, projection, or persistence module.

- [ ] **Step 4: Add settings-scoped styles and verify GREEN**

Add `.output-settings-modal .voice-follow-debug-panel`, `.voice-follow-debug-grid`, and `.voice-follow-debug-history`. Then run:

```bash
node --test tests/voice-follow-ui-source.test.mjs src/utils/projectPersistence.test.js
git add src/v5/ui/components/VoiceFollowDebugPanel.jsx src/v5/ui/V5AppShell.jsx src/App.css tests/voice-follow-ui-source.test.mjs
git commit -m "feat: add voice follow debug panel"
```

Expected: debug isolation and persistence tests pass.

## Stage 5: Automated and Electron Verification

### Task 11: Run the complete verification matrix

**Files:**
- Verify only; modify only already listed files if a test exposes a defect.

- [ ] **Step 1: Run all voice-focused tests**

```bash
node --test src/v5/voice/*.test.js tests/voice-follow-ui-source.test.mjs tests/projection-submit.test.cjs src/utils/projectorSync.test.js src/utils/projectPersistence.test.js
```

Expected: `fail 0`.

- [ ] **Step 2: Run the full repository suite**

```bash
npm test
```

Expected: zero failures.

- [ ] **Step 3: Run lint**

```bash
npm run lint
```

Expected: exit 0 with no ESLint errors.

- [ ] **Step 4: Build production renderer**

```bash
npm run build
```

Expected: Vite exits 0.

- [ ] **Step 5: Start the actual Electron app**

Use only:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Verify in Electron, never a browser:

1. Real microphone Vosk input highlights and advances lyrics.
2. Simulated input uses the same decisions.
3. Auto off highlights for 3000ms without changing Preview, Program, or projector.
4. Auto on advances high confidence once and medium confidence twice.
5. Connected second screen matches Program and Preview after success.
6. Disconnected second screen leaves Program/Preview unchanged and recognition continues.
7. Manual lyric click invalidates pending automatic work and wins.
8. Keyboard previous/next invalidates pending automatic work and wins.
9. Space blank page invalidates pending automatic work and wins.
10. Fast lyrics respect `minimumStayTime` without delaying manual actions.
11. Repeated chorus uses jump confirmation and does not resend the current page.
12. Final lyric enters `SONG_END_PENDING`; 10/15/20/30-second choices work.
13. Same-song valid lyrics during pending restore `SONG`; silence enters `SONG_END` at timeout.
14. `SONG_END` never selects the next song automatically.
15. `PRAYER` and `TRANSITION` block automatic lyric projection.
16. Debug panel appears only in Settings and never in Preview or the second screen.
17. Existing song library, slides, countdown, backgrounds, projector window, Preview, Dock drag, split-bar drag, lyric paging, and pure-black blank projection remain operational.

- [ ] **Step 6: Inspect the final scoped diff**

```bash
git diff --check
git status --short
git diff --stat 7fa8277..HEAD
```

Expected: no whitespace errors; only planned voice-follow, settings, submit-guard, tests, and documentation files are part of feature commits. Existing unrelated dirty-worktree changes remain untouched.
