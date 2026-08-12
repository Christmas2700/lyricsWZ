import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_LEGACY_SLIDE_GROUP_ID,
  DEFAULT_LEGACY_SLIDE_GROUP_TITLE,
  createBlankSlidePage,
  duplicateSlidePage,
  flattenSlideGroups,
  getFlatSlideIndexFromGroupPage,
  getGroupPageForFlatSlideIndex,
  getSlideGroupPageIndicator,
  insertSlidePage,
  moveSlideGroup,
  moveSlidePage,
  normalizeSlidePagePreviewState,
  normalizeSlideProjectionMode,
  normalizeSlideGroupsData,
  removeSlidePage,
  replaceSlideAtFlatIndex
} from "./slideGroups.js";

test("blank pages start with canonical elements and no title layer", () => {
  const page = createBlankSlidePage({
    pageId: "slide-new",
    background: { type: "image", url: "default.jpg" },
    style: { slideContent: { fontSize: 48 } }
  });

  assert.equal(page.id, "slide-new");
  assert.equal(page.title, "");
  assert.equal(page.content, "");
  assert.deepEqual(page.elements.map((element) => element.type), ["text"]);
  assert.equal(page.elements[0].role, "text");
  assert.equal(page.elements.some((element) => element.role === "title"), false);
  assert.notStrictEqual(page.background, page.style);
});

test("duplicating a page deep clones values and regenerates every id", () => {
  const source = {
    id: "slide-a",
    background: { type: "image", url: "bg.jpg" },
    style: { slideContent: { fontSize: 50 } },
    elements: [
      { id: "text-a", type: "text", text: "Hello", style: { xPercent: 40 } },
      { id: "image-a", type: "image", source: { src: "photo.jpg" }, position: { xPercent: 70 } }
    ]
  };
  const copy = duplicateSlidePage(source, {
    pageId: "slide-copy",
    createElementId: (element, index) => `slide-copy-${element.type}-${index + 1}`
  });

  assert.equal(copy.id, "slide-copy");
  assert.deepEqual(copy.elements.map((element) => element.id), [
    "slide-copy-text-1",
    "slide-copy-image-2"
  ]);
  assert.notStrictEqual(copy.elements, source.elements);
  assert.notStrictEqual(copy.background, source.background);
  assert.notStrictEqual(copy.style.slideContent, source.style.slideContent);
  copy.elements[0].style.xPercent = 90;
  assert.equal(source.elements[0].style.xPercent, 40);
});

test("page indicators use only the current group", () => {
  const groups = [
    { id: "a", pages: [{ id: "a1" }, { id: "a2" }] },
    { id: "b", pages: [{ id: "b1" }, { id: "b2" }, { id: "b3" }] }
  ];

  assert.deepEqual(getSlideGroupPageIndicator(groups, 3), {
    groupIndex: 1,
    pageIndex: 1,
    flatIndex: 3,
    current: 2,
    total: 3,
    label: "2/3"
  });
});

function normalizeSlide(slide = {}) {
  return {
    ...slide,
    id: slide.id || "generated-slide",
    style: slide.style
      ? JSON.parse(JSON.stringify(slide.style))
      : { slideTitle: { fontSize: 64 }, slideContent: { fontSize: 34 } }
  };
}

test("legacy slides migrate into a default slide group with isolated page styles", () => {
  const sharedStyle = {
    slideTitle: { fontSize: 72 },
    slideContent: { fontSize: 36 }
  };

  const slideGroups = normalizeSlideGroupsData({
    slides: [
      { id: "slide-1", title: "第一页", style: sharedStyle },
      { id: "slide-2", title: "第二页", style: sharedStyle }
    ]
  }, normalizeSlide);

  assert.equal(slideGroups.length, 1);
  assert.equal(slideGroups[0].id, DEFAULT_LEGACY_SLIDE_GROUP_ID);
  assert.equal(slideGroups[0].title, DEFAULT_LEGACY_SLIDE_GROUP_TITLE);
  assert.equal(slideGroups[0].pages.length, 2);
  assert.notStrictEqual(slideGroups[0].pages[0].style, slideGroups[0].pages[1].style);

  slideGroups[0].pages[0].style.slideTitle.fontSize = 96;
  assert.equal(slideGroups[0].pages[1].style.slideTitle.fontSize, 72);
});

