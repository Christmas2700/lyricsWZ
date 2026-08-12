import { PREVIEW_STAGE_HEIGHT, PREVIEW_STAGE_WIDTH } from "./previewPositionEditor.js";

export function getRenderedTextRangeRects(element) {
  const document = element?.ownerDocument;
  if (
    !document
    || typeof document.createTreeWalker !== "function"
    || typeof document.createRange !== "function"
  ) {
    return [];
  }

  const walker = document.createTreeWalker(
    element,
    globalThis.NodeFilter?.SHOW_TEXT ?? 4
  );
  const rects = [];
  let textNode = walker.nextNode();

  while (textNode) {
    const range = document.createRange();
    range.selectNodeContents(textNode);
    for (const rect of Array.from(range.getClientRects?.() ?? [])) {
      const normalized = normalizeRect(rect);
      if (normalized) rects.push(normalized);
    }
    range.detach?.();
    textNode = walker.nextNode();
  }

  return rects;
}

export function screenRectsToRelativeGlyphBounds(
  rects,
  stageRect,
  center,
  stage = {}
) {
  const stageRectWidth = Number(stageRect?.width);
  const stageRectHeight = Number(stageRect?.height);
  const stageWidth = positiveNumber(stage?.width, PREVIEW_STAGE_WIDTH);
  const stageHeight = positiveNumber(stage?.height, PREVIEW_STAGE_HEIGHT);
  const stageLeft = Number(stageRect?.left);
  const stageTop = Number(stageRect?.top);

  if (
    !(stageRectWidth > 0)
    || !(stageRectHeight > 0)
    || !Number.isFinite(stageLeft)
    || !Number.isFinite(stageTop)
  ) {
    return null;
  }

  const validRects = Array.isArray(rects)
    ? rects.map(normalizeRect).filter(Boolean)
    : [];
  if (validRects.length === 0) return null;

  const union = validRects.reduce((bounds, rect) => ({
    left: Math.min(bounds.left, rect.left),
    top: Math.min(bounds.top, rect.top),
    right: Math.max(bounds.right, rect.right),
    bottom: Math.max(bounds.bottom, rect.bottom)
  }), validRects[0]);
  const scaleX = stageWidth / stageRectWidth;
  const scaleY = stageHeight / stageRectHeight;
  const centerX = finiteNumber(center?.x);
  const centerY = finiteNumber(center?.y);

  return {
    left: (union.left - stageLeft) * scaleX - centerX,
    top: (union.top - stageTop) * scaleY - centerY,
    right: (union.right - stageLeft) * scaleX - centerX,
    bottom: (union.bottom - stageTop) * scaleY - centerY
  };
}

export function measureRenderedText(element, stageElement, center, stage = {}) {
  if (!element || typeof stageElement?.getBoundingClientRect !== "function") {
    return null;
  }

  return screenRectsToRelativeGlyphBounds(
    getRenderedTextRangeRects(element),
    stageElement.getBoundingClientRect(),
    center,
    stage
  );
}

export function measureRenderedElement(
  element,
  stageElement,
  center,
  stage = {},
  elementType = "text"
) {
  if (!element || typeof stageElement?.getBoundingClientRect !== "function") {
    return null;
  }
  if (elementType !== "image") {
    return measureRenderedText(element, stageElement, center, stage);
  }
  if (typeof element.getBoundingClientRect !== "function") return null;
  return screenRectsToRelativeGlyphBounds(
    [element.getBoundingClientRect()],
    stageElement.getBoundingClientRect(),
    center,
    stage
  );
}

function normalizeRect(rect) {
  const left = Number(rect?.left);
  const top = Number(rect?.top);
  const right = Number(rect?.right);
  const bottom = Number(rect?.bottom);

  if (
    ![left, top, right, bottom].every(Number.isFinite)
    || right <= left
    || bottom <= top
  ) {
    return null;
  }

  return { left, top, right, bottom };
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
