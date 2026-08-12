export function splitEditableLines(text) {
  return String(text ?? "")
    .replaceAll("\r", "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function replaceLyricPageText({
  lyrics = [],
  pages = [],
  pageIndex = 0,
  text = ""
} = {}) {
  const sourceLyrics = Array.isArray(lyrics) ? lyrics : [];
  const sourcePages = Array.isArray(pages) ? pages : [];
  const activePageIndex = normalizePageIndex(pageIndex, sourcePages.length);
  const activePage = sourcePages[activePageIndex] ?? {};
  const selectedIndexes = normalizeLineIndexes(
    activePage.lineIndexes,
    sourceLyrics.length,
    activePage.startIndex
  );
  const selectedSet = new Set(selectedIndexes);
  const editedLines = splitEditableLines(text);
  const oldToNew = new Map();
  const editedPageIndexes = [];
  const nextLyrics = [];
  const lastSelectedIndex = selectedIndexes.at(-1);

  if (selectedIndexes.length === 0) {
    const insertionIndex = clampInteger(activePage.startIndex, 0, sourceLyrics.length, sourceLyrics.length);
    for (let oldIndex = 0; oldIndex <= sourceLyrics.length; oldIndex += 1) {
      if (oldIndex === insertionIndex) {
        for (const line of editedLines) {
          editedPageIndexes.push(nextLyrics.length);
          nextLyrics.push(line);
        }
      }
      if (oldIndex < sourceLyrics.length) {
        oldToNew.set(oldIndex, nextLyrics.length);
        nextLyrics.push(sourceLyrics[oldIndex]);
      }
    }
  } else {
    for (let oldIndex = 0; oldIndex < sourceLyrics.length; oldIndex += 1) {
      if (!selectedSet.has(oldIndex)) {
        oldToNew.set(oldIndex, nextLyrics.length);
        nextLyrics.push(sourceLyrics[oldIndex]);
        continue;
      }

      const selectedOffset = selectedIndexes.indexOf(oldIndex);
      if (selectedOffset < editedLines.length) {
        oldToNew.set(oldIndex, nextLyrics.length);
        editedPageIndexes.push(nextLyrics.length);
        nextLyrics.push(editedLines[selectedOffset]);
      }
      if (oldIndex === lastSelectedIndex && editedLines.length > selectedIndexes.length) {
        for (const line of editedLines.slice(selectedIndexes.length)) {
          editedPageIndexes.push(nextLyrics.length);
          nextLyrics.push(line);
        }
      }
    }
  }

  const resolvedLyrics = arraysEqual(nextLyrics, sourceLyrics) ? sourceLyrics : nextLyrics;
  let pagesChanged = false;
  const nextPages = sourcePages.map((page, index) => {
    const currentIndexes = Array.isArray(page?.lineIndexes) ? page.lineIndexes : [];
    const nextIndexes = index === activePageIndex
      ? editedPageIndexes
      : currentIndexes
        .map((lineIndex) => oldToNew.get(Number(lineIndex)))
        .filter(Number.isInteger);
    const nextStartIndex = nextIndexes[0] ?? page?.startIndex;
    if (
      arraysEqual(nextIndexes, currentIndexes)
      && nextStartIndex === page?.startIndex
    ) {
      return page;
    }
    pagesChanged = true;
    return {
      ...page,
      startIndex: nextStartIndex,
      lineIndexes: nextIndexes
    };
  });

  return {
    lyrics: resolvedLyrics,
    pages: pagesChanged ? nextPages : sourcePages,
    activePageIndex
  };
}

