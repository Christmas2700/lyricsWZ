export const REGISTER_SONGS = "resources/registerSongs";
export const SET_PREVIEW_SCENE_REQUEST = "preview/setSceneRequest";
export const SET_PROGRAM_SCENE_REQUEST = "program/setSceneRequest";
export const PROJECT_PREVIEW_TO_PROGRAM = "program/projectPreview";

export function registerSongs(songs) {
  return {
    type: REGISTER_SONGS,
    payload: Array.isArray(songs) ? songs : []
  };
}

export function setPreviewSceneRequest(sceneRequest) {
  return {
    type: SET_PREVIEW_SCENE_REQUEST,
    payload: sceneRequest
  };
}

export function setProgramSceneRequest(sceneRequest) {
  return {
    type: SET_PROGRAM_SCENE_REQUEST,
    payload: sceneRequest
  };
}

export function projectPreviewToProgram() {
  return {
    type: PROJECT_PREVIEW_TO_PROGRAM
  };
}
