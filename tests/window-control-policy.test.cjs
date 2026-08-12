const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

const {
  DEFAULT_PROJECTOR_CONTROL_POLICY,
  createMainWindowControlInputBridge,
  restoreMainFocusIfProjectorFocused
} = require("../electron/windowControlPolicy.cjs");

test("default projector policy is display-only and leaves a named future policy boundary", () => {
  assert.deepEqual(DEFAULT_PROJECTOR_CONTROL_POLICY, {
    focusable: false,
    ignoreMouseEvents: true,
    showInactive: true
  });
  assert.equal(Object.isFrozen(DEFAULT_PROJECTOR_CONTROL_POLICY), true);
});

test("restores main focus only when the projector is the focused Electron window", () => {
  const mainWindow = {
    destroyed: false,
    focusCalls: 0,
    isDestroyed() { return this.destroyed; },
    focus() { this.focusCalls += 1; }
  };
  const projectorWindow = { id: "projector", isDestroyed: () => false };
  const dialogWindow = { id: "dialog" };

  for (const focusedWindow of [null, mainWindow, dialogWindow]) {
    assert.equal(restoreMainFocusIfProjectorFocused({
      getFocusedWindow: () => focusedWindow,
      mainWindow,
      projectorWindow
    }), false);
  }
  assert.equal(mainWindow.focusCalls, 0);

  assert.equal(restoreMainFocusIfProjectorFocused({
    getFocusedWindow: () => projectorWindow,
    mainWindow,
    projectorWindow
  }), true);
  assert.equal(mainWindow.focusCalls, 1);
});

test("does not restore focus when either application window is unavailable", () => {
  const focusedProjector = { isDestroyed: () => false };
  const destroyedMain = { isDestroyed: () => true, focus() { throw new Error("must not focus"); } };
  assert.equal(restoreMainFocusIfProjectorFocused({
    getFocusedWindow: () => focusedProjector,
    mainWindow: destroyedMain,
    projectorWindow: focusedProjector
  }), false);
  assert.equal(restoreMainFocusIfProjectorFocused({
    getFocusedWindow: () => focusedProjector,
    mainWindow: { isDestroyed: () => false, focus() { throw new Error("must not focus"); } },
    projectorWindow: { isDestroyed: () => true }
  }), false);
});

function createInputEvent() {
  return {
    preventDefaultCalls: 0,
    preventDefault() { this.preventDefaultCalls += 1; }
  };
}

test("main-window bridge forwards desktop control keys once and prevents their DOM duplicate", () => {
  const webContents = new EventEmitter();
  const payloads = [];
  const bridge = createMainWindowControlInputBridge({
    webContents,
    isTyping: () => false,
    sendControlInput: (payload) => payloads.push(payload)
  });

  const controls = [
    ["ArrowUp", "ArrowUp"],
    ["ArrowDown", "ArrowDown"],
    ["ArrowLeft", "ArrowLeft"],
    ["ArrowRight", "ArrowRight"],
    ["PageUp", "PageUp"],
    ["PageDown", "PageDown"],
    [" ", "Space"],
    ["F4", "F4"]
  ];
  for (const [key, code] of controls) {
    const event = createInputEvent();
    webContents.emit("before-input-event", event, {
      type: "keyDown",
      key,
      code,
      isAutoRepeat: true,
      alt: false,
      control: true,
      meta: false,
      shift: true
    });
    assert.equal(event.preventDefaultCalls, 1);
  }

  assert.equal(payloads.length, controls.length);
  assert.deepEqual(payloads[0], {
    key: "ArrowUp",
    code: "ArrowUp",
    repeat: true,
    altKey: false,
    ctrlKey: true,
    metaKey: false,
    shiftKey: true
  });

  bridge.dispose();
  const eventAfterDispose = createInputEvent();
  webContents.emit("before-input-event", eventAfterDispose, { type: "keyDown", key: "ArrowDown", code: "ArrowDown" });
  assert.equal(eventAfterDispose.preventDefaultCalls, 0);
  assert.equal(payloads.length, controls.length);
});

test("main-window bridge ignores releases and ordinary keys", () => {
  const webContents = new EventEmitter();
  const payloads = [];
  createMainWindowControlInputBridge({
    webContents,
    isTyping: () => false,
    sendControlInput: (payload) => payloads.push(payload)
  });

  const keyUpEvent = createInputEvent();
  webContents.emit("before-input-event", keyUpEvent, { type: "keyUp", key: "ArrowDown", code: "ArrowDown" });
  const letterEvent = createInputEvent();
  webContents.emit("before-input-event", letterEvent, { type: "keyDown", key: "a", code: "KeyA" });

  assert.equal(keyUpEvent.preventDefaultCalls, 0);
  assert.equal(letterEvent.preventDefaultCalls, 0);
  assert.deepEqual(payloads, []);
});

test("main-window bridge forwards only modified Z for Preview position history", () => {
  const webContents = new EventEmitter();
  const payloads = [];
  createMainWindowControlInputBridge({
    webContents,
    isTyping: () => false,
    sendControlInput: (payload) => payloads.push(payload)
  });

  const plainZ = createInputEvent();
  webContents.emit("before-input-event", plainZ, {
    type: "keyDown",
    key: "z",
    code: "KeyZ"
  });
  const undo = createInputEvent();
  webContents.emit("before-input-event", undo, {
    type: "keyDown",
    key: "z",
    code: "KeyZ",
    meta: true
  });
  const redo = createInputEvent();
  webContents.emit("before-input-event", redo, {
    type: "keyDown",
    key: "Z",
    code: "KeyZ",
    control: true,
    shift: true
  });

  assert.equal(plainZ.preventDefaultCalls, 0);
  assert.equal(undo.preventDefaultCalls, 1);
  assert.equal(redo.preventDefaultCalls, 1);
  assert.deepEqual(payloads.map(({ code, metaKey, ctrlKey, shiftKey }) => ({
    code,
    metaKey,
    ctrlKey,
    shiftKey
  })), [
    { code: "KeyZ", metaKey: true, ctrlKey: false, shiftKey: false },
    { code: "KeyZ", metaKey: false, ctrlKey: true, shiftKey: true }
  ]);
});

test("typing context preserves editing keys while keeping F4 available", () => {
  const webContents = new EventEmitter();
  const payloads = [];
  createMainWindowControlInputBridge({
    webContents,
    isTyping: () => true,
    sendControlInput: (payload) => payloads.push(payload)
  });

  for (const [key, code] of [
    ["ArrowLeft", "ArrowLeft"],
    ["PageUp", "PageUp"],
    ["PageDown", "PageDown"],
    [" ", "Space"]
  ]) {
    const event = createInputEvent();
    webContents.emit("before-input-event", event, { type: "keyDown", key, code });
    assert.equal(event.preventDefaultCalls, 0);
  }

  const f4Event = createInputEvent();
  webContents.emit("before-input-event", f4Event, { type: "keyDown", key: "F4", code: "F4" });
  assert.equal(f4Event.preventDefaultCalls, 1);
  assert.deepEqual(payloads.map((payload) => payload.code), ["F4"]);
});
