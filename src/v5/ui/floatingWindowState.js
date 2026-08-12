const STORAGE_PREFIX = "lyrics-projection:floating-window:";
const DEFAULT_MARGIN = 20;
const BASE_Z_INDEX = 0;

let nextZIndex = BASE_Z_INDEX;
let nextCascadeIndex = 0;

function isFiniteGeometry(value) {
  return value
    && Number.isFinite(value.x)
    && Number.isFinite(value.y)
    && Number.isFinite(value.width)
    && Number.isFinite(value.height);
}

export function createFloatingWindowStorageKey(windowId) {
  return `${STORAGE_PREFIX}${String(windowId || "window")}`;
}

export function loadFloatingWindowGeometry(storage, windowId) {
  try {
    const rawValue = storage?.getItem(createFloatingWindowStorageKey(windowId));
    if (!rawValue) return null;
    const geometry = JSON.parse(rawValue);
    return isFiniteGeometry(geometry)
      ? {
          x: geometry.x,
          y: geometry.y,
          width: geometry.width,
          height: geometry.height
        }
      : null;
  } catch {
    return null;
  }
}

export function saveFloatingWindowGeometry(storage, windowId, geometry) {
  if (!isFiniteGeometry(geometry)) return;
  try {
    storage?.setItem(createFloatingWindowStorageKey(windowId), JSON.stringify({
      x: geometry.x,
      y: geometry.y,
      width: geometry.width,
      height: geometry.height
    }));
  } catch {
    // Storage may be unavailable in restricted renderer contexts.
  }
}

export function clampFloatingWindowGeometry(geometry, options = {}) {
  const viewportWidth = Math.max(1, Number(options.viewportWidth) || 1);
  const viewportHeight = Math.max(1, Number(options.viewportHeight) || 1);
  const margin = Math.max(0, Number(options.margin) || DEFAULT_MARGIN);
  const availableWidth = Math.max(1, viewportWidth - margin * 2);
  const availableHeight = Math.max(1, viewportHeight - margin * 2);
  const minWidth = Math.min(availableWidth, Math.max(1, Number(options.minWidth) || 320));
  const minHeight = Math.min(availableHeight, Math.max(1, Number(options.minHeight) || 220));
  const width = Math.min(availableWidth, Math.max(minWidth, Number(geometry?.width) || minWidth));
  const height = Math.min(availableHeight, Math.max(minHeight, Number(geometry?.height) || minHeight));
  const maxX = Math.max(margin, viewportWidth - margin - width);
  const maxY = Math.max(margin, viewportHeight - margin - height);

  return {
    x: Math.min(maxX, Math.max(margin, Number(geometry?.x) || margin)),
    y: Math.min(maxY, Math.max(margin, Number(geometry?.y) || margin)),
    width,
    height
  };
}

export function createDefaultFloatingWindowGeometry(options = {}) {
  const viewportWidth = Math.max(1, Number(options.viewportWidth) || 1280);
  const viewportHeight = Math.max(1, Number(options.viewportHeight) || 720);
  const margin = Math.max(0, Number(options.margin) || DEFAULT_MARGIN);
  const cascadeIndex = Number.isFinite(options.cascadeIndex)
    ? options.cascadeIndex
    : nextCascadeIndex++;
  const cascadeOffset = (Math.max(0, cascadeIndex) % 6) * 24;
  const width = Number(options.defaultWidth) || 520;
  const height = Number(options.defaultHeight) || 620;
  const avoidRect = options.avoidRect;
  const leftOfAvoidedArea = Number(avoidRect?.left) - width - margin - cascadeOffset;
  const rightOfAvoidedArea = Number(avoidRect?.right) + margin + cascadeOffset;
  let x = viewportWidth - width - margin - cascadeOffset;
  if (Number.isFinite(leftOfAvoidedArea) && leftOfAvoidedArea >= margin) {
    x = leftOfAvoidedArea;
  } else if (
    Number.isFinite(rightOfAvoidedArea)
    && rightOfAvoidedArea + width <= viewportWidth - margin
  ) {
    x = rightOfAvoidedArea;
  }

  return clampFloatingWindowGeometry({
    x,
    y: 72 + cascadeOffset,
    width,
    height
  }, {
    viewportWidth,
    viewportHeight,
    minWidth: options.minWidth,
    minHeight: options.minHeight,
    margin
  });
}

export function allocateFloatingWindowZIndex() {
  nextZIndex += 1;
  return nextZIndex;
}

export function updateFloatingWindowGeometry(startGeometry, deltaX, deltaY, mode) {
  return mode === "resizing"
    ? {
        ...startGeometry,
        width: startGeometry.width + deltaX,
        height: startGeometry.height + deltaY
      }
    : {
        ...startGeometry,
        x: startGeometry.x + deltaX,
        y: startGeometry.y + deltaY
      };
}
