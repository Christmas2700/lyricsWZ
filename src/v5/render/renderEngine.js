import { mapSceneNodes, sanitizeJsonRecord } from "./sceneNodes.js";
import { renderBlankScene } from "./renderers/blankRenderer.js";
import { renderCountdownScene } from "./renderers/countdownRenderer.js";
import { renderLyricScene } from "./renderers/lyricRenderer.js";
import { renderMediaScene } from "./renderers/mediaRenderer.js";
import { renderSlideScene } from "./renderers/slideRenderer.js";

const DEFAULT_RENDERERS = {
  blank: renderBlankScene,
  countdown: renderCountdownScene,
  lyric: renderLyricScene,
  media: renderMediaScene,
  slide: renderSlideScene
};

export class StaleRenderSnapshotError extends Error {
  constructor(snapshot, latestVersion, generation) {
    super(
      `Stale render snapshot ${snapshot?.renderId ?? "<unknown>"} version ${snapshot?.version ?? "<unknown>"} is older than accepted version ${latestVersion} for generation ${generation}`
    );
    this.name = "StaleRenderSnapshotError";
  }
}

export function createRenderEngine(options = {}) {
  const renderers = {
    ...DEFAULT_RENDERERS,
    ...sanitizeRendererMap(options.renderers)
  };
  const latestAcceptedVersionByGeneration = new Map();
  const latestAcceptedGenerationBySource = new Map();

  return {
    render(snapshot) {
      assertRenderableSnapshot(snapshot);

      const generation = deriveRenderGeneration(snapshot);
      const source = snapshot.source;
      const latestAcceptedGeneration =
        latestAcceptedGenerationBySource.get(source) ?? 0;
      const latestAcceptedVersion =
        latestAcceptedVersionByGeneration.get(generation) ?? 0;

      if (
        snapshot.generation < latestAcceptedGeneration ||
        (
          snapshot.generation === latestAcceptedGeneration &&
          snapshot.version < latestAcceptedVersion
        )
      ) {
        throw new StaleRenderSnapshotError(
          snapshot,
          latestAcceptedVersion,
          generation
        );
      }

      const result = renderSnapshot(snapshot, renderers);

      latestAcceptedGenerationBySource.set(
        source,
        Math.max(latestAcceptedGeneration, snapshot.generation)
      );
      latestAcceptedVersionByGeneration.set(generation, snapshot.version);

      return result;
    },
    getLatestAcceptedVersion(renderId) {
      if (typeof renderId === "string" && renderId.length > 0) {
        return (
          latestAcceptedVersionByGeneration.get(deriveRenderGeneration(renderId)) ??
          0
        );
      }

      return Math.max(0, ...latestAcceptedVersionByGeneration.values());
    },
    reset() {
      latestAcceptedVersionByGeneration.clear();
      latestAcceptedGenerationBySource.clear();
    }
  };
}

export function deriveRenderGeneration(snapshotOrRenderId) {
  if (isRecord(snapshotOrRenderId)) {
    const source =
      typeof snapshotOrRenderId.source === "string" &&
      snapshotOrRenderId.source.length > 0
        ? snapshotOrRenderId.source
        : "program";
    const generation = Number.isFinite(snapshotOrRenderId.generation)
      ? snapshotOrRenderId.generation
      : 0;

    return `${source}:generation:${generation}`;
  }

  const renderId = snapshotOrRenderId;
  const renderMarker = "-render-";

  if (typeof renderId !== "string") {
    return "default";
  }

  const renderMarkerIndex = renderId.lastIndexOf(renderMarker);

  return renderMarkerIndex > 0
    ? renderId.slice(0, renderMarkerIndex)
    : "default";
}

export function renderSnapshot(snapshot, renderers = DEFAULT_RENDERERS) {
  assertRenderableSnapshot(snapshot);

  const scene = normalizeScene(snapshot.scene);
  const nodes =
    scene.nodes.length > 0
      ? mapSceneNodes(scene.nodes)
      : renderSceneFallback(snapshot, scene.kind, renderers);

  return {
    renderId: snapshot.renderId,
    generation: snapshot.generation,
    version: snapshot.version,
    timestamp: snapshot.timestamp,
    source: snapshot.source,
    stage: sanitizeJsonRecord(snapshot.stage),
    scene: {
      kind: scene.kind,
      request: sanitizeJsonRecord(scene.request),
      safeArea: sanitizeJsonRecord(scene.safeArea)
    },
    nodes
  };
}

function renderSceneFallback(snapshot, sceneKind, renderers) {
  const renderer = renderers[sceneKind] ?? renderers.blank;

  if (typeof renderer !== "function") {
    return [];
  }

  const nodes = renderer(snapshot);

  return mapSceneNodes(nodes);
}

function normalizeScene(scene) {
  if (Array.isArray(scene)) {
    return {
      kind: "legacy",
      request: { kind: "legacy" },
      safeArea: {},
      nodes: scene
    };
  }

  const safeScene = isRecord(scene) ? scene : {};
  const request = isRecord(safeScene.request) ? safeScene.request : {};
  const kind =
    typeof safeScene.kind === "string" && safeScene.kind.length > 0
      ? safeScene.kind
      : typeof request.kind === "string" && request.kind.length > 0
        ? request.kind
        : "blank";

  return {
    kind,
    request,
    safeArea: isRecord(safeScene.safeArea) ? safeScene.safeArea : {},
    nodes: Array.isArray(safeScene.nodes) ? safeScene.nodes : []
  };
}

function assertRenderableSnapshot(snapshot) {
  if (!isRecord(snapshot)) {
    throw new TypeError("RenderEngine requires a StageSnapshot object.");
  }

  if (typeof snapshot.renderId !== "string" || snapshot.renderId.length === 0) {
    throw new TypeError("RenderEngine requires a snapshot renderId.");
  }

  if (!Number.isFinite(snapshot.version)) {
    throw new TypeError("RenderEngine requires a finite snapshot version.");
  }

  if (!Number.isFinite(snapshot.generation)) {
    throw new TypeError("RenderEngine requires a finite snapshot generation.");
  }

  if (!Number.isFinite(snapshot.timestamp)) {
    throw new TypeError("RenderEngine requires a finite snapshot timestamp.");
  }

  if (!isRecord(snapshot.stage)) {
    throw new TypeError("RenderEngine requires snapshot stage metadata.");
  }
}

function sanitizeRendererMap(renderers) {
  if (!isRecord(renderers)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(renderers).filter(([, renderer]) => typeof renderer === "function")
  );
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
