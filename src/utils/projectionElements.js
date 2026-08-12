const DEFAULT_IMAGE_POSITION = Object.freeze({ xPercent: 50, yPercent: 50 });
const DEFAULT_IMAGE_SIZE = Object.freeze({ widthPercent: 35, heightPercent: null });
const PROJECTION_STAGE = Object.freeze({ width: 1920, height: 1080 });
const DEFAULT_IMAGE_STAGE_OCCUPANCY = 0.95;

export const PROJECTION_LAYER_RANGES = Object.freeze({
  background: Object.freeze({ min: 0, max: 49, default: 0 }),
  decoration: Object.freeze({ min: 50, max: 149, default: 100 }),
  content: Object.freeze({ min: 150, max: 249, default: 200 }),
  foreground: Object.freeze({ min: 250, max: 299, default: 250 })
});

const PROJECTION_LAYER_MIN = PROJECTION_LAYER_RANGES.background.min;
const PROJECTION_LAYER_MAX = PROJECTION_LAYER_RANGES.foreground.max;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, minimum, maximum, fallback) {
  return Math.min(maximum, Math.max(minimum, finite(value, fallback)));
}

function getDefaultProjectionLayerIndex(element = {}) {
  return element?.type === "image" || element?.kind === "image"
    ? PROJECTION_LAYER_RANGES.decoration.default
    : PROJECTION_LAYER_RANGES.content.default;
}

export function normalizeProjectionLayerIndex(element = {}, fallback = getDefaultProjectionLayerIndex(element)) {
  const sourceValue = element?.layerIndex ?? element?.zIndex;
  return clamp(sourceValue, PROJECTION_LAYER_MIN, PROJECTION_LAYER_MAX, fallback);
}

export function normalizeProjectionBackgroundLayerIndex(background = {}) {
  const sourceValue = background?.layerIndex ?? background?.zIndex;
  return clamp(
    sourceValue,
    PROJECTION_LAYER_RANGES.background.min,
    PROJECTION_LAYER_RANGES.background.max,
    PROJECTION_LAYER_RANGES.background.default
  );
}

export function sortProjectionElementsByLayer(elements = []) {
  if (!Array.isArray(elements)) return [];
  return elements
    .map((element, sourceIndex) => ({ element, sourceIndex }))
    .sort((left, right) => (
      normalizeProjectionLayerIndex(left.element) - normalizeProjectionLayerIndex(right.element)
      || left.sourceIndex - right.sourceIndex
    ))
    .map(({ element }) => element);
}

export function setProjectionElementLayerIndex(elements = [], elementId, layerIndex) {
  if (!Array.isArray(elements) || !elementId) return elements;
  const targetIndex = elements.findIndex((element) => element?.id === elementId);
  if (targetIndex < 0) return elements;
  const target = elements[targetIndex];
  const nextLayerIndex = normalizeProjectionLayerIndex(
    { layerIndex },
    normalizeProjectionLayerIndex(target)
  );
  if (target?.layerIndex === nextLayerIndex) return elements;
  return elements.map((element, index) => (
    index === targetIndex ? { ...element, layerIndex: nextLayerIndex } : element
  ));
}

function moveProjectionElementLayerByOffset(elements, elementId, offset) {
  if (!Array.isArray(elements) || !elementId || ![-1, 1].includes(offset)) return elements;
  const ordered = sortProjectionElementsByLayer(elements);
  const targetIndex = ordered.findIndex((element) => element?.id === elementId);
  const neighborIndex = targetIndex + offset;
  if (targetIndex < 0 || neighborIndex < 0 || neighborIndex >= ordered.length) return elements;

  const target = ordered[targetIndex];
  const neighbor = ordered[neighborIndex];
  const targetLayerIndex = normalizeProjectionLayerIndex(target);
  const neighborLayerIndex = normalizeProjectionLayerIndex(neighbor);
  if (targetLayerIndex === neighborLayerIndex) {
    const reordered = [...ordered];
    [reordered[targetIndex], reordered[neighborIndex]] = [reordered[neighborIndex], reordered[targetIndex]];
    return reordered;
  }

  return elements.map((element) => {
    if (element?.id === target.id) return { ...element, layerIndex: neighborLayerIndex };
    if (element?.id === neighbor.id) return { ...element, layerIndex: targetLayerIndex };
    return element;
  });
}

export function moveProjectionElementLayerForward(elements = [], elementId) {
  return moveProjectionElementLayerByOffset(elements, elementId, 1);
}

