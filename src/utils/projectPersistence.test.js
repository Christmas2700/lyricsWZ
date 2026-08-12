import test from "node:test";
import assert from "node:assert/strict";

import {
  createPersistableWorkspaceState,
  createProjectContentSignature
} from "./projectPersistence.js";
import {
  createProjectDataFromWorkspace,
  getWorkspaceStateFromProjectData
} from "./projectStore.js";

function createWorkspace(overrides = {}) {
  return {
    songs: [{ id: 1, title: "Amazing Grace", lyrics: ["line one"] }],
    slideGroups: [{ id: "group-1", title: "Welcome", pages: [{ id: "slide-1", content: "Hello" }] }],
    selectedSongId: 1,
    selectedSlideGroupId: "group-1",
    currentSlideIndex: 0,
    liveSlideIndex: 0,
    projectionMode: "lyric",
    projectedSongId: 1,
    currentLyricIndex: 0,
    currentLyricPageIndex: 0,
    previewState: { mode: "lyric", songId: 1, lyricPageIndex: 0 },
    programSnapshot: { mode: "lyric", renderedAt: 1 },
    countdownSettings: {
      mode: "duration",
      durationPreset: "5",
      customMinutes: "15",
      targetTime: "22:00",
      status: "running",
      remainingSeconds: 299,
      endsAt: 123456,
      background: { type: "image", url: "project-asset://countdown", layerIndex: 0 }
    },
    displayStyle: { lyricMain: { fontSize: 72 } },
    showSongTitlePage: true,
    showSongTagOnTitlePage: false,
    showNextLyric: false,
    lyricsLinesPerScreen: 2,
    slideDisplayMode: "titleAndContent",
    blankBackgroundMode: "default",
    rhythmSettings: { enabled: true, speed: 1 },
    autoFollowEnabled: false,
    voiceFollowMode: "manual",
    voiceFollowAutoMode: false,
    minimumStayTime: 1000,
    songEndPendingDuration: 15000,
    matchThreshold: 0.6,
    worshipFlowState: { state: "SONG", songId: 1 },
    voiceFollowState: "LISTENING",
    voiceHighlightedIndex: 0,
    showVoiceFollowDebugInfo: true,
    voiceFollowDebugSnapshot: { decision: "ADVANCE" },
    outputSettings: { aspectRatio: "16:9" },
    music: {
      tracks: [{ id: "track-1", name: "one.mp3", source: "project-asset://one", duration: 120 }],
      currentTrackId: "track-1",
      fileName: "one.mp3",
      fileUrl: "project-asset://one",
      isPlaying: true,
      status: "playing",
      errorMessage: "",
      currentTime: 33,
      playMode: "loop",
      volume: 0.8,
      outputTarget: "host"
    },
    activeResource: "songs",
    keyboardControlMode: "songs",
    projectionPausedByBlank: false,
    currentSequenceIndex: 1,
    ...overrides
  };
}

test("runtime selection, preview, projection, countdown progress, and playback do not change project content", () => {
  const initial = createWorkspace();
  const runtimeOnly = createWorkspace({
    selectedSongId: 9,
    selectedSlideGroupId: "group-9",
    currentSlideIndex: 8,
    liveSlideIndex: 7,
    projectionMode: "slide",
    projectedSongId: 9,
    currentLyricIndex: 14,
    currentLyricPageIndex: 6,
    previewState: { mode: "slide", slideIndex: 8 },
    programSnapshot: { mode: "slide", renderedAt: 999 },
    countdownSettings: {
      ...initial.countdownSettings,
      status: "paused",
      remainingSeconds: 12,
      endsAt: null
    },
    music: {
      ...initial.music,
      currentTrackId: "",
      isPlaying: false,
      status: "paused",
      currentTime: 98,
      errorMessage: "temporary error"
    },
    activeResource: "slides",
    keyboardControlMode: "slides",
    projectionPausedByBlank: true,
    currentSequenceIndex: 99
  });

  assert.equal(
    createProjectContentSignature(runtimeOnly),
    createProjectContentSignature(initial)
  );
});

