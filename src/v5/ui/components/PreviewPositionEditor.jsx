import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PREVIEW_DRAG_THRESHOLD_SCREEN_PX,
  PREVIEW_STAGE_HEIGHT,
  PREVIEW_STAGE_WIDTH,
  calculateProportionalElementResize,
  clampCenterToVisibleGlyphs,
  clientDeltaToStageDelta,
  getEditablePreviewNodes,
  getPreviewHitZIndex,
  snapCenterToStageCenter,
  stageCenterToPercent
} from "../previewPositionEditor.js";
import { measureRenderedElement } from "../renderedTextMeasurement.js";

const LOGICAL_STAGE = Object.freeze({
  width: PREVIEW_STAGE_WIDTH,
  height: PREVIEW_STAGE_HEIGHT
});

export function PreviewPositionEditor({
  enabled = false,
  stageSnapshot,
  selectedNodeId = null,
  editingNodeId = null,
  measureRevision = 0,
  onSelectionChange,
  onDragStart,
  onPositionChange,
  onDragEnd,
  onEditStart,
  onTextInput,
  onEditEnd,
  onEditCancel,
  onElementGeometryChange,
  onElementGeometryEnd,
  children
}) {
  const overlayRef = useRef(null);
  const dragStateRef = useRef(null);
  const resizeStateRef = useRef(null);
  const measureFrameRef = useRef(null);
  const [dragPreview, setDragPreview] = useState(null);
  const [resizePreview, setResizePreview] = useState(null);
  const [glyphBoundsById, setGlyphBoundsById] = useState({});
  const editableNodes = useMemo(
    () => getEditablePreviewNodes(stageSnapshot),
    [stageSnapshot]
  );
  const outputStageWidth = positiveNumber(stageSnapshot?.stage?.width, PREVIEW_STAGE_WIDTH);
  const outputStageHeight = positiveNumber(stageSnapshot?.stage?.height, PREVIEW_STAGE_HEIGHT);
  const designScale = Math.min(
    outputStageWidth / PREVIEW_STAGE_WIDTH,
    outputStageHeight / PREVIEW_STAGE_HEIGHT
  );

  const measureAll = useCallback(() => {
    const stageElement = overlayRef.current;
    const renderRoot = stageElement?.parentElement;
    if (!stageElement || !renderRoot) return;

    const renderedNodes = Array.from(renderRoot.querySelectorAll?.("[data-node-id]") ?? []);
    const nextBounds = {};
    for (const node of editableNodes) {
      const element = renderedNodes.find((candidate) => candidate.dataset?.nodeId === node.id);
      if (!element) continue;
      const bounds = measureRenderedElement(
        element,
        stageElement,
        { x: node.centerX, y: node.centerY },
        LOGICAL_STAGE,
        getEditableElementType(node)
      );
      if (bounds) {
        nextBounds[node.id] = {
          ...bounds,
          fontSize: getEditableElementType(node) === "text" && typeof getComputedStyle === "function"
            ? positiveNumber(Number.parseFloat(getComputedStyle(element).fontSize), 16)
            : undefined
        };
      }
    }
    setGlyphBoundsById(nextBounds);
  }, [editableNodes]);

  const scheduleMeasure = useCallback((twoFrames = false) => {
    cancelAnimationFrameSafe(measureFrameRef.current);
    measureFrameRef.current = requestAnimationFrameSafe(() => {
      if (!twoFrames) {
        measureFrameRef.current = null;
        measureAll();
        return;
      }
      measureFrameRef.current = requestAnimationFrameSafe(() => {
        measureFrameRef.current = null;
        measureAll();
      });
    });
  }, [measureAll]);

  useEffect(() => {
    if (!enabled) return undefined;

    scheduleMeasure();
    const stageElement = overlayRef.current;
    const renderRoot = stageElement?.parentElement;
    const observedNodes = renderRoot
      ? Array.from(renderRoot.querySelectorAll?.("[data-node-id]") ?? [])
      : [];
    const observer = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => scheduleMeasure())
      : null;
    if (stageElement) observer?.observe(stageElement);
    for (const node of observedNodes) observer?.observe(node);

    const fonts = typeof document !== "undefined" ? document.fonts : null;
    const handleFontsLoaded = () => scheduleMeasure();
    fonts?.addEventListener?.("loadingdone", handleFontsLoaded);
    fonts?.ready?.then?.(handleFontsLoaded);

    return () => {
      observer?.disconnect();
      fonts?.removeEventListener?.("loadingdone", handleFontsLoaded);
      cancelAnimationFrameSafe(measureFrameRef.current);
      measureFrameRef.current = null;
    };
  }, [enabled, measureRevision, scheduleMeasure, stageSnapshot]);

  useEffect(() => {
    if (!enabled || !editingNodeId || typeof document === "undefined") return undefined;

    const handleOutsidePointerDown = (event) => {
      const activeElement = findRenderedNode(overlayRef.current, editingNodeId);
      if (activeElement?.contains?.(event.target)) return;
      onEditEnd?.(editingNodeId, "outside");
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
  }, [editingNodeId, enabled, onEditEnd]);

  useEffect(() => {
    if (!enabled || !editingNodeId) return undefined;
    const frameId = requestAnimationFrameSafe(() => {
      const element = findRenderedNode(overlayRef.current, editingNodeId);
      element?.focus?.();
      placeCaretAtEnd(element);
      scheduleMeasure();
    });
    return () => cancelAnimationFrameSafe(frameId);
  }, [editingNodeId, enabled, scheduleMeasure]);

  function stopPointerEvent(event) {
    event.preventDefault?.();
    event.stopPropagation?.();
  }

  function getPreviewScale() {
    const rect = overlayRef.current?.getBoundingClientRect?.();
    return positiveNumber(rect?.width / PREVIEW_STAGE_WIDTH, 1);
  }

  function handlePointerDown(event, node) {
    if (editingNodeId) return;
    stopPointerEvent(event);
    const glyphBounds = glyphBoundsById[node.id];
    if (!glyphBounds) return;

    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const before = { x: node.centerX, y: node.centerY };
    dragStateRef.current = {
      pointerId: event.pointerId,
      node,
      glyphBounds,
      started: false,
      startClient: { clientX: event.clientX, clientY: event.clientY },
      before,
      after: before
    };
    onSelectionChange?.(node.id);
  }

  function handlePointerMove(event) {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId || editingNodeId) return;
    stopPointerEvent(event);
    const screenDistance = Math.hypot(
      event.clientX - dragState.startClient.clientX,
      event.clientY - dragState.startClient.clientY
    );
    if (!dragState.started && screenDistance < PREVIEW_DRAG_THRESHOLD_SCREEN_PX) return;

    if (!dragState.started) {
      dragState.started = true;
      onDragStart?.(createDragPayload(
        dragState.node,
        dragState.before,
        dragState.before,
        { guideX: false, guideY: false }
      ));
    }

    const previewScale = getPreviewScale();
    const delta = clientDeltaToStageDelta(
      dragState.startClient,
      event,
      previewScale
    );
    const snapped = snapCenterToStageCenter(
      {
        x: dragState.before.x + delta.x,
        y: dragState.before.y + delta.y
      },
      LOGICAL_STAGE,
      previewScale
    );
    const after = clampCenterToVisibleGlyphs(
      snapped,
      dragState.glyphBounds,
      LOGICAL_STAGE
    );

    dragState.after = after;
    setDragPreview({
      nodeId: dragState.node.id,
      ...after,
      guideX: snapped.guideX,
      guideY: snapped.guideY
    });
    onPositionChange?.(createDragPayload(dragState.node, dragState.before, after, snapped));
  }

  function handlePointerEnd(event) {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    stopPointerEvent(event);
    event.currentTarget?.releasePointerCapture?.(event.pointerId);
    dragStateRef.current = null;
    setDragPreview(null);
    if (dragState.started) {
      onDragEnd?.(createDragPayload(
        dragState.node,
        dragState.before,
        dragState.after,
        { guideX: false, guideY: false }
      ));
    }
  }

  function handleDoubleClick(event, node) {
    if (!node) return;
    stopPointerEvent(event);
    dragStateRef.current = null;
    setDragPreview(null);
    onSelectionChange?.(node.id);
    if (getEditableElementType(node) === "image") return;
    onEditStart?.(node.id, node.editableText, node.editableElement);
  }

  function handleElementResizeStart(event, node, handle, glyphBounds) {
    stopPointerEvent(event);
    dragStateRef.current = null;
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const width = glyphBounds.right - glyphBounds.left;
    const height = glyphBounds.bottom - glyphBounds.top;
    const fontSize = glyphBounds.fontSize;
    resizeStateRef.current = {
      pointerId: event.pointerId,
      node,
      handle,
      startClient: { clientX: event.clientX, clientY: event.clientY },
      before: {
        center: { x: node.centerX, y: node.centerY },
        width,
        height,
        fontSize
      },
      after: null
    };
    setResizePreview({
      nodeId: node.id,
      center: { x: node.centerX, y: node.centerY },
      width,
      height,
      activeHandle: handle
    });
  }

  function handleElementResizeMove(event) {
    const resizeState = resizeStateRef.current;
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    stopPointerEvent(event);
    const delta = clientDeltaToStageDelta(
      resizeState.startClient,
      event,
      getPreviewScale()
    );
    const after = calculateProportionalElementResize({
      ...resizeState.before,
      handle: resizeState.handle,
      delta
    });
    resizeState.after = after;
    const payload = createElementGeometryPayload(resizeState.node, resizeState.before, after);
    setResizePreview({
      nodeId: resizeState.node.id,
      ...after,
      activeHandle: resizeState.handle
    });
    onElementGeometryChange?.(payload);
  }

  function handleElementResizeEnd(event) {
    const resizeState = resizeStateRef.current;
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    stopPointerEvent(event);
    event.currentTarget?.releasePointerCapture?.(event.pointerId);
    resizeStateRef.current = null;
    setResizePreview(null);
    if (resizeState.after) {
      onElementGeometryEnd?.(
        createElementGeometryPayload(resizeState.node, resizeState.before, resizeState.after)
      );
    }
  }

  function handleTextKeyDown(event, nodeId) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onEditCancel?.(nodeId);
      scheduleMeasure(true);
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      onEditEnd?.(nodeId, "submit");
    }
  }

  const nodeInteraction = {
    enabled,
    editingNodeId,
    getNodeProps(node) {
      const metadata = getRenderNodeEditableElement(node);
      if (!enabled || !metadata) return {};
      const adapterKey = metadata.adapterKey;
      const isTextElement = metadata.type === "text";
      const editing = node.id === editingNodeId;
      const isEmptyText = String(node?.props?.editableText?.text ?? "").length === 0;
      return {
        "data-preview-element-node": true,
        "data-preview-element-type": metadata.type,
        "data-preview-element-adapter": adapterKey,
        "data-preview-text-node": isTextElement || undefined,
        "data-preview-text-adapter": isTextElement ? adapterKey : undefined,
        "data-preview-empty-text": isTextElement && isEmptyText || undefined,
        contentEditable: isTextElement && editing || undefined,
        suppressContentEditableWarning: isTextElement && editing || undefined,
        "data-preview-text-editing": isTextElement && editing || undefined,
        onDoubleClick: editing
          ? undefined
          : (event) => handleDoubleClick(event, findEditableNode(editableNodes, node.id)),
        onInput: isTextElement && editing
          ? (event) => {
              onTextInput?.(node.id, event.currentTarget.innerText);
              scheduleMeasure();
            }
          : undefined,
        onKeyDown: isTextElement && editing ? (event) => handleTextKeyDown(event, node.id) : undefined,
        onBlur: isTextElement && editing ? () => onEditEnd?.(node.id, "blur") : undefined,
        style: editing ? { pointerEvents: "auto" } : undefined
      };
    }
  };

  const stageOverlay = enabled ? (
    <div
      ref={overlayRef}
      className="preview-position-editor"
      data-preview-position-editor
      onClick={(event) => event.stopPropagation()}
      style={{
        width: `${PREVIEW_STAGE_WIDTH}px`,
        height: `${PREVIEW_STAGE_HEIGHT}px`,
        transform: designScale === 1 ? undefined : `scale(${designScale})`,
        transformOrigin: "top left"
      }}
    >
      {dragPreview?.guideX && <div className="preview-position-guide-x" aria-hidden="true" />}
      {dragPreview?.guideY && <div className="preview-position-guide-y" aria-hidden="true" />}
      {/* Event props below only read resize refs after pointer events, never during render. */}
      {/* eslint-disable-next-line react-hooks/refs */}
      {editableNodes.map((node) => {
        const glyphBounds = glyphBoundsById[node.id];
        if (!glyphBounds) return null;
        const activeResize = resizePreview?.nodeId === node.id ? resizePreview : null;
        const center = activeResize?.center || (dragPreview?.nodeId === node.id ? dragPreview : {
          x: node.centerX,
          y: node.centerY
        });
        const displayBounds = activeResize
          ? {
              left: -activeResize.width / 2,
              top: -activeResize.height / 2,
              right: activeResize.width / 2,
              bottom: activeResize.height / 2
            }
          : glyphBounds;
        const editing = editingNodeId === node.id;
        const selected = selectedNodeId === node.id;
        return (
          <div
            key={node.id}
            className={[
              "preview-position-hit-region",
              selected ? "is-selected" : "",
              editing ? "is-editing" : "",
              selected && !editing ? "is-resize-ready" : ""
            ].filter(Boolean).join(" ")}
            data-editor-node-id={node.id}
            data-editor-node-adapter={getEditableAdapterKey(node)}
            data-editor-element-id={node.editableElement?.elementId || node.id}
            data-editor-element-type={getEditableElementType(node)}
            role="button"
            tabIndex={editing ? -1 : 0}
            aria-label={getNodeLabel(node)}
            style={{
              left: `${center.x + displayBounds.left}px`,
              top: `${center.y + displayBounds.top}px`,
              width: `${displayBounds.right - displayBounds.left}px`,
              height: `${displayBounds.bottom - displayBounds.top}px`,
              zIndex: getPreviewHitZIndex(node)
            }}
            onDoubleClick={(event) => handleDoubleClick(event, node)}
            onPointerDown={(event) => handlePointerDown(event, node)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
          >
            {selected && ["nw", "ne", "se", "sw"].map((handle) => (
              <span
                key={handle}
                className={`preview-element-resize-handle preview-element-resize-handle--${handle}`}
                data-element-resize-handle={handle}
                onPointerDown={(event) => handleElementResizeStart(event, node, handle, displayBounds)}
                onPointerMove={handleElementResizeMove}
                onPointerUp={handleElementResizeEnd}
                onPointerCancel={handleElementResizeEnd}
              />
            ))}
          </div>
        );
      })}
      {import.meta.env.DEV && selectedNodeId && (
        <ElementResizeDebug
          node={findEditableNode(editableNodes, selectedNodeId)}
          bounds={glyphBoundsById[selectedNodeId]}
          preview={resizePreview?.nodeId === selectedNodeId ? resizePreview : null}
        />
      )}
    </div>
  ) : null;

  if (typeof children !== "function") return stageOverlay;
  return children({ nodeInteraction, stageOverlay });
}