export function moveProjectionElementLayerBackward(elements = [], elementId) {
  return moveProjectionElementLayerByOffset(elements, elementId, -1);
}

function moveProjectionElementToBoundary(elements, elementId, boundary) {
  if (!Array.isArray(elements) || !elementId || !["front", "back"].includes(boundary)) return elements;
  const ordered = sortProjectionElementsByLayer(elements);
  const targetIndex = ordered.findIndex((element) => element?.id === elementId);
  if (targetIndex < 0) return elements;
  const boundaryIndex = boundary === "front" ? ordered.length - 1 : 0;
  if (targetIndex === boundaryIndex) return elements;

  const otherElements = ordered.filter((element) => element?.id !== elementId);
  const boundaryLayerIndex = boundary === "front"
    ? Math.max(...otherElements.map((element) => normalizeProjectionLayerIndex(element)))
    : Math.min(...otherElements.map((element) => normalizeProjectionLayerIndex(element)));
  const nextLayerIndex = boundary === "front"
    ? Math.min(PROJECTION_LAYER_MAX, boundaryLayerIndex + 1)
    : Math.max(PROJECTION_LAYER_MIN, boundaryLayerIndex - 1);
  const updated = setProjectionElementLayerIndex(elements, elementId, nextLayerIndex);
  if (nextLayerIndex !== boundaryLayerIndex) return updated;

  const updatedOrdered = sortProjectionElementsByLayer(updated)
    .filter((element) => element?.id !== elementId);
  const target = updated.find((element) => element?.id === elementId);
  return boundary === "front"
    ? [...updatedOrdered, target]
    : [target, ...updatedOrdered];
}

export function bringProjectionElementToFront(elements = [], elementId) {
  return moveProjectionElementToBoundary(elements, elementId, "front");
}

export function sendProjectionElementToBack(elements = [], elementId) {
  return moveProjectionElementToBoundary(elements, elementId, "back");
}

function stableResourceId(value, fallback = "page") {
  const normalized = text(value).trim().replace(/[^a-zA-Z0-9_-]+/g, "-");
  return normalized || fallback;
}

function cloneStyle(style = {}) {
  if (!isRecord(style)) return {};
  const intrinsicStyle = { ...style };
  delete intrinsicStyle.width;
  delete intrinsicStyle.height;
  delete intrinsicStyle.widthPercent;
  delete intrinsicStyle.heightPercent;
  return intrinsicStyle;
}

function normalizeImageSource(source = {}) {
  const safeSource = isRecord(source) ? source : {};
  return {
    src: text(safeSource.src || safeSource.url || safeSource.imagePath),
    name: text(safeSource.name),
    filePath: text(safeSource.filePath),
    relativePath: text(safeSource.relativePath),
    naturalWidth: Math.max(0, finite(safeSource.naturalWidth ?? safeSource.width, 0)),
    naturalHeight: Math.max(0, finite(safeSource.naturalHeight ?? safeSource.height, 0))
  };
}

export function calculateContainedImageGeometry({
  imageWidth,
  imageHeight,
  canvasWidth = PROJECTION_STAGE.width,
  canvasHeight = PROJECTION_STAGE.height,
  occupancy = DEFAULT_IMAGE_STAGE_OCCUPANCY
} = {}) {
  const sourceWidth = finite(imageWidth, 0);
  const sourceHeight = finite(imageHeight, 0);
  const stageWidth = finite(canvasWidth, 0);
  const stageHeight = finite(canvasHeight, 0);
  const safeOccupancy = clamp(occupancy, 0.01, 1, DEFAULT_IMAGE_STAGE_OCCUPANCY);
  if (sourceWidth <= 0 || sourceHeight <= 0 || stageWidth <= 0 || stageHeight <= 0) {
    return null;
  }

  const scale = Math.min(
    stageWidth * safeOccupancy / sourceWidth,
    stageHeight * safeOccupancy / sourceHeight
  );
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const x = (stageWidth - width) / 2;
  const y = (stageHeight - height) / 2;

  return {
    x,
    y,
    width,
    height,
    xPercent: (x + width / 2) / stageWidth * 100,
    yPercent: (y + height / 2) / stageHeight * 100,
    widthPercent: width / stageWidth * 100,
    heightPercent: height / stageHeight * 100,
    scale
  };
}

