import { useMemo } from "react";
import { RenderRoot } from "../../render/RenderRoot.jsx";
import { renderSnapshot } from "../../render/renderEngine.js";

export function PreviewOutput({ stageSnapshot, rhythmSettings, nodeInteraction = null }) {
  if (!stageSnapshot) return null;

  return (
    <PreviewSnapshotOutput
      stageSnapshot={stageSnapshot}
      rhythmSettings={rhythmSettings}
      nodeInteraction={nodeInteraction}
    />
  );
}

function PreviewSnapshotOutput({ stageSnapshot, rhythmSettings, nodeInteraction }) {
  const renderResult = useMemo(() => renderSnapshot(stageSnapshot), [stageSnapshot]);

  return (
    <RenderRoot
      renderResult={renderResult}
      rhythmSettings={rhythmSettings}
      nodeInteraction={nodeInteraction}
    />
  );
}
