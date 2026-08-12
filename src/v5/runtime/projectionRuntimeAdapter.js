import { createGlobalStageEngine } from "../stage/stageEngine.js";
import { createGlobalRenderScheduler } from "../render/renderScheduler.js";
import { sanitizeJsonValue } from "../stage/stageLayout.js";
import { createProjectionStore } from "../store/projectionStore.js";
import {
  selectPreviewSceneRequest,
  selectProgramSceneRequest
} from "../store/selectors.js";
import {
  createProjectionPagePayloadData,
  createProjectionSlideData,
  createProjectionSongData
} from "../../utils/projectionSnapshot.js";

const BLANK_SCENE_REQUEST = Object.freeze({ kind: "blank" });
let defaultStageEngine = null;
let defaultRenderScheduler = null;

export function legacyProjectionStateToSceneRequest(legacyState) {
  const state = isRecord(legacyState) ? legacyState : {};
  const mode = typeof state.mode === "string" ? state.mode : "";

  switch (mode) {
    case "blank":
      return createBlankSceneRequest(state);
    case "countdown":
      return createCountdownSceneRequest(state);
    case "lyric":
      return createLyricSceneRequest(state);
    case "slide":
      return createSlideSceneRequest(state);
    case "slideGroupTitle":
      return createSlideSceneRequest(state);
    case "songTitle":
      return createSongTitleSceneRequest(state);
    default:
      return createBlankSceneRequest();
  }
}

export function createRuntimeStateFromLegacyResources(resources = {}) {
  const safeResources = isRecord(resources) ? resources : {};

  return {
    resources: {
      songs: sanitizeProjectionSongs(safeResources.songs),
      slideGroups: sanitizeProjectionSlideGroups(safeResources.slideGroups),
      slides: sanitizeProjectionSlides(safeResources.slides)
    },
    styles: sanitizeJsonRecordOrDefault(safeResources.styles)
  };
}

export async function renderLegacyProjectionOutput({
  source,
  legacyState,
  resources,
  stageEngine,
  renderScheduler
} = {}) {
  const normalizedSource = normalizeOutputSource(source);
  const sceneRequest = legacyProjectionStateToSceneRequest(legacyState);
  const runtimeState = createRuntimeStateFromLegacyResources(resources);
  runtimeState.outputSettings = sanitizeJsonRecordOrDefault(legacyState?.outputSettings);
  const store = createProjectionStore(
    createStoreStateForLegacySceneRequest({
      source: normalizedSource,
      sceneRequest,
      runtimeState
    })
  );

  return renderProjectionStoreOutput({
    source: normalizedSource,
    store,
    stageEngine,
    renderScheduler
  });
}

export async function renderProjectionStoreOutput({
  source,
  store,
  stageEngine,
  renderScheduler
} = {}) {
  if (!store || typeof store.getState !== "function") {
    throw new TypeError("renderProjectionStoreOutput requires a store with getState().");
  }

  const normalizedSource = normalizeOutputSource(source);
  const state = store.getState();
  const sceneRequest =
    normalizedSource === "preview"
      ? selectPreviewSceneRequest(state)
      : selectProgramSceneRequest(state);

  return renderSceneRequest({
    source: normalizedSource,
    sceneRequest,
    state,
    stageEngine,
    renderScheduler
  });
}

export function recoverProjectionMirrorOutput({ renderScheduler } = {}) {
  const scheduler = renderScheduler ?? ensureDefaultRenderScheduler();

  if (typeof scheduler.getLatestCompleted !== "function") {
    return null;
  }

  const latestProgramRender = scheduler.getLatestCompleted("program");

  if (!latestProgramRender) {
    return null;
  }

  return {
    source: "program",
    snapshot: latestProgramRender.snapshot,
    renderResult: latestProgramRender.renderResult
  };
}

function createBlankSceneRequest(state) {
  const background = isRecord(state?.snapshot?.background)
    ? state.snapshot.background
    : isRecord(state?.background)
      ? state.background
      : null;

  return withLegacyRhythm({
    ...BLANK_SCENE_REQUEST,
    ...(background ? { background: sanitizeJsonValue(background) } : {})
  }, state);
}

function createStoreStateForLegacySceneRequest({
  source,
  sceneRequest,
  runtimeState
}) {
  const safeRuntimeState = isRecord(runtimeState) ? runtimeState : {};
  const safeResources = isRecord(safeRuntimeState.resources)
    ? safeRuntimeState.resources
    : {};
  const safeStyles = isRecord(safeRuntimeState.styles)
    ? safeRuntimeState.styles
    : {};

  return {
    preview: {
      sceneRequest: source === "preview" ? sceneRequest : createBlankSceneRequest()
    },
    program: {
      sceneRequest: source === "program" ? sceneRequest : createBlankSceneRequest()
    },
    resources: {
      songs: sanitizeJsonArray(safeResources.songs),
      slideGroups: sanitizeJsonArray(safeResources.slideGroups),
      slides: sanitizeJsonArray(safeResources.slides)
    },
    styles: sanitizeJsonRecordOrDefault(safeStyles)
  };
}

