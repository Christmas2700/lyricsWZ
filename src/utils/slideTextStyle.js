import {
  PROJECTION_DEFAULT,
  resolveProjectionFontSize
} from "./projectionTextLayout.js";

export function normalizeSlideTextStyle(style = {}, fallbackStyle = {}) {
  const title = normalizeSlideSection(style, fallbackStyle, "slideTitle", "title");
  const content = normalizeSlideSection(style, fallbackStyle, "slideContent", "content");

  return {
    title: { ...title },
    content: { ...content },
    slideTitle: { ...title },
    slideContent: { ...content }
  };
}

export function buildSlideTextStyles(style = {}, fallbackStyle = {}, fontSizeResolver = (value) => value) {
  const normalized = normalizeSlideTextStyle(style, fallbackStyle);
  const titleXPercent = resolveOptionalPercent(normalized.slideTitle.xPercent);
  const contentXPercent = resolveOptionalPercent(normalized.slideContent.xPercent);
  return {
    title: {
      ...(titleXPercent === null ? {} : { left: `${titleXPercent}%` }),
      top: `${resolvePercent(normalized.slideTitle.yPercent, normalized.slideTitle.verticalPosition, 40)}%`,
      textAlign: normalized.slideTitle.textAlign || "center",
      fontSize: fontSizeResolver(resolveProjectionFontSize(normalized.slideTitle, {
        fontSize: PROJECTION_DEFAULT.titleFontSize
      })),
      color: normalized.slideTitle.color || "#fef3c7",
      fontFamily: normalized.slideTitle.fontFamily || "Microsoft YaHei"
    },
    content: {
      ...(contentXPercent === null ? {} : { left: `${contentXPercent}%` }),
      top: `${resolvePercent(normalized.slideContent.yPercent, normalized.slideContent.verticalPosition, 58)}%`,
      textAlign: normalized.slideContent.textAlign || "center",
      fontSize: fontSizeResolver(resolveProjectionFontSize(normalized.slideContent, {
        fontSize: PROJECTION_DEFAULT.titleFontSize
      })),
      color: normalized.slideContent.color || "#e5e7eb",
      fontFamily: normalized.slideContent.fontFamily || "Microsoft YaHei"
    }
  };
}

function resolveOptionalPercent(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? numericValue
    : null;
}

function resolvePercent(primaryValue, legacyValue, fallbackValue) {
  return resolveOptionalPercent(primaryValue)
    ?? resolveOptionalPercent(legacyValue)
    ?? fallbackValue;
}

function normalizeSlideSection(style, fallbackStyle, section, legacySection) {
  const fallback = fallbackStyle?.[section] || {};
  const source = style?.[section] || style?.[legacySection] || {};
  const xPercent = resolveOptionalPercent(source.xPercent)
    ?? resolveOptionalPercent(fallback.xPercent);
  const yPercent = resolveOptionalPercent(source.yPercent)
    ?? resolveOptionalPercent(source.verticalPosition)
    ?? resolveOptionalPercent(fallback.yPercent)
    ?? resolveOptionalPercent(fallback.verticalPosition);

  return {
    ...fallback,
    ...source,
    ...(xPercent === null ? {} : { xPercent }),
    ...(yPercent === null ? {} : { yPercent })
  };
}