test("real song, slide, countdown configuration, project settings, and playlist edits change project content", () => {
  const initial = createWorkspace();
  const changes = [
    { songs: [{ id: 1, title: "Amazing Grace", lyrics: ["edited line"] }] },
    { slideGroups: [{ id: "group-1", title: "Welcome", pages: [{ id: "slide-1", content: "Edited" }] }] },
    { countdownSettings: { ...initial.countdownSettings, customMinutes: "20" } },
    { displayStyle: { lyricMain: { fontSize: 80 } } },
    { outputSettings: { aspectRatio: "4:3" } },
    { music: { ...initial.music, tracks: [...initial.music.tracks, { id: "track-2", name: "two.mp3", source: "project-asset://two" }] } }
  ];

  for (const change of changes) {
    assert.notEqual(
      createProjectContentSignature(createWorkspace(change)),
      createProjectContentSignature(initial)
    );
  }
});

test("equivalent arrays and objects have the same stable signature", () => {
  const first = createWorkspace();
  const second = JSON.parse(JSON.stringify(first));
  second.displayStyle = { lyricMain: { fontSize: 72 } };

  assert.notStrictEqual(second.songs, first.songs);
  assert.equal(createProjectContentSignature(second), createProjectContentSignature(first));
});

test("persistable workspace omits runtime-only fields while preserving the existing content keys", () => {
  const persisted = createPersistableWorkspaceState(createWorkspace());

  assert.deepEqual(persisted.songs, [{ id: 1, title: "Amazing Grace", lyrics: ["line one"] }]);
  assert.equal(persisted.slideGroups[0].pages[0].content, "Hello");
  assert.deepEqual(persisted.countdownSettings, {
    mode: "duration",
    durationPreset: "5",
    customMinutes: "15",
    targetTime: "22:00",
    background: { type: "image", url: "project-asset://countdown", layerIndex: 0 }
  });
  assert.deepEqual(persisted.music, {
    tracks: [{ id: "track-1", name: "one.mp3", source: "project-asset://one", duration: 120 }],
    playMode: "loop",
    volume: 0.8,
    outputTarget: "host"
  });
  assert.equal(persisted.voiceFollowAutoMode, false);
  assert.equal(persisted.minimumStayTime, 1000);
  assert.equal(persisted.songEndPendingDuration, 15000);
  for (const key of [
    "selectedSongId",
    "selectedSlideGroupId",
    "currentSlideIndex",
    "liveSlideIndex",
    "projectionMode",
    "previewState",
    "programSnapshot",
    "keyboardControlMode",
    "projectionPausedByBlank",
    "currentSequenceIndex",
    "worshipFlowState",
    "voiceFollowState",
    "voiceHighlightedIndex",
    "showVoiceFollowDebugInfo",
    "voiceFollowDebugSnapshot"
  ]) {
    assert.equal(Object.hasOwn(persisted, key), false, key);
  }
});

