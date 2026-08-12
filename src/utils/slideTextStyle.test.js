import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSlideTextStyles,
  normalizeSlideTextStyle
} from "./slideTextStyle.js";

const fallbackStyle = {
  slideTitle: {
    fontSize: 64,
    color: "#fef3c7",
    fontFamily: "Microsoft YaHei",
    verticalPosition: 40,
    textAlign: "center"
  },
  slideContent: {
    fontSize: 34,
    color: "#e5e7eb",
    fontFamily: "Microsoft YaHei",
    verticalPosition: 58,
    textAlign: "center"
  }
};

test("each slide style gets its own nested objects", () => {
  const slideAStyle = normalizeSlideTextStyle({
    slideTitle: { fontSize: 80 }
  }, fallbackStyle);
  const slideBStyle = normalizeSlideTextStyle({}, fallbackStyle);

  slideAStyle.slideTitle.fontSize = 96;
  slideAStyle.slideContent.color = "#ffffff";

  assert.equal(fallbackStyle.slideTitle.fontSize, 64);
  assert.equal(fallbackStyle.slideContent.color, "#e5e7eb");
  assert.equal(slideBStyle.slideTitle.fontSize, 64);
  assert.equal(slideBStyle.slideContent.color, "#e5e7eb");
});

test("rendered slide text styles prefer the current slide style", () => {
  const renderedStyles = buildSlideTextStyles(
    {
      slideTitle: {
        fontSize: 88,
        verticalPosition: 22,
        textAlign: "left",
        color: "#111111",
        fontFamily: "Georgia"
      },
      slideContent: {
        fontSize: 40,
        verticalPosition: 66,
        textAlign: "right",
        color: "#222222",
        fontFamily: "Arial"
      }
    },
    fallbackStyle,
    (fontSize) => `${fontSize}px`
  );

  assert.deepEqual(renderedStyles.title, {
    top: "22%",
    textAlign: "left",
    fontSize: "88px",
    color: "#111111",
    fontFamily: "Georgia"
  });
  assert.deepEqual(renderedStyles.content, {
    top: "66%",
    textAlign: "right",
    fontSize: "40px",
    color: "#222222",
    fontFamily: "Arial"
  });
});

test("rendered slide text styles prefer xPercent and yPercent over verticalPosition", () => {
  const renderedStyles = buildSlideTextStyles(
    {
      slideTitle: {
        xPercent: 25,
        yPercent: 30,
        verticalPosition: 70
      }
    },
    fallbackStyle,
    (fontSize) => `${fontSize}px`
  );

  assert.equal(renderedStyles.title.left, "25%");
  assert.equal(renderedStyles.title.top, "30%");
});

test("rendered slide text styles fall back to verticalPosition when yPercent is absent", () => {
  const renderedStyles = buildSlideTextStyles(
    { slideTitle: { verticalPosition: 70 } },
    fallbackStyle,
    (fontSize) => `${fontSize}px`
  );

  assert.equal(renderedStyles.title.top, "70%");
});

test("normalization does not let fallback yPercent override a legacy verticalPosition", () => {
  const normalized = normalizeSlideTextStyle(
    { slideTitle: { verticalPosition: 70 } },
    { slideTitle: { xPercent: 50, yPercent: 40, verticalPosition: 40 } }
  );

  assert.equal(normalized.slideTitle.xPercent, 50);
  assert.equal(normalized.slideTitle.yPercent, 70);
  assert.equal(normalized.slideTitle.verticalPosition, 70);
});
