export const DEFAULT_VOICE_HIGHLIGHT_TIMEOUT = 3000;

export function isValidVoiceHighlightMatch(match = {}) {
  if (match.matchedIndex === null || match.matchedIndex === undefined || match.matchedIndex === "") {
    return false;
  }

  const matchedIndex = Number(match.matchedIndex);
  const confidence = Number(match.confidence);

  return Number.isInteger(matchedIndex)
    && matchedIndex >= 0
    && Number.isFinite(confidence)
    && confidence >= 0.6;
}

export function createVoiceHighlightController({
  timeoutMs = DEFAULT_VOICE_HIGHLIGHT_TIMEOUT,
  schedule,
  cancel,
  onChange,
}) {
  let timer = null;
  const normalizedTimeout = Number.isFinite(Number(timeoutMs))
    ? Math.max(0, Number(timeoutMs))
    : DEFAULT_VOICE_HIGHLIGHT_TIMEOUT;

  function cancelTimer() {
    if (timer !== null) {
      cancel(timer);
      timer = null;
    }
  }

  return {
    show(match) {
      if (!isValidVoiceHighlightMatch(match)) return false;

      cancelTimer();
      onChange(Number(match.matchedIndex));
      timer = schedule(() => {
        timer = null;
        onChange(null);
      }, normalizedTimeout);
      return true;
    },
    clear() {
      cancelTimer();
      onChange(null);
    },
    dispose() {
      cancelTimer();
    },
  };
}
