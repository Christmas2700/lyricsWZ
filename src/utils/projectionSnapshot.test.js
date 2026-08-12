import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLyricProgramState,
  buildSlideProgramState,
  buildSongTitleProgramState
} from "./projectionSnapshot.js";

test("song title projection snapshot excludes control-only metadata without mutating the song", () => {
  const song = {
    id: "welcome-song",
    title: "欢迎新朋友",
    type: "新人欢迎歌曲",
    category: "固定模板",
    tag: "欢迎",
    tags: ["新人", "欢迎"],
    internalNote: "仅供同工查看",
    adminNote: "下次更新",
    lyrics: ["愿你在这里感受到爱"],
    background: { type: "image", url: "welcome.png" },
    titleStyle: { fontSize: 84 }
  };

  const state = buildSongTitleProgramState({
    song,
    now: () => 123
  });

  assert.equal(song.type, "新人欢迎歌曲");
  assert.equal(song.tag, "欢迎");
  assert.deepEqual(state.snapshot.song, {
    id: "welcome-song",
    title: "欢迎新朋友",
    lyrics: ["愿你在这里感受到爱"],
    background: { type: "image", url: "welcome.png" },
    titleStyle: { fontSize: 84 }
  });
  assert.equal(JSON.stringify(state).includes("新人欢迎歌曲"), false);
  assert.equal(JSON.stringify(state).includes("仅供同工查看"), false);
});

test("buildLyricProgramState keeps page position data as an independent snapshot branch", () => {
  const lyricPage = {
    lineIndexes: [0, 1],
    lyricStyle: {
      lyricMain: { xPercent: 59.375, yPercent: 60.5, verticalPosition: 72 }
    }
  };
  const state = buildLyricProgramState({
    song: {
      id: "song-positioned",
      lyricPages: [lyricPage]
    },
    pagePayload: {
      lyricPages: [lyricPage],
      pageIndex: 0,
      pageLineIndexes: [0, 1],
      lyricLines: ["Positioned line one", "Positioned line two"],
      lyricPage
    },
    lyricLines: ["Positioned line one", "Positioned line two"]
  });

  assert.deepEqual(state.snapshot.pagePayload.lyricPage, lyricPage);
  assert.notStrictEqual(
    state.snapshot.song.lyricPages[0],
    state.snapshot.pagePayload.lyricPage
  );
  assert.notStrictEqual(
    state.snapshot.pagePayload.lyricPages[0],
    state.snapshot.pagePayload.lyricPage
  );
});

test("lyric projection snapshots deep clone song global elements", () => {
  const globalElements = [{
    id: "snapshot-song-global-image-1",
    type: "image",
    source: { src: "shared.png" },
    position: { xPercent: 33, yPercent: 44 },
    size: { widthPercent: 28 },
    layerIndex: 120,
    rotation: 12,
    visible: true
  }];
  const state = buildLyricProgramState({
    song: {
      id: "snapshot-song",
      lyrics: ["Line"],
      globalElements,
      lyricPages: [{ id: "snapshot-page", lineIndexes: [0], elements: [] }]
    },
    pagePayload: {
      pageIndex: 0,
      pageLineIndexes: [0],
      lyricLines: ["Line"],
      lyricPage: { id: "snapshot-page", lineIndexes: [0], elements: [] }
    },
    lyricLines: ["Line"]
  });

  assert.deepEqual(state.snapshot.song.globalElements, globalElements);
  assert.notStrictEqual(state.snapshot.song.globalElements, globalElements);
  assert.notStrictEqual(state.snapshot.song.globalElements[0], globalElements[0]);
  assert.equal(state.snapshot.song.globalElements[0].layerIndex, 120);
  globalElements[0].position.xPercent = 99;
  assert.equal(state.snapshot.song.globalElements[0].position.xPercent, 33);
});

