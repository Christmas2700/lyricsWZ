import test from "node:test";
import assert from "node:assert/strict";

import {
  getKeyboardNavigationAction,
  isArrowNavigationKey,
  isTypingTarget
} from "../src/utils/keyboardNavigation.js";

test("isArrowNavigationKey only matches supported arrow keys", () => {
  assert.equal(isArrowNavigationKey("ArrowDown"), true);
  assert.equal(isArrowNavigationKey("ArrowRight"), true);
  assert.equal(isArrowNavigationKey("ArrowUp"), true);
  assert.equal(isArrowNavigationKey("ArrowLeft"), true);
  assert.equal(isArrowNavigationKey("Space"), false);
});

test("isTypingTarget detects editable fields", () => {
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "textarea" }), true);
  assert.equal(isTypingTarget({ tagName: "select" }), true);
  assert.equal(isTypingTarget({ tagName: "div", isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: "button" }), false);
  assert.equal(isTypingTarget(null), false);
});

test("arrow keys are ignored outside the workspace view", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowDown",
      projectViewMode: "projectHome",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "lyric",
      projectionPausedByBlank: false,
      previewMode: "lyric"
    }),
    { type: "ignore", preventDefault: false, navigationMode: null }
  );
});

test("countdown and disabled keyboard mode block projection navigation", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowRight",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "countdown",
      projectionMode: "lyric",
      projectionPausedByBlank: false,
      previewMode: "lyric"
    }),
    { type: "preventOnly", preventDefault: true, navigationMode: null }
  );

  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowLeft",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "countdown",
      projectionPausedByBlank: false,
      previewMode: "lyric"
    }),
    { type: "preventOnly", preventDefault: true, navigationMode: null }
  );
});

test("lyrics mode projects previous and next program pages", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowDown",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "lyric",
      projectionPausedByBlank: false,
      previewMode: "lyric"
    }),
    { type: "projectNext", preventDefault: true, navigationMode: "songs" }
  );

  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowLeft",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "lyric",
      projectionPausedByBlank: false,
      previewMode: "lyric"
    }),
    { type: "projectPrevious", preventDefault: true, navigationMode: "songs" }
  );
});

test("slide mode projects previous and next slides", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowRight",
      projectViewMode: "workspace",
      keyboardControlMode: "slides",
      activeResource: "slides",
      projectionMode: "slide",
      projectionPausedByBlank: false,
      previewMode: "slide"
    }),
    { type: "projectNext", preventDefault: true, navigationMode: "slides" }
  );

  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowUp",
      projectViewMode: "workspace",
      keyboardControlMode: "slides",
      activeResource: "slides",
      projectionMode: "slide",
      projectionPausedByBlank: false,
      previewMode: "slide"
    }),
    { type: "projectPrevious", preventDefault: true, navigationMode: "slides" }
  );
});

test("slide group title mode still uses slide keyboard navigation", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowRight",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "slideGroupTitle",
      projectionPausedByBlank: false,
      previewMode: "blank"
    }),
    { type: "projectNext", preventDefault: true, navigationMode: "slides" }
  );

  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowLeft",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "slideGroupTitle",
      projectionPausedByBlank: false,
      previewMode: "blank"
    }),
    { type: "projectPrevious", preventDefault: true, navigationMode: "slides" }
  );
});

test("blank projection only moves preview and does not restore program output", () => {
  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowRight",
      projectViewMode: "workspace",
      keyboardControlMode: "slides",
      activeResource: "slides",
      projectionMode: "blank",
      projectionPausedByBlank: true,
      previewMode: "slide"
    }),
    { type: "movePreviewNext", preventDefault: true, navigationMode: "slides" }
  );

  assert.deepEqual(
    getKeyboardNavigationAction({
      key: "ArrowUp",
      projectViewMode: "workspace",
      keyboardControlMode: "songs",
      activeResource: "songs",
      projectionMode: "blank",
      projectionPausedByBlank: true,
      previewMode: "lyric"
    }),
    { type: "movePreviewPrevious", preventDefault: true, navigationMode: "songs" }
  );
});
