export const BLANK_SCENE_REQUEST = Object.freeze({ kind: "blank" });
export const EMPTY_SONGS = Object.freeze([]);

export function selectProgramSceneRequest(state) {
  return state?.program?.sceneRequest ?? BLANK_SCENE_REQUEST;
}

export function selectPreviewSceneRequest(state) {
  return state?.preview?.sceneRequest ?? BLANK_SCENE_REQUEST;
}

export function selectRegisteredSongs(state) {
  return Array.isArray(state?.resources?.songs) ? state.resources.songs : EMPTY_SONGS;
}
