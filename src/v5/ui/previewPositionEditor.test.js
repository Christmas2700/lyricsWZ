import test from "node:test";
import assert from "node:assert/strict";

import {
  clampCenterToVisibleGlyphs,
  clientDeltaToStageDelta,
  clientPointToStagePoint,
  createPositionHistory,
  createPositionSaveScheduler,
  createPreviewPositionLegacyState,
  createPreviewTextInteractionState,
  calculateProportionalElementResize,
  calculateProportionalImageResize,
  getEditablePreviewNodes,
  getPreviewHitZIndex,
  percentToStageCenter,
  snapCenterToStageCenter,
  stageCenterToPercent,
  transitionPreviewTextInteraction
} from "./previewPositionEditor.js";

test("four-corner element resize keeps the opposite corner fixed and preserves ratio", () => {
  const resized = calculateProportionalElementResize({
    center: { x: 500, y: 300 },
    width: 400,
    height: 200,
    handle: "nw",
    delta: { x: -100, y: -50 }
  });

  assert.deepEqual(resized, {
    center: { x: 450, y: 275 },
    width: 500,
    height: 250,
    scale: 1.25
  });
  assert.equal(resized.center.x + resized.width / 2, 700);
  assert.equal(resized.center.y + resized.height / 2, 400);
});

test("corner image resize keeps the opposite corner fixed and preserves aspect ratio", () => {
  const resized = calculateProportionalImageResize({
    center: { x: 960, y: 540 },
    width: 800,
    height: 450,
    handle: "se",
    delta: { x: 200, y: 112.5 }
  });

  assert.deepEqual(resized, {
    center: { x: 1060, y: 596.25 },
    width: 1000,
    height: 562.5,
    scale: 1.25
  });
  assert.equal(resized.width / resized.height, 16 / 9);
  assert.deepEqual(
    {
      x: resized.center.x - resized.width / 2,
      y: resized.center.y - resized.height / 2
    },
    { x: 560, y: 315 }
  );
});

test("edge image resize uses a uniform scale and never deforms the image", () => {
  const resized = calculateProportionalImageResize({
    center: { x: 960, y: 540 },
    width: 600,
    height: 800,
    handle: "e",
    delta: { x: 150, y: 300 }
  });

  assert.equal(resized.width, 750);
  assert.equal(resized.height, 1000);
  assert.equal(resized.width / resized.height, 0.75);
  assert.deepEqual(resized.center, { x: 1035, y: 540 });
});

test("image resize clamps both dimensions to a positive minimum", () => {
  const resized = calculateProportionalImageResize({
    center: { x: 200, y: 200 },
    width: 400,
    height: 200,
    handle: "nw",
    delta: { x: 1000, y: 1000 },
    minSize: 24
  });

  assert.equal(resized.width, 48);
  assert.equal(resized.height, 24);
  assert.equal(resized.scale, 0.12);
});

test("keeps an overlapping slide title hit region above slide content", () => {
  assert.ok(
    getPreviewHitZIndex({ kind: "text", role: "title" })
      > getPreviewHitZIndex({ kind: "text", role: "content" })
  );
});

test("adds the current lyric page style only to the Preview legacy snapshot", () => {
  const previewState = {
    mode: "lyric",
    songId: 10,
    lyricPageIndex: 0,
    lyricLines: ["first", "second"]
  };
  const lyricPage = {
    id: "page-1",
    lyricStyle: { lyricMain: { xPercent: 50, yPercent: 50 } }
  };

  const nextState = createPreviewPositionLegacyState(previewState, lyricPage);

  assert.notEqual(nextState, previewState);
  assert.deepEqual(nextState.snapshot.pagePayload.lyricPage, lyricPage);
  assert.deepEqual(nextState.snapshot.pagePayload.lyricLines, ["first", "second"]);
  assert.notEqual(nextState.snapshot.pagePayload.lyricLines, previewState.lyricLines);
  assert.equal(previewState.snapshot, undefined);
});

test("keeps the captured Preview lyric page when the editing resource changes", () => {
  const capturedPage = {
    id: "song-a-page-3",
    lyricStyle: { lyricMain: { xPercent: 58, yPercent: 64 } },
    sideImage: { enabled: true, url: "song-a.png" }
  };
  const previewState = {
    mode: "lyric",
    songId: "song-a",
    lyricPageIndex: 2,
    lyricLines: ["Song A page 3"],
    snapshot: {
      mode: "lyric",
      pagePayload: {
        lyricPage: capturedPage
      }
    }
  };
  const editingPage = {
    id: "song-b-page-1",
    lyricStyle: { lyricMain: { xPercent: 20, yPercent: 20 } },
    sideImage: { enabled: false, url: "" }
  };

  const nextState = createPreviewPositionLegacyState(previewState, editingPage);

  assert.deepEqual(nextState.snapshot.pagePayload.lyricPage, capturedPage);
  assert.notEqual(nextState.snapshot.pagePayload.lyricPage, capturedPage);
});

