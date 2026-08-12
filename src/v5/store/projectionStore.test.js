import test from "node:test";
import assert from "node:assert/strict";
import { createProjectionStore, reduceProjectionState } from "./projectionStore.js";
import {
  projectPreviewToProgram,
  registerSongs,
  setPreviewSceneRequest,
  setProgramSceneRequest
} from "./actions.js";
import {
  BLANK_SCENE_REQUEST,
  EMPTY_SONGS,
  selectPreviewSceneRequest,
  selectProgramSceneRequest,
  selectRegisteredSongs
} from "./selectors.js";

test("projection store keeps program authoritative and preview sandboxed", () => {
  const store = createProjectionStore();

  store.dispatch(registerSongs([{ id: "song-1", title: "Grace" }]));
  store.dispatch(setProgramSceneRequest({ kind: "slide", slideId: "slide-1" }));
  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 0 }));

  const state = store.getState();

  assert.deepEqual(state.program.sceneRequest, { kind: "slide", slideId: "slide-1" });
  assert.deepEqual(state.preview.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 0
  });
  assert.equal("sceneRequest" in state.runtime.projection, false);
});

test("projecting preview to program copies the scene request instead of sharing identity", () => {
  const store = createProjectionStore();
  const request = { kind: "lyric", songId: "song-1", pageIndex: 0 };

  store.dispatch(setPreviewSceneRequest(request));
  store.dispatch(projectPreviewToProgram());

  const state = store.getState();

  assert.deepEqual(state.program.sceneRequest, request);
  assert.notEqual(state.preview.sceneRequest, request);
  assert.notEqual(state.program.sceneRequest, request);
  assert.notEqual(state.program.sceneRequest, state.preview.sceneRequest);
});

test("later preview edits do not mutate the projected program scene", () => {
  const store = createProjectionStore();

  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 0 }));
  store.dispatch(projectPreviewToProgram());
  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 1 }));

  const state = store.getState();

  assert.deepEqual(state.program.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 0
  });
  assert.deepEqual(state.preview.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 1
  });
  assert.notEqual(state.program.sceneRequest, state.preview.sceneRequest);
});

test("projection store normalizes partial initial state safely", () => {
  const store = createProjectionStore({});

  store.dispatch(registerSongs([{ id: "song-1", title: "Grace" }]));
  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 0 }));
  store.dispatch(setProgramSceneRequest({ kind: "slide", slideId: "slide-1" }));

  const state = store.getState();

  assert.equal(state.session.activeOutputMode, "program");
  assert.deepEqual(state.preview.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 0
  });
  assert.deepEqual(state.program.sceneRequest, { kind: "slide", slideId: "slide-1" });
  assert.deepEqual(state.resources.songs, [{ id: "song-1", title: "Grace" }]);
  assert.deepEqual(state.styles.globalSafeArea, {});
  assert.equal(state.runtime.projection.connected, false);
  assert.equal("sceneRequest" in state.runtime.projection, false);
});

test("selectors reuse a shared blank scene fallback for missing state", () => {
  assert.equal(selectPreviewSceneRequest(undefined), BLANK_SCENE_REQUEST);
  assert.equal(selectProgramSceneRequest({}), BLANK_SCENE_REQUEST);
  assert.equal(selectPreviewSceneRequest({}), selectProgramSceneRequest({}));
  assert.equal(selectRegisteredSongs({}), EMPTY_SONGS);
  assert.equal(selectRegisteredSongs(undefined), EMPTY_SONGS);
  assert.deepEqual(selectRegisteredSongs({}), []);
});

test("unknown actions are true no-ops for state identity", () => {
  const store = createProjectionStore();
  const stateBefore = store.getState();

  store.dispatch({ type: "unknown/action" });

  assert.equal(store.getState(), stateBefore);
});

test("unrelated dispatches preserve songs identity when songs do not change", () => {
  const store = createProjectionStore();

  store.dispatch(registerSongs([{ id: "song-1", title: "Grace" }]));

  const songsBefore = store.getState().resources.songs;
  const resourcesBefore = store.getState().resources;

  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 0 }));

  const stateAfter = store.getState();

  assert.equal(stateAfter.resources.songs, songsBefore);
  assert.equal(stateAfter.resources, resourcesBefore);
});

test("exported reducer safely projects preview to program from partial state input", () => {
  const reducedState = reduceProjectionState({}, projectPreviewToProgram());

  assert.deepEqual(reducedState.preview.sceneRequest, { kind: "blank" });
  assert.deepEqual(reducedState.program.sceneRequest, { kind: "blank" });
  assert.equal("sceneRequest" in reducedState.runtime.projection, false);
});
