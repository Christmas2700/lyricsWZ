const DEFAULT_PROJECTOR_CONTROL_POLICY = Object.freeze({
  focusable: false,
  ignoreMouseEvents: true,
  showInactive: true
});

const CONTROL_CODES = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Space",
  "F4",
  "KeyZ"
]);

function isWindowAvailable(windowRef) {
  return Boolean(windowRef && typeof windowRef.isDestroyed === "function" && !windowRef.isDestroyed());
}

function restoreMainFocusIfProjectorFocused({
  getFocusedWindow,
  mainWindow,
  projectorWindow
} = {}) {
  if (
    typeof getFocusedWindow !== "function"
    || !isWindowAvailable(mainWindow)
    || !isWindowAvailable(projectorWindow)
    || getFocusedWindow() !== projectorWindow
  ) {
    return false;
  }

  mainWindow.focus();
  return true;
}

function normalizeControlInput(input = {}) {
  const code = String(input.code || input.key || "");
  if (!CONTROL_CODES.has(code)) return null;
  if (code === "KeyZ" && !input.meta && !input.control) return null;
  return {
    key: String(input.key || code),
    code,
    repeat: Boolean(input.isAutoRepeat),
    altKey: Boolean(input.alt),
    ctrlKey: Boolean(input.control),
    metaKey: Boolean(input.meta),
    shiftKey: Boolean(input.shift)
  };
}

function createMainWindowControlInputBridge({
  webContents,
  isTyping = () => false,
  sendControlInput
} = {}) {
  if (!webContents?.on || !webContents?.removeListener || typeof sendControlInput !== "function") {
    throw new TypeError("main window control input bridge requires webContents and sendControlInput");
  }

  const handleBeforeInputEvent = (event, input = {}) => {
    if (input.type !== "keyDown") return;
    const payload = normalizeControlInput(input);
    if (!payload) return;
    if (isTyping() && payload.code !== "F4") return;

    event.preventDefault();
    sendControlInput(payload);
  };

  webContents.on("before-input-event", handleBeforeInputEvent);
  return {
    dispose() {
      webContents.removeListener("before-input-event", handleBeforeInputEvent);
    }
  };
}

module.exports = {
  DEFAULT_PROJECTOR_CONTROL_POLICY,
  createMainWindowControlInputBridge,
  restoreMainFocusIfProjectorFocused
};
