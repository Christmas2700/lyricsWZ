import { sanitizeJsonRecord, sanitizeJsonValue } from "./stageLayout.js";
import { STAGE_HEIGHT, STAGE_WIDTH } from "./stageScale.js";
import {
  PROJECTION_LAYER_RANGES,
  composeLyricProjectionElements,
  normalizeLyricPageElements,
  normalizeProjectionLayerIndex,
  normalizeSongGlobalElements,
  normalizeSlideProjectionElements,
  sortProjectionElementsByLayer
} from "../../utils/projectionElements.js";

const COUNTDOWN_GEOMETRY = Object.freeze({
  x: 0,
  y: 0,
  width: STAGE_WIDTH,
  height: STAGE_HEIGHT
});

const LYRIC_GEOMETRY = Object.freeze({
  x: 160,
  y: 240,
  width: 1600,
  height: 480
});

const SLIDE_TITLE_GEOMETRY = Object.freeze({
  x: 160,
  y: 160,
  width: 1600,
  height: 160
});

const SLIDE_CONTENT_GEOMETRY = Object.freeze({
  x: 160,
  y: 360,
  width: 1600,
  height: 520
});

const TITLE_GEOMETRY = Object.freeze({
  x: 160,
  y: 360,
  width: 1600,
  height: 240
});

export function composeScene({ sceneRequest, layout, state }) {
  const normalizedSceneRequest = cloneSceneRequest(sceneRequest);

  return {
    kind: normalizedSceneRequest.kind,
    request: normalizedSceneRequest,
    safeArea: sanitizeJsonValue(layout?.safeArea ?? {}),
    nodes: composeSceneNodes({
      sceneRequest: normalizedSceneRequest,
      state
    })
  };
}

function cloneSceneRequest(sceneRequest) {
  const safeSceneRequest = sanitizeJsonRecord(sceneRequest);

  return {
    ...safeSceneRequest,
    kind: typeof safeSceneRequest.kind === "string" ? safeSceneRequest.kind : "blank"
  };
}

function composeSceneNodes({ sceneRequest, state }) {
  switch (sceneRequest.kind) {
    case "countdown":
      return [createCountdownNode(sceneRequest)];
    case "slide":
      return createSlideNodes(sceneRequest, state);
    case "lyric":
      return createLyricNodes(sceneRequest, state);
    case "songTitle":
      return createSongTitleResourceNodes(sceneRequest, state);
    case "legacySnapshot":
      return createLegacySnapshotNodes(sceneRequest);
    case "blank":
    default:
      return [];
  }
}

function createCountdownNode(sceneRequest) {
  return {
    id: "countdown",
    kind: "countdown",
    layerIndex: PROJECTION_LAYER_RANGES.foreground.default,
    ...COUNTDOWN_GEOMETRY,
    label: sanitizeJsonValue(sceneRequest.label),
    secondsRemaining: sanitizeJsonValue(sceneRequest.secondsRemaining)
  };
}

function createSlideNodes(sceneRequest, state) {
  const sourceSlide = resolveSlide(sceneRequest, state);

  if (!sourceSlide) {
    return [];
  }

  const slide = normalizeSlideProjectionElements(sourceSlide, sourceSlide?.style?.slideContent);

  const slideId = normalizeText(slide.id, `slide-${normalizeIndex(sceneRequest.slideIndex) + 1}`);
  if (Array.isArray(slide.elements)) {
    return createProjectionElementNodes(slide.elements, {
      resourceType: "slide",
      resourceId: slideId
    });
  }
  if (Array.isArray(slide.textElements)) {
    return createSlideTextElementNodes(slide, slideId);
  }
  const title = normalizeText(slide.title, "");
  const content = normalizeText(slide.content, "");
  const nodes = [];

  if (title.length > 0) {
    const titleStyle = resolveSlideTextStyle(slide, "slideTitle");
    nodes.push({
      id: `slide-${slideId}-title`,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role: "title",
      ...createIntrinsicTextGeometry(SLIDE_TITLE_GEOMETRY, titleStyle),
      editableText: createEditableTextMetadata("slide-title", title),
      ...createTextStyleProperty(titleStyle),
      text: title
    });
  }

  if (content.length > 0) {
    const contentStyle = resolveSlideTextStyle(slide, "slideContent");
    nodes.push({
      id: `slide-${slideId}-content`,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role: "content",
      ...createIntrinsicTextGeometry(SLIDE_CONTENT_GEOMETRY, contentStyle),
      editableText: createEditableTextMetadata("slide-content", content),
      ...createTextStyleProperty(contentStyle),
      text: content
    });
  }

  return nodes;
}

