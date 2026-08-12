import { createStageLayout } from "./stageLayout.js";
import { composeScene } from "./sceneComposer.js";

let nextStageEngineId = 0;

export function createGlobalStageEngine() {
  const engineId = nextStageEngineId + 1;
  let version = 0;
  const generationBySource = {
    preview: 0,
    program: 0
  };

  nextStageEngineId = engineId;

  return {
    compute(input = {}) {
      const source = normalizeSource(input.source);
      const layout = createStageLayout(input.state);
      const scene = composeScene({
        sceneRequest: input.sceneRequest,
        layout,
        state: input.state
      });
      const committedVersion = version + 1;
      const committedGeneration = generationBySource[source] + 1;

      version = committedVersion;
      generationBySource[source] = committedGeneration;

      return deepFreeze({
        generation: committedGeneration,
        version: committedVersion,
        renderId: `stage-engine-${engineId}-${source}-generation-${committedGeneration}-render-${committedVersion}`,
        timestamp: committedVersion,
        source,
        stage: layout.stage,
        scene
      });
    }
  };
}

function normalizeSource(source) {
  return source === "preview" ? "preview" : "program";
}

function deepFreeze(value) {
  if (!isObjectLike(value) || Object.isFrozen(value)) {
    return value;
  }

  for (const nestedValue of Object.values(value)) {
    deepFreeze(nestedValue);
  }

  return Object.freeze(value);
}

function isObjectLike(value) {
  return value !== null && typeof value === "object";
}