test("persistence keeps canonical elements and writes first-image legacy fallbacks", () => {
  const persisted = createPersistableWorkspaceState(createWorkspace({
    songs: [{
      id: "song-elements",
      lyrics: ["Line"],
      globalElements: [{
        id: "song-elements-global-image-1",
        type: "image",
        source: { src: "global.png" },
        position: { xPercent: 50, yPercent: 50 },
        size: { widthPercent: 40 },
        layerIndex: 120,
        visible: true
      }],
      lyricPages: [{
        id: "page-elements",
        lineIndexes: [0],
        excludedGlobalElementIds: ["song-elements-global-image-future"],
        elements: [
          { id: "lyric-text", type: "text", role: "lyric", text: "Line", style: {}, layerIndex: 200 },
          { id: "lyric-image-1", type: "image", source: { src: "one.png" }, position: { xPercent: 20, yPercent: 30 }, size: { widthPercent: 25 }, visible: true, layerIndex: 80 },
          { id: "lyric-image-2", type: "image", source: { src: "two.png" }, position: { xPercent: 70, yPercent: 60 }, size: { widthPercent: 30 }, visible: true, layerIndex: 140 }
        ]
      }]
    }],
    slideGroups: [{
      id: "group-elements",
      pages: [{
        id: "slide-elements",
        elements: [
          { id: "slide-text", type: "text", role: "slide", text: "Slide", style: {}, layerIndex: 200 },
          { id: "slide-image-1", type: "image", source: { src: "slide-one.png" }, position: { xPercent: 40, yPercent: 50 }, size: { widthPercent: 35 }, visible: true, layerIndex: 100 },
          { id: "slide-image-2", type: "image", source: { src: "slide-two.png" }, position: { xPercent: 80, yPercent: 70 }, size: { widthPercent: 20 }, visible: true, layerIndex: 130 }
        ]
      }]
    }]
  }));

  assert.equal(persisted.songs[0].lyricPages[0].elements.length, 3);
  assert.equal(persisted.songs[0].globalElements.length, 1);
  assert.equal(persisted.songs[0].globalElements[0].source.src, "global.png");
  assert.equal(persisted.songs[0].globalElements[0].layerIndex, 120);
  assert.deepEqual(
    persisted.songs[0].lyricPages[0].excludedGlobalElementIds,
    ["song-elements-global-image-future"]
  );
  assert.equal(
    persisted.songs[0].lyricPages[0].elements.some((element) => element.id === "song-elements-global-image-1"),
    false
  );
  assert.equal(persisted.songs[0].lyricPages[0].sideImage.url, "one.png");
  assert.deepEqual(
    persisted.songs[0].lyricPages[0].elements.map((element) => element.layerIndex),
    [200, 80, 140]
  );
  assert.equal(persisted.slideGroups[0].pages[0].elements.length, 3);
  assert.equal(persisted.slideGroups[0].pages[0].image.src, "slide-one.png");
  assert.deepEqual(
    persisted.slideGroups[0].pages[0].elements.map((element) => element.layerIndex),
    [200, 100, 130]
  );
});

test("serialized project reopen preserves global layer ownership and image geometry", () => {
  const workspace = createPersistableWorkspaceState(createWorkspace({
    songs: [{
      id: "reload-song",
      lyrics: ["Reload line"],
      globalElements: [{
        id: "reload-song-global-image-1",
        type: "image",
        source: { src: "project-asset://shared.png" },
        position: { xPercent: 31, yPercent: 62 },
        size: { widthPercent: 44, heightPercent: 38 },
        scale: 1.2,
        rotation: 17,
        opacity: 0.75,
        layerIndex: 115,
        visible: true
      }],
      lyricPages: [{
        id: "reload-page",
        lineIndexes: [0],
        elements: [{
          id: "reload-text",
          type: "text",
          role: "lyric",
          text: "Reload line",
          layerIndex: 200,
          style: { xPercent: 50, yPercent: 72 }
        }]
      }]
    }]
  }));

  const serialized = JSON.stringify(createProjectDataFromWorkspace(workspace));
  const reopened = getWorkspaceStateFromProjectData(JSON.parse(serialized));
  const globalImage = reopened.songs[0].globalElements[0];

  assert.equal(reopened.songs[0].lyricPages[0].elements.length, 1);
  assert.equal(globalImage.layerIndex, 115);
  assert.deepEqual(globalImage.position, { xPercent: 31, yPercent: 62 });
  assert.deepEqual(globalImage.size, { widthPercent: 44, heightPercent: 38 });
  assert.equal(globalImage.scale, 1.2);
  assert.equal(globalImage.rotation, 17);
  assert.equal(globalImage.opacity, 0.75);
});