function createLyricNodes(sceneRequest, state) {
  const song = resolveSong(sceneRequest, state);

  if (!song) {
    return [];
  }

  const pageIndex = normalizeIndex(sceneRequest.pageIndex);
  const songId = normalizeText(sceneRequest.songId, normalizeText(song.id, "song"));
  const lyricPage = Array.isArray(song.lyricPages) ? song.lyricPages[pageIndex] : null;
  const lyricPositionStyle = isRecord(lyricPage?.lyricStyle?.lyricMain)
    ? lyricPage.lyricStyle.lyricMain
    : isRecord(song?.lyricStyle?.lyricMain)
      ? song.lyricStyle.lyricMain
      : {};

  if (Array.isArray(lyricPage?.elements)) {
    const normalizedPage = normalizeLyricPageElements({
      songId,
      lyrics: song.lyrics,
      page: lyricPage,
      fallbackSideImage: song.lyricSideImage,
      fallbackStyle: lyricPositionStyle
    });
    const globalElements = normalizeSongGlobalElements(song.globalElements, { songId });
    return createProjectionElementNodes(
      composeLyricProjectionElements({ ...song, id: songId, globalElements }, normalizedPage),
      {
      resourceType: "lyric",
      resourceId: normalizedPage.id || `${songId}-${pageIndex}`,
      globalElementIds: new Set(globalElements.map((element) => element.id))
      }
    );
  }

  const lines = resolveLyricLines(song, pageIndex);

  if (lines.length === 0) {
    return [];
  }

  return [
    {
      id: `lyric-${songId}-${pageIndex}`,
      kind: "lyric",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      ...createIntrinsicTextGeometry(LYRIC_GEOMETRY, lyricPositionStyle),
      editableText: createEditableTextMetadata("lyric", lines.join("\n")),
      ...createTextStyleProperty(lyricPositionStyle),
      lines
    }
  ];
}

function createSongTitleResourceNodes(sceneRequest, state) {
  const song = resolveSong(sceneRequest, state);

  if (!song) {
    return [];
  }

  return createSongTitleNodes({ song });
}

function createLegacySnapshotNodes(sceneRequest) {
  const snapshot = isRecord(sceneRequest.snapshot) ? sceneRequest.snapshot : {};
  const mode = normalizeText(sceneRequest.mode, normalizeText(snapshot.mode, ""));

  switch (mode) {
    case "slide":
      return createSnapshotSlideNodes(snapshot);
    case "slideGroupTitle":
      return createSnapshotSlideNodes(snapshot);
    case "songTitle":
      return createSongTitleNodes(snapshot);
    case "lyric":
      return createSnapshotLyricNodes(snapshot);
    default:
      return [];
  }
}

function createSnapshotSlideNodes(snapshot) {
  if (!isRecord(snapshot.page) && !isRecord(snapshot.slide)) {
    return [];
  }
  const slide = isRecord(snapshot.page)
    ? snapshot.page
    : isRecord(snapshot.slide)
      ? snapshot.slide
      : {};
  const normalizedSlide = normalizeSlideProjectionElements(slide, slide?.style?.slideContent);
  const slideId = normalizeText(normalizedSlide.id, "snapshot-slide");
  if (Array.isArray(normalizedSlide.elements)) {
    return createProjectionElementNodes(normalizedSlide.elements, {
      resourceType: "slide",
      resourceId: slideId
    });
  }
  if (Array.isArray(slide.textElements)) {
    return createSlideTextElementNodes(slide, slideId);
  }
  const title = normalizeText(snapshot.pageTitle, normalizeText(slide.title, ""));
  const content = normalizeText(snapshot.content, normalizeText(slide.content, ""));
  const nodes = [];

  if (title.length > 0) {
    const titleStyle = resolveSnapshotSlideTextStyle(snapshot, slide, "slideTitle");
    nodes.push({
      id: `slide-${slideId}-title`,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role: "title",
      ...createIntrinsicTextGeometry(SLIDE_TITLE_GEOMETRY, titleStyle),
      editableText: createEditableTextMetadata("slide-title", title),
      ...createTextStyleProperty(titleStyle),
      text: title
    });
  }

  if (content.length > 0) {
    const contentStyle = resolveSnapshotSlideTextStyle(snapshot, slide, "slideContent");
    nodes.push({
      id: `slide-${slideId}-content`,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role: "content",
      ...createIntrinsicTextGeometry(SLIDE_CONTENT_GEOMETRY, contentStyle),
      editableText: createEditableTextMetadata("slide-content", content),
      ...createTextStyleProperty(contentStyle),
      text: content
    });
  }

  return nodes;
}