test("lyric projection snapshot keeps lyrics and visual data but excludes song and page metadata", () => {
  const lyricPage = {
    id: "welcome-page",
    lineIndexes: [0],
    type: "新人欢迎歌曲",
    category: "固定模板",
    adminNote: "不要投影",
    lyricStyle: {
      lyricMain: { xPercent: 50, yPercent: 72 }
    }
  };
  const state = buildLyricProgramState({
    song: {
      id: "welcome-song",
      title: "欢迎新朋友",
      type: "新人欢迎歌曲",
      category: "固定模板",
      tag: "欢迎",
      lyrics: ["愿你在这里感受到爱"],
      lyricPages: [lyricPage]
    },
    pagePayload: {
      lyricPages: [lyricPage],
      lyricPage,
      pageIndex: 0,
      pageLineIndexes: [0],
      lyricLines: ["愿你在这里感受到爱"],
      primaryLineIndex: 0,
      type: "新人欢迎歌曲",
      internalNote: "不要投影",
      lyricText: "愿你在这里感受到爱",
      nextLyricText: ""
    },
    lyricLines: ["愿你在这里感受到爱"],
    now: () => 456
  });

  assert.deepEqual(state.lyricLines, ["愿你在这里感受到爱"]);
  assert.deepEqual(state.snapshot.song.lyrics, ["愿你在这里感受到爱"]);
  assert.equal(state.snapshot.song.type, undefined);
  assert.equal(state.snapshot.song.category, undefined);
  assert.equal(state.snapshot.song.tag, undefined);
  assert.equal(state.snapshot.pagePayload.type, undefined);
  assert.equal(state.snapshot.pagePayload.internalNote, undefined);
  assert.equal(state.snapshot.pagePayload.lyricPage.type, undefined);
  assert.equal(state.snapshot.pagePayload.lyricPage.adminNote, undefined);
  assert.equal(JSON.stringify(state).includes("新人欢迎歌曲"), false);
  assert.equal(JSON.stringify(state).includes("不要投影"), false);
});

test("buildSlideProgramState keeps slide content while excluding template and group metadata", () => {
  const slide = {
    id: "slide-1",
    type: "通知公告",
    category: "固定模板",
    adminNote: "控制台备注",
    title: "页面标题",
    content: "王珂莹6.27",
    background: { type: "color", value: "#000000" },
    style: {
      slideTitle: { fontSize: 72 },
      slideContent: { fontSize: 48 }
    },
    elements: [
      { id: "slide-image", type: "image", layerIndex: 100, source: { src: "slide.png" } },
      { id: "slide-text", type: "text", layerIndex: 200, text: "王珂莹6.27", style: {} }
    ]
  };
  const group = {
    id: "group-1",
    title: "默认幻灯片"
  };
  const projectionSlide = {
    id: "slide-1",
    title: "页面标题",
    content: "王珂莹6.27",
    background: { type: "color", value: "#000000" },
    style: {
      slideTitle: { fontSize: 72 },
      slideContent: { fontSize: 48 }
    },
    elements: [
      { id: "slide-image", type: "image", layerIndex: 100, source: { src: "slide.png" } },
      { id: "slide-text", type: "text", layerIndex: 200, text: "王珂莹6.27", style: {} }
    ]
  };

  const state = buildSlideProgramState({
    slide,
    slideIndex: 2,
    group,
    groupIndex: 0,
    displayStyle: slide.style
  });

  assert.equal(state.mode, "slide");
  assert.equal(state.slideIndex, 2);
  assert.equal(state.snapshot?.mode, "slide");
  assert.equal(state.snapshot?.type, "slidePage");
  assert.equal(state.snapshot?.groupId, undefined);
  assert.equal(state.snapshot?.groupTitle, undefined);
  assert.equal(state.snapshot?.groupIndex, undefined);
  assert.deepEqual(state.snapshot?.page, projectionSlide);
  assert.deepEqual(state.snapshot?.slide, projectionSlide);
  assert.equal(state.snapshot?.pageTitle, "页面标题");
  assert.equal(state.snapshot?.content, "王珂莹6.27");
  assert.equal(state.snapshot?.page.type, undefined);
  assert.equal(state.snapshot?.slide.category, undefined);
  assert.equal(state.snapshot?.slide.adminNote, undefined);
  assert.deepEqual(state.snapshot?.slide.elements.map((element) => element.layerIndex), [100, 200]);
  assert.equal(JSON.stringify(state).includes("通知公告"), false);
  assert.equal(JSON.stringify(state).includes("控制台备注"), false);
});
