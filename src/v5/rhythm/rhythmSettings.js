export const RHYTHM_MODES = Object.freeze([
  "flow",
  "pulse",
  "wave",
  "ambient"
]);

export const DEFAULT_RHYTHM_SETTINGS = Object.freeze({
  enabled: true,
  mode: "flow",
  speed: 1
});

const LEGACY_SPEEDS = Object.freeze({
  off: 1,
  slow: 0.5,
  medium: 1,
  fast: 2
});

export function normalizeRhythmSettings(settings, legacySpeed) {
  const source = settings && typeof settings === "object" ? settings : null;
  const legacyValue = Object.hasOwn(LEGACY_SPEEDS, legacySpeed)
    ? legacySpeed
    : null;
  const numericSpeed = Number(source?.speed);
  const speed = Number.isFinite(numericSpeed)
    ? Math.min(Math.max(numericSpeed, 0.5), 3)
    : legacyValue
      ? LEGACY_SPEEDS[legacyValue]
      : DEFAULT_RHYTHM_SETTINGS.speed;

  return {
    enabled: source ? source.enabled !== false : legacyValue !== "off",
    mode: RHYTHM_MODES.includes(source?.mode)
      ? source.mode
      : DEFAULT_RHYTHM_SETTINGS.mode,
    speed
  };
}
