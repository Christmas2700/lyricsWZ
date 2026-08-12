import { useEffect } from "react";
import { useStableViewport } from "../../layout/useStableViewport.js";
import {
  buildOutputGeometryDebugText,
  calculateOutputViewportMetrics,
  formatOutputGeometryValue
} from "./outputScale.js";

export function StageOutputView({
  children,
  className = "",
  layoutRole = "stage-output",
  stageOverlay = null,
  viewport = {},
  outputSettings = {}
}) {
  const { viewportRef, viewport: measuredViewport } = useStableViewport();
  const availableViewport = measuredViewport.width > 0 && measuredViewport.height > 0
    ? measuredViewport
    : viewport;
  const stage = outputSettings.outputResolution || {};
  const outputMetrics = calculateOutputViewportMetrics(availableViewport, stage);
  const outputScale = outputMetrics.scale;
  const engineClassName = ["canvas-engine", "v5-stage-output", className]
    .filter(Boolean)
    .join(" ");
  const stageSize = {
    width: `${outputMetrics.stageWidth}px`,
    height: `${outputMetrics.stageHeight}px`
  };
  const stageViewportSize = {
    width: `${outputMetrics.viewportWidth}px`,
    height: `${outputMetrics.viewportHeight}px`
  };
  const debugText = buildOutputGeometryDebugText(outputMetrics);

  useEffect(() => {
    if (outputSettings.showRenderDebugInfo !== true) return;
    console.log(`[Output Geometry Debug][${layoutRole}]\n${debugText}`);
  }, [debugText, layoutRole, outputSettings.showRenderDebugInfo]);

  return (
    <div
      className={engineClassName}
      data-layout-role={layoutRole}
      data-output-scale={outputScale}
    >
      <div
        ref={viewportRef}
        className="canvas-shell output-shell"
        data-output-shell
      >
        <div
          className="canvas-stage stage-viewport"
          data-stage-viewport
          style={stageViewportSize}
        >
          <div
            className="projection-frame"
            style={{
              ...stageSize,
              transform: `scale(${outputScale})`,
              transformOrigin: "top left"
            }}
          >
            {children}
            {stageOverlay}
          </div>
        </div>
        {outputSettings.showRenderDebugInfo === true && <div className="layout-debug-overlay" aria-hidden="true">
          <strong>Stage:</strong>
          <span>{`${outputMetrics.stageWidth}x${outputMetrics.stageHeight}`}</span>
          <strong>Viewport:</strong>
          <span>
            {`${formatOutputGeometryValue(outputMetrics.viewportWidth)}x${formatOutputGeometryValue(outputMetrics.viewportHeight)}`}
          </span>
          <strong>Scale:</strong>
          <span>{formatOutputGeometryValue(outputScale)}</span>
        </div>}
      </div>
    </div>
  );
}
