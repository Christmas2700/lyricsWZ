import test from "node:test";
import assert from "node:assert/strict";

import {
  getKeyboardNavigationAction,
  isArrowNavigationKey,
  isTypingTarget
} from "./keyboardNavigation.js";

const workspaceState = {
  projectViewMode: "console",
  keyboardControlMode: "songs",
  activeResource: "songs",
  projectionMode: "lyric",
  projectionPausedByBlank: false,
  previewMode: "lyric"
};

test("keyboard helpers recognize arrows and preserve editable controls", () => {
  assert.equal(isArrowNavigationKey("ArrowDown"), true);
  assert.equal(isArrowNavigationKey("ArrowLeft"), true);
  assert.equal(isArrowNavigationKey("Space"), false);
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "div", isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: "button" }), false);
});

test("lyrics mode maps arrows to content navigation without projection state", () => {
  for (const key of ["ArrowDown", "ArrowRight", "PageDown"]) {
    assert.deepEqual(getKeyboardNavigationAction({ ...workspaceState, key }), {
      type: "navigateNext",
      preventDefault: true,
      navigationMode: "songs"
    });
  }
  for (const key of ["ArrowUp", "ArrowLeft", "PageUp"]) {
    assert.deepEqual(getKeyboardNavigationAction({ ...workspaceState, key }), {
      type: "navigatePrevious",
      preventDefault: true,
      navigationMode: "songs"
    });
  }
});

test("slide mode maps arrows to slide projection navigation", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowRight",
    keyboardControlMode: "slides",
    activeResource: "slides",
    projectionMode: "slide",
    previewMode: "slide"
  }), {
    type: "navigateNext",
    preventDefault: true,
    navigationMode: "slides"
  });
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowUp",
    projectionMode: "slideGroupTitle"
  }), {
    type: "navigatePrevious",
    preventDefault: true,
    navigationMode: "songs"
  });
});

test("Space advances both slides and lyrics", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "Space",
    keyboardControlMode: "slides",
    activeResource: "slides",
    projectionMode: "slide",
    previewMode: "slide"
  }), {
    type: "navigateNext",
    preventDefault: true,
    navigationMode: "slides"
  });
  assert.deepEqual(getKeyboardNavigationAction({ ...workspaceState, key: "Space" }), {
    type: "navigateNext",
    preventDefault: true,
    navigationMode: "songs"
  });
});

test("typing targets include every editable form control", () => {
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
});

test("projection state never changes content navigation and countdown content blocks navigation", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "PageUp",
    projectionMode: "blank",
    projectionPausedByBlank: true
  }), {
    type: "navigatePrevious",
    preventDefault: true,
    navigationMode: "songs"
  });
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowDown",
    projectionMode: "blank",
    projectionPausedByBlank: true
  }), {
    type: "navigateNext",
    preventDefault: true,
    navigationMode: "songs"
  });
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowLeft",
    activeResource: "countdown"
  }), {
    type: "preventOnly",
    preventDefault: true,
    navigationMode: null
  });
});

test("active content and preview decide navigation mode instead of Projection state", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowDown",
    activeResource: "songs",
    keyboardControlMode: "songs",
    previewMode: "lyric",
    projectionMode: "slide",
    projectionPausedByBlank: false
  }), {
    type: "navigateNext",
    preventDefault: true,
    navigationMode: "songs"
  });
});

test("arrows outside the workspace and non-arrow keys are ignored", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "ArrowDown",
    projectViewMode: "projectHome"
  }), {
    type: "ignore",
    preventDefault: false,
    navigationMode: null
  });
  assert.deepEqual(getKeyboardNavigationAction({ ...workspaceState, key: "Enter" }), {
    type: "ignore",
    preventDefault: false,
    navigationMode: null
  });
});
