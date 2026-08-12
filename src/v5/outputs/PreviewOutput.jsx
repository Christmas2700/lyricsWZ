import { StageOutputView } from "./StageOutputView.jsx";

export function PreviewOutput({
  children,
  className = "",
  stageOverlay = null,
  viewport = {},
  outputSettings
}) {
  return (
    <StageOutputView
      className={["preview-canvas-engine", className].filter(Boolean).join(" ")}
      layoutRole="preview-canvas-engine"
      stageOverlay={stageOverlay}
      viewport={viewport}
      outputSettings={outputSettings}
    >
      {children}
    </StageOutputView>
  );
}