function createElementGeometryPayload(node, before, after) {
  const elementType = getEditableElementType(node);
  const fontSize = positiveNumber(before?.fontSize, positiveNumber(node?.style?.fontSize, 16));
  return {
    nodeId: node.id,
    elementId: node.editableElement?.elementId || node.id,
    elementLayer: node.editableElement?.elementLayer || "page",
    adapterKey: getEditableAdapterKey(node),
    elementType,
    before: {
      position: stageCenterToPercent(before.center, LOGICAL_STAGE),
      size: {
        widthPercent: before.width / PREVIEW_STAGE_WIDTH * 100,
        heightPercent: before.height / PREVIEW_STAGE_HEIGHT * 100
      },
      fontSize
    },
    after: {
      position: stageCenterToPercent(after.center, LOGICAL_STAGE),
      size: {
        widthPercent: after.width / PREVIEW_STAGE_WIDTH * 100,
        heightPercent: after.height / PREVIEW_STAGE_HEIGHT * 100
      },
      scale: after.scale,
      fontSize: elementType === "text" ? fontSize * after.scale : undefined
    }
  };
}

function ElementResizeDebug({ node, bounds, preview }) {
  if (!node || !bounds) return null;
  const width = preview?.width ?? bounds.right - bounds.left;
  const height = preview?.height ?? bounds.bottom - bounds.top;
  const center = preview?.center ?? { x: node.centerX, y: node.centerY };
  return (
    <aside className="element-resize-debug" data-element-resize-debug>
      <strong>Element Resize Debug</strong>
      <span>type: {getEditableElementType(node)}</span>
      <span>x: {Math.round(center.x)}</span>
      <span>y: {Math.round(center.y)}</span>
      <span>width: {Math.round(width)}</span>
      <span>height: {Math.round(height)}</span>
      <span>active handle: {preview?.activeHandle || "none"}</span>
    </aside>
  );
}