export function maskDeferredTextInWorkspace(workspace, transaction) {
  if (!isRecord(workspace) || !isRecord(transaction)) return workspace;
  const { adapterKey, target = {}, beforePersistedValue } = transaction;

  if (adapterKey === "lyric" || adapterKey?.startsWith?.("lyric-element:")) {
    return updateSong(workspace, target.songId, (song) => ({
      ...song,
      lyrics: Array.isArray(beforePersistedValue?.lyrics)
        ? beforePersistedValue.lyrics
        : song.lyrics,
      lyricPages: Array.isArray(beforePersistedValue?.lyricPages)
        ? beforePersistedValue.lyricPages
        : song.lyricPages
    }));
  }
  if (adapterKey === "song-title" || adapterKey === "song-tag") {
    const field = adapterKey === "song-title" ? "title" : "tag";
    return updateSong(workspace, target.songId, (song) => ({
      ...song,
      [field]: String(beforePersistedValue ?? "")
    }));
  }
  if (adapterKey === "slide-title" || adapterKey === "slide-content") {
    const field = adapterKey === "slide-title" ? "title" : "content";
    return updateSlide(workspace, target.slideId, (slide) => ({
      ...slide,
      [field]: String(beforePersistedValue ?? "")
    }));
  }
  if (typeof adapterKey === "string" && adapterKey.startsWith("slide-text:")) {
    return updateSlide(workspace, target.slideId, (slide) => ({
      ...slide,
      textElements: Array.isArray(slide.textElements)
        ? slide.textElements.map((element) => element?.id === target.textElementId
          ? { ...element, text: String(beforePersistedValue ?? "") }
          : element
        )
        : slide.textElements
    }));
  }
  if (typeof adapterKey === "string" && adapterKey.startsWith("slide-element:")) {
    return updateSlide(workspace, target.slideId, (slide) => ({
      ...slide,
      elements: Array.isArray(slide.elements)
        ? slide.elements.map((element) => element?.id === target.elementId
          ? { ...element, text: String(beforePersistedValue ?? "") }
          : element
        )
        : slide.elements
    }));
  }
  if (adapterKey === "slide-group-title") {
    return updateSlideGroup(workspace, target.groupId, (group) => ({
      ...group,
      title: String(beforePersistedValue ?? "")
    }));
  }
  return workspace;
}

function updateSong(workspace, songId, updater) {
  const songs = updateArrayItem(workspace.songs, (song) => sameId(song?.id, songId), updater);
  return songs === workspace.songs ? workspace : { ...workspace, songs };
}

function updateSlideGroup(workspace, groupId, updater) {
  const slideGroups = updateArrayItem(
    workspace.slideGroups,
    (group) => sameId(group?.id, groupId),
    updater
  );
  return slideGroups === workspace.slideGroups ? workspace : { ...workspace, slideGroups };
}

function updateSlide(workspace, slideId, updater) {
  let groupsChanged = false;
  const slideGroups = Array.isArray(workspace.slideGroups)
    ? workspace.slideGroups.map((group) => {
        const pages = updateArrayItem(group?.pages, (page) => sameId(page?.id, slideId), updater);
        if (pages === group?.pages) return group;
        groupsChanged = true;
        return { ...group, pages };
      })
    : workspace.slideGroups;
  const slides = updateArrayItem(workspace.slides, (slide) => sameId(slide?.id, slideId), updater);
  if (!groupsChanged && slides === workspace.slides) return workspace;
  return {
    ...workspace,
    ...(groupsChanged ? { slideGroups } : {}),
    ...(slides !== workspace.slides ? { slides } : {})
  };
}

function updateArrayItem(items, predicate, updater) {
  if (!Array.isArray(items)) return items;
  let changed = false;
  const nextItems = items.map((item) => {
    if (!predicate(item)) return item;
    changed = true;
    return updater(item);
  });
  return changed ? nextItems : items;
}

function normalizePageIndex(value, pageCount) {
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index >= pageCount) return 0;
  return index;
}

function normalizeLineIndexes(indexes, lyricCount, fallbackStartIndex) {
  const normalized = Array.isArray(indexes)
    ? indexes
      .map(Number)
      .filter((index) => Number.isInteger(index) && index >= 0 && index < lyricCount)
    : [];
  const unique = [...new Set(normalized)].sort((left, right) => left - right);
  if (unique.length > 0) return unique;
  const fallback = Number(fallbackStartIndex);
  return Number.isInteger(fallback) && fallback >= 0 && fallback < lyricCount
    ? [fallback]
    : [];
}

function arraysEqual(left, right) {
  return left === right || (
    Array.isArray(left)
    && Array.isArray(right)
    && left.length === right.length
    && left.every((value, index) => value === right[index])
  );
}

function clampInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.min(maximum, Math.max(minimum, number));
}

function sameId(left, right) {
  return left === right || String(left ?? "") === String(right ?? "");
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
