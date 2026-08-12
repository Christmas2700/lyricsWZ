import test from "node:test";
import assert from "node:assert/strict";

import {
  buildLyricProgramState,
  buildSlideProgramState,
  buildSongTitleProgramState,
  cloneProjectionData
} from "../src/utils/projectionSnapshot.js";

test("cloneProjectionData deep clones nested projection values", () => {
  const original = {
    title: "主日敬拜",
    lyricLines: ["第一句", "第二句"],
    style: {
      lyricMain: {
        fontSize: 72,
        color: "#ffffff"
      }
    }
  };

  const cloned = cloneProjectionData(original);
  original.lyricLines[0] = "已修改";
  original.style.lyricMain.fontSize = 96;

  assert.deepEqual(cloned, {
    title: "主日敬拜",
    lyricLines: ["第一句", "第二句"],
    style: {
      lyricMain: {
        fontSize: 72,
        color: "#ffffff"
      }
    }
  });
});

test("buildLyricProgramState freezes whole-page lyric content and song snapshot", () => {
  const liveSong = {
    id: "song-1",
    title: "诗歌一",
    tag: "敬拜",
    lyrics: ["第一句", "第二句", "第三句"],
    lyricPages: [
      { id: "page-1", lineIndexes: [0, 1] },
      { id: "page-2", lineIndexes: [2] }
    ],
    lyricStyle: {
      lyricMain: {
        fontSize: 72,
        color: "#ffffff"
      }
    },
    background: {
      type: "image",
      url: "file:///bg-before.png"
    }
  };
  const displayStyle = {
    slideTitle: {
      fontSize: 76,
      verticalPosition: 36,
      textAlign: "center"
    }
  };
  const pagePayload = {
    primaryLineIndex: 0,
    pageIndex: 0,
    pageLineIndexes: [0, 1],
    lyricText: "第一句",
    nextLyricText: "第三句"
  };

  const programState = buildLyricProgramState({
    song: liveSong,
    pagePayload,
    lyricLines: ["第一句", "第二句"],
    displayStyle,
    now: () => 12345
  });

  liveSong.lyrics[0] = "编辑后的第一句";
  liveSong.background.url = "file:///bg-after.png";
  liveSong.lyricStyle.lyricMain.fontSize = 96;
  displayStyle.slideTitle.fontSize = 120;
  pagePayload.pageLineIndexes[0] = 99;

  assert.equal(programState.mode, "lyric");
  assert.equal(programState.lyricText, "第一句");
  assert.deepEqual(programState.lyricLines, ["第一句", "第二句"]);
  assert.deepEqual(programState.lyricPageLineIndexes, [0, 1]);
  assert.equal(programState.snapshot.mode, "lyric");
  assert.equal(programState.snapshot.renderedAt, 12345);
  assert.equal(programState.snapshot.song.lyrics[0], "第一句");
  assert.equal(programState.snapshot.song.background.url, "file:///bg-before.png");
  assert.equal(programState.snapshot.song.lyricStyle.lyricMain.fontSize, 72);
  assert.equal(programState.snapshot.displayStyle.slideTitle.fontSize, 76);
});

test("buildSongTitleProgramState and buildSlideProgramState clone projection sources", () => {
  const song = {
    id: "song-2",
    title: "回应诗歌",
    tag: "团契",
    background: {
      type: "color",
      value: "#112233"
    }
  };
  const slide = {
    id: "slide-1",
    title: "证道大纲",
    content: "第一点",
    background: {
      type: "image",
      url: "file:///slide-before.png"
    }
  };
  const displayStyle = {
    slideTitle: {
      fontSize: 64,
      verticalPosition: 40,
      textAlign: "center"
    },
    slideContent: {
      fontSize: 34,
      verticalPosition: 62,
      textAlign: "center"
    }
  };

  const titleProgramState = buildSongTitleProgramState({
    song,
    displayStyle,
    now: () => 88
  });
  const slideProgramState = buildSlideProgramState({
    slide,
    slideIndex: 3,
    displayStyle,
    now: () => 99
  });

  song.title = "已编辑标题";
  slide.content = "已编辑内容";
  slide.background.url = "file:///slide-after.png";
  displayStyle.slideTitle.fontSize = 108;
  displayStyle.slideContent.fontSize = 52;

  assert.equal(titleProgramState.snapshot.song.title, "回应诗歌");
  assert.equal(titleProgramState.snapshot.renderedAt, 88);
  assert.equal(titleProgramState.snapshot.displayStyle.slideTitle.fontSize, 64);
  assert.equal(slideProgramState.slideIndex, 3);
  assert.equal(slideProgramState.snapshot.slide.content, "第一点");
  assert.equal(slideProgramState.snapshot.slide.background.url, "file:///slide-before.png");
  assert.equal(slideProgramState.snapshot.renderedAt, 99);
  assert.equal(slideProgramState.snapshot.displayStyle.slideContent.fontSize, 34);
});

test("buildSlideProgramState preserves independent slide image snapshot data", () => {
  const slide = {
    id: "slide-1",
    title: "公告",
    content: "内容",
    image: {
      src: "file:///project/assets/slide-images/a.png",
      name: "a.png",
      x: 44,
      y: 63,
      width: 28,
      opacity: 0.85,
      visible: true
    }
  };

  const programState = buildSlideProgramState({
    slide,
    slideIndex: 0,
    displayStyle: {
      slideTitle: { fontSize: 72 },
      slideContent: { fontSize: 36 }
    }
  });

  programState.snapshot.slide.image.x = 10;

  assert.equal(slide.image.x, 44);
  assert.equal(programState.snapshot.slide.image.width, 28);
});