test("refreshes the captured Preview lyric page from the matching live resource", () => {
  const capturedPage = {
    id: "song-a-page-3",
    elements: [{
      id: "song-a-page-3-text",
      type: "text",
      role: "lyric",
      text: "Song A page 3",
      style: { xPercent: 25, yPercent: 30 }
    }]
  };
  const livePage = {
    ...capturedPage,
    elements: [{
      ...capturedPage.elements[0],
      style: { xPercent: 62, yPercent: 71 }
    }]
  };
  const previewState = {
    mode: "lyric",
    songId: "song-a",
    lyricPageIndex: 2,
    lyricLines: ["Song A page 3"],
    snapshot: {
      mode: "lyric",
      pagePayload: {
        lyricPage: capturedPage
      }
    }
  };

  const nextState = createPreviewPositionLegacyState(previewState, livePage);

  assert.deepEqual(nextState.snapshot.pagePayload.lyricPage, livePage);
  assert.notEqual(nextState.snapshot.pagePayload.lyricPage, livePage);
});

test("refreshes captured Preview song global elements from the matching live song", () => {
  const capturedGlobalElement = {
    id: "song-a-global-image-1",
    type: "image",
    source: { src: "old.png" },
    position: { xPercent: 20, yPercent: 30 }
  };
  const liveGlobalElement = {
    ...capturedGlobalElement,
    source: { src: "updated.png" },
    position: { xPercent: 62, yPercent: 71 }
  };
  const lyricPage = {
    id: "song-a-page-1",
    elements: [{
      id: "song-a-page-1-text",
      type: "text",
      role: "lyric",
      text: "Song A page 1",
      style: {}
    }]
  };
  const previewState = {
    mode: "lyric",
    songId: "song-a",
    lyricPageIndex: 0,
    lyricLines: ["Song A page 1"],
    snapshot: {
      mode: "lyric",
      song: {
        id: "song-a",
        title: "Captured title",
        globalElements: [capturedGlobalElement]
      },
      pagePayload: { lyricPage }
    }
  };
  const liveSong = {
    id: "song-a",
    globalElements: [liveGlobalElement]
  };

  const nextState = createPreviewPositionLegacyState(previewState, lyricPage, liveSong);

  assert.deepEqual(nextState.snapshot.song.globalElements, [liveGlobalElement]);
  assert.notEqual(nextState.snapshot.song.globalElements, liveSong.globalElements);
  assert.notEqual(nextState.snapshot.song.globalElements[0], liveGlobalElement);
  assert.equal(nextState.snapshot.song.title, "Captured title");
});

test("refreshes a promoted Preview image into the song layer without a page duplicate", () => {
  const localImage = {
    id: "song-a-page-1-image-1",
    type: "image",
    source: { src: "shared.png" }
  };
  const lyricText = {
    id: "song-a-page-1-text",
    type: "text",
    role: "lyric",
    text: "Song A page 1",
    style: {}
  };
  const capturedPage = {
    id: "song-a-page-1",
    elements: [lyricText, localImage]
  };
  const promotedImage = {
    ...localImage,
    id: "song-a-global-image-1"
  };
  const livePage = {
    ...capturedPage,
    elements: [lyricText]
  };
  const previewState = {
    mode: "lyric",
    songId: "song-a",
    lyricPageIndex: 0,
    lyricLines: ["Song A page 1"],
    snapshot: {
      mode: "lyric",
      song: { id: "song-a", globalElements: [] },
      pagePayload: { lyricPage: capturedPage }
    }
  };

  const nextState = createPreviewPositionLegacyState(previewState, livePage, {
    id: "song-a",
    globalElements: [promotedImage]
  });
  const composedIds = [
    ...nextState.snapshot.song.globalElements,
    ...nextState.snapshot.pagePayload.lyricPage.elements
  ].map((element) => element.id);

  assert.deepEqual(composedIds, ["song-a-global-image-1", "song-a-page-1-text"]);
  assert.equal(composedIds.includes(localImage.id), false);
});

test("maps mouse deltas with the current Preview scale even when the stage reflows", () => {
  assert.deepEqual(
    clientDeltaToStageDelta(
      { clientX: 1132, clientY: 295 },
      { clientX: 1135, clientY: 315 },
      0.25
    ),
    { x: 12, y: 80 }
  );
});

test("maps Preview client coordinates into the logical stage", () => {
  assert.deepEqual(
    clientPointToStagePoint(
      { clientX: 500, clientY: 300 },
      { left: 20, top: 30, width: 960, height: 540 },
      { width: 1920, height: 1080 }
    ),
    { x: 960, y: 540 }
  );
});

test("returns the stage origin when Preview geometry is not measurable", () => {
  assert.deepEqual(
    clientPointToStagePoint(
      { clientX: 100, clientY: 100 },
      { left: 0, top: 0, width: 0, height: 0 },
      { width: 1920, height: 1080 }
    ),
    { x: 0, y: 0 }
  );
});

test("snaps the text center using a screen-pixel threshold converted by scale", () => {
  assert.deepEqual(
    snapCenterToStageCenter(
      { x: 955, y: 525 },
      { width: 1920, height: 1080 },
      0.5
    ),
    { x: 960, y: 540, guideX: true, guideY: true }
  );
});

