import test from "node:test";
import assert from "node:assert/strict";

import {
  buildKeyboardLyricPageProjection,
  resolveLyricPageNavigationTarget
} from "../src/utils/lyricPageNavigation.js";

test("preview lyric page takes priority for next-page navigation", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 4,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: 1,
      lyricIndex: 2
    },
    projectionMode: "lyric",
    projectedSongId: "song-1",
    currentLyricPageIndex: 2,
    currentLyricIndex: 4,
    songId: "song-1",
    resolvePageIndexFromLineIndex: (lineIndex) => Math.floor(lineIndex / 2)
  });

  assert.deepEqual(target, {
    basePageIndex: 1,
    targetPageIndex: 2
  });
});

test("preview lyric page takes priority for previous-page navigation", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: -1,
    lyricPageCount: 4,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: 1,
      lyricIndex: 2
    },
    projectionMode: "lyric",
    projectedSongId: "song-1",
    currentLyricPageIndex: 2,
    currentLyricIndex: 4,
    songId: "song-1",
    resolvePageIndexFromLineIndex: (lineIndex) => Math.floor(lineIndex / 2)
  });

  assert.deepEqual(target, {
    basePageIndex: 1,
    targetPageIndex: 0
  });
});

test("defaults to page 0 when only line-index data is available", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 4,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: null,
      lyricIndex: 2
    },
    projectionMode: "lyric",
    projectedSongId: "song-1",
    currentLyricPageIndex: -1,
    currentLyricIndex: 2,
    songId: "song-1",
    resolvePageIndexFromLineIndex: (lineIndex) => Math.floor(lineIndex / 2)
  });

  assert.deepEqual(target, {
    basePageIndex: 0,
    targetPageIndex: 1
  });
});

test("uses currentLyricPageIndex before line-index fallback", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 4,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "blank",
      songId: "song-1",
      lyricPageIndex: null,
      lyricIndex: 0
    },
    projectionMode: "blank",
    projectedSongId: null,
    currentLyricPageIndex: 2,
    currentLyricIndex: 1,
    songId: "song-1",
    resolvePageIndexFromLineIndex: () => 0
  });

  assert.deepEqual(target, {
    basePageIndex: 2,
    targetPageIndex: 3
  });
});

test("defaults to page 0 when selected preview program and current page indexes are unavailable", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 4,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "blank",
      songId: "song-1",
      lyricPageIndex: null,
      lyricIndex: 3
    },
    projectionMode: "blank",
    projectedSongId: null,
    currentLyricPageIndex: -1,
    currentLyricIndex: 3,
    songId: "song-1",
    resolvePageIndexFromLineIndex: () => 1
  });

  assert.deepEqual(target, {
    basePageIndex: 0,
    targetPageIndex: 1
  });
});

test("uses selectedLyricPageIndex before preview and program page indexes", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 4,
    selectedLyricPageIndex: 1,
    previewState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: 0,
      lyricIndex: 0
    },
    projectionMode: "lyric",
    projectedSongId: "song-1",
    currentLyricPageIndex: 2,
    currentLyricIndex: 4,
    songId: "song-1",
    resolvePageIndexFromLineIndex: () => 3
  });

  assert.deepEqual(target, {
    basePageIndex: 1,
    targetPageIndex: 2
  });
});

test("returns null when there are no lyric pages", () => {
  const target = resolveLyricPageNavigationTarget({
    direction: 1,
    lyricPageCount: 0,
    selectedLyricPageIndex: null,
    previewState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: 1,
      lyricIndex: 2
    },
    projectionMode: "lyric",
    projectedSongId: "song-1",
    currentLyricPageIndex: 2,
    currentLyricIndex: 4,
    songId: "song-1",
    resolvePageIndexFromLineIndex: (lineIndex) => Math.floor(lineIndex / 2)
  });

  assert.equal(target, null);
});

test("keyboard lyric projection keeps the whole target page", () => {
  const projection = buildKeyboardLyricPageProjection({
    lyrics: ["1", "2", "3", "4", "5", "6"],
    lyricPages: [
      { lineIndexes: [0, 1] },
      { lineIndexes: [2, 3] },
      { lineIndexes: [4, 5] }
    ],
    targetPageIndex: 1
  });

  assert.deepEqual(projection, {
    targetPageIndex: 1,
    lineIndexes: [2, 3],
    lyricLines: ["3", "4"]
  });
});
