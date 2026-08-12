import test from "node:test";
import assert from "node:assert/strict";

import {
  appendImportedTracks,
  buildTrackDuplicateKey,
  deriveCurrentTrackFields,
  getPlaybackEndDecision,
  getMusicFileValidationError,
  markMusicSourceMissing,
  migrateLegacyMusicTracks,
  moveTrackByOffset,
  normalizeMusicTracks,
  removeTrackById,
  reorderTracksById,
  selectTrackById
} from "./musicPlaylist.js";

test("renderer validation uses the exact supported format list", () => {
  assert.equal(getMusicFileValidationError("song.M4A"), "");
  assert.equal(getMusicFileValidationError("song.flac"), "");
  assert.equal(
    getMusicFileValidationError("song.mp4"),
    "支持格式：MP3 / M4A / AAC / WAV / FLAC / OGG"
  );
});

test("legacy single-track music migrates to one stable track without re-uploading", () => {
  const legacyMusic = {
    fileName: "worship.mp3",
    fileUrl: "project-asset://music/worship.mp3",
    filePath: "/project/music/worship.mp3"
  };

  const firstMigration = migrateLegacyMusicTracks(legacyMusic);
  const secondMigration = migrateLegacyMusicTracks(legacyMusic);

  assert.equal(firstMigration.tracks.length, 1);
  assert.equal(firstMigration.currentTrackId, firstMigration.tracks[0].id);
  assert.equal(firstMigration.tracks[0].name, "worship.mp3");
  assert.equal(firstMigration.tracks[0].source, legacyMusic.fileUrl);
  assert.equal(firstMigration.tracks[0].filePath, legacyMusic.filePath);
  assert.equal(firstMigration.tracks[0].id, secondMigration.tracks[0].id);
});

test("current track compatibility fields are derived from currentTrackId instead of array index", () => {
  const tracks = normalizeMusicTracks([
    { id: "track-a", name: "A.mp3", source: "project-asset://a", filePath: "/a" },
    { id: "track-b", name: "B.mp3", source: "project-asset://b", filePath: "/b" }
  ]);

  assert.deepEqual(deriveCurrentTrackFields(tracks, "track-b"), {
    fileName: "B.mp3",
    fileUrl: "project-asset://b",
    filePath: "/b"
  });
  assert.deepEqual(deriveCurrentTrackFields([...tracks].reverse(), "track-b"), {
    fileName: "B.mp3",
    fileUrl: "project-asset://b",
    filePath: "/b"
  });
});

test("missing current track id clears compatibility fields", () => {
  const tracks = normalizeMusicTracks([
    { id: "track-a", name: "A.mp3", source: "project-asset://a", filePath: "/a" }
  ]);

  assert.deepEqual(deriveCurrentTrackFields(tracks, "missing-track"), {
    fileName: "",
    fileUrl: "",
    filePath: ""
  });
});

function makeTrack(id, overrides = {}) {
  return {
    id,
    name: `${id}.mp3`,
    source: `project-asset://${id}`,
    filePath: `/library/${id}.mp3`,
    originalPath: `/source/${id}.mp3`,
    fileSize: 100,
    modifiedAt: 200,
    addedAt: 300,
    ...overrides
  };
}

test("duplicate identity uses original path, file size, and modified time", () => {
  const original = makeTrack("one", { name: "same.mp3" });
  const duplicate = makeTrack("two", {
    name: "renamed.mp3",
    originalPath: original.originalPath
  });
  const sameNameDifferentFile = makeTrack("three", {
    name: "same.mp3",
    originalPath: "/source/other.mp3",
    fileSize: 999,
    modifiedAt: 555
  });

  assert.equal(buildTrackDuplicateKey(original), buildTrackDuplicateKey(duplicate));
  assert.notEqual(buildTrackDuplicateKey(original), buildTrackDuplicateKey(sameNameDifferentFile));
});

test("batch import appends valid tracks while reporting duplicates and individual failures", async () => {
  const existing = [makeTrack("existing")];
  const files = [
    { name: "existing-copy.mp3", path: "/source/existing.mp3", size: 100, lastModified: 200 },
    { name: "good.mp3", path: "/source/good.mp3", size: 101, lastModified: 201 },
    { name: "bad.txt", path: "/source/bad.txt", size: 4, lastModified: 202 },
    { name: "also-good.mp3", path: "/source/also-good.mp3", size: 102, lastModified: 203 }
  ];

  const result = await appendImportedTracks({
    existingTracks: existing,
    files,
    importFile: async (file) => {
      if (file.name === "bad.txt") throw new Error("文件格式不支持");
      return makeTrack(file.name, {
        name: file.name,
        originalPath: file.path,
        fileSize: file.size,
        modifiedAt: file.lastModified
      });
    }
  });

  assert.deepEqual(result.tracks.map((track) => track.name), [
    "existing.mp3",
    "good.mp3",
    "also-good.mp3"
  ]);
  assert.equal(result.report.successCount, 2);
  assert.equal(result.report.duplicateCount, 1);
  assert.equal(result.report.failureCount, 1);
  assert.match(result.report.failures[0].reason, /格式不支持/);
});

test("batch import reports per-file processing and completion states", async () => {
  const events = [];
  await appendImportedTracks({
    existingTracks: [],
    files: [{ name: "one.m4a" }, { name: "two.mp3" }],
    onProgress: (event) => events.push(event),
    importFile: async (file) => makeTrack(file.name, {
      name: file.name,
      source: `project-asset://${file.name}`,
      originalExtension: file.name.endsWith(".m4a") ? ".m4a" : ".mp3",
      conversionStatus: "ready"
    })
  });

  assert.deepEqual(events.map(({ name, status }) => ({ name, status })), [
    { name: "one.m4a", status: "processing" },
    { name: "one.m4a", status: "completed" },
    { name: "two.mp3", status: "processing" },
    { name: "two.mp3", status: "completed" }
  ]);
});

