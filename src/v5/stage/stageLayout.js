import { createStageSize } from "./stageScale.js";

export function createStageLayout(state = {}) {
  return {
    stage: createStageSize(state?.outputSettings?.outputResolution),
    safeArea: sanitizeJsonRecord(state?.styles?.globalSafeArea)
  };
}

export function sanitizeJsonRecord(value, seen = new WeakSet()) {
  if (!isRecord(value)) {
    return {};
  }

  if (seen.has(value)) {
    return {};
  }

  seen.add(value);

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [key, sanitizeJsonValue(nestedValue, seen)])
  );
}

export function sanitizeJsonValue(value, seen = new WeakSet()) {
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return null;
    }

    seen.add(value);

    return value.map((item) => sanitizeJsonValue(item, seen));
  }

  if (isRecord(value)) {
    if (seen.has(value)) {
      return null;
    }

    return sanitizeJsonRecord(value, seen);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  return null;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
