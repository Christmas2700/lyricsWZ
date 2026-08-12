import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSlideDraft,
  getPreviewSlideSource,
  saveSlideDraftToList,
  selectSlideForEditingState
} from "./slideEditorState.js";

function normalizeSlide(slide = {}) {
  return {
    id: slide.id || "generated-slide",
    type: slide.type || "自定义",
    title: slide.title || "",
    content: slide.content || "",
    background: {
      kind: slide.background?.kind || "color",
      value: slide.background?.value || "#000000"
    },
    style: {
      slideTitle: {
        fontSize: slide.style?.slideTitle?.fontSize || 64,
        color: slide.style?.slideTitle?.color || "#ffffff",
        fontFamily: slide.style?.slideTitle?.fontFamily || "Microsoft YaHei",
        verticalPosition: slide.style?.slideTitle?.verticalPosition || 40,
        textAlign: slide.style?.slideTitle?.textAlign || "center"
      },
      slideContent: {
        fontSize: slide.style?.slideContent?.fontSize || 34,
        color: slide.style?.slideContent?.color || "#e5e7eb",
        fontFamily: slide.style?.slideContent?.fontFamily || "Microsoft YaHei",
        verticalPosition: slide.style?.slideContent?.verticalPosition || 58,
        textAlign: slide.style?.slideContent?.textAlign || "center"
      }
    },
    image: {
      src: slide.image?.src || "",
      name: slide.image?.name || "",
      x: slide.image?.x ?? 50,
      y: slide.image?.y ?? 50,
      width: slide.image?.width ?? 35,
      opacity: slide.image?.opacity ?? 1,
      visible: slide.image?.visible ?? true
    }
  };
}

test("selecting another slide saves the current draft and loads the next slide draft", () => {
  const slides = [
    normalizeSlide({ id: "slide-1", title: "第一页", content: "原内容 1" }),
    normalizeSlide({ id: "slide-2", title: "第二页", content: "原内容 2" })
  ];

  const result = selectSlideForEditingState({
    slideList: slides,
    currentEditingIndex: 0,
    slideForm: normalizeSlide({ ...slides[0], content: "第一页已修改" }),
    nextIndex: 1,
    normalizeSlide
  });

  assert.equal(result.selectedSlideIndex, 1);
  assert.equal(result.editingSlideIndex, 1);
  assert.equal(result.slideList[0].content, "第一页已修改");
  assert.equal(result.slideForm.id, "slide-2");
  assert.equal(result.slideForm.content, "原内容 2");
});

test("saving a slide draft writes to the current editing index only", () => {
  const slides = [
    normalizeSlide({ id: "slide-1", title: "第一页", content: "原内容 1" }),
    normalizeSlide({ id: "slide-2", title: "第二页", content: "原内容 2" })
  ];

  const savedSlides = saveSlideDraftToList(
    slides,
    1,
    normalizeSlide({ ...slides[1], title: "第二页已修改", content: "第二页新内容" }),
    normalizeSlide
  );

  assert.equal(savedSlides[0].title, "第一页");
  assert.equal(savedSlides[0].content, "原内容 1");
  assert.equal(savedSlides[1].title, "第二页已修改");
  assert.equal(savedSlides[1].content, "第二页新内容");
});

test("preview uses the in-progress draft for the current editing slide", () => {
  const slides = [
    normalizeSlide({ id: "slide-1", title: "第一页", content: "原内容 1" }),
    normalizeSlide({ id: "slide-2", title: "第二页", content: "原内容 2" })
  ];
  const draft = normalizeSlide({ ...slides[1], content: "第二页草稿预览" });

  const previewSlide = getPreviewSlideSource({
    slideList: slides,
    previewSlideIndex: 1,
    editingSlideIndex: 1,
    slideForm: draft,
    normalizeSlide
  });

  assert.equal(previewSlide.id, "slide-2");
  assert.equal(previewSlide.content, "第二页草稿预览");
});

test("slide draft deep clones nested slide style objects", () => {
  const sourceSlide = normalizeSlide({
    id: "slide-1",
    style: {
      slideTitle: { fontSize: 72 },
      slideContent: { fontSize: 36 }
    }
  });

  const draft = buildSlideDraft(sourceSlide, normalizeSlide);
  draft.style.slideTitle.fontSize = 90;
  draft.style.slideContent.fontSize = 42;

  assert.equal(sourceSlide.style.slideTitle.fontSize, 72);
  assert.equal(sourceSlide.style.slideContent.fontSize, 36);
});

test("slide draft deep clones nested slide image objects", () => {
  const sourceSlide = normalizeSlide({
    id: "slide-1",
    image: {
      src: "file:///project/assets/slide-images/one.png",
      name: "one.png",
      x: 50,
      y: 50,
      width: 35,
      opacity: 1,
      visible: true
    }
  });

  const draft = buildSlideDraft(sourceSlide, normalizeSlide);
  draft.image.x = 12;
  draft.image.width = 48;
  draft.image.visible = false;

  assert.equal(sourceSlide.image.x, 50);
  assert.equal(sourceSlide.image.width, 35);
  assert.equal(sourceSlide.image.visible, true);
});
