import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  allocateFloatingWindowZIndex,
  clampFloatingWindowGeometry,
  createDefaultFloatingWindowGeometry,
  loadFloatingWindowGeometry,
  saveFloatingWindowGeometry,
  updateFloatingWindowGeometry
} from "../floatingWindowState.js";

function getViewport() {
  return {
    viewportWidth: window.innerWidth || 1280,
    viewportHeight: window.innerHeight || 720
  };
}

export default function FloatingWindow({
  windowId,
  open = true,
  title,
  subtitle,
  headerContent,
  onClose,
  children,
  footer,
  defaultWidth = 520,
  defaultHeight = 620,
  minWidth = 320,
  minHeight = 220,
  resizable = false,
  className = ""
}) {
  const createInitialGeometry = () => {
    const viewport = getViewport();
    const stored = loadFloatingWindowGeometry(window.localStorage, windowId);
    const previewWorkspace = document.querySelector(".fixed-output-stage");
    const avoidRect = previewWorkspace?.getBoundingClientRect();
    return clampFloatingWindowGeometry(
      stored || createDefaultFloatingWindowGeometry({
        ...viewport,
        defaultWidth,
        defaultHeight,
        minWidth,
        minHeight,
        avoidRect
      }),
      { ...viewport, minWidth, minHeight }
    );
  };
  const [geometry, setGeometry] = useState(createInitialGeometry);
  const [windowOrder, setWindowOrder] = useState(allocateFloatingWindowZIndex);
  const [interaction, setInteraction] = useState("");
  const geometryRef = useRef(geometry);
  const cleanupInteractionRef = useRef(null);

  function updateGeometry(nextGeometry) {
    geometryRef.current = nextGeometry;
    setGeometry(nextGeometry);
  }

  function bringToFront() {
    setWindowOrder(allocateFloatingWindowZIndex());
  }

  function finishInteraction() {
    setInteraction("");
    saveFloatingWindowGeometry(window.localStorage, windowId, geometryRef.current);
    cleanupInteractionRef.current?.();
    cleanupInteractionRef.current = null;
  }

  function startPointerInteraction(event, mode) {
    if (event.button !== 0) return;
    event.preventDefault();
    bringToFront();
    setInteraction(mode);
    const startPointer = { x: event.clientX, y: event.clientY };
    const startGeometry = geometryRef.current;

    function handlePointerMove(moveEvent) {
      const deltaX = moveEvent.clientX - startPointer.x;
      const deltaY = moveEvent.clientY - startPointer.y;
      const viewport = getViewport();
      const nextGeometry = updateFloatingWindowGeometry(startGeometry, deltaX, deltaY, mode);
      updateGeometry(clampFloatingWindowGeometry(nextGeometry, {
        ...viewport,
        minWidth,
        minHeight
      }));
    }

    function handlePointerUp() {
      finishInteraction();
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    cleanupInteractionRef.current = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }

  function handleDragPointerDown(event) {
    if (event.target.closest("button, input, select, textarea, a")) return;
    startPointerInteraction(event, "dragging");
  }

  function handleResizePointerDown(event) {
    event.stopPropagation();
    startPointerInteraction(event, "resizing");
  }

  useEffect(() => {
    if (!open) return undefined;

    const clampToViewport = () => {
      const nextGeometry = clampFloatingWindowGeometry(geometryRef.current, {
        ...getViewport(),
        minWidth,
        minHeight
      });
      updateGeometry(nextGeometry);
      saveFloatingWindowGeometry(window.localStorage, windowId, nextGeometry);
    };
    const frame = window.requestAnimationFrame(clampToViewport);
    window.addEventListener("resize", clampToViewport);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", clampToViewport);
    };
  }, [open, windowId, minWidth, minHeight]);

  useEffect(() => () => cleanupInteractionRef.current?.(), []);

  if (!open) return null;

  const floatingWindow = (
    <section
      className={["floating-window", interaction ? `is-${interaction}` : "", className]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-label={typeof title === "string" ? title : undefined}
      data-floating-window-id={windowId}
      style={{
        left: geometry.x,
        top: geometry.y,
        width: geometry.width,
        height: geometry.height,
        "--floating-window-order": windowOrder
      }}
      onPointerDownCapture={bringToFront}
    >
      <header className="floating-window-header" onPointerDown={handleDragPointerDown}>
        {headerContent || (
          <div className="floating-window-title-stack">
            <strong className="floating-window-title">{title}</strong>
            {subtitle && <span className="floating-window-subtitle">{subtitle}</span>}
          </div>
        )}
        {onClose && (
          <button
            className="floating-window-close"
            type="button"
            aria-label="关闭"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>
      <div className="floating-window-body">{children}</div>
      {footer && <footer className="floating-window-footer">{footer}</footer>}
      {resizable && (
        <button
          className="floating-window-resize-handle"
          type="button"
          aria-label="调整窗口大小"
          onPointerDown={handleResizePointerDown}
        />
      )}
    </section>
  );

  return createPortal(floatingWindow, document.body);
}