function normalizeImageElement(element, fallbackId) {
  const source = normalizeImageSource(element?.source || element);
  if (!source.src) return null;
  const position = isRecord(element?.position) ? element.position : {};
  const size = isRecord(element?.size) ? element.size : {};
  return {
    id: text(element?.id) || fallbackId,
    type: "image",
    layerIndex: normalizeProjectionLayerIndex(element, PROJECTION_LAYER_RANGES.decoration.default),
    source,
    position: {
      xPercent: finite(position.xPercent ?? element?.xPercent ?? element?.x, DEFAULT_IMAGE_POSITION.xPercent),
      yPercent: finite(position.yPercent ?? element?.yPercent ?? element?.y, DEFAULT_IMAGE_POSITION.yPercent)
    },
    size: {
      widthPercent: clamp(
        size.widthPercent ?? element?.widthPercent ?? element?.width,
        1,
        100,
        DEFAULT_IMAGE_SIZE.widthPercent
      ),
      heightPercent: Number.isFinite(Number(size.heightPercent ?? element?.heightPercent))
        ? clamp(size.heightPercent ?? element?.heightPercent, 1, 100, 100)
        : null
    },
    opacity: clamp(element?.opacity, 0, 1, 1),
    scale: Math.max(0.01, finite(element?.scale, 1)),
    rotation: finite(element?.rotation, 0),
    objectFit: element?.objectFit === "cover" ? "cover" : "contain",
    visible: element?.visible !== false && element?.enabled !== false
  };
}

function normalizeTextElement(element, fallbackId, fallbackRole = "slide") {
  const position = isRecord(element?.position) ? element.position : {};
  const style = cloneStyle(element?.style);
  const xPercent = position.xPercent ?? position.x;
  const yPercent = position.yPercent ?? position.y;

  if (Number.isFinite(Number(xPercent))) {
    style.xPercent = Number(xPercent);
  }
  if (Number.isFinite(Number(yPercent))) {
    style.yPercent = Number(yPercent);
  }

  return {
    id: text(element?.id) || fallbackId,
    type: "text",
    layerIndex: normalizeProjectionLayerIndex(element, PROJECTION_LAYER_RANGES.content.default),
    role: text(element?.role) || fallbackRole,
    text: text(element?.text),
    style
  };
}

export function normalizeProjectionElement(element, {
  resourceId = "page",
  index = 0,
  fallbackRole = "slide"
} = {}) {
  const safeResourceId = stableResourceId(resourceId);
  const elementType = element?.type === "image" || element?.kind === "image"
    ? "image"
    : element?.type === "text" || element?.kind === "text"
      ? "text"
      : "";
  if (elementType === "image") {
    return normalizeImageElement(element, `${safeResourceId}-image-${index + 1}`);
  }
  if (elementType === "text") {
    return normalizeTextElement(
      element,
      `${safeResourceId}-text-${index + 1}`,
      fallbackRole
    );
  }
  return null;
}

function normalizeCanonicalElements(elements, options = {}) {
  return elements
    .map((element, index) => normalizeProjectionElement(element, { ...options, index }))
    .filter(Boolean);
}

function lyricTextFromPage(lyrics, page) {
  const sourceLyrics = Array.isArray(lyrics) ? lyrics : [];
  const indexes = Array.isArray(page?.lineIndexes) ? page.lineIndexes : [];
  return indexes
    .map(Number)
    .filter((index) => Number.isInteger(index) && index >= 0 && index < sourceLyrics.length)
    .map((index) => text(sourceLyrics[index]))
    .filter(Boolean)
    .join("\n");
}

function legacyLyricImageElement(resourceId, sideImage, suffix) {
  const source = normalizeImageSource(sideImage);
  if (sideImage?.enabled !== true || !source.src) return null;
  return normalizeImageElement({
    id: `${resourceId}-image-${suffix}`,
    type: "image",
    source,
    position: {
      xPercent: sideImage.xPercent,
      yPercent: sideImage.yPercent
    },
    size: {
      widthPercent: sideImage.widthPercent,
      heightPercent: sideImage.heightPercent
    },
    opacity: sideImage.opacity,
    objectFit: sideImage.objectFit,
    visible: true
  }, `${resourceId}-image-${suffix}`);
}

