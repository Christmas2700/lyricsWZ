import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from "react";
import { RenderRoot } from "../../render/RenderRoot.jsx";
import { renderSnapshot } from "../../render/renderEngine.js";

export function ProjectionOutput({ stageSnapshot, rhythmSettings, onContentCommitted }) {
  if (!stageSnapshot) return null;

  return (
    <ProjectionSnapshotOutput
      stageSnapshot={stageSnapshot}
      rhythmSettings={rhythmSettings}
      onContentCommitted={onContentCommitted}
    />
  );
}

function ProjectionSnapshotOutput({ stageSnapshot, rhythmSettings, onContentCommitted }) {
  const renderResult = useMemo(() => renderSnapshot(stageSnapshot), [stageSnapshot]);
  const renderKey = renderResult?.renderId || renderResult?.generation || stageSnapshot;
  const [visualPhase, setVisualPhase] = useState(0);
  const [visualPhaseRenderKey, setVisualPhaseRenderKey] = useState(renderKey);
  const notifyContentCommitted = useEffectEvent((result) => {
    onContentCommitted?.(result);
  });
  const effectiveVisualPhase = visualPhaseRenderKey === renderKey ? visualPhase : 0;

  useLayoutEffect(() => {
    notifyContentCommitted(renderResult);
  }, [renderKey, renderResult]);

  useEffect(() => {
    let effectsFrame = null;
    const backgroundFrame = window.requestAnimationFrame(() => {
      setVisualPhase(1);
      setVisualPhaseRenderKey(renderKey);
      effectsFrame = window.requestAnimationFrame(() => {
        setVisualPhase(2);
      });
    });

    return () => {
      window.cancelAnimationFrame(backgroundFrame);
      if (effectsFrame !== null) window.cancelAnimationFrame(effectsFrame);
    };
  }, [renderKey]);

  return (
    <RenderRoot
      renderResult={renderResult}
      rhythmSettings={rhythmSettings}
      visualPhases={{
        background: effectiveVisualPhase >= 1,
        effects: effectiveVisualPhase >= 2
      }}
    />
  );
}
