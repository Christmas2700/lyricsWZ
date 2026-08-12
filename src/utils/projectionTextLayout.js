export const PROJECTION_DEFAULT = Object.freeze({
  top: 30,
  titleFontSize: 105,
  gap: 8
});

function hasOwn(source, key) {
  return Boolean(source) && Object.prototype.hasOwnProperty.call(source, key);
}

function toFiniteNumber(value) {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : null;
}

function toPixelValue(value) {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  const numericValue = toFiniteNumber(value);
  return numericValue === null ? null : `${numericValue}px`;
}

function getFirstNumericValue(styleSources = [], keys = []) {
  for (const source of styleSources) {
    const styleSource = source?.source || source;
    if (!styleSource) continue;

    for (const key of keys) {
      if (!hasOwn(styleSource, key)) continue;

      const numericValue = toFiniteNumber(styleSource[key]);
      if (numericValue !== null) {
        return numericValue;
      }
    }
  }

  return null;
}

export function resolveProjectionFontSize(...styleSources) {
  return getFirstNumericValue(styleSources, ["fontSize", "size"]) ?? PROJECTION_DEFAULT.titleFontSize;
}

export function resolveProjectionGap(...styleSources) {
  return getFirstNumericValue(styleSources, ["gap"]) ?? PROJECTION_DEFAULT.gap;
}

export function resolveProjectionTop(styleSources = [], { legacyPercentFallback = null } = {}) {
  for (const sourceEntry of styleSources) {
    const source = sourceEntry?.source || sourceEntry;
    if (!source) continue;

    const sourceLegacyFallback = sourceEntry && typeof sourceEntry === "object" && "source" in sourceEntry
      ? sourceEntry.legacyPercentFallback ?? legacyPercentFallback
      : legacyPercentFallback;

    if (hasOwn(source, "top") || hasOwn(source, "y")) {
      const top = toPixelValue(source.top ?? source.y);
      if (top) {
        return {
          top,
          transform: undefined,
          mode: "absolute"
        };
      }
    }

    const percentValue = getFirstNumericValue([source], ["yPercent", "verticalPosition"]);
    if (percentValue !== null) {
      if (sourceLegacyFallback !== null && percentValue === sourceLegacyFallback) {
        continue;
      }

      return {
        top: `${percentValue}%`,
        transform: "translateY(-50%)",
        mode: "percent"
      };
    }
  }

  return {
    top: `${PROJECTION_DEFAULT.top}px`,
    transform: undefined,
    mode: "default"
  };
}

export function buildProjectionStackStyle(
  styleSources = [],
  { legacyPercentFallback = null } = {}
) {
  const resolvedTop = resolveProjectionTop(styleSources, { legacyPercentFallback });

  return {
    position: "absolute",
    zIndex: 2,
    left: "160px",
    right: "160px",
    top: resolvedTop.top,
    transform: resolvedTop.transform,
    display: "flex",
    flexDirection: "column",
    gap: `${resolveProjectionGap(...styleSources)}px`
  };
}

export function buildProjectionCenteredBlockStyle(
  styleSources = [],
  { legacyPercentFallback = null } = {}
) {
  const resolvedTop = resolveProjectionTop(styleSources, { legacyPercentFallback });

  return {
    left: "50%",
    top: resolvedTop.top,
    right: "auto",
    bottom: "auto",
    width: "88%",
    maxWidth: "88%",
    transform: resolvedTop.mode === "percent"
      ? "translate(-50%, -50%)"
      : "translateX(-50%)"
  };
}

export function buildProjectionSideBlockStyle(
  styleSources = [],
  { legacyPercentFallback = null } = {}
) {
  const resolvedTop = resolveProjectionTop(styleSources, { legacyPercentFallback });

  return {
    top: resolvedTop.top,
    left: "6%",
    right: "auto",
    width: "58%",
    maxWidth: "62%",
    bottom: "auto",
    transform: resolvedTop.transform
  };
}