function createCountdownSceneRequest(state) {
  const countdownSettings = isRecord(state.countdownSettings)
    ? state.countdownSettings
    : {};
  const snapshotSettings = isRecord(state.snapshot?.countdownSettings)
    ? state.snapshot.countdownSettings
    : {};

  return sanitizeSceneRequest({
    kind: "countdown",
    label: firstDefined(
      state.label,
      countdownSettings.label,
      snapshotSettings.label
    ),
    secondsRemaining: firstDefined(
      state.secondsRemaining,
      state.remainingSeconds,
      countdownSettings.secondsRemaining,
      countdownSettings.remainingSeconds,
      snapshotSettings.secondsRemaining,
      snapshotSettings.remainingSeconds
    )
  });
}

function createLyricSceneRequest(state) {
  if (isRecord(state.snapshot?.pagePayload)) {
    return sanitizeSceneRequest(withLegacyRhythm({
      kind: "legacySnapshot",
      mode: "lyric",
      snapshot: createProjectionLyricSnapshot(state.snapshot)
    }, state));
  }

  const explicitLyricLines = normalizeTextArray(state.lyricLines);

  if (explicitLyricLines.length > 0) {
    return sanitizeSceneRequest(withLegacyRhythm({
      kind: "legacySnapshot",
      mode: "lyric",
      snapshot: {
        pagePayload: {
          pageIndex: Number.isInteger(state.lyricPageIndex) ? state.lyricPageIndex : -1,
          pageLineIndexes: normalizeIndexArray(
            firstArray(state.lyricPageLineIndexes, state.lineIndexes)
          ),
          lyricLines: explicitLyricLines,
          lyricText: firstString(state.lyricText, explicitLyricLines[0]) || "",
          nextLyricText: firstString(state.nextLyricText, explicitLyricLines[1]) || ""
        }
      }
    }, state));
  }

  return sanitizeSceneRequest(withLegacyRhythm({
    kind: "lyric",
    songId: firstString(state.songId, state.snapshot?.song?.id),
    pageIndex: normalizeIndex(state.lyricPageIndex)
  }, state));
}

function withLegacyRhythm(sceneRequest, state) {
  const rhythm = isRecord(state?.rhythm)
    ? state.rhythm
    : isRecord(state?.snapshot?.rhythm)
      ? state.snapshot.rhythm
      : null;

  if (!rhythm) {
    return sceneRequest;
  }

  return {
    ...sceneRequest,
    rhythm: sanitizeJsonValue(rhythm)
  };
}

function createSlideSceneRequest(state) {
  if (isRecord(state.snapshot?.page) || isRecord(state.snapshot?.slide)) {
    return sanitizeSceneRequest({
      kind: "legacySnapshot",
      mode: "slide",
      snapshot: createProjectionSlideSnapshot(state.snapshot)
    });
  }

  const slideId = firstString(
    state.slideId,
    state.snapshot?.page?.id,
    state.snapshot?.slide?.id
  );

  if (slideId) {
    return sanitizeSceneRequest({
      kind: "slide",
      slideId
    });
  }

  return sanitizeSceneRequest({
    kind: "slide",
    slideIndex: normalizeIndex(state.slideIndex)
  });
}

function createSongTitleSceneRequest(state) {
  if (isRecord(state.snapshot)) {
    return sanitizeSceneRequest({
      kind: "legacySnapshot",
      mode: "songTitle",
      snapshot: createProjectionSongTitleSnapshot(state.snapshot)
    });
  }

  if (isRecord(state.externalSong)) {
    return sanitizeSceneRequest({
      kind: "legacySnapshot",
      mode: "songTitle",
      snapshot: {
        song: createProjectionSongData(state.externalSong)
      }
    });
  }

  return sanitizeSceneRequest({
    kind: "songTitle",
    songId: firstString(state.songId, state.externalSong?.id)
  });
}

async function renderSceneRequest({
  source,
  sceneRequest,
  state,
  stageEngine,
  renderScheduler
}) {
  const engine = stageEngine ?? ensureDefaultStageEngine();
  const scheduler = renderScheduler ?? ensureDefaultRenderScheduler();
  const snapshot = engine.compute({
    source,
    sceneRequest,
    state
  });
  const renderResult = await scheduler.enqueue(snapshot);

  return {
    sceneRequest,
    snapshot,
    renderResult
  };
}

