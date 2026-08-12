export const CONSOLE_STAGE_OUTER_PADDING_PX = 16;
export const CONSOLE_STAGE_OVERLAY_GAP_PX = 16;
export const CONSOLE_STAGE_HEADER_HEIGHT_PX = 64;
export const CONSOLE_STAGE_DOCK_HEIGHT_PX = 82;

export function resolveConsoleStageSceneLayout({
  viewportWidth = 0,
  viewportHeight = 0,
  leftSidebarWidth = 0,
  rightSidebarWidth = 0
} = {}) {
  const safeViewportWidth = Math.max(0, Number(viewportWidth) || 0);
  const safeViewportHeight = Math.max(0, Number(viewportHeight) || 0);
  const safeLeftSidebarWidth = Math.max(0, Number(leftSidebarWidth) || 0);
  const safeRightSidebarWidth = Math.max(0, Number(rightSidebarWidth) || 0);

  const safeArea = {
    left: CONSOLE_STAGE_OUTER_PADDING_PX + safeLeftSidebarWidth + CONSOLE_STAGE_OVERLAY_GAP_PX,
    right: CONSOLE_STAGE_OUTER_PADDING_PX + safeRightSidebarWidth + CONSOLE_STAGE_OVERLAY_GAP_PX,
    top:
      CONSOLE_STAGE_OUTER_PADDING_PX
      + CONSOLE_STAGE_HEADER_HEIGHT_PX
      + CONSOLE_STAGE_OVERLAY_GAP_PX
      + CONSOLE_STAGE_DOCK_HEIGHT_PX
      + CONSOLE_STAGE_OVERLAY_GAP_PX,
    bottom: CONSOLE_STAGE_OUTER_PADDING_PX + CONSOLE_STAGE_DOCK_HEIGHT_PX + CONSOLE_STAGE_OVERLAY_GAP_PX
  };

  const availableWidth = Math.max(0, safeViewportWidth - safeArea.left - safeArea.right);
  const availableHeight = Math.max(0, safeViewportHeight - safeArea.top - safeArea.bottom);
  const slotHeight = Math.max(0, (availableHeight - CONSOLE_STAGE_OVERLAY_GAP_PX) / 2);

  const previewSlot = {
    left: safeArea.left,
    top: safeArea.top,
    width: availableWidth,
    height: slotHeight
  };
  const programSlot = {
    left: safeArea.left,
    top: safeArea.top + slotHeight + CONSOLE_STAGE_OVERLAY_GAP_PX,
    width: availableWidth,
    height: slotHeight
  };

  return {
    safeArea,
    previewSlot,
    programSlot
  };
}
