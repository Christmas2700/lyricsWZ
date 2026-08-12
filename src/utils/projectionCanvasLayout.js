const PROJECTION_BASE_WIDTH = 1920;
const PROJECTION_BASE_HEIGHT = 1080;

export function calculateProjectionLayerLayout({
  containerWidth,
  containerHeight,
  scaleMode = "contain",
  baseWidth = PROJECTION_BASE_WIDTH,
  baseHeight = PROJECTION_BASE_HEIGHT
} = {}) {
  const safeContainerWidth = Math.max(0, Number(containerWidth) || 0);
  const safeContainerHeight = Math.max(0, Number(containerHeight) || 0);
  const safeBaseWidth = Math.max(0, Number(baseWidth) || 0);
  const safeBaseHeight = Math.max(0, Number(baseHeight) || 0);

  if (
    safeContainerWidth === 0 ||
    safeContainerHeight === 0 ||
    safeBaseWidth === 0 ||
    safeBaseHeight === 0
  ) {
    return {
      containerWidth: safeContainerWidth,
      containerHeight: safeContainerHeight,
      scaleMode,
      scale: 0,
      renderedWidth: 0,
      renderedHeight: 0,
      offsetX: 0,
      offsetY: 0,
      ratio: safeContainerHeight > 0 ? safeContainerWidth / safeContainerHeight : 0
    };
  }

  const widthRatio = safeContainerWidth / safeBaseWidth;
  const heightRatio = safeContainerHeight / safeBaseHeight;
  const scale = scaleMode === "cover"
    ? Math.max(widthRatio, heightRatio)
    : Math.min(widthRatio, heightRatio);
  const renderedWidth = safeBaseWidth * scale;
  const renderedHeight = safeBaseHeight * scale;

  return {
    containerWidth: safeContainerWidth,
    containerHeight: safeContainerHeight,
    scaleMode,
    scale,
    renderedWidth,
    renderedHeight,
    offsetX: (safeContainerWidth - renderedWidth) / 2,
    offsetY: (safeContainerHeight - renderedHeight) / 2,
    ratio: safeContainerWidth / safeContainerHeight
  };
}