function ensureDefaultStageEngine() {
  if (!defaultStageEngine) {
    defaultStageEngine = createGlobalStageEngine();
  }

  return defaultStageEngine;
}

function ensureDefaultRenderScheduler() {
  if (!defaultRenderScheduler) {
    defaultRenderScheduler = createGlobalRenderScheduler();
  }

  return defaultRenderScheduler;
}

function normalizeOutputSource(source) {
  return source === "preview" ? "preview" : "program";
}

function sanitizeSceneRequest(sceneRequest) {
  return sanitizeJsonValue(sceneRequest);
}

function sanitizeJsonArray(value) {
  return Array.isArray(value) ? sanitizeJsonValue(value) : [];
}

function sanitizeProjectionSongs(songs) {
  return sanitizeJsonArray(
    Array.isArray(songs) ? songs.map(createProjectionSongData) : []
  );
}

function sanitizeProjectionSlides(slides) {
  return sanitizeJsonArray(
    Array.isArray(slides) ? slides.map(createProjectionSlideData) : []
  );
}

function sanitizeProjectionSlideGroups(groups) {
  if (!Array.isArray(groups)) return [];

  return sanitizeJsonArray(groups.map((group) => ({
    ...(group?.id === undefined ? {} : { id: group.id }),
    pages: Array.isArray(group?.pages)
      ? group.pages.map(createProjectionSlideData)
      : []
  })));
}

function createProjectionSongTitleSnapshot(snapshot) {
  return {
    ...(snapshot?.mode === undefined
      ? {}
      : { mode: sanitizeJsonValue(snapshot.mode) }),
    song: createProjectionSongData(snapshot?.song),
    ...(snapshot?.displayStyle === undefined
      ? {}
      : { displayStyle: sanitizeJsonValue(snapshot.displayStyle) }),
    ...(snapshot?.renderedAt === undefined
      ? {}
      : { renderedAt: sanitizeJsonValue(snapshot.renderedAt) })
  };
}

function createProjectionLyricSnapshot(snapshot) {
  return {
    ...(snapshot?.mode === undefined
      ? {}
      : { mode: sanitizeJsonValue(snapshot.mode) }),
    song: createProjectionSongData(snapshot?.song),
    pagePayload: createProjectionPagePayloadData(snapshot?.pagePayload),
    ...(snapshot?.displayStyle === undefined
      ? {}
      : { displayStyle: sanitizeJsonValue(snapshot.displayStyle) }),
    ...(snapshot?.rhythm === undefined
      ? {}
      : { rhythm: sanitizeJsonValue(snapshot.rhythm) }),
    ...(snapshot?.renderedAt === undefined
      ? {}
      : { renderedAt: sanitizeJsonValue(snapshot.renderedAt) })
  };
}

function createProjectionSlideSnapshot(snapshot) {
  const page = isRecord(snapshot?.page)
    ? createProjectionSlideData(snapshot.page)
    : null;
  const slide = isRecord(snapshot?.slide)
    ? createProjectionSlideData(snapshot.slide)
    : null;

  return {
    ...(snapshot?.mode === undefined
      ? {}
      : { mode: sanitizeJsonValue(snapshot.mode) }),
    ...(page === null ? {} : { page }),
    ...(slide === null ? {} : { slide }),
    ...(snapshot?.pageTitle === undefined
      ? {}
      : { pageTitle: sanitizeJsonValue(snapshot.pageTitle) }),
    ...(snapshot?.content === undefined
      ? {}
      : { content: sanitizeJsonValue(snapshot.content) }),
    ...(snapshot?.background === undefined
      ? {}
      : { background: sanitizeJsonValue(snapshot.background) }),
    ...(snapshot?.style === undefined
      ? {}
      : { style: sanitizeJsonValue(snapshot.style) }),
    ...(snapshot?.displayStyle === undefined
      ? {}
      : { displayStyle: sanitizeJsonValue(snapshot.displayStyle) }),
    ...(snapshot?.renderedAt === undefined
      ? {}
      : { renderedAt: sanitizeJsonValue(snapshot.renderedAt) })
  };
}

function sanitizeJsonRecordOrDefault(value) {
  const sanitizedValue = sanitizeJsonValue(value);

  return isRecord(sanitizedValue) ? sanitizedValue : {};
}

function normalizeIndex(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined);
}

function firstString(...values) {
  return values.find((value) => typeof value === "string" && value.length > 0) ?? null;
}

function firstArray(...values) {
  return values.find((value) => Array.isArray(value)) ?? [];
}

function normalizeTextArray(value) {
  return Array.isArray(value)
    ? value
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter((item) => item.length > 0)
    : [];
}

function normalizeIndexArray(value) {
  return Array.isArray(value)
    ? value
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item >= 0)
    : [];
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
