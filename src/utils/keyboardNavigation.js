const NEXT_KEYS = new Set(["ArrowDown", "ArrowRight"]);
const PREVIOUS_KEYS = new Set(["ArrowUp", "ArrowLeft"]);
const NEXT_PAGE_KEYS = new Set(["PageDown"]);
const PREVIOUS_PAGE_KEYS = new Set(["PageUp"]);

export function isTypingTarget(target) {
  const tagName = target?.tagName?.toLowerCase();
  return Boolean(
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select" ||
    target?.isContentEditable
  );
}

export function isArrowNavigationKey(key) {
  return NEXT_KEYS.has(key) || PREVIOUS_KEYS.has(key);
}

function isProjectionNavigationKey(key) {
  return isArrowNavigationKey(key)
    || NEXT_PAGE_KEYS.has(key)
    || PREVIOUS_PAGE_KEYS.has(key)
    || key === "Space";
}

function getKeyboardNavigationMode({
  keyboardControlMode,
  activeResource,
  previewMode
}) {
  if (
    keyboardControlMode === "slides" ||
    activeResource === "slides" ||
    ["slide", "slideGroupTitle"].includes(previewMode)
  ) {
    return "slides";
  }

  return "songs";
}

export function getKeyboardNavigationAction({
  key,
  projectViewMode,
  keyboardControlMode,
  activeResource,
  previewMode
}) {
  if (!isProjectionNavigationKey(key)) {
    return { type: "ignore", preventDefault: false, navigationMode: null };
  }

  if (!["console", "workspace"].includes(projectViewMode)) {
    return { type: "ignore", preventDefault: false, navigationMode: null };
  }

  if (
    keyboardControlMode === "disabled" ||
    activeResource === "countdown"
  ) {
    return { type: "preventOnly", preventDefault: true, navigationMode: null };
  }

  const navigationMode = getKeyboardNavigationMode({
    keyboardControlMode,
    activeResource,
    previewMode
  });

  if (NEXT_KEYS.has(key) || NEXT_PAGE_KEYS.has(key) || key === "Space") {
    return {
      type: "navigateNext",
      preventDefault: true,
      navigationMode
    };
  }

  return {
    type: "navigatePrevious",
    preventDefault: true,
    navigationMode
  };
}
