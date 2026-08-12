import test from "node:test";
import assert from "node:assert/strict";

import {
  createBlankSlideTextElements,
  getSlideTextElementById,
  getSlideTextSummary,
  normalizeSlideTextElements,
  parseSlideTextAdapterKey,
  replaceSlideTextElement
} from "./slideTextElements.js";

test("legacy title and content become ordinary text elements without deleting legacy data", () => {
  const slide = normalizeSlideTextElements({
    id: "slide-1",
    title: "Welcome",
    content: "Service begins",
    style: {
      slideTitle: { xPercent: 50, yPercent: 25, fontSize: 64 },
      slideContent: { xPercent: 50, yPercent: 60, fontSize: 34 }
    }
  });

  assert.equal(slide.title, "Welcome");
  assert.equal(slide.content, "Service begins");
  assert.deepEqual(slide.textElements.map((item) => item.text), ["Welcome", "Service begins"]);
  assert.equal(slide.textElements[0].style.yPercent, 25);
  assert.equal(slide.textElements[1].style.yPercent, 60);
});

test("existing ordinary text elements stay authoritative over legacy fields", () => {
  const slide = normalizeSlideTextElements({
    id: "slide-2",
    title: "Legacy title",
    content: "Legacy content",
    textElements: [
      {
        id: "custom-text",
        text: "Ordinary text",
        style: { xPercent: 37, yPercent: 42, fontSize: 48 }
      }
    ]
  });

  assert.equal(slide.textElements.length, 1);
  assert.equal(slide.textElements[0].id, "custom-text");
  assert.equal(slide.textElements[0].text, "Ordinary text");
  assert.equal(slide.textElements[0].style.xPercent, 37);
});

test("an existing page with an empty element list becomes directly editable", () => {
  const slide = normalizeSlideTextElements({
    id: "slide-empty",
    textElements: []
  }, {
    slideContent: { xPercent: 50, yPercent: 58, fontSize: 34 }
  });

  assert.equal(slide.textElements.length, 1);
  assert.equal(slide.textElements[0].id, "slide-empty-text-1");
  assert.equal(slide.textElements[0].text, "");
  assert.equal(slide.textElements[0].style.yPercent, 58);
});

test("a new page owns one empty ordinary text element", () => {
  const textElements = createBlankSlideTextElements("slide-new", {
    xPercent: 50,
    yPercent: 58,
    fontSize: 34
  });

  assert.deepEqual(textElements.map((item) => item.text), [""]);
  assert.equal(textElements[0].id, "slide-new-text-1");
  assert.equal(textElements[0].style.yPercent, 58);
});

test("ordinary text lookup replacement and summary use element data", () => {
  const slide = normalizeSlideTextElements({
    id: "slide-3",
    textElements: [
      { id: "text-a", text: "First line", style: { xPercent: 50, yPercent: 40 } },
      { id: "text-b", text: "Second line", style: { xPercent: 50, yPercent: 60 } }
    ]
  });

  assert.equal(getSlideTextElementById(slide, "text-b")?.text, "Second line");
  const updated = replaceSlideTextElement(slide, "text-a", {
    text: "Updated",
    style: { xPercent: 25 }
  });
  assert.equal(updated.textElements[0].text, "Updated");
  assert.equal(updated.textElements[0].style.xPercent, 25);
  assert.equal(updated.textElements[0].style.yPercent, 40);
  assert.equal(getSlideTextSummary(updated), "Updated Second line");
});

test("ordinary slide text adapter keys resolve only their element id", () => {
  assert.equal(parseSlideTextAdapterKey("slide-text:text-a"), "text-a");
  assert.equal(parseSlideTextAdapterKey("slide-title"), null);
  assert.equal(parseSlideTextAdapterKey("slide-text:"), null);
});

test("slide summaries prefer canonical elements over every legacy text field", () => {
  assert.equal(getSlideTextSummary({
    title: "LEGACY TITLE",
    content: "LEGACY CONTENT",
    textElements: [{ text: "LEGACY TEXT" }],
    elements: [
      { id: "text-1", type: "text", text: "CANONICAL" },
      { id: "image-1", type: "image", source: { src: "photo.jpg" } }
    ]
  }), "CANONICAL");
});
