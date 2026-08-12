import test from "node:test";
import assert from "node:assert/strict";

import {
  createProjectDataFromWorkspace,
  createEmptyProjectData,
  getWorkspaceStateFromProjectData,
  normalizeProjectDocument,
  toProjectSummary
} from "../src/utils/projectStore.js";

test("project workspace round-trip preserves music playlist order and current track id", () => {
  const music = {
    tracks: [
      { id: "track-c", name: "C.mp3", source: "project-asset://c" },
      { id: "track-a", name: "A.mp3", source: "project-asset://a" },
      { id: "track-b", name: "B.mp3", source: "project-asset://b" }
    ],
    currentTrackId: "track-a",
    playMode: "loop"
  };
  const persisted = createProjectDataFromWorkspace({ music });
  const reopened = getWorkspaceStateFromProjectData(persisted);

  assert.deepEqual(reopened.music, music);
  assert.deepEqual(reopened.music.tracks.map((track) => track.id), ["track-c", "track-a", "track-b"]);
  assert.equal(reopened.music.currentTrackId, "track-a");
});

test("createEmptyProjectData returns the first-stage project data shape", () => {
  assert.deepEqual(createEmptyProjectData(), {
    songs: [],
    slides: [],
    settings: {},
    voiceSettings: {},
    musicSettings: {},
    backgroundSettings: {}
  });
});

test("normalizeProjectDocument preserves existing workspace data without reshaping songs or slides", () => {
  const song = { id: 7, title: "原有歌曲", lyricPages: [{ lineIndexes: [0, 1] }] };
  const slide = { id: "slide-1", title: "原有幻灯片", content: "保持原结构" };
  const normalized = normalizeProjectDocument({
    id: "project-a",
    name: "主日项目",
    createdAt: "2026-05-30T00:00:00.000Z",
    updatedAt: "2026-05-30T00:01:00.000Z",
    data: {
      songs: [song],
      slides: [slide],
      displayStyle: { lyricMain: { fontSize: 72 } },
      voiceRecognitionModel: "vosk",
      music: { fileName: "intro.mp3" },
      countdownSettings: { remainingSeconds: 60 }
    }
  });

  assert.equal(normalized.id, "project-a");
  assert.equal(normalized.name, "主日项目");
  assert.equal(normalized.thumbnailImage, "");
  assert.equal(normalized.backgroundImage, "");
  assert.strictEqual(normalized.data.songs[0], song);
  assert.strictEqual(normalized.data.slides[0], slide);
  assert.deepEqual(normalized.data.settings.displayStyle, { lyricMain: { fontSize: 72 } });
  assert.deepEqual(normalized.data.voiceSettings, { voiceRecognitionModel: "vosk" });
  assert.deepEqual(normalized.data.musicSettings, { music: { fileName: "intro.mp3" } });
  assert.deepEqual(normalized.data.backgroundSettings, { countdownSettings: { remainingSeconds: 60 } });
});

test("normalizeProjectDocument preserves thumbnailImage and legacy backgroundImage fields", () => {
  const normalized = normalizeProjectDocument({
    id: "project-thumbnail",
    name: "主日项目",
    thumbnailImage: "file:///tmp/thumbnail.png",
    backgroundImage: "file:///tmp/legacy-background.png",
    data: {}
  });

  assert.equal(normalized.thumbnailImage, "file:///tmp/thumbnail.png");
  assert.equal(normalized.backgroundImage, "file:///tmp/legacy-background.png");
});

test("toProjectSummary exposes only list-card metadata", () => {
  const summary = toProjectSummary({
    id: "project-b",
    name: "青年团契",
    cover: "",
    thumbnailImage: "file:///tmp/thumbnail.png",
    backgroundImage: "file:///tmp/card.png",
    createdAt: "2026-05-30T00:00:00.000Z",
    updatedAt: "2026-05-30T01:00:00.000Z",
    data: { songs: [{ id: 1 }] }
  });

  assert.deepEqual(summary, {
    id: "project-b",
    name: "青年团契",
    cover: "",
    thumbnailImage: "file:///tmp/thumbnail.png",
    backgroundImage: "file:///tmp/card.png",
    createdAt: "2026-05-30T00:00:00.000Z",
    updatedAt: "2026-05-30T01:00:00.000Z"
  });
});
