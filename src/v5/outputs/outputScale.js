export const OUTPUT_STAGE_WIDTH = 1920;
export const OUTPUT_STAGE_HEIGHT = 1080;

export function calculateOutputScale(viewport = {}, stage = {}) {
  const width = Math.max(0, Number(viewport.width) || 0);
  const height = Math.max(0, Number(viewport.height) || 0);
  const stageWidth = Math.max(1, Number(stage.width) || OUTPUT_STAGE_WIDTH);
  const stageHeight = Math.max(1, Number(stage.height) || OUTPUT_STAGE_HEIGHT);

  return Math.min(width / stageWidth, height / stageHeight);
}

export function calculateOutputViewportMetrics(viewport = {}, stage = {}) {
  const stageWidth = Math.max(1, Number(stage.width) || OUTPUT_STAGE_WIDTH);
  const stageHeight = Math.max(1, Number(stage.height) || OUTPUT_STAGE_HEIGHT);
  const scale = calculateOutputScale(viewport, { width: stageWidth, height: stageHeight });

  return {
    stageWidth,
    stageHeight,
    viewportWidth: stageWidth * scale,
    viewportHeight: stageHeight * scale,
    scale
  };
}

export function buildOutputGeometryDebugText({
  stageWidth = OUTPUT_STAGE_WIDTH,
  stageHeight = OUTPUT_STAGE_HEIGHT,
  viewportWidth = 0,
  viewportHeight = 0,
  scale = 0
} = {}) {
  return [
    "Stage:",
    `${formatOutputGeometryValue(stageWidth)}x${formatOutputGeometryValue(stageHeight)}`,
    "",
    "Viewport:",
    `${formatOutputGeometryValue(viewportWidth)}x${formatOutputGeometryValue(viewportHeight)}`,
    "",
    "Scale:",
    formatOutputGeometryValue(scale)
  ].join("\n");
}

export function formatOutputGeometryValue(value) {
  const safeValue = Math.max(0, Number(value) || 0);
  return Number(safeValue.toFixed(3)).toString();
}
