export const PREVIEW_STAGE_WIDTH = 1920;
export const PREVIEW_STAGE_HEIGHT = 1080;
export const PREVIEW_SNAP_SCREEN_PX = 14;
export const PREVIEW_VISIBLE_GLYPH_EPSILON = 1;
export const PREVIEW_DRAG_THRESHOLD_SCREEN_PX = 4;
const ELEMENT_RESIZE_HANDLES = Object.freeze({
  nw: { x: -1, y: -1 },
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 }
});

export function calculateProportionalElementResize({
  center,
  width,
  height,
  handle,
  delta,
  minSize = 24
} = {}) {
  const startWidth = positiveNumber(width, 1);
  const startHeight = positiveNumber(height, 1);
  const direction = ELEMENT_RESIZE_HANDLES[handle] || ELEMENT_RESIZE_HANDLES.se;
  const startCenter = {
    x: finiteNumber(center?.x),
    y: finiteNumber(center?.y)
  };
  const baseVector = {
    x: direction.x * startWidth,
    y: direction.y * startHeight
  };
  const anchor = {
    x: startCenter.x - baseVector.x / 2,
    y: startCenter.y - baseVector.y / 2
  };
  const draggedVector = {
    x: baseVector.x + finiteNumber(delta?.x),
    y: baseVector.y + finiteNumber(delta?.y)
  };
  const baseLengthSquared = baseVector.x ** 2 + baseVector.y ** 2;
  const projectedScale = baseLengthSquared > 0
    ? (draggedVector.x * baseVector.x + draggedVector.y * baseVector.y) / baseLengthSquared
    : 1;
  const minimumScale = Math.max(
    positiveNumber(minSize, 24) / startWidth,
    positiveNumber(minSize, 24) / startHeight
  );
  const scale = Math.max(minimumScale, projectedScale);

  return {
    center: {
      x: anchor.x + baseVector.x * scale / 2,
      y: anchor.y + baseVector.y * scale / 2
    },
    width: startWidth * scale,
    height: startHeight * scale,
    scale
  };
}

export const calculateProportionalImageResize = calculateProportionalElementResize;

export function getEditablePreviewNodes(stageSnapshot) {
  const nodes = Array.isArray(stageSnapshot?.scene?.nodes)
    ? stageSnapshot.scene.nodes
    : [];

  return nodes
    .filter((node) =>
      typeof node?.id === "string"
      && (
        (
          typeof node?.editableElement?.adapterKey === "string"
          && ["text", "image"].includes(node.editableElement.type)
        )
        || typeof node?.editableText?.adapterKey === "string"
      )
      && [node.centerX, node.centerY].every(Number.isFinite)
    );
}

export function getPreviewHitZIndex(node) {
  return node?.kind === "text" && node?.role === "title" ? 2 : 1;
}

export function createPreviewPositionLegacyState(previewState, lyricPage, liveSong) {
  if (
    previewState?.mode !== "lyric"
    || !lyricPage
    || typeof lyricPage !== "object"
  ) {
    return previewState;
  }

  const snapshot = previewState.snapshot && typeof previewState.snapshot === "object"
    ? previewState.snapshot
    : {};
  const capturedSong = snapshot.song && typeof snapshot.song === "object"
    ? snapshot.song
    : null;
  const liveSongMatchesCapture =
    capturedSong
    && liveSong
    && typeof liveSong === "object"
    && capturedSong.id === liveSong.id
    && previewState.songId === liveSong.id;
  const previewSong = liveSongMatchesCapture
    ? {
        ...capturedSong,
        globalElements: cloneHistoryEntry(
          Array.isArray(liveSong.globalElements) ? liveSong.globalElements : []
        )
      }
    : capturedSong;
  const pagePayload = snapshot.pagePayload && typeof snapshot.pagePayload === "object"
    ? snapshot.pagePayload
    : {};
  const capturedLyricPage =
    pagePayload.lyricPage && typeof pagePayload.lyricPage === "object"
      ? pagePayload.lyricPage
      : null;
  const liveLyricPageMatchesCapture =
    capturedLyricPage
    && lyricPage
    && capturedLyricPage.id === lyricPage.id;
  const previewLyricPage = liveLyricPageMatchesCapture
    ? lyricPage
    : capturedLyricPage || lyricPage;

  return {
    ...previewState,
    snapshot: {
      ...snapshot,
      ...(previewSong ? { song: previewSong } : {}),
      pagePayload: {
        ...pagePayload,
        pageIndex: previewState.lyricPageIndex,
        pageLineIndexes: Array.isArray(previewState.lyricPageLineIndexes)
          ? [...previewState.lyricPageLineIndexes]
          : Array.isArray(previewState.lineIndexes)
            ? [...previewState.lineIndexes]
            : [],
        lyricLines: Array.isArray(previewState.lyricLines)
          ? [...previewState.lyricLines]
          : [],
        lyricText: previewState.lyricText || "",
        nextLyricText: previewState.nextLyricText || "",
        lyricPage: cloneHistoryEntry(previewLyricPage)
      }
    }
  };
}

export function clientPointToStagePoint(point, rect, stage = {}) {
  const rectWidth = Number(rect?.width);
  const rectHeight = Number(rect?.height);
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);

  if (!(rectWidth > 0) || !(rectHeight > 0)) {
    return { x: 0, y: 0 };
  }

  return {
    x: (finiteNumber(point?.clientX) - finiteNumber(rect?.left)) * stageWidth / rectWidth,
    y: (finiteNumber(point?.clientY) - finiteNumber(rect?.top)) * stageHeight / rectHeight
  };
}

