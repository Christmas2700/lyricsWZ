import {
  CANVAS_STAGE_HEIGHT,
  CANVAS_STAGE_WIDTH
} from "../layout/LayoutEngineV3.js";

export function calculateProjectionStageLayout({
  containerWidth,
  containerHeight,
  stageWidth = CANVAS_STAGE_WIDTH,
  stageHeight = CANVAS_STAGE_HEIGHT
} = {}) {
  const safeContainerWidth = Math.max(0, Number(containerWidth) || 0);
  const safeContainerHeight = Math.max(0, Number(containerHeight) || 0);
  const safeStageWidth = Math.max(0, Number(stageWidth) || 0);
  const safeStageHeight = Math.max(0, Number(stageHeight) || 0);

  if (
    safeContainerWidth === 0 ||
    safeContainerHeight === 0 ||
    safeStageWidth === 0 ||
    safeStageHeight === 0
  ) {
    return {
      containerWidth: safeContainerWidth,
      containerHeight: safeContainerHeight,
      scale: 0,
      renderedWidth: 0,
      renderedHeight: 0,
      offsetX: 0,
      offsetY: 0,
      ratio: safeContainerHeight > 0 ? safeContainerWidth / safeContainerHeight : 0
    };
  }

  const scale = Math.min(
    safeContainerWidth / safeStageWidth,
    safeContainerHeight / safeStageHeight
  );
  const renderedWidth = safeStageWidth * scale;
  const renderedHeight = safeStageHeight * scale;

  return {
    containerWidth: safeContainerWidth,
    containerHeight: safeContainerHeight,
    scale,
    renderedWidth,
    renderedHeight,
    offsetX: (safeContainerWidth - renderedWidth) / 2,
    offsetY: (safeContainerHeight - renderedHeight) / 2,
    ratio: safeContainerWidth / safeContainerHeight
  };
}