function createSlideTextElementNodes(slide, slideId) {
  const fallbackStyle = isRecord(slide.style?.slideContent)
    ? slide.style.slideContent
    : {};
  return slide.textElements.map((element, index) => {
    const safeElement = isRecord(element) ? element : {};
    const elementId = normalizeText(safeElement.id, `${slideId}-text-${index + 1}`);
    const text = normalizeText(safeElement.text, "");
    const style = {
      ...fallbackStyle,
      ...(isRecord(safeElement.style) ? safeElement.style : {})
    };
    return {
      id: `slide-${slideId}-text-${elementId}`,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role: "text",
      ...createIntrinsicTextGeometry(SLIDE_CONTENT_GEOMETRY, style),
      editableText: createEditableTextMetadata(`slide-text:${elementId}`, text),
      ...createTextStyleProperty(style),
      text
    };
  });
}

function createSongTitleNodes(snapshot) {
  const song = isRecord(snapshot.song) ? snapshot.song : {};
  const title = normalizeText(song.title, "");
  const displayStyle = isRecord(snapshot.displayStyle) ? snapshot.displayStyle : {};
  const titleStyle = {
    ...(isRecord(displayStyle.slideTitle) ? displayStyle.slideTitle : {}),
    ...(isRecord(song.titleStyle) ? song.titleStyle : {})
  };
  const nodes = [];

  if (title.length > 0) {
    nodes.push(...createTitleNode(
      "song-title",
      "songTitle",
      title,
      "song-title",
      titleStyle
    ));
  }

  return nodes;
}

function createSnapshotLyricNodes(snapshot) {
  const pagePayload = isRecord(snapshot.pagePayload) ? snapshot.pagePayload : {};
  const lines = Array.isArray(pagePayload.lyricLines)
    ? normalizeLines(pagePayload.lyricLines)
    : [];
  if (Array.isArray(pagePayload?.lyricPage?.elements)) {
    const normalizedPage = normalizeLyricPageElements({
      songId: snapshot?.song?.id || "snapshot-song",
      lyrics: snapshot?.song?.lyrics || lines,
      page: pagePayload.lyricPage,
      fallbackSideImage: snapshot?.song?.lyricSideImage,
      fallbackStyle: pagePayload?.lyricPage?.lyricStyle?.lyricMain
        || snapshot?.song?.lyricStyle?.lyricMain
        || {}
    });
    const songId = snapshot?.song?.id || "snapshot-song";
    const globalElements = normalizeSongGlobalElements(snapshot?.song?.globalElements, { songId });
    return createProjectionElementNodes(
      composeLyricProjectionElements({ ...snapshot.song, id: songId, globalElements }, normalizedPage),
      {
      resourceType: "lyric",
      resourceId: normalizedPage.id || "snapshot-lyric",
      globalElementIds: new Set(globalElements.map((element) => element.id))
      }
    );
  }

  if (lines.length === 0) {
    return [];
  }

  return [
    {
      id: "lyric-snapshot",
      kind: "lyric",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      ...createIntrinsicTextGeometry(
        LYRIC_GEOMETRY,
        isRecord(pagePayload?.lyricPage?.lyricStyle?.lyricMain)
          ? pagePayload.lyricPage.lyricStyle.lyricMain
          : isRecord(snapshot?.song?.lyricStyle?.lyricMain)
            ? snapshot.song.lyricStyle.lyricMain
            : {}
      ),
      editableText: createEditableTextMetadata("lyric", lines.join("\n")),
      ...createTextStyleProperty(
        isRecord(pagePayload?.lyricPage?.lyricStyle?.lyricMain)
          ? pagePayload.lyricPage.lyricStyle.lyricMain
          : isRecord(snapshot?.song?.lyricStyle?.lyricMain)
            ? snapshot.song.lyricStyle.lyricMain
            : {}
      ),
      lines
    }
  ];
}

function createTitleNode(id, role, text, adapterKey, style = {}) {
  if (text.length === 0) {
    return [];
  }

  return [
    {
      id,
      kind: "text",
      layerIndex: PROJECTION_LAYER_RANGES.content.default,
      role,
      ...createIntrinsicTextGeometry(TITLE_GEOMETRY, style),
      editableText: createEditableTextMetadata(adapterKey, text),
      ...createTextStyleProperty(style),
      text
    }
  ];
}

