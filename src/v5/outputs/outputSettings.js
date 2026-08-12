export const OUTPUT_RESOLUTION_PRESETS = Object.freeze([
  Object.freeze({ width: 1280, height: 720, label: "720p" }),
  Object.freeze({ width: 1920, height: 1080, label: "1080p" }),
  Object.freeze({ width: 2560, height: 1440, label: "1440p" }),
  Object.freeze({ width: 3840, height: 2160, label: "4K UHD" })
]);

export const DEFAULT_OUTPUT_SETTINGS = Object.freeze({
  showRenderDebugInfo: false,
  projectionCloseProtection: "confirm",
  outputResolution: OUTPUT_RESOLUTION_PRESETS[1]
});

export function normalizeOutputResolution(value) {
  return OUTPUT_RESOLUTION_PRESETS.find((preset) => (
    preset.width === Number(value?.width) && preset.height === Number(value?.height)
  )) || DEFAULT_OUTPUT_SETTINGS.outputResolution;
}

export function normalizeOutputSettings(value = {}) {
  return {
    showRenderDebugInfo: value?.showRenderDebugInfo === true,
    projectionCloseProtection: value?.projectionCloseProtection === "immediate"
      ? "immediate"
      : "confirm",
    outputResolution: normalizeOutputResolution(value?.outputResolution)
  };
}