export function clientDeltaToStageDelta(startPoint, currentPoint, previewScale = 1) {
  const scale = positiveNumber(previewScale, 1);
  return {
    x: (finiteNumber(currentPoint?.clientX) - finiteNumber(startPoint?.clientX)) / scale,
    y: (finiteNumber(currentPoint?.clientY) - finiteNumber(startPoint?.clientY)) / scale
  };
}

export function stageCenterToPercent(center, stage = {}) {
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);

  return {
    xPercent: finiteNumber(center?.x) / stageWidth * 100,
    yPercent: finiteNumber(center?.y) / stageHeight * 100
  };
}

export function percentToStageCenter(position, stage = {}) {
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);

  return {
    x: finiteNumber(position?.xPercent) / 100 * stageWidth,
    y: finiteNumber(position?.yPercent) / 100 * stageHeight
  };
}

export function clampCenterToVisibleGlyphs(
  center,
  glyphBounds,
  stage = {},
  epsilon = PREVIEW_VISIBLE_GLYPH_EPSILON
) {
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);
  const visibleEpsilon = positiveNumber(epsilon, PREVIEW_VISIBLE_GLYPH_EPSILON);

  return {
    x: clamp(
      finiteNumber(center?.x),
      visibleEpsilon - finiteNumber(glyphBounds?.right),
      stageWidth - visibleEpsilon - finiteNumber(glyphBounds?.left)
    ),
    y: clamp(
      finiteNumber(center?.y),
      visibleEpsilon - finiteNumber(glyphBounds?.bottom),
      stageHeight - visibleEpsilon - finiteNumber(glyphBounds?.top)
    )
  };
}

export function snapCenterToStageCenter(center, stage = {}, previewScale = 1) {
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);
  const logicalThreshold = PREVIEW_SNAP_SCREEN_PX / positiveNumber(previewScale, 1);
  const x = finiteNumber(center?.x);
  const y = finiteNumber(center?.y);
  const guideX = Math.abs(x - stageWidth / 2) <= logicalThreshold;
  const guideY = Math.abs(y - stageHeight / 2) <= logicalThreshold;

  return {
    x: guideX ? stageWidth / 2 : x,
    y: guideY ? stageHeight / 2 : y,
    guideX,
    guideY
  };
}

export function createPreviewTextInteractionState() {
  return {
    mode: "idle",
    selectedNodeId: null
  };
}

export function transitionPreviewTextInteraction(state, event) {
  const current = state && typeof state === "object"
    ? state
    : createPreviewTextInteractionState();
  const type = event?.type;

  if (type === "SELECT") {
    const nodeId = typeof event?.nodeId === "string" ? event.nodeId : null;
    return nodeId
      ? { mode: "selected", selectedNodeId: nodeId }
      : createPreviewTextInteractionState();
  }
  if (type === "START_DRAG") {
    return current.mode === "selected"
      ? { ...current, mode: "dragging" }
      : current;
  }
  if (type === "END_DRAG") {
    return current.mode === "dragging"
      ? { ...current, mode: "selected" }
      : current;
  }
  if (type === "START_EDIT") {
    const nodeId = typeof event?.nodeId === "string"
      ? event.nodeId
      : current.selectedNodeId;
    return nodeId
      ? { mode: "editing", selectedNodeId: nodeId }
      : current;
  }
  if (type === "END_EDIT" || type === "CANCEL_EDIT") {
    return current.mode === "editing"
      ? { ...current, mode: "selected" }
      : current;
  }
  if (type === "CLEAR") return createPreviewTextInteractionState();
  return current;
}

export function createPositionHistory(limit = 10) {
  const capacity = Math.max(1, Math.floor(positiveNumber(limit, 10)));
  let undoStack = [];
  let redoStack = [];

  return {
    push(entry) {
      if (!entry) return;
      undoStack = [...undoStack, cloneHistoryEntry(entry)].slice(-capacity);
      redoStack = [];
    },
    undo() {
      const entry = undoStack.at(-1);
      if (!entry) return null;
      undoStack = undoStack.slice(0, -1);
      redoStack = [...redoStack, entry];
      return cloneHistoryEntry(entry);
    },
    redo() {
      const entry = redoStack.at(-1);
      if (!entry) return null;
      redoStack = redoStack.slice(0, -1);
      undoStack = [...undoStack, entry].slice(-capacity);
      return cloneHistoryEntry(entry);
    },
    clear() {
      undoStack = [];
      redoStack = [];
    },
    getState() {
      return {
        undo: undoStack.map(cloneHistoryEntry),
        redo: redoStack.map(cloneHistoryEntry)
      };
    }
  };
}

export function createPositionSaveScheduler({
  flush,
  delayMs = 500,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout
} = {}) {
  let timerId = null;

  return {
    schedule() {
      if (timerId !== null) clearTimer(timerId);
      timerId = setTimer(async () => {
        timerId = null;
        if (typeof flush === "function") await flush();
      }, positiveNumber(delayMs, 500));
    },
    cancel() {
      if (timerId === null) return;
      clearTimer(timerId);
      timerId = null;
    }
  };
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function cloneHistoryEntry(entry) {
  return typeof structuredClone === "function"
    ? structuredClone(entry)
    : JSON.parse(JSON.stringify(entry));
}