test("drag reorder and move buttons change order by stable track id", () => {
  const tracks = [makeTrack("a"), makeTrack("b"), makeTrack("c")];
  assert.deepEqual(
    reorderTracksById(tracks, "c", "a", "before").map((track) => track.id),
    ["c", "a", "b"]
  );
  assert.deepEqual(moveTrackByOffset(tracks, "b", -1).map((track) => track.id), ["b", "a", "c"]);
  assert.deepEqual(moveTrackByOffset(tracks, "b", 1).map((track) => track.id), ["a", "c", "b"]);
  assert.equal(moveTrackByOffset(tracks, "a", -1), tracks);
  assert.equal(moveTrackByOffset(tracks, "c", 1), tracks);
});

test("reordering preserves currentTrackId and compatibility source", () => {
  const tracks = [makeTrack("a"), makeTrack("b"), makeTrack("c")];
  const reordered = reorderTracksById(tracks, "c", "a", "before");
  const currentTrackId = "b";
  assert.equal(currentTrackId, "b");
  assert.equal(deriveCurrentTrackFields(reordered, currentTrackId).fileUrl, "project-asset://b");
});

test("playback end follows the latest order for loop, single, and stop modes", () => {
  const reordered = [makeTrack("c"), makeTrack("a"), makeTrack("b")];
  assert.deepEqual(getPlaybackEndDecision(reordered, "c", "loop"), {
    currentTrackId: "a",
    shouldPlay: true,
    resetCurrentTime: false
  });
  assert.deepEqual(getPlaybackEndDecision(reordered, "b", "loop"), {
    currentTrackId: "c",
    shouldPlay: true,
    resetCurrentTime: false
  });
  assert.deepEqual(getPlaybackEndDecision(reordered, "a", "single"), {
    currentTrackId: "a",
    shouldPlay: true,
    resetCurrentTime: true
  });
  assert.deepEqual(getPlaybackEndDecision(reordered, "a", "stop"), {
    currentTrackId: "a",
    shouldPlay: false,
    resetCurrentTime: true
  });
});

test("selecting a track pauses rather than auto-playing", () => {
  const state = selectTrackById({
    tracks: [makeTrack("a"), makeTrack("b")],
    currentTrackId: "a",
    isPlaying: true,
    status: "playing"
  }, "b");
  assert.equal(state.currentTrackId, "b");
  assert.equal(state.isPlaying, false);
  assert.equal(state.status, "paused");
});

test("removing a non-current track leaves playback untouched", () => {
  const state = removeTrackById({
    tracks: [makeTrack("a"), makeTrack("b")],
    currentTrackId: "a",
    isPlaying: true,
    status: "playing"
  }, "b");
  assert.deepEqual(state.tracks.map((track) => track.id), ["a"]);
  assert.equal(state.currentTrackId, "a");
  assert.equal(state.isPlaying, true);
  assert.equal(state.status, "playing");
});

test("removing the current track stops and clears selection without choosing next", () => {
  const state = removeTrackById({
    tracks: [makeTrack("a"), makeTrack("b")],
    currentTrackId: "a",
    isPlaying: true,
    status: "playing"
  }, "a");
  assert.deepEqual(state.tracks.map((track) => track.id), ["b"]);
  assert.equal(state.currentTrackId, "");
  assert.equal(state.isPlaying, false);
  assert.equal(state.status, "paused");
});

test("missing source pauses while retaining the current track and playlist item", () => {
  const state = markMusicSourceMissing({
    tracks: [makeTrack("a"), makeTrack("b")],
    currentTrackId: "a",
    isPlaying: true,
    status: "playing"
  }, "音乐文件不存在");

  assert.equal(state.currentTrackId, "a");
  assert.deepEqual(state.tracks.map((track) => track.id), ["a", "b"]);
  assert.equal(state.isPlaying, false);
  assert.equal(state.status, "error");
  assert.equal(state.errorMessage, "《a.mp3》加载失败：音乐文件不存在");
});

test("normalized tracks preserve original metadata and use the mp3 playback asset", () => {
  const [track] = normalizeMusicTracks([{
    id: "m4a-track",
    name: "worship.m4a",
    source: "project-asset://music/cache.mp3",
    filePath: "/music/cache.mp3",
    originalPath: "/source/worship.m4a",
    managedOriginalPath: "/music/worship.m4a",
    originalExtension: ".M4A",
    playbackPath: "/music/cache.mp3",
    contentHash: "abc123",
    conversionStatus: "READY",
    duration: 123.45
  }]);

  assert.equal(track.originalPath, "/source/worship.m4a");
  assert.equal(track.managedOriginalPath, "/music/worship.m4a");
  assert.equal(track.originalExtension, ".m4a");
  assert.equal(track.playbackPath, "/music/cache.mp3");
  assert.equal(track.contentHash, "abc123");
  assert.equal(track.conversionStatus, "ready");
  assert.equal(track.duration, 123.45);
  assert.deepEqual(deriveCurrentTrackFields([track], track.id), {
    fileName: "worship.m4a",
    fileUrl: "project-asset://music/cache.mp3",
    filePath: "/music/cache.mp3"
  });
});