function createDragPayload(node, before, after, guides) {
  return {
    nodeId: node.id,
    elementId: node.editableElement?.elementId || node.id,
    elementLayer: node.editableElement?.elementLayer || "page",
    elementType: getEditableElementType(node),
    kind: node.kind,
    role: node.role || (node.kind === "lyric" ? "lyric" : ""),
    adapterKey: getEditableAdapterKey(node),
    before: stageCenterToPercent(before, LOGICAL_STAGE),
    after: stageCenterToPercent(after, LOGICAL_STAGE),
    position: { x: after.x, y: after.y },
    guides: {
      x: guides?.guideX === true,
      y: guides?.guideY === true
    }
  };
}

function findEditableNode(nodes, nodeId) {
  return nodes.find((node) => node.id === nodeId) ?? null;
}

function findRenderedNode(overlay, nodeId) {
  const nodes = Array.from(overlay?.parentElement?.querySelectorAll?.("[data-node-id]") ?? []);
  return nodes.find((node) => node.dataset?.nodeId === nodeId) ?? null;
}

function getNodeLabel(node) {
  const adapterKey = getEditableAdapterKey(node) || "element";
  return getEditableElementType(node) === "image"
    ? `移动图片 ${adapterKey}`
    : `移动或编辑 ${adapterKey}`;
}