test("flattening and flat-index lookup stay aligned with group/page positions", () => {
  const slideGroups = normalizeSlideGroupsData({
    slideGroups: [
      {
        id: "group-a",
        title: "通知事项",
        pages: [
          { id: "slide-1", title: "第 1 页" },
          { id: "slide-2", title: "第 2 页" }
        ]
      },
      {
        id: "group-b",
        title: "生日祝福",
        pages: [
          { id: "slide-3", title: "第 1 页" }
        ]
      }
    ]
  }, normalizeSlide);

  assert.deepEqual(
    flattenSlideGroups(slideGroups).map((slide) => slide.id),
    ["slide-1", "slide-2", "slide-3"]
  );
  assert.equal(getFlatSlideIndexFromGroupPage(slideGroups, 0, 1), 1);
  assert.equal(getFlatSlideIndexFromGroupPage(slideGroups, 1, 0), 2);
  assert.deepEqual(getGroupPageForFlatSlideIndex(slideGroups, 2), {
    groupIndex: 1,
    pageIndex: 0,
    flatIndex: 2
  });
});

test("page insert replace remove and move stay inside the current group", () => {
  const slideGroups = normalizeSlideGroupsData({
    slideGroups: [
      {
        id: "group-a",
        title: "通知事项",
        pages: [
          { id: "slide-1", title: "第 1 页" },
          { id: "slide-2", title: "第 2 页" }
        ]
      }
    ]
  }, normalizeSlide);

  const inserted = insertSlidePage(
    slideGroups,
    {
      groupIndex: 0,
      pageIndex: 0,
      slide: { id: "slide-1-copy", title: "复制页" }
    },
    normalizeSlide
  );
  assert.deepEqual(
    inserted[0].pages.map((page) => page.id),
    ["slide-1", "slide-1-copy", "slide-2"]
  );

  const replaced = replaceSlideAtFlatIndex(inserted, 1, { id: "slide-1-copy", title: "已替换标题" }, normalizeSlide);
  assert.equal(replaced[0].pages[1].title, "已替换标题");

  const moved = moveSlidePage(replaced, {
    groupIndex: 0,
    pageIndex: 2,
    direction: -1
  });
  assert.deepEqual(
    moved[0].pages.map((page) => page.id),
    ["slide-1", "slide-2", "slide-1-copy"]
  );

  const removed = removeSlidePage(moved, {
    groupIndex: 0,
    pageIndex: 1
  });
  assert.deepEqual(
    removed[0].pages.map((page) => page.id),
    ["slide-1", "slide-1-copy"]
  );
});

test("moving groups reorders whole groups without touching page order", () => {
  const slideGroups = normalizeSlideGroupsData({
    slideGroups: [
      {
        id: "group-a",
        title: "通知事项",
        pages: [{ id: "slide-1", title: "通知 1" }]
      },
      {
        id: "group-b",
        title: "生日祝福",
        pages: [{ id: "slide-2", title: "生日 1" }]
      }
    ]
  }, normalizeSlide);

  const moved = moveSlideGroup(slideGroups, {
    groupIndex: 1,
    direction: -1
  });

  assert.deepEqual(
    moved.map((group) => ({ id: group.id, pageIds: group.pages.map((page) => page.id) })),
    [
      { id: "group-b", pageIds: ["slide-2"] },
      { id: "group-a", pageIds: ["slide-1"] }
    ]
  );
});

test("legacy title-page state opens the real slide page instead", () => {
  assert.equal(normalizeSlideProjectionMode("slideGroupTitle"), "slide");
  assert.equal(normalizeSlideProjectionMode("lyric"), "lyric");
  assert.equal(normalizeSlideProjectionMode("unknown"), "blank");

  assert.deepEqual(
    normalizeSlidePagePreviewState({
      mode: "slideGroupTitle",
      slideIndex: 3,
      snapshot: { mode: "slideGroupTitle", groupTitle: "Legacy" }
    }, 1),
    {
      mode: "slide",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      lyricLines: [],
      slideIndex: 3
    }
  );
});

test("legacy default title label becomes a classification-only group name", () => {
  const [group] = normalizeSlideGroupsData({
    slideGroups: [{ id: "legacy-group", title: "默认标题", pages: [{ id: "page-1" }] }]
  });

  assert.equal(group.title, "默认幻灯片组");
});

test("legacy groups and pages without ids receive deterministic migration ids", () => {
  const legacyData = {
    slideGroups: [
      { title: "通知", pages: [{ title: "第一页" }, { title: "第二页" }] },
      { title: "回应", pages: [{ title: "第三页" }] }
    ]
  };

  const first = normalizeSlideGroupsData(legacyData, normalizeSlide);
  const second = normalizeSlideGroupsData(legacyData, normalizeSlide);

  assert.deepEqual(
    first.map((group) => ({ id: group.id, pageIds: group.pages.map((page) => page.id) })),
    second.map((group) => ({ id: group.id, pageIds: group.pages.map((page) => page.id) }))
  );
});
