import { useMemo } from "react";
import { RenderRoot } from "../../render/RenderRoot.jsx";
import { renderSnapshot } from "../../render/renderEngine.js";

export function ProgramOutput({ stageSnapshot, rhythmSettings }) {
  if (!stageSnapshot) return null;

  return (
    <ProgramSnapshotOutput
      stageSnapshot={stageSnapshot}
      rhythmSettings={rhythmSettings}
    />
  );
}

function ProgramSnapshotOutput({ stageSnapshot, rhythmSettings }) {
  const renderResult = useMemo(() => renderSnapshot(stageSnapshot), [stageSnapshot]);

  return (
    <RenderRoot
      renderResult={renderResult}
      rhythmSettings={rhythmSettings}
    />
  );
}
