import test from "node:test";
import assert from "node:assert/strict";
import { createConsoleControllerAdapter } from "./consoleControllerAdapter.js";

test("console adapter translates legacy actions into v5 store actions", () => {
  const calls = [];
  const adapter = createConsoleControllerAdapter({
    dispatch(action) {
      calls.push(action);
    }
  });

  adapter.selectSongForPreview("song-2");
  adapter.projectPreviewToProgram();

  assert.deepEqual(calls[0], {
    type: "preview/setSceneRequest",
    payload: {
      kind: "lyric",
      songId: "song-2",
      pageIndex: 0
    }
  });
  assert.deepEqual(calls[1], {
    type: "program/projectPreview"
  });
});