test("center snapping releases immediately outside the screen-pixel threshold", () => {
  assert.deepEqual(
    snapCenterToStageCenter(
      { x: 975, y: 555 },
      { width: 1920, height: 1080 },
      1
    ),
    { x: 975, y: 555, guideX: false, guideY: false }
  );
});

test("glyph clamping keeps one logical pixel visible at left and bottom", () => {
  assert.deepEqual(
    clampCenterToVisibleGlyphs(
      { x: -500, y: 2000 },
      { left: -80, top: -30, right: 80, bottom: 30 },
      { width: 1920, height: 1080 }
    ),
    { x: -79, y: 1109 }
  );
});

test("glyph clamping allows all four edges and corners without a container wall", () => {
  const glyphs = { left: -100, top: -40, right: 100, bottom: 40 };
  const stage = { width: 1920, height: 1080 };

  assert.deepEqual(clampCenterToVisibleGlyphs({ x: -999, y: 540 }, glyphs, stage), { x: -99, y: 540 });
  assert.deepEqual(clampCenterToVisibleGlyphs({ x: 9999, y: 540 }, glyphs, stage), { x: 2019, y: 540 });
  assert.deepEqual(clampCenterToVisibleGlyphs({ x: 960, y: -999 }, glyphs, stage), { x: 960, y: -39 });
  assert.deepEqual(clampCenterToVisibleGlyphs({ x: 9999, y: 9999 }, glyphs, stage), { x: 2019, y: 1119 });
});

test("center percentages may leave zero through one hundred while glyphs remain visible", () => {
  assert.deepEqual(
    stageCenterToPercent(
      { x: -39, y: 540 },
      { width: 1920, height: 1080 }
    ),
    { xPercent: -2.03125, yPercent: 50 }
  );
  assert.deepEqual(
    percentToStageCenter(
      { xPercent: 102, yPercent: 50 },
      { width: 1920, height: 1080 }
    ),
    { x: 1958.4, y: 540 }
  );
});

test("editable Preview nodes are discovered by the shared adapter contract", () => {
  const editableText = {
    id: "song-tag-1",
    kind: "text",
    centerX: 960,
    centerY: 540,
    editableText: { adapterKey: "song-tag", text: "Tag" }
  };
  const editableImage = {
    id: "image-1",
    kind: "image",
    centerX: 1440,
    centerY: 540,
    editableElement: { elementId: "image-1", type: "image", adapterKey: "slide-element:image-1" }
  };
  const snapshot = {
    scene: {
      nodes: [
        editableText,
        editableImage,
        { id: "countdown", kind: "text", centerX: 960, centerY: 540 },
        { id: "legacy-title", kind: "text", role: "title", x: 0, y: 0, width: 100, height: 20 }
      ]
    }
  };

  assert.deepEqual(getEditablePreviewNodes(snapshot), [editableText, editableImage]);
});

test("move and edit are distinct shared modes", () => {
  let state = createPreviewTextInteractionState();
  state = transitionPreviewTextInteraction(state, { type: "SELECT", nodeId: "lyric-1" });
  state = transitionPreviewTextInteraction(state, { type: "START_DRAG" });
  assert.equal(state.mode, "dragging");
  state = transitionPreviewTextInteraction(state, { type: "END_DRAG" });
  state = transitionPreviewTextInteraction(state, { type: "START_EDIT", nodeId: "lyric-1" });
  assert.equal(state.mode, "editing");
  assert.equal(transitionPreviewTextInteraction(state, { type: "START_DRAG" }).mode, "editing");
});

test("position history keeps the latest ten gestures and supports undo and redo", () => {
  const history = createPositionHistory(10);

  for (let index = 0; index < 12; index += 1) {
    history.push({ id: String(index), before: index, after: index + 1 });
  }

  assert.equal(history.getState().undo.length, 10);
  assert.equal(history.undo().id, "11");
  assert.equal(history.redo().id, "11");
});

test("a new position gesture clears the redo stack", () => {
  const history = createPositionHistory(10);
  history.push({ id: "first" });
  history.undo();
  history.push({ id: "second" });

  assert.equal(history.redo(), null);
  assert.deepEqual(history.getState().redo, []);
});

test("position save scheduler flushes once 500ms after the latest gesture", async () => {
  const flushCalls = [];
  const clearedTimers = [];
  let latestTimer = null;
  let nextTimerId = 0;
  const scheduler = createPositionSaveScheduler({
    delayMs: 500,
    flush: async () => flushCalls.push("flush"),
    setTimer(callback, delay) {
      nextTimerId += 1;
      latestTimer = { callback, delay, id: nextTimerId };
      return nextTimerId;
    },
    clearTimer(timerId) {
      clearedTimers.push(timerId);
    }
  });

  scheduler.schedule();
  scheduler.schedule();

  assert.equal(latestTimer.delay, 500);
  assert.deepEqual(clearedTimers, [1]);
  await latestTimer.callback();
  assert.deepEqual(flushCalls, ["flush"]);

  scheduler.cancel();
  assert.deepEqual(clearedTimers, [1]);
});
