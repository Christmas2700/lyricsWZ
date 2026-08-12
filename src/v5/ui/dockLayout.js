export const CONSOLE_DOCK_LAYOUT_LIMITS = {
  minLeftWidth: 260,
  minCenterWidth: 360,
  minOutputWidth: 360,
  dividerWidth: 12
};

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clampNumber(value, min, max) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampConsoleDockWidths({
  availableWidth = 0,
  leftWidth = 0,
  centerWidth = 0,
  minLeftWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minLeftWidth,
  minCenterWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minCenterWidth,
  minOutputWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth,
  dividerWidth = CONSOLE_DOCK_LAYOUT_LIMITS.dividerWidth
} = {}) {
  const safeAvailableWidth = Math.max(0, toFiniteNumber(availableWidth));
  const usableWidth = Math.max(0, safeAvailableWidth - dividerWidth * 2);
  const safeMinLeftWidth = Math.max(0, toFiniteNumber(minLeftWidth));
  const safeMinCenterWidth = Math.max(0, toFiniteNumber(minCenterWidth));
  const safeMinOutputWidth = Math.max(0, toFiniteNumber(minOutputWidth));

  const maxLeftWidth = usableWidth - safeMinCenterWidth - safeMinOutputWidth;
  const nextLeftWidth = clampNumber(toFiniteNumber(leftWidth), safeMinLeftWidth, maxLeftWidth);
  const maxCenterWidth = usableWidth - nextLeftWidth - safeMinOutputWidth;
  const nextCenterWidth = clampNumber(toFiniteNumber(centerWidth), safeMinCenterWidth, maxCenterWidth);
  const outputWidth = Math.max(safeMinOutputWidth, usableWidth - nextLeftWidth - nextCenterWidth);

  return {
    leftWidth: Math.round(nextLeftWidth),
    centerWidth: Math.round(nextCenterWidth),
    outputWidth: Math.round(outputWidth)
  };
}

export function resizeConsoleDockWidths({
  divider,
  deltaX = 0,
  availableWidth = 0,
  leftWidth = 0,
  centerWidth = 0,
  minLeftWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minLeftWidth,
  minCenterWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minCenterWidth,
  minOutputWidth = CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth,
  dividerWidth = CONSOLE_DOCK_LAYOUT_LIMITS.dividerWidth
} = {}) {
  const baseLayout = clampConsoleDockWidths({
    availableWidth,
    leftWidth,
    centerWidth,
    minLeftWidth,
    minCenterWidth,
    minOutputWidth,
    dividerWidth
  });
  const safeDeltaX = toFiniteNumber(deltaX);

  if (divider === "left") {
    const leftAndCenterWidth = baseLayout.leftWidth + baseLayout.centerWidth;
    const nextLeftWidth = clampNumber(
      baseLayout.leftWidth + safeDeltaX,
      minLeftWidth,
      leftAndCenterWidth - minCenterWidth
    );

    return clampConsoleDockWidths({
      availableWidth,
      leftWidth: nextLeftWidth,
      centerWidth: leftAndCenterWidth - nextLeftWidth,
      minLeftWidth,
      minCenterWidth,
      minOutputWidth,
      dividerWidth
    });
  }

  if (divider === "center") {
    return clampConsoleDockWidths({
      availableWidth,
      leftWidth: baseLayout.leftWidth,
      centerWidth: baseLayout.centerWidth + safeDeltaX,
      minLeftWidth,
      minCenterWidth,
      minOutputWidth,
      dividerWidth
    });
  }

  return baseLayout;
}
