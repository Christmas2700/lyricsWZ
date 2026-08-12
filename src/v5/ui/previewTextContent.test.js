import test from "node:test";
import assert from "node:assert/strict";

import {
  maskDeferredTextInWorkspace,
  replaceLyricPageText,
  splitEditableLines
} from "./previewTextContent.js";
import { createPersistableWorkspaceState } from "../../utils/projectPersistence.js";

test("splits DOM editable text into normalized lyric lines", () => {
  assert.deepEqual(splitEditableLines(" first \r\n\nsecond "), ["first", "second"]);
  assert.deepEqual(splitEditableLines(""), []);
});

test("lyric editing grows references without rebuilding pages", () => {
  const pages = [
    { id: "page-a", startIndex: 0, lineIndexes: [0], lyricStyle: { lyricMain: { xPercent: 40 } } },
    { id: "page-b", startIndex: 1, lineIndexes: [1], sideImage: { enabled: true } }
  ];
  const result = replaceLyricPageText({
    lyrics: ["old", "later"],
    pages,
    pageIndex: 0,
    text: "new first\nnew second"
  });

  assert.deepEqual(result.lyrics, ["new first", "new second", "later"]);
  assert.deepEqual(result.pages.map((page) => page.id), ["page-a", "page-b"]);
  assert.deepEqual(result.pages.map((page) => page.lineIndexes), [[0, 1], [2]]);
  assert.equal(result.pages[0].lyricStyle.lyricMain.xPercent, 40);
  assert.equal(result.pages[1].sideImage.enabled, true);
  assert.equal(result.activePageIndex, 0);
  assert.equal(result.pages[1] === pages[1], false);
});

test("lyric editing shrinks references while preserving untouched page identity", () => {
  const pages = [
    { id: "page-a", startIndex: 0, lineIndexes: [0, 1] },
    { id: "page-b", startIndex: 2, lineIndexes: [2] },
    { id: "page-c", startIndex: 9, lineIndexes: [] }
  ];
  const result = replaceLyricPageText({
    lyrics: ["one", "two", "three"],
    pages,
    pageIndex: 0,
    text: "replacement"
  });

  assert.deepEqual(result.lyrics, ["replacement", "three"]);
  assert.deepEqual(result.pages[0].lineIndexes, [0]);
  assert.deepEqual(result.pages[1].lineIndexes, [1]);
  assert.equal(result.pages[2], pages[2]);
  assert.equal(result.pages[2].id, "page-c");
});

test("non-contiguous selected lines keep every unselected lyric in order", () => {
  const result = replaceLyricPageText({
    lyrics: ["zero", "one", "two", "three", "four"],
    pages: [
      { id: "page-a", startIndex: 1, lineIndexes: [1, 3] },
      { id: "page-b", startIndex: 0, lineIndexes: [0, 2, 4] }
    ],
    pageIndex: 0,
    text: "ONE\nTHREE\nEXTRA"
  });

  assert.deepEqual(result.lyrics, ["zero", "ONE", "two", "THREE", "EXTRA", "four"]);
  assert.deepEqual(result.pages[0].lineIndexes, [1, 3, 4]);
  assert.deepEqual(result.pages[1].lineIndexes, [0, 2, 5]);
});

test("an unchanged lyric edit preserves lyric and page object identity", () => {
  const lyrics = ["same", "later"];
  const pages = [
    { id: "page-a", startIndex: 0, lineIndexes: [0] },
    { id: "page-b", startIndex: 1, lineIndexes: [1] }
  ];
  const result = replaceLyricPageText({ lyrics, pages, pageIndex: 0, text: "same" });

  assert.equal(result.lyrics, lyrics);
  assert.equal(result.pages, pages);
  assert.equal(result.pages[0], pages[0]);
  assert.equal(result.pages[1], pages[1]);
});