function createProjectionElementNodes(elements, { resourceType, resourceId, globalElementIds = null }) {
  const safeElements = sortProjectionElementsByLayer(elements);
  return safeElements.flatMap((element, index) => {
    if (!isRecord(element) || !["text", "image"].includes(element.type)) return [];
    const elementId = normalizeText(element.id, `${resourceId}-${element.type}-${index + 1}`);
    const legacySlideRole = resourceType === "slide"
      && ["title", "content", "text"].includes(element.role)
      ? element.role
      : "";
    const adapterKey = `${resourceType}-element:${elementId}`;
    const editableElement = {
      elementId,
      type: element.type,
      adapterKey,
      ...(resourceType === "lyric" ? {
        elementLayer: globalElementIds?.has(elementId) ? "song-global" : "page"
      } : {})
    };

    if (element.type === "image") {
      if (element.visible === false || !normalizeText(element?.source?.src, "")) return [];
      const xPercent = resolveFinitePercent(element?.position?.xPercent, 50);
      const yPercent = resolveFinitePercent(element?.position?.yPercent, 50);
      const widthPercent = Math.min(Math.max(
        resolveFinitePercent(element?.size?.widthPercent, 35),
        1
      ), 100);
      const heightPercent = Number.isFinite(Number(element?.size?.heightPercent))
        ? Math.min(Math.max(Number(element.size.heightPercent), 1), 100)
        : null;
      return [{
        id: elementId,
        kind: "image",
        layerIndex: normalizeProjectionLayerIndex(element),
        centerX: STAGE_WIDTH * xPercent / 100,
        centerY: STAGE_HEIGHT * yPercent / 100,
        width: STAGE_WIDTH * widthPercent / 100,
        ...(heightPercent === null ? {} : { height: STAGE_HEIGHT * heightPercent / 100 }),
        source: sanitizeJsonValue(element.source),
        opacity: Number.isFinite(Number(element.opacity)) ? Number(element.opacity) : 1,
        scale: Number.isFinite(Number(element.scale)) ? Math.max(0.01, Number(element.scale)) : 1,
        rotation: Number.isFinite(Number(element.rotation)) ? Number(element.rotation) : 0,
        objectFit: element.objectFit === "cover" ? "cover" : "contain",
        editableElement
      }];
    }

    const role = resourceType === "lyric" ? "lyric" : legacySlideRole || "slide";
    const fallbackGeometry = role === "lyric"
      ? LYRIC_GEOMETRY
      : role === "title"
        ? SLIDE_TITLE_GEOMETRY
        : SLIDE_CONTENT_GEOMETRY;
    const content = normalizeText(element.text, "");
    const nodeId = role === "title"
      ? `slide-${resourceId}-title`
      : role === "content"
        ? `slide-${resourceId}-content`
        : role === "text"
          ? `slide-${resourceId}-text-${elementId}`
          : elementId;
    const node = {
      id: nodeId,
      kind: role === "lyric" ? "lyric" : "text",
      layerIndex: normalizeProjectionLayerIndex(element),
      role,
      ...createIntrinsicTextGeometry(fallbackGeometry, element.style),
      editableElement,
      editableText: createEditableTextMetadata(adapterKey, content),
      ...createTextStyleProperty(element.style)
    };
    if (role === "lyric") node.lines = content.replaceAll("\r", "").split("\n");
    else node.text = content;
    return [node];
  });
}

function resolveSlide(sceneRequest, state) {
  const slides = getSlides(state);

  if (slides.length === 0) {
    return null;
  }

  const slideId = typeof sceneRequest.slideId === "string" ? sceneRequest.slideId : "";

  if (slideId.length > 0) {
    return slides.find((slide) => slide?.id === slideId) ?? null;
  }

  return slides[normalizeIndex(sceneRequest.slideIndex)] ?? null;
}

function getSlides(state) {
  const resources = getResources(state);

  if (Array.isArray(resources.slideGroups) && resources.slideGroups.length > 0) {
    return resources.slideGroups.flatMap((group) =>
      Array.isArray(group?.pages) ? group.pages : []
    );
  }

  return Array.isArray(resources.slides) ? resources.slides : [];
}

function resolveSong(sceneRequest, state) {
  const songs = getResources(state).songs;

  if (!Array.isArray(songs) || songs.length === 0) {
    return null;
  }

  const songId = typeof sceneRequest.songId === "string" ? sceneRequest.songId : "";

  if (songId.length === 0) {
    return null;
  }

  return songs.find((song) => song?.id === songId) ?? null;
}

