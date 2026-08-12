export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

export function createStageSize(outputResolution = {}) {
  return {
    width: Math.max(1, Number(outputResolution.width) || STAGE_WIDTH),
    height: Math.max(1, Number(outputResolution.height) || STAGE_HEIGHT)
  };
}
