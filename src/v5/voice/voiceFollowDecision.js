export const VOICE_FOLLOW_DECISIONS = Object.freeze({
  IGNORE: "IGNORE",
  HIGHLIGHT: "HIGHLIGHT",
  CONFIRM: "CONFIRM",
  HOLD: "HOLD",
  ADVANCE: "ADVANCE",
});

function createDecision(decision, reason, values = {}) {
  return {
    decision,
    reason,
    nextCandidate: null,
    confirmationCount: 0,
    requiredConfirmations: 0,
    remainingStayTime: 0,
    restoreSong: false,
    isFinalLyric: false,
    ...values,
  };
}

function toInteger(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function createCandidate(previousCandidate, matchedIndex, controlRevision) {
  const repeatsPrevious = previousCandidate?.matchedIndex === matchedIndex
    && previousCandidate?.controlRevision === controlRevision;
  const previousCount = repeatsPrevious
    ? Math.max(0, toInteger(previousCandidate.confirmationCount) || 0)
    : 0;

  return {
    matchedIndex,
    confirmationCount: previousCount + 1,
    controlRevision,
  };
}

function hasStaleCandidate(previousCandidate, controlRevision) {
  return previousCandidate !== null
    && previousCandidate !== undefined
    && previousCandidate.controlRevision !== controlRevision;
}

function requiredConfirmations(confidence, distance) {
  const protectedJump = Number.isFinite(distance) && (distance < 0 || distance > 3);

  if (protectedJump) {
    if (confidence >= 0.9) return 1;
    if (confidence >= 0.75) return 2;
    return 3;
  }

  return confidence >= 0.75 ? 1 : 2;
}

export function evaluateVoiceFollowDecision(input = {}) {
  const recognizedText = String(input.recognizedText || "").trim();
  const matchedIndex = toInteger(input.matchedIndex);
  const confidence = toFiniteNumber(input.confidence, 0);
  const requestedMinimumConfidence = toFiniteNumber(input.minimumConfidence, 0.6);
  const minimumConfidence = requestedMinimumConfidence >= 0.35 && requestedMinimumConfidence <= 0.9
    ? requestedMinimumConfidence
    : 0.6;
  const currentProjectedIndex = toInteger(input.currentProjectedIndex);
  const currentProjectedPageLineIndexes = Array.isArray(input.currentProjectedPageLineIndexes)
    ? input.currentProjectedPageLineIndexes.map(toInteger).filter(Number.isInteger)
    : [];
  const lastLyricIndex = toInteger(input.lastLyricIndex);
  const controlRevision = toFiniteNumber(input.controlRevision, 0);
  const isFinalLyric = lastLyricIndex !== null && matchedIndex === lastLyricIndex;

  if (
    !recognizedText
    || matchedIndex === null
    || matchedIndex < 0
    || confidence < minimumConfidence
  ) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.IGNORE,
      "Low confidence or invalid match",
      { isFinalLyric },
    );
  }

  if (hasStaleCandidate(input.previousCandidate, controlRevision)) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.HOLD,
      "Manual override invalidated candidate",
      { isFinalLyric },
    );
  }

  if (input.worshipFlowState === "SONG_END_PENDING") {
    const matchesCurrentSong = input.currentSongId !== null
      && input.currentSongId !== undefined
      && input.candidateSongId === input.currentSongId;

    if (!matchesCurrentSong) {
      return createDecision(
        VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
        "Different song requires manual confirmation",
        { isFinalLyric },
      );
    }

    const candidate = createCandidate(
      input.previousCandidate,
      matchedIndex,
      controlRevision,
    );
    const pendingRequiredConfirmations = confidence >= 0.75 ? 1 : 2;
    const confirmed = candidate.confirmationCount >= pendingRequiredConfirmations;

    return createDecision(
      confirmed
        ? VOICE_FOLLOW_DECISIONS.HIGHLIGHT
        : VOICE_FOLLOW_DECISIONS.CONFIRM,
      confirmed
        ? "Current song resumed during end pending"
        : "Confirming current song during end pending",
      {
        nextCandidate: candidate,
        confirmationCount: candidate.confirmationCount,
        requiredConfirmations: pendingRequiredConfirmations,
        restoreSong: confirmed,
        isFinalLyric,
      },
    );
  }

  if (input.worshipFlowState === "SONG_END") {
    return createDecision(
      confidence < 0.75
        ? VOICE_FOLLOW_DECISIONS.IGNORE
        : VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
      confidence < 0.75
        ? "Song end ignores low confidence"
        : "Worship flow SONG_END blocks advance",
      { isFinalLyric },
    );
  }

  if (input.worshipFlowState === "PRAYER" || input.worshipFlowState === "TRANSITION") {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
      `Worship flow ${input.worshipFlowState} blocks advance`,
      { isFinalLyric },
    );
  }

  if (input.voiceFollowAutoMode !== true) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
      "Auto follow disabled",
      { isFinalLyric },
    );
  }

  if (
    matchedIndex === currentProjectedIndex
    || currentProjectedPageLineIndexes.includes(matchedIndex)
  ) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.HIGHLIGHT,
      "Already projected",
      { isFinalLyric },
    );
  }

  const candidate = createCandidate(
    input.previousCandidate,
    matchedIndex,
    controlRevision,
  );
  const distance = currentProjectedIndex === null
    ? null
    : matchedIndex - currentProjectedIndex;
  const protectedJump = Number.isFinite(distance) && (distance < 0 || distance > 3);
  const confirmationRequirement = requiredConfirmations(confidence, distance);

  if (candidate.confirmationCount < confirmationRequirement) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.CONFIRM,
      protectedJump
        ? "Waiting for protected jump confirmation"
        : "Waiting for repeated lyric confirmation",
      {
        nextCandidate: candidate,
        confirmationCount: candidate.confirmationCount,
        requiredConfirmations: confirmationRequirement,
        isFinalLyric,
      },
    );
  }

  const minimumStayTime = Math.max(0, toFiniteNumber(input.minimumStayTime, 0));
  const lastSuccessfulProjectionAt = toFiniteNumber(input.lastSuccessfulProjectionAt, 0);
  const now = toFiniteNumber(input.now, 0);
  const elapsed = Math.max(0, now - lastSuccessfulProjectionAt);

  if (lastSuccessfulProjectionAt > 0 && elapsed < minimumStayTime) {
    return createDecision(
      VOICE_FOLLOW_DECISIONS.HOLD,
      "Minimum stay time active",
      {
        nextCandidate: candidate,
        confirmationCount: candidate.confirmationCount,
        requiredConfirmations: confirmationRequirement,
        remainingStayTime: minimumStayTime - elapsed,
        isFinalLyric,
      },
    );
  }

  return createDecision(
    VOICE_FOLLOW_DECISIONS.ADVANCE,
    protectedJump ? "Protected jump confirmed" : "Normal forward movement",
    {
      nextCandidate: candidate,
      confirmationCount: candidate.confirmationCount,
      requiredConfirmations: confirmationRequirement,
      isFinalLyric,
    },
  );
}
