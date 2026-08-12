import { StageOutputView } from "./StageOutputView.jsx";

export function ProgramOutput({ children, className = "", viewport = {}, outputSettings }) {
  return (
    <StageOutputView
      className={["program-canvas-engine", className].filter(Boolean).join(" ")}
      layoutRole="program-canvas-engine"
      viewport={viewport}
      outputSettings={outputSettings}
    >
      {children}
    </StageOutputView>
  );
}