export function normalizeLyricPageElements({
  songId = "song",
  lyrics = [],
  page = {},
  fallbackSideImage = null,
  fallbackStyle = {}
} = {}) {
  const resourceId = stableResourceId(page?.id, `${stableResourceId(songId, "song")}-page`);
  const hasCanonicalElements = Array.isArray(page?.elements);
  let elements = hasCanonicalElements
    ? normalizeCanonicalElements(page.elements, { resourceId, fallbackRole: "lyric" })
    : [];

  if (!elements.some((element) => element.type === "text")) {
    elements.unshift(normalizeTextElement({
      id: `${resourceId}-text-lyric`,
      role: "lyric",
      text: lyricTextFromPage(lyrics, page),
      style: page?.lyricStyle?.lyricMain || fallbackStyle
    }, `${resourceId}-text-lyric`, "lyric"));
  }

  if (!hasCanonicalElements) {
    const pageImage = legacyLyricImageElement(
      resourceId,
      page?.sideImage,
      "legacy-side-image"
    );
    const fallbackImage = pageImage ? null : legacyLyricImageElement(
      resourceId,
      fallbackSideImage,
      "legacy-song-side-image"
    );
    if (pageImage || fallbackImage) elements.push(pageImage || fallbackImage);
  }

  return {
    ...page,
    id: page?.id || resourceId,
    elements
  };
}

export function synchronizeLyricPageTextElement(page = {}, lyrics = []) {
  if (!Array.isArray(page?.elements)) return page;
  const nextText = lyricTextFromPage(lyrics, page);
  const lyricTextIndex = page.elements.findIndex((element) =>
    element?.type === "text" && element?.role === "lyric"
  );
  const textIndex = lyricTextIndex >= 0
    ? lyricTextIndex
    : page.elements.findIndex((element) => element?.type === "text");
  if (textIndex < 0 || text(page.elements[textIndex]?.text) === nextText) return page;
  return {
    ...page,
    elements: page.elements.map((element, index) => (
      index === textIndex ? { ...element, text: nextText } : element
    ))
  };
}

function legacySlideTextElements(slide, resourceId, fallbackStyle) {
  if (Array.isArray(slide?.textElements)) {
    const source = slide.textElements.length > 0 ? slide.textElements : [{ text: "" }];
    return source.map((element, index) => normalizeTextElement(
      {
        ...element,
        role: element?.role || "text",
        style: {
          ...cloneStyle(fallbackStyle),
          ...cloneStyle(element?.style)
        }
      },
      `${resourceId}-text-${index + 1}`,
      "text"
    ));
  }

  const textElements = [];
  if (text(slide?.title)) {
    textElements.push(normalizeTextElement({
      id: `${resourceId}-text-title`,
      role: "title",
      text: slide.title,
      style: slide?.style?.slideTitle
    }, `${resourceId}-text-title`, "slide"));
  }
  if (text(slide?.content)) {
    textElements.push(normalizeTextElement({
      id: `${resourceId}-text-content`,
      role: "content",
      text: slide.content,
      style: slide?.style?.slideContent || fallbackStyle
    }, `${resourceId}-text-content`, "slide"));
  }
  return textElements.length > 0
    ? textElements
    : [normalizeTextElement({ text: "", style: fallbackStyle }, `${resourceId}-text-1`, "slide")];
}

function legacySlideImageElement(resourceId, image) {
  const source = normalizeImageSource(image);
  if (image?.visible === false || !source.src) return null;
  return normalizeImageElement({
    id: `${resourceId}-image-legacy-slide-image`,
    type: "image",
    source,
    position: { xPercent: image?.x, yPercent: image?.y },
    size: { widthPercent: image?.width },
    opacity: image?.opacity,
    objectFit: image?.objectFit,
    visible: true
  }, `${resourceId}-image-legacy-slide-image`);
}

export function normalizeSlideProjectionElements(slide = {}, fallbackStyle = {}) {
  const resourceId = stableResourceId(slide?.id, "slide");
  const hasCanonicalElements = Array.isArray(slide?.elements);
  let elements = hasCanonicalElements
    ? normalizeCanonicalElements(slide.elements, { resourceId, fallbackRole: "slide" })
    : legacySlideTextElements(slide, resourceId, fallbackStyle);

  if (!elements.some((element) => element.type === "text")) {
    elements = [normalizeTextElement({ text: "", style: fallbackStyle }, `${resourceId}-text-1`, "slide"), ...elements];
  }
  if (!hasCanonicalElements) {
    const imageElement = legacySlideImageElement(resourceId, slide?.image);
    if (imageElement) elements.push(imageElement);
  }

  return {
    ...slide,
    id: slide?.id || resourceId,
    elements
  };
}

