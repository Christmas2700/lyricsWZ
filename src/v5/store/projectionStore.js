import {
  PROJECT_PREVIEW_TO_PROGRAM,
  REGISTER_SONGS,
  SET_PREVIEW_SCENE_REQUEST,
  SET_PROGRAM_SCENE_REQUEST
} from "./actions.js";

export function createProjectionStore(initialState = createInitialProjectionState()) {
  let state = normalizeProjectionState(initialState);
  const listeners = new Set();

  return {
    getState() {
      return state;
    },
    dispatch(action) {
      state = reduceProjectionState(state, action);

      for (const listener of listeners) {
        listener(state, action);
      }

      return action;
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }
  };
}

export function createInitialProjectionState() {
  return {
    session: {
      activeOutputMode: "program",
      currentContentType: "blank",
      selectedSongId: null,
      selectedSlideGroupId: null,
      selectedSlideId: null
    },
    preview: {
      sceneRequest: { kind: "blank" }
    },
    program: {
      sceneRequest: { kind: "blank" }
    },
    resources: {
      songs: [],
      slideGroups: [],
      mediaAssets: []
    },
    styles: {
      lyric: {},
      slide: {},
      countdown: {},
      globalSafeArea: {}
    },
    runtime: {
      countdown: {},
      projection: {
        connected: false
      }
    }
  };
}

export function reduceProjectionState(state = createInitialProjectionState(), action = {}) {
  switch (action.type) {
    case REGISTER_SONGS: {
      const safeState = ensureProjectionState(state);

      return {
        ...safeState,
        resources: {
          ...safeState.resources,
          songs: cloneProjectionValue(Array.isArray(action.payload) ? action.payload : [])
        }
      };
    }

    case SET_PREVIEW_SCENE_REQUEST: {
      const safeState = ensureProjectionState(state);

      return {
        ...safeState,
        preview: {
          ...safeState.preview,
          sceneRequest: cloneSceneRequest(action.payload)
        }
      };
    }

    case SET_PROGRAM_SCENE_REQUEST: {
      const safeState = ensureProjectionState(state);

      return {
        ...safeState,
        program: {
          ...safeState.program,
          sceneRequest: cloneSceneRequest(action.payload)
        }
      };
    }

    case PROJECT_PREVIEW_TO_PROGRAM: {
      const safeState = ensureProjectionState(state);

      return {
        ...safeState,
        program: {
          ...safeState.program,
          sceneRequest: cloneSceneRequest(safeState.preview.sceneRequest)
        }
      };
    }

    default:
      return state;
  }
}

function ensureProjectionState(state) {
  return isProjectionStateReady(state) ? state : normalizeProjectionState(state);
}

function normalizeProjectionState(state = {}) {
  const safeState = isRecord(state) ? state : {};
  const defaults = createInitialProjectionState();

  return {
    ...safeState,
    session: {
      ...defaults.session,
      ...normalizeRecord(safeState.session)
    },
    preview: {
      ...defaults.preview,
      ...normalizeRecord(safeState.preview),
      sceneRequest: cloneSceneRequest(safeState.preview?.sceneRequest)
    },
    program: {
      ...defaults.program,
      ...normalizeRecord(safeState.program),
      sceneRequest: cloneSceneRequest(safeState.program?.sceneRequest)
    },
    resources: {
      ...defaults.resources,
      ...normalizeRecord(safeState.resources),
      songs: cloneProjectionValue(
        Array.isArray(safeState.resources?.songs) ? safeState.resources.songs : defaults.resources.songs
      ),
      slideGroups: cloneProjectionValue(
        Array.isArray(safeState.resources?.slideGroups)
          ? safeState.resources.slideGroups
          : defaults.resources.slideGroups
      ),
      mediaAssets: cloneProjectionValue(
        Array.isArray(safeState.resources?.mediaAssets)
          ? safeState.resources.mediaAssets
          : defaults.resources.mediaAssets
      )
    },
    styles: {
      ...defaults.styles,
      ...normalizeRecord(safeState.styles),
      lyric: normalizeRecord(safeState.styles?.lyric),
      slide: normalizeRecord(safeState.styles?.slide),
      countdown: normalizeRecord(safeState.styles?.countdown),
      globalSafeArea: normalizeRecord(safeState.styles?.globalSafeArea)
    },
    runtime: {
      ...defaults.runtime,
      ...normalizeRecord(safeState.runtime),
      countdown: normalizeRecord(safeState.runtime?.countdown),
      projection: {
        ...defaults.runtime.projection,
        ...normalizeRecord(safeState.runtime?.projection)
      }
    }
  };
}

function cloneSceneRequest(sceneRequest) {
  const safeSceneRequest = sceneRequest ?? createBlankSceneRequest();

  return cloneProjectionValue(safeSceneRequest);
}

function createBlankSceneRequest() {
  return { kind: "blank" };
}

function cloneProjectionValue(value) {
  if (Array.isArray(value)) {
    return value.map(cloneProjectionValue);
  }

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [key, cloneProjectionValue(nestedValue)])
    );
  }

  return value;
}

function normalizeRecord(value) {
  return isRecord(value) ? value : {};
}

function isProjectionStateReady(state) {
  return (
    isRecord(state) &&
    isRecord(state.session) &&
    isRecord(state.preview) &&
    isRecord(state.preview.sceneRequest) &&
    isRecord(state.program) &&
    isRecord(state.program.sceneRequest) &&
    isRecord(state.resources) &&
    Array.isArray(state.resources.songs) &&
    Array.isArray(state.resources.slideGroups) &&
    Array.isArray(state.resources.mediaAssets) &&
    isRecord(state.styles) &&
    isRecord(state.styles.lyric) &&
    isRecord(state.styles.slide) &&
    isRecord(state.styles.countdown) &&
    isRecord(state.styles.globalSafeArea) &&
    isRecord(state.runtime) &&
    isRecord(state.runtime.countdown) &&
    isRecord(state.runtime.projection)
  );
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
