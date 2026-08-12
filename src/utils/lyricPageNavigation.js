export function resolveLyricPageNavigationTarget({
  direction = 0,
  lyricPageCount,
  selectedLyricPageIndex = null,
  previewState = {},
  projectionMode = "blank",
  projectedSongId = null,
  currentLyricPageIndex: requestedCurrentPageIndex,
  songId = null,
  currentPageIndex = 0,
  lyricPages = [],
  lyrics = []
} = {}) {
  if (Number.isFinite(Number(lyricPageCount))) {
    const pageCount = Math.max(Number(lyricPageCount) || 0, 0);
    if (pageCount === 0) return null;
    let basePageIndex = 0;
    if (Number.isInteger(selectedLyricPageIndex) && selectedLyricPageIndex >= 0) {
      basePageIndex = selectedLyricPageIndex;
    } else if (
      previewState?.mode === "lyric"
      && String(previewState?.songId) === String(songId)
      && Number.isInteger(previewState?.lyricPageIndex)
      && previewState.lyricPageIndex >= 0
    ) {
      basePageIndex = previewState.lyricPageIndex;
    } else if (
      projectionMode === "lyric"
      && String(projectedSongId) === String(songId)
      && Number.isInteger(requestedCurrentPageIndex)
      && requestedCurrentPageIndex >= 0
    ) {
      basePageIndex = requestedCurrentPageIndex;
    } else if (Number.isInteger(requestedCurrentPageIndex) && requestedCurrentPageIndex >= 0) {
      basePageIndex = requestedCurrentPageIndex;
    }
    basePageIndex = Math.min(basePageIndex, pageCount - 1);
    return {
      basePageIndex,
      targetPageIndex: Math.min(Math.max(basePageIndex + Math.sign(direction), 0), pageCount - 1)
    };
  }
  const pageCount = Array.isArray(lyricPages) && lyricPages.length > 0
    ? lyricPages.length
    : Math.max(Array.isArray(lyrics) ? lyrics.length : 0, 1);
  const safeCurrent = Math.min(Math.max(Number(currentPageIndex) || 0, 0), pageCount - 1);
  const targetPageIndex = Math.min(Math.max(safeCurrent + Math.sign(direction), 0), pageCount - 1);

  return {
    pageIndex: targetPageIndex,
    changed: targetPageIndex !== safeCurrent
  };
}

export function buildKeyboardLyricPageProjection({ lyrics = [], lyricPages = [], targetPageIndex = 0 } = {}) {
  if (!Array.isArray(lyricPages) || lyricPages.length === 0) return null;
  const safeTargetPageIndex = Math.min(Math.max(Number(targetPageIndex) || 0, 0), lyricPages.length - 1);
  const lineIndexes = Array.from(new Set(
    (lyricPages[safeTargetPageIndex]?.lineIndexes || [])
      .map(Number)
      .filter((index) => Number.isInteger(index) && index >= 0 && index < lyrics.length)
  ));
  return {
    targetPageIndex: safeTargetPageIndex,
    lineIndexes,
    lyricLines: lineIndexes.map((index) => String(lyrics[index] ?? ""))
  };
}
