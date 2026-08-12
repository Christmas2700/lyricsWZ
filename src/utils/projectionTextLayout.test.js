import test from "node:test";
import assert from "node:assert/strict";
import {
  PROJECTION_DEFAULT,
  buildProjectionCenteredBlockStyle,
  buildProjectionSideBlockStyle,
  buildProjectionStackStyle,
  resolveProjectionFontSize,
  resolveProjectionGap,
  resolveProjectionTop
} from "./projectionTextLayout.js";

test("uses shared projection defaults when no user style is set", () => {
  assert.deepEqual(resolveProjectionTop([], { legacyPercentFallback: 72 }), {
    top: "30px",
    transform: undefined,
    mode: "default"
  });
  assert.equal(resolveProjectionFontSize(), PROJECTION_DEFAULT.titleFontSize);
  assert.equal(resolveProjectionGap(), PROJECTION_DEFAULT.gap);
  assert.deepEqual(buildProjectionStackStyle([], { legacyPercentFallback: 40 }), {
    position: "absolute",
    zIndex: 2,
    left: "160px",
    right: "160px",
    top: "30px",
    transform: undefined,
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  });
});

test("prefers explicit user top, fontSize, and gap values over defaults", () => {
  assert.deepEqual(resolveProjectionTop([{ top: 84 }]), {
    top: "84px",
    transform: undefined,
    mode: "absolute"
  });
  assert.equal(resolveProjectionFontSize({ fontSize: 132 }), 132);
  assert.equal(resolveProjectionGap({ gap: 18 }), 18);
});

test("keeps legacy percent-based user positioning without replacing it with default top", () => {
  assert.deepEqual(resolveProjectionTop([{ yPercent: 61 }], { legacyPercentFallback: 72 }), {
    top: "61%",
    transform: "translateY(-50%)",
    mode: "percent"
  });

  assert.deepEqual(buildProjectionCenteredBlockStyle([{ yPercent: 61 }], { legacyPercentFallback: 72 }), {
    left: "50%",
    top: "61%",
    right: "auto",
    bottom: "auto",
    width: "88%",
    maxWidth: "88%",
    transform: "translate(-50%, -50%)"
  });

  assert.deepEqual(buildProjectionSideBlockStyle([{ yPercent: 61 }], { legacyPercentFallback: 72 }), {
    top: "61%",
    left: "6%",
    right: "auto",
    width: "58%",
    maxWidth: "62%",
    bottom: "auto",
    transform: "translateY(-50%)"
  });
});

test("treats legacy built-in percent defaults as unset so shared top default can apply", () => {
  assert.deepEqual(resolveProjectionTop([{ yPercent: 72 }], { legacyPercentFallback: 72 }), {
    top: "30px",
    transform: undefined,
    mode: "default"
  });
  assert.deepEqual(resolveProjectionTop([{ verticalPosition: 40 }], { legacyPercentFallback: 40 }), {
    top: "30px",
    transform: undefined,
    mode: "default"
  });
});