test("persistence masks restore only the pending adapter field", () => {
  const workspace = {
    songs: [{
      id: "song-1",
      title: "Live title",
      tag: "Live tag",
      lyrics: ["live lyric"],
      lyricPages: [{
        id: "page-1",
        startIndex: 0,
        lineIndexes: [0],
        elements: [{ id: "lyric-text", type: "text", role: "lyric", text: "live lyric", style: {} }]
      }]
    }],
    slideGroups: [{
      id: "group-1",
      title: "Live group",
      pages: [{
        id: "slide-1",
        title: "Live slide title",
        content: "Live slide content",
        textElements: [{ id: "text-1", text: "Live ordinary text" }]
        ,elements: [{ id: "slide-element-text", type: "text", role: "slide", text: "Live element text", style: {} }]
      }]
    }],
    slides: [{
      id: "slide-1",
      title: "Live slide title",
      content: "Live slide content",
      textElements: [{ id: "text-1", text: "Live ordinary text" }]
      ,elements: [{ id: "slide-element-text", type: "text", role: "slide", text: "Live element text", style: {} }]
    }]
  };
  const cases = [
    {
      transaction: {
        adapterKey: "lyric",
        target: { songId: "song-1" },
        beforePersistedValue: {
          lyrics: ["saved lyric"],
          lyricPages: [{ id: "page-1", startIndex: 0, lineIndexes: [0] }]
        }
      },
      read: (masked) => masked.songs[0].lyrics[0],
      expected: "saved lyric"
    },
    { adapterKey: "song-title", target: { songId: "song-1" }, field: "title", expected: "Saved title" },
    { adapterKey: "song-tag", target: { songId: "song-1" }, field: "tag", expected: "Saved tag" },
    { adapterKey: "slide-title", target: { slideId: "slide-1" }, field: "title", expected: "Saved slide title" },
    { adapterKey: "slide-content", target: { slideId: "slide-1" }, field: "content", expected: "Saved slide content" },
    {
      transaction: {
        adapterKey: "slide-text:text-1",
        target: { slideId: "slide-1", textElementId: "text-1" },
        beforePersistedValue: "Saved ordinary text"
      },
      read: (masked) => masked.slideGroups[0].pages[0].textElements[0].text,
      expected: "Saved ordinary text"
    },
    {
      transaction: {
        adapterKey: "lyric-element:lyric-text",
        target: { songId: "song-1", pageIndex: 0, elementId: "lyric-text" },
        beforePersistedValue: {
          lyrics: ["saved element lyric"],
          lyricPages: [{
            id: "page-1",
            startIndex: 0,
            lineIndexes: [0],
            elements: [{ id: "lyric-text", type: "text", role: "lyric", text: "saved element lyric", style: {} }]
          }]
        }
      },
      read: (masked) => masked.songs[0].lyricPages[0].elements[0].text,
      expected: "saved element lyric"
    },
    {
      transaction: {
        adapterKey: "slide-element:slide-element-text",
        target: { slideId: "slide-1", elementId: "slide-element-text" },
        beforePersistedValue: "Saved element text"
      },
      read: (masked) => masked.slideGroups[0].pages[0].elements[0].text,
      expected: "Saved element text"
    },
    { adapterKey: "slide-group-title", target: { groupId: "group-1" }, field: "title", expected: "Saved group" }
  ];

  for (const item of cases) {
    const transaction = item.transaction ?? {
      adapterKey: item.adapterKey,
      target: item.target,
      beforePersistedValue: item.expected
    };
    const masked = maskDeferredTextInWorkspace(workspace, transaction);
    if (item.read) {
      assert.equal(item.read(masked), item.expected);
    } else if (item.adapterKey.startsWith("song-")) {
      assert.equal(masked.songs[0][item.field], item.expected);
    } else if (item.adapterKey.startsWith("slide-") && item.adapterKey !== "slide-group-title") {
      assert.equal(masked.slideGroups[0].pages[0][item.field], item.expected);
      assert.equal(masked.slides[0][item.field], item.expected);
    } else {
      assert.equal(masked.slideGroups[0][item.field], item.expected);
    }
    assert.equal(workspace.songs[0].title, "Live title");
    assert.equal(workspace.slideGroups[0].pages[0].title, "Live slide title");
  }
});

test("masking before compatibility synchronization keeps deferred slide text consistent", () => {
  const workspace = {
    slideGroups: [{
      id: "group-1",
      pages: [{
        id: "slide-1",
        elements: [{ id: "text-1", type: "text", role: "slide", text: "LIVE", style: {} }],
        textElements: [{ id: "text-1", text: "LIVE", style: {} }]
      }]
    }]
  };
  const masked = maskDeferredTextInWorkspace(workspace, {
    adapterKey: "slide-element:text-1",
    target: { slideId: "slide-1", elementId: "text-1" },
    beforePersistedValue: "SAVED"
  });
  const persisted = createPersistableWorkspaceState(masked);

  assert.equal(persisted.slideGroups[0].pages[0].elements[0].text, "SAVED");
  assert.equal(persisted.slideGroups[0].pages[0].textElements[0].text, "SAVED");
});