function resolveLyricLines(song, pageIndex) {
  const lyricPages = Array.isArray(song?.lyricPages) ? song.lyricPages : [];
  const lyrics = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const lyricPage = lyricPages[pageIndex];

  if (Array.isArray(lyricPage?.lines)) {
    return normalizeLines(lyricPage.lines);
  }

  if (Array.isArray(lyricPage?.lineIndexes)) {
    return normalizeLines(
      lyricPage.lineIndexes
        .map((lineIndex) => normalizeLineIndex(lineIndex, lyrics.length))
        .filter((lineIndex) => lineIndex !== null)
        .map((lineIndex) => lyrics[lineIndex])
    );
  }

  if (lyrics.length > 0) {
    return normalizeLines([lyrics[pageIndex]]);
  }

  return [];
}

function normalizeLines(lines) {
  return lines
    .map((line) => normalizeText(line, ""))
    .filter((line) => line.length > 0);
}

function getResources(state) {
  return isRecord(state?.resources) ? state.resources : {};
}

function normalizeIndex(value) {
  const numericValue = Number(value);

  return Number.isInteger(numericValue) && numericValue >= 0 ? numericValue : 0;
}

function normalizeLineIndex(value, lineCount) {
  const numericValue =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value)
        : NaN;

  if (
    !Number.isInteger(numericValue) ||
    numericValue < 0 ||
    numericValue >= lineCount
  ) {
    return null;
  }

  return numericValue;
}

function normalizeText(value, fallback) {
  return typeof value === "string" ? value : fallback;
}

function resolveSlideTextStyle(slide, section) {
  const style = isRecord(slide?.style) ? slide.style : {};
  const legacySection = section === "slideTitle" ? "title" : "content";
  return isRecord(style[section])
    ? style[section]
    : isRecord(style[legacySection])
      ? style[legacySection]
      : {};
}

function resolveSnapshotSlideTextStyle(snapshot, slide, section) {
  const snapshotStyle = isRecord(snapshot?.style) ? snapshot.style : {};
  const displayStyle = isRecord(snapshot?.displayStyle) ? snapshot.displayStyle : {};
  const legacySection = section === "slideTitle" ? "title" : "content";
  const candidates = [
    snapshotStyle[section],
    snapshotStyle[legacySection],
    resolveSlideTextStyle(slide, section),
    displayStyle[section]
  ];

  return candidates.find(isRecord) ?? {};
}

function createIntrinsicTextGeometry(geometry, style) {
  const fallbackXPercent = (geometry.x + geometry.width / 2) / STAGE_WIDTH * 100;
  const fallbackYPercent = (geometry.y + geometry.height / 2) / STAGE_HEIGHT * 100;
  const xPercent = resolveFinitePercent(style?.xPercent ?? style?.x, fallbackXPercent);
  const yPercent = resolveFinitePercent(
    style?.yPercent ?? style?.y ?? style?.verticalPosition,
    fallbackYPercent
  );
  return {
    centerX: STAGE_WIDTH * xPercent / 100,
    centerY: STAGE_HEIGHT * yPercent / 100,
    autoSize: true
  };
}

function createEditableTextMetadata(adapterKey, text) {
  return {
    adapterKey,
    text: String(text ?? "")
  };
}

function createTextStyleProperty(source) {
  const style = createTextStyle(source);
  return Object.keys(style).length > 0 ? { style } : {};
}

function createTextStyle(source) {
  if (!isRecord(source)) return {};

  const style = {};
  const fontSize = firstFiniteNumber(
    source.fontSize,
    source.size,
    source.mainFontSize,
    source.primaryFontSize
  );
  const lineHeight = firstFiniteNumber(source.lineHeight);
  const letterSpacing = firstFiniteNumber(source.letterSpacing);
  const gap = firstFiniteNumber(source.gap, source.lineGap);
  const fontWeight = Number.isFinite(Number(source.fontWeight))
    ? Number(source.fontWeight)
    : typeof source.fontWeight === "string"
      ? source.fontWeight
      : null;

  if (typeof source.fontFamily === "string" && source.fontFamily.length > 0) style.fontFamily = source.fontFamily;
  if (fontSize !== null) style.fontSize = fontSize;
  if (lineHeight !== null) style.lineHeight = lineHeight;
  if (letterSpacing !== null) style.letterSpacing = letterSpacing;
  if (gap !== null) style.gap = gap;
  if (fontWeight !== null) style.fontWeight = fontWeight;
  if (typeof source.color === "string" && source.color.length > 0) style.color = source.color;
  const textAlign = source.textAlign ?? source.align;
  if (typeof textAlign === "string" && textAlign.length > 0) style.textAlign = textAlign;
  return style;
}

function firstFiniteNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function resolveFinitePercent(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