function getEditableElementType(node) {
  return node?.editableElement?.type === "image" || node?.kind === "image"
    ? "image"
    : "text";
}

function getEditableAdapterKey(node) {
  return node?.editableElement?.adapterKey || node?.editableText?.adapterKey || "";
}

function getRenderNodeEditableElement(node) {
  const metadata = node?.props?.editableElement;
  if (
    metadata
    && ["text", "image"].includes(metadata.type)
    && typeof metadata.adapterKey === "string"
  ) {
    return metadata;
  }
  const adapterKey = node?.props?.editableText?.adapterKey;
  return typeof adapterKey === "string"
    ? { elementId: node.id, type: "text", adapterKey }
    : null;
}

function placeCaretAtEnd(element) {
  const document = element?.ownerDocument;
  const selection = document?.getSelection?.();
  if (!element || !selection || typeof document.createRange !== "function") return;
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function requestAnimationFrameSafe(callback) {
  return typeof globalThis.requestAnimationFrame === "function"
    ? globalThis.requestAnimationFrame(callback)
    : globalThis.setTimeout(callback, 0);
}

function cancelAnimationFrameSafe(frameId) {
  if (frameId === null || frameId === undefined) return;
  if (typeof globalThis.cancelAnimationFrame === "function") {
    globalThis.cancelAnimationFrame(frameId);
  } else {
    globalThis.clearTimeout(frameId);
  }
}

function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
