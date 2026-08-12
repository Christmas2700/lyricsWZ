import { useEffect, useEffectEvent, useRef, useState } from "react";

export const STABLE_CONSOLE_SLOT_GAP_PX = 16;
export const STABLE_CONSOLE_SLOT_BORDER_PX = 1;

export function calculateConsoleCanvasSlotViewport({
  viewportWidth,
  viewportHeight
} = {}) {
  const safeViewportWidth = Math.max(0, Number(viewportWidth) || 0);
  const safeViewportHeight = Math.max(0, Number(viewportHeight) || 0);

  return {
    width: Math.max(0, safeViewportWidth - (STABLE_CONSOLE_SLOT_BORDER_PX * 2)),
    height: Math.max(
      0,
      ((safeViewportHeight - STABLE_CONSOLE_SLOT_GAP_PX) / 2) - (STABLE_CONSOLE_SLOT_BORDER_PX * 2)
    )
  };
}

export function useStableViewport({
  source = "element",
  viewportResolver = null
} = {}) {
  const viewportRef = useRef(null);
  const [viewport, setViewport] = useState({
    width: 0,
    height: 0
  });

  const updateViewport = useEffectEvent(() => {
    if (source === "window") {
      const nextWidth = Math.max(0, window.innerWidth || 0);
      const nextHeight = Math.max(0, window.innerHeight || 0);

      setViewport((currentViewport) => {
        if (
          currentViewport.width === nextWidth &&
          currentViewport.height === nextHeight
        ) {
          return currentViewport;
        }

        return {
          width: nextWidth,
          height: nextHeight
        };
      });
      return;
    }

    const nextRect = viewportRef.current?.getBoundingClientRect();
    if (!nextRect) return;

    const nextWidth = Math.max(0, nextRect.width || 0);
    const nextHeight = Math.max(0, nextRect.height || 0);
    setViewport((currentViewport) => {
      if (
        currentViewport.width === nextWidth &&
        currentViewport.height === nextHeight
      ) {
        return currentViewport;
      }

      return {
        width: nextWidth,
        height: nextHeight
      };
    });
  });

  useEffect(() => {
    updateViewport();

    if (source === "window") {
      window.addEventListener("resize", updateViewport);
      return () => {
        window.removeEventListener("resize", updateViewport);
      };
    }

    const observedElement = viewportRef.current;
    const resizeObserver = typeof ResizeObserver === "undefined" || !observedElement
      ? null
      : new ResizeObserver(() => {
          updateViewport();
        });

    resizeObserver?.observe(observedElement);
    window.addEventListener("resize", updateViewport);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateViewport);
    };
  }, [source, updateViewport]);

  const resolvedViewport = typeof viewportResolver === "function"
    ? viewportResolver({
        viewportWidth: viewport.width,
        viewportHeight: viewport.height
      })
    : viewport;

  return {
    viewportRef,
    viewport,
    resolvedViewport
  };
}
