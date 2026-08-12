export function cloneProjectionData(value) {
  if (value === null || value === undefined) return value;
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function cloneProjectionFields(source, fields) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};

  return Object.fromEntries(
    fields
      .filter((field) => source[field] !== undefined)
      .map((field) => [field, cloneProjectionData(source[field])])
  );
}

export function createProjectionLyricPageData(page) {
  return cloneProjectionFields(page, [
    "id",
    "startIndex",
    "lineIndexes",
    "lines",
    "elements",
    "sideImage",
    "lyricStyle"
  ]);
}

export function createProjectionPagePayloadData(pagePayload) {
  const projectionPayload = cloneProjectionFields(pagePayload, [
    "pageIndex",
    "pageLineIndexes",
    "lyricLines",
    "primaryLineIndex",
    "sideImage",
    "hasPageSideImage",
    "lyricText",
    "nextLyricText"
  ]);

  if (Array.isArray(pagePayload?.lyricPages)) {
    projectionPayload.lyricPages = pagePayload.lyricPages.map(createProjectionLyricPageData);
  }
  if (pagePayload?.lyricPage && typeof pagePayload.lyricPage === "object") {
    projectionPayload.lyricPage = createProjectionLyricPageData(pagePayload.lyricPage);
  }

  return projectionPayload;
}

export function createProjectionSongData(song) {
  const projectionSong = cloneProjectionFields(song, [
    "id",
    "title",
    "lyrics",
    "lyricStyle",
    "globalElements",
    "background",
    "lyricSideImage",
    "titleStyle"
  ]);

  if (Array.isArray(song?.lyricPages)) {
    projectionSong.lyricPages = song.lyricPages.map(createProjectionLyricPageData);
  }

  return projectionSong;
}

export function createProjectionSlideData(slide) {
  return cloneProjectionFields(slide, [
    "id",
    "title",
    "content",
    "displayMode",
    "background",
    "style",
    "elements",
    "textElements",
    "image"
  ]);
}

function withSnapshot(state, snapshot) {
  return {
    ...cloneProjectionData(state),
    snapshot: cloneProjectionData(snapshot)
  };
}

export function buildBlankProgramState({
  previousMode = "blank",
  previousSnapshot = null,
  fallbackBackground = null,
  fallbackRhythm = null
} = {}) {
  return withSnapshot(
    {
      mode: "blank",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      lyricLines: [],
      slideIndex: null
    },
    {
      mode: "blank",
      previousMode,
      previousSnapshot,
      background: fallbackBackground,
      rhythm: fallbackRhythm
    }
  );
}

export function buildCountdownProgramState({ countdownSettings } = {}) {
  return withSnapshot(
    {
      mode: "countdown",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      lyricLines: [],
      slideIndex: null
    },
    {
      mode: "countdown",
      countdownSettings
    }
  );
}

export function buildLyricProgramState({
  song,
  pagePayload = {},
  lyricLines = [],
  displayStyle,
  rhythm,
  now = Date.now
} = {}) {
  const projectionSong = createProjectionSongData(song);
  const projectionPagePayload = createProjectionPagePayloadData(pagePayload);
  return withSnapshot(
    {
      mode: "lyric",
      songId: song?.id ?? null,
      lyricIndex: pagePayload.primaryLineIndex ?? -1,
      lyricPageIndex: pagePayload.pageIndex ?? -1,
      lyricPageLineIndexes: pagePayload.pageLineIndexes || [],
      lyricLines,
      lyricText: lyricLines[0] || pagePayload.lyricText || "",
      nextLyricText: pagePayload.nextLyricText || "",
      slideIndex: null
    },
    {
      mode: "lyric",
      song: projectionSong,
      pagePayload: projectionPagePayload,
      displayStyle,
      rhythm
      ,renderedAt: now()
    }
  );
}

export function buildSlideProgramState({
  slide,
  slideIndex = 0,
  displayStyle,
  background = slide?.background,
  style = slide?.style || displayStyle,
  now = Date.now
} = {}) {
  const projectionSlide = createProjectionSlideData(slide);
  return withSnapshot(
    {
      mode: "slide",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      lyricLines: [],
      slideIndex
    },
    {
      mode: "slide",
      type: "slidePage",
      slide: createProjectionSlideData(projectionSlide),
      page: createProjectionSlideData(projectionSlide),
      pageTitle: projectionSlide.title || "",
      content: projectionSlide.content || "",
      background: cloneProjectionData(background),
      style: cloneProjectionData(style),
      displayStyle,
      renderedAt: now()
    }
  );
}

export function buildSongTitleProgramState({ song, displayStyle, now = Date.now } = {}) {
  const projectionSong = createProjectionSongData(song);
  return withSnapshot(
    {
      mode: "songTitle",
      songId: song?.id ?? null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      lyricLines: [],
      slideIndex: null
    },
    {
      mode: "songTitle",
      song: projectionSong,
      displayStyle,
      renderedAt: now()
    }
  );
}

export function hydrateProgramSnapshotFromSavedState(savedState = {}) {
  return savedState?.programSnapshot || savedState?.snapshot || null;
}
