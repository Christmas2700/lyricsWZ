import { StageOutputView } from "./StageOutputView.jsx";

export function ProjectionOutput({ children, className = "", viewport = {}, outputSettings }) {
  return (
    <StageOutputView
      className={["projector-canvas-engine", className].filter(Boolean).join(" ")}
      layoutRole="projector-canvas-engine"
      viewport={viewport}
      outputSettings={outputSettings}
    >
      {children}
    </StageOutputView>
  );
}