export function createProjectionImageElement(source, {
  id,
  resourceId = "page",
  index = 0,
  xPercent = 50 + index * 4,
  yPercent = 50 + index * 4,
  widthPercent = DEFAULT_IMAGE_SIZE.widthPercent,
  heightPercent = null
} = {}) {
  const normalizedSource = normalizeImageSource(source);
  const contained = calculateContainedImageGeometry({
    imageWidth: normalizedSource.naturalWidth,
    imageHeight: normalizedSource.naturalHeight
  });
  return normalizeImageElement({
    id: id || `${stableResourceId(resourceId)}-image-${index + 1}`,
    type: "image",
    source: normalizedSource,
    position: {
      xPercent: contained?.xPercent ?? xPercent,
      yPercent: contained?.yPercent ?? yPercent
    },
    size: {
      widthPercent: contained?.widthPercent ?? widthPercent,
      heightPercent: contained?.heightPercent ?? heightPercent
    },
    scale: 1,
    rotation: 0,
    objectFit: "contain",
    visible: true
  }, `${stableResourceId(resourceId)}-image-${index + 1}`);
}

export function appendImageElements(elements = [], sources = [], { resourceId = "page" } = {}) {
  const sourceElements = Array.isArray(elements) ? elements : [];
  const usedIds = new Set(sourceElements.map((element) => element?.id).filter(Boolean));
  let nextIndex = 1;
  const appended = [];

  for (const source of Array.isArray(sources) ? sources : []) {
    while (usedIds.has(`${stableResourceId(resourceId)}-image-${nextIndex}`)) nextIndex += 1;
    const element = createProjectionImageElement(source, {
      id: `${stableResourceId(resourceId)}-image-${nextIndex}`,
      resourceId,
      index: appended.length
    });
    nextIndex += 1;
    if (!element) continue;
    usedIds.add(element.id);
    appended.push(element);
  }

  return appended.length > 0 ? [...sourceElements, ...appended] : sourceElements;
}

export function normalizeSongGlobalElements(elements = [], { songId = "song" } = {}) {
  const resourceId = `${stableResourceId(songId, "song")}-global`;
  return normalizeCanonicalElements(Array.isArray(elements) ? elements : [], {
    resourceId,
    fallbackRole: "lyric"
  });
}

export function composeLyricProjectionElements(song = {}, page = {}) {
  const excludedIds = new Set(
    Array.isArray(page?.excludedGlobalElementIds)
      ? page.excludedGlobalElementIds.filter((id) => typeof id === "string" && id)
      : []
  );
  const inheritedElements = normalizeSongGlobalElements(song?.globalElements, {
    songId: song?.id
  }).filter((element) => !excludedIds.has(element.id));
  const pageElements = Array.isArray(page?.elements) ? page.elements : [];
  return sortProjectionElementsByLayer([...inheritedElements, ...pageElements]);
}

export function promotePageImageToSongGlobal({
  songId = "song",
  globalElements = [],
  pageElements = [],
  elementId
} = {}) {
  if (!elementId || !Array.isArray(pageElements)) return null;
  const sourceElement = pageElements.find((element) => (
    element?.id === elementId && element?.type === "image"
  ));
  if (!sourceElement) return null;

  const normalizedGlobalElements = normalizeSongGlobalElements(globalElements, { songId });
  const resourceId = `${stableResourceId(songId, "song")}-global`;
  const usedIds = new Set(normalizedGlobalElements.map((element) => element.id));
  let nextIndex = 1;
  while (usedIds.has(`${resourceId}-image-${nextIndex}`)) nextIndex += 1;
  const globalElementId = `${resourceId}-image-${nextIndex}`;
  const globalElement = normalizeProjectionElement({
    ...sourceElement,
    id: globalElementId
  }, {
    resourceId,
    index: normalizedGlobalElements.length,
    fallbackRole: "lyric"
  });
  if (!globalElement || globalElement.type !== "image") return null;

  return {
    globalElements: [...normalizedGlobalElements, globalElement],
    pageElements: pageElements.filter((element) => element?.id !== elementId),
    globalElementId
  };
}

export function getProjectionElementById(elements = [], elementId) {
  return Array.isArray(elements)
    ? elements.find((element) => element?.id === elementId) || null
    : null;
}

export function getPrimaryLyricTextElement(elements = []) {
  if (!Array.isArray(elements)) return null;
  return elements.find((element) => (
    element?.type === "text" && element?.role === "lyric"
  )) || elements.find((element) => element?.type === "text") || null;
}

