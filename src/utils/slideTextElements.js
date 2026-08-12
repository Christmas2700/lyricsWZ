function normalizeText(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function cloneStyle(style = {}) {
  return style && typeof style === "object" && !Array.isArray(style)
    ? { ...style }
    : {};
}

function createTextElement(slideId, element = {}, index = 0, fallbackStyle = {}) {
  return {
    ...element,
    id: element.id || `${slideId || "slide"}-text-${index + 1}`,
    text: normalizeText(element.text),
    style: {
      ...cloneStyle(fallbackStyle),
      ...cloneStyle(element.style)
    }
  };
}

export function createBlankSlideTextElements(slideId, style = {}) {
  return [createTextElement(slideId, { text: "", style }, 0)];
}

export function normalizeSlideTextElements(slide = {}, fallbackStyle = {}) {
  const slideId = slide.id || "slide";
  const normalizedFallback = fallbackStyle && typeof fallbackStyle === "object"
    ? fallbackStyle
    : {};

  if (Array.isArray(slide.textElements)) {
    const textElements = slide.textElements.length > 0
      ? slide.textElements.map((element, index) => createTextElement(
          slideId,
          element,
          index,
          normalizedFallback.slideContent || normalizedFallback
        ))
      : createBlankSlideTextElements(
          slideId,
          normalizedFallback.slideContent || normalizedFallback
        );
    return {
      ...slide,
      textElements
    };
  }

  const legacyElements = [];
  const title = normalizeText(slide.title);
  const content = normalizeText(slide.content);
  if (title.length > 0) {
    legacyElements.push(createTextElement(
      slideId,
      {
        text: title,
        style: slide.style?.slideTitle || normalizedFallback.slideTitle
      },
      legacyElements.length
    ));
  }
  if (content.length > 0) {
    legacyElements.push(createTextElement(
      slideId,
      {
        text: content,
        style: slide.style?.slideContent || normalizedFallback.slideContent
      },
      legacyElements.length
    ));
  }

  return {
    ...slide,
    textElements: legacyElements.length > 0
      ? legacyElements
      : createBlankSlideTextElements(
          slideId,
          normalizedFallback.slideContent || normalizedFallback
        )
  };
}

export function getSlideTextElementById(slide = {}, elementId) {
  return Array.isArray(slide.textElements)
    ? slide.textElements.find((element) => element.id === elementId) || null
    : null;
}

export function parseSlideTextAdapterKey(adapterKey) {
  if (typeof adapterKey !== "string" || !adapterKey.startsWith("slide-text:")) {
    return null;
  }
  const elementId = adapterKey.slice("slide-text:".length);
  return elementId || null;
}

export function replaceSlideTextElement(slide = {}, elementId, patch = {}) {
  if (!Array.isArray(slide.textElements) || !elementId) return slide;
  let didReplace = false;
  const textElements = slide.textElements.map((element) => {
    if (element.id !== elementId) return element;
    didReplace = true;
    return {
      ...element,
      ...patch,
      style: patch.style
        ? { ...cloneStyle(element.style), ...cloneStyle(patch.style) }
        : cloneStyle(element.style)
    };
  });
  return didReplace ? { ...slide, textElements } : slide;
}

export function getSlideTextSummary(slide = {}) {
  const textElements = Array.isArray(slide.elements)
    ? slide.elements.filter((element) => element?.type === "text")
    : Array.isArray(slide.textElements)
      ? slide.textElements
      : [];
  return textElements
    .map((element) => normalizeText(element.text).trim())
    .filter(Boolean)
    .join(" ");
}
