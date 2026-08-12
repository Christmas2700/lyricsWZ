import test from "node:test";
import assert from "node:assert/strict";

import {
  VOICE_FOLLOW_DECISIONS,
  evaluateVoiceFollowDecision,
} from "./voiceFollowDecision.js";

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
    ...overrides,
  };
}

test("exports the five decision outcomes", () => {
  assert.deepEqual(VOICE_FOLLOW_DECISIONS, {
    IGNORE: "IGNORE",
    HIGHLIGHT: "HIGHLIGHT",
    CONFIRM: "CONFIRM",
    HOLD: "HOLD",
    ADVANCE: "ADVANCE",
  });
});

test("normal forward movement advances after one match at confidence 0.75", () => {
  const result = evaluateVoiceFollowDecision(input({ confidence: 0.75 }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
  assert.equal(result.requiredConfirmations, 1);
  assert.equal(result.confirmationCount, 1);
  assert.equal(result.reason, "Normal forward movement");
});

test("normal forward movement at medium confidence needs the same index twice", () => {
  const first = evaluateVoiceFollowDecision(input({ confidence: 0.6 }));
  const second = evaluateVoiceFollowDecision(input({
    confidence: 0.6,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(first.confirmationCount, 1);
  assert.equal(first.requiredConfirmations, 2);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
  assert.equal(second.confirmationCount, 2);
});

test("a different lyric index resets medium-confidence confirmation", () => {
  const first = evaluateVoiceFollowDecision(input({ confidence: 0.68 }));
  const changed = evaluateVoiceFollowDecision(input({
    matchedIndex: 9,
    confidence: 0.68,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(changed.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(changed.confirmationCount, 1);
  assert.equal(changed.nextCandidate.matchedIndex, 9);
});

test("confidence below 0.60 is ignored and clears the candidate", () => {
  const result = evaluateVoiceFollowDecision(input({
    confidence: 0.599,
    previousCandidate: {
      matchedIndex: 8,
      confirmationCount: 1,
      controlRevision: 4,
    },
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.IGNORE);
  assert.equal(result.nextCandidate, null);
});

test("an explicit singing threshold allows a repeated accented match below 0.60", () => {
  const first = evaluateVoiceFollowDecision(input({
    confidence: 0.48,
    minimumConfidence: 0.45,
  }));
  const second = evaluateVoiceFollowDecision(input({
    confidence: 0.48,
    minimumConfidence: 0.45,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
});

test("an invalid explicit threshold falls back to 0.60", () => {
  const result = evaluateVoiceFollowDecision(input({
    confidence: 0.59,
    minimumConfidence: 0.1,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.IGNORE);
});

test("a forward jump over three lyrics advances once only at confidence 0.90", () => {
  const result = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.9,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
  assert.equal(result.requiredConfirmations, 1);
  assert.equal(result.reason, "Protected jump confirmed");
});

test("a protected jump at confidence 0.75 needs two matching confirmations", () => {
  const first = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.75,
  }));
  const second = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.75,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(first.requiredConfirmations, 2);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
});

test("a protected jump at medium confidence needs three matching confirmations", () => {
  const first = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.6,
  }));
  const second = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.6,
    previousCandidate: first.nextCandidate,
  }));
  const third = evaluateVoiceFollowDecision(input({
    matchedIndex: 11,
    currentProjectedIndex: 7,
    confidence: 0.6,
    previousCandidate: second.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(second.requiredConfirmations, 3);
  assert.equal(third.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
});

test("backward movement uses the protected-jump thresholds", () => {
  const first = evaluateVoiceFollowDecision(input({
    matchedIndex: 4,
    confidence: 0.8,
  }));
  const second = evaluateVoiceFollowDecision(input({
    matchedIndex: 4,
    confidence: 0.8,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(first.requiredConfirmations, 2);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
});

test("an already projected lyric only highlights and never resends", () => {
  assert.equal(
    evaluateVoiceFollowDecision(input({ matchedIndex: 7 })).decision,
    VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
  );
  assert.equal(
    evaluateVoiceFollowDecision(input({
      matchedIndex: 8,
      currentProjectedPageLineIndexes: [7, 8],
    })).decision,
    VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
  );
});

test("auto-follow off returns highlight feedback without advancing", () => {
  const result = evaluateVoiceFollowDecision(input({ voiceFollowAutoMode: false }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.HIGHLIGHT);
  assert.equal(result.reason, "Auto follow disabled");
});

test("minimum stay time holds only an otherwise confirmed automatic advance", () => {
  const result = evaluateVoiceFollowDecision(input({
    lastSuccessfulProjectionAt: 1500,
    now: 2000,
    minimumStayTime: 1000,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.HOLD);
  assert.equal(result.remainingStayTime, 500);
  assert.equal(result.nextCandidate.confirmationCount, 1);
});

test("a manual control revision invalidates the previous automatic candidate", () => {
  const result = evaluateVoiceFollowDecision(input({
    confidence: 0.68,
    previousCandidate: {
      matchedIndex: 8,
      confirmationCount: 1,
      controlRevision: 3,
    },
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.HOLD);
  assert.equal(result.reason, "Manual override invalidated candidate");
  assert.equal(result.nextCandidate, null);
});

test("SONG_END, PRAYER, and TRANSITION never advance lyrics", () => {
  for (const worshipFlowState of ["SONG_END", "PRAYER", "TRANSITION"]) {
    const result = evaluateVoiceFollowDecision(input({ worshipFlowState }));
    assert.notEqual(result.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
  }
});

test("SONG_END ignores low confidence recognition", () => {
  const result = evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END",
    confidence: 0.65,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.IGNORE);
});

test("SONG_END_PENDING restores SONG after one high-confidence same-song match", () => {
  const result = evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    matchedIndex: 12,
    confidence: 0.75,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.HIGHLIGHT);
  assert.equal(result.restoreSong, true);
  assert.equal(result.isFinalLyric, true);
});

test("SONG_END_PENDING needs two medium-confidence same-song matches", () => {
  const first = evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    matchedIndex: 12,
    confidence: 0.68,
  }));
  const second = evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    matchedIndex: 12,
    confidence: 0.68,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(first.restoreSong, false);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.HIGHLIGHT);
  assert.equal(second.restoreSong, true);
});

test("SONG_END_PENDING never restores SONG for another song", () => {
  const result = evaluateVoiceFollowDecision(input({
    worshipFlowState: "SONG_END_PENDING",
    candidateSongId: "song-2",
    confidence: 0.95,
  }));

  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.HIGHLIGHT);
  assert.equal(result.restoreSong, false);
});

test("invalid recognition input is ignored", () => {
  assert.equal(
    evaluateVoiceFollowDecision(input({ recognizedText: "" })).decision,
    VOICE_FOLLOW_DECISIONS.IGNORE,
  );
  assert.equal(
    evaluateVoiceFollowDecision(input({ matchedIndex: 1.5 })).decision,
    VOICE_FOLLOW_DECISIONS.IGNORE,
  );
});
