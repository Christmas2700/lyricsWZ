import {
  projectPreviewToProgram,
  setPreviewSceneRequest
} from "../../store/actions.js";

export function createConsoleControllerAdapter({ dispatch }) {
  return {
    selectSongForPreview(songId) {
      dispatch(setPreviewSceneRequest({ kind: "lyric", songId, pageIndex: 0 }));
    },
    projectPreviewToProgram() {
      dispatch(projectPreviewToProgram());
    }
  };
}