export function synchronizePrimaryLyricTextElementLayout(pages = [], sourcePage = null) {
  if (!Array.isArray(pages)) return [];
  const sourceElement = getPrimaryLyricTextElement(sourcePage?.elements);
  if (!sourceElement) return pages;
  const sourceStyle = cloneStyle(sourceElement.style);

  return pages.map((page) => {
    const targetElement = getPrimaryLyricTextElement(page?.elements);
    if (!targetElement) return page;
    return {
      ...page,
      elements: page.elements.map((element) => (
        element === targetElement
          ? { ...element, style: { ...sourceStyle } }
          : element
      ))
    };
  });
}

export function replaceProjectionElement(elements = [], elementId, patch = {}) {
  if (!Array.isArray(elements) || !elementId) return elements;
  let changed = false;
  const nextElements = elements.map((element) => {
    if (element?.id !== elementId) return element;
    changed = true;
    return {
      ...element,
      ...patch,
      ...(patch.style ? { style: { ...cloneStyle(element.style), ...cloneStyle(patch.style) } } : {}),
      ...(patch.position ? { position: { ...(element.position || {}), ...patch.position } } : {}),
      ...(patch.size ? { size: { ...(element.size || {}), ...patch.size } } : {}),
      ...(patch.source ? { source: { ...(element.source || {}), ...patch.source } } : {})
    };
  });
  return changed ? nextElements : elements;
}

export function removeProjectionElement(elements = [], elementId) {
  if (!Array.isArray(elements) || !elementId) return elements;
  const nextElements = elements.filter((element) => element?.id !== elementId);
  return nextElements.length === elements.length ? elements : nextElements;
}

function imageElementToLegacySideImage(element) {
  if (!element) {
    return {
      enabled: false,
      url: "",
      name: "",
      filePath: "",
      position: "right",
      widthPercent: 35,
      xPercent: 75,
      yPercent: 50,
      heightPercent: 100,
      objectFit: "contain"
    };
  }
  return {
    enabled: element.visible !== false,
    url: text(element.source?.src),
    name: text(element.source?.name),
    filePath: text(element.source?.filePath),
    relativePath: text(element.source?.relativePath),
    position: "right",
    widthPercent: finite(element.size?.widthPercent, 35),
    xPercent: finite(element.position?.xPercent, 75),
    yPercent: finite(element.position?.yPercent, 50),
    heightPercent: finite(element.size?.heightPercent, 100),
    objectFit: element.objectFit === "cover" ? "cover" : "contain"
  };
}

function imageElementToLegacySlideImage(element) {
  if (!element) {
    return {
      src: "",
      name: "",
      filePath: "",
      relativePath: "",
      x: 50,
      y: 50,
      width: 35,
      opacity: 1,
      visible: false
    };
  }
  return {
    src: text(element.source?.src),
    name: text(element.source?.name),
    filePath: text(element.source?.filePath),
    relativePath: text(element.source?.relativePath),
    x: finite(element.position?.xPercent, 50),
    y: finite(element.position?.yPercent, 50),
    width: finite(element.size?.widthPercent, 35),
    opacity: clamp(element.opacity, 0, 1, 1),
    visible: element.visible !== false
  };
}

function synchronizeLyricPage(page) {
  const elements = Array.isArray(page?.elements) ? page.elements : [];
  const firstImage = elements.find((element) => element?.type === "image") || null;
  return {
    ...page,
    sideImage: imageElementToLegacySideImage(firstImage)
  };
}

function synchronizeSlide(slide) {
  const elements = Array.isArray(slide?.elements) ? slide.elements : [];
  const firstImage = elements.find((element) => element?.type === "image") || null;
  const textElements = elements
    .filter((element) => element?.type === "text")
    .map((element) => ({
      id: element.id,
      text: text(element.text),
      style: cloneStyle(element.style)
    }));
  return {
    ...slide,
    image: imageElementToLegacySlideImage(firstImage),
    textElements
  };
}

export function synchronizeLegacyProjectionElements(workspace = {}) {
  if (!isRecord(workspace)) return workspace;
  return {
    ...workspace,
    ...(Array.isArray(workspace.songs) ? {
      songs: workspace.songs.map((song) => ({
        ...song,
        ...(Array.isArray(song?.lyricPages)
          ? { lyricPages: song.lyricPages.map(synchronizeLyricPage) }
          : {})
      }))
    } : {}),
    ...(Array.isArray(workspace.slideGroups) ? {
      slideGroups: workspace.slideGroups.map((group) => ({
        ...group,
        ...(Array.isArray(group?.pages) ? { pages: group.pages.map(synchronizeSlide) } : {})
      }))
    } : {}),
    ...(Array.isArray(workspace.slides) ? {
      slides: workspace.slides.map(synchronizeSlide)
    } : {})
  };
}
