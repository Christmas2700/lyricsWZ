import { cloneElement, memo } from "react";
import { STAGE_HEIGHT, STAGE_WIDTH } from "../stage/stageScale.js";
import { normalizeRhythmSettings } from "../rhythm/rhythmSettings.js";
import { ConsoleRhythmBackground } from "../ui/components/ConsoleRhythmBackground.jsx";
import { StaticProjectionBackground } from "../ui/components/StaticProjectionBackground.jsx";
import {
  createEditableTextMarkup,
  shouldSkipRenderNodeUpdate
} from "./renderNodeEditing.js";

const BASE_RENDER_LAYER_STYLE = Object.freeze({
  position: "absolute",
  left: "0px",
  top: "0px",
  width: `${STAGE_WIDTH}px`,
  height: `${STAGE_HEIGHT}px`,
  overflow: "hidden",
  pointerEvents: "none"
});

export function RenderRoot({
  renderResult,
  rhythmSettings,
  visualPhases = null,
  className = "",
  nodeInteraction = null
}) {
  const safeRenderResult = isRecord(renderResult) ? renderResult : {};
  const normalizedRhythmSettings = {
    ...normalizeRhythmSettings(rhythmSettings),
    active: typeof rhythmSettings?.active === "boolean"
      ? rhythmSettings.active
      : undefined
  };
  const nodes = Array.isArray(safeRenderResult.nodes)
    ? safeRenderResult.nodes
    : [];
  const rootClassName = ["v5-render-root", className].filter(Boolean).join(" ");
  const stageBackground = resolveStageBackground(
    safeRenderResult,
    isRecord(rhythmSettings) ? normalizedRhythmSettings : null
  );
  const stageWidth = Math.max(1, Number(safeRenderResult.stage?.width) || STAGE_WIDTH);
  const stageHeight = Math.max(1, Number(safeRenderResult.stage?.height) || STAGE_HEIGHT);
  const designScale = Math.min(stageWidth / STAGE_WIDTH, stageHeight / STAGE_HEIGHT);
  const renderRootStyle = {
    position: "absolute",
    left: "0px",
    top: "0px",
    width: `${stageWidth}px`,
    height: `${stageHeight}px`,
    overflow: "hidden",
    pointerEvents: "none"
  };
  const stageChildren = [
    <BackgroundRenderLayer
      key="background-layer"
      stageBackground={stageBackground}
      rhythmSettings={normalizedRhythmSettings}
      showBackground={visualPhases?.background !== false}
      showEffects={visualPhases?.effects !== false}
    />,
    <ContentRenderLayer
      key="content-layer"
      nodes={nodes}
      nodeInteraction={nodeInteraction}
    />
  ];

  return (
    <div
      className={rootClassName}
      data-v5-render-root
      data-render-id={safeRenderResult.renderId || undefined}
      data-render-generation={safeRenderResult.generation ?? undefined}
      data-render-source={safeRenderResult.source || undefined}
      data-render-version={safeRenderResult.version ?? undefined}
      style={renderRootStyle}
    >
      {designScale === 1 ? stageChildren : <div
        className="v5-render-design-layer"
        data-design-width={STAGE_WIDTH}
        data-design-height={STAGE_HEIGHT}
        data-design-scale={designScale}
        style={{
          ...BASE_RENDER_LAYER_STYLE,
          transform: `scale(${designScale})`,
          transformOrigin: "top left"
        }}
      >
        {stageChildren}
      </div>}
    </div>
  );
}

function BackgroundRenderLayer({
  stageBackground,
  rhythmSettings,
  showBackground = true,
  showEffects = true
}) {
  return (
    <div
      data-render-layer="background"
      data-layer-index="0"
      style={{ ...BASE_RENDER_LAYER_STYLE, zIndex: 0 }}
    >
      {showBackground && stageBackground.media && (
        <ProjectionMediaBackground background={stageBackground.media} />
      )}
      {showEffects && stageBackground.effect === "animated" ? (
        <ConsoleRhythmBackground
          className={stageBackground.className}
          mode={rhythmSettings.mode}
          speed={rhythmSettings.speed}
        />
      ) : showEffects && stageBackground.effect === "static" ? (
        <StaticProjectionBackground />
      ) : null}
    </div>
  );
}

function ContentRenderLayerView({ nodes, nodeInteraction }) {
  const renderedNodes = nodes.map((node, index) => {
    if (nodeInteraction?.enabled === true) {
      return (
        <PreviewRenderNodeView
          key={getNodeKey(node, index)}
          node={node}
          index={index}
          nodeInteraction={nodeInteraction}
        />
      );
    }
    const element = RenderNodeView({ node, index, nodeInteraction });

    return cloneElement(element, { key: getNodeKey(node, index) });
  });

  return (
    <div
      data-render-layer="content"
      style={{ ...BASE_RENDER_LAYER_STYLE, zIndex: 1 }}
    >
      {renderedNodes}
    </div>
  );
}

const ContentRenderLayer = memo(ContentRenderLayerView);

function resolveStageBackground(renderResult, explicitRhythmSettings = null) {
  const scene = isRecord(renderResult?.scene) ? renderResult.scene : {};
  const request = isRecord(scene.request) ? scene.request : {};
  const mode = scene.kind === "legacySnapshot"
    ? normalizeText(request.mode, "")
    : normalizeText(scene.kind, normalizeText(request.kind, ""));

  const media = resolveProjectionMediaBackground(request);

  if (!["lyric", "blank"].includes(mode)) {
    return { media, effect: "none", className: "" };
  }

  const sceneRhythm = isRecord(request.rhythm)
    ? request.rhythm
    : isRecord(request.snapshot?.rhythm)
      ? request.snapshot.rhythm
      : null;
  const rhythm = explicitRhythmSettings
    ? {
        ...explicitRhythmSettings,
        active: typeof explicitRhythmSettings.active === "boolean"
          ? explicitRhythmSettings.active
          : sceneRhythm?.active === true
      }
    : sceneRhythm;

  if (!rhythm?.enabled) {
    return {
      media,
      effect: media ? "none" : "static",
      className: ""
    };
  }

  return {
    media,
    effect: "animated",
    className: [
      "lyric-rhythm-bg",
      rhythm.active ? "rhythm-active" : "rhythm-idle"
    ].join(" ")
  };
}

function ProjectionMediaBackground({ background }) {
  if (background.type === "video") {
    return (
      <video
        className="projection-background"
        src={background.url}
        autoPlay
        muted
        loop
        playsInline
      />
    );
  }

  return (
    <img
      className="projection-background"
      src={background.url}
      alt=""
    />
  );
}

function resolveProjectionMediaBackground(request) {
  const snapshot = isRecord(request.snapshot) ? request.snapshot : {};
  const candidates = [
    request.background,
    snapshot.background,
    snapshot.song?.background,
    snapshot.page?.background,
    snapshot.slide?.background,
    snapshot.countdownSettings?.background
  ];

  for (const candidate of candidates) {
    if (
      isRecord(candidate) &&
      ["image", "video"].includes(candidate.type) &&
      typeof candidate.url === "string" &&
      candidate.url.length > 0
    ) {
      return {
        type: candidate.type,
        url: candidate.url
      };
    }
  }

  return null;
}

export function RenderNodeView({ node, index = 0, nodeInteraction = null }) {
  const safeNode = isRecord(node) ? node : {};
  const kind = normalizeText(safeNode.kind, "node");
  const props = isRecord(safeNode.props) ? safeNode.props : {};
  const style = normalizeStyle(safeNode.style);
  const interactionProps = ["text", "lyric", "image"].includes(kind)
    && nodeInteraction?.enabled === true
    && typeof nodeInteraction.getNodeProps === "function"
      ? nodeInteraction.getNodeProps(safeNode) || {}
      : {};
  const {
    style: interactionStyle = {},
    ...interactionAttributes
  } = isRecord(interactionProps) ? interactionProps : {};
  const nodeProps = {
    "data-v5-render-node": kind,
    "data-node-id": normalizeText(safeNode.id, ""),
    "data-node-index": index,
    "data-auto-size-text": safeNode.autoSize === true || undefined,
    ...interactionAttributes,
    style: {
      ...style,
      ...normalizeStyle(interactionStyle)
    }
  };
  const browserOwnsTextContent = interactionAttributes.contentEditable === true;
  const showEmptyTextHelper = kind === "text"
    && interactionAttributes["data-preview-empty-text"] === true
    && !browserOwnsTextContent;
  const editableTextMarkup = browserOwnsTextContent
    ? { __html: createEditableTextMarkup(props, kind) }
    : null;

  switch (kind) {
    case "text":
      if (browserOwnsTextContent) {
        return (
          <div
            {...nodeProps}
            data-node-role={normalizeText(props.role, undefined)}
            dangerouslySetInnerHTML={editableTextMarkup}
          />
        );
      }
      return (
        <div
          {...nodeProps}
          data-node-role={normalizeText(props.role, undefined)}
        >
          {showEmptyTextHelper
            ? <span data-preview-empty-text-helper>双击编辑文字</span>
            : normalizeText(props.text, "")}
        </div>
      );
    case "lyric":
      if (browserOwnsTextContent) {
        return <div {...nodeProps} dangerouslySetInnerHTML={editableTextMarkup} />;
      }
      return (
        <div {...nodeProps}>
          {normalizeTextArray(props.lines).map((line, lineIndex) => (
            <div
              key={`line-${lineIndex}`}
              data-v5-lyric-line
              data-line-index={lineIndex}
            >
              {line}
            </div>
          ))}
        </div>
      );
    case "countdown":
      return (
        <div {...nodeProps}>
          <span data-v5-countdown-label>
            {normalizeText(props.label, "")}
          </span>
          <span data-v5-countdown-seconds>
            {normalizeText(props.secondsRemaining, "")}
          </span>
        </div>
      );
    case "image":
      return (
        <img
          {...nodeProps}
          src={normalizeText(props.source?.src, "")}
          alt=""
          draggable={false}
          style={{
            ...nodeProps.style,
            opacity: Number.isFinite(Number(props.opacity)) ? Number(props.opacity) : nodeProps.style.opacity,
            objectFit: normalizeText(props.objectFit, nodeProps.style.objectFit || "contain"),
            transform: [
              "translate(-50%, -50%)",
              `rotate(${Number.isFinite(Number(props.rotation)) ? Number(props.rotation) : 0}deg)`,
              `scale(${Number.isFinite(Number(props.scale)) ? Math.max(0.01, Number(props.scale)) : 1})`
            ].join(" ")
          }}
        />
      );
    case "media":
    case "media-fallback":
      return (
        <div
          {...nodeProps}
          data-asset-id={normalizeText(props.assetId, "")}
          data-asset-kind={normalizeText(props.assetKind, "")}
          data-asset-status={normalizeText(props.status, "")}
        />
      );
    default:
      return (
        <div {...nodeProps}>
          {normalizeText(props.text, "")}
        </div>
      );
  }
}

const PreviewRenderNodeView = memo(RenderNodeView, shouldSkipRenderNodeUpdate);

function normalizeStyle(style) {
  const safeStyle = isRecord(style) ? style : {};
  const normalizedStyle = Object.fromEntries(
    Object.entries(safeStyle).filter(([, value]) =>
      ["string", "number"].includes(typeof value)
    )
  );

  return Object.keys(normalizedStyle).length > 0
    ? normalizedStyle
    : {};
}

function normalizeTextArray(value) {
  return Array.isArray(value)
    ? value.map((item) => normalizeText(item, "")).filter((item) => item.length > 0)
    : [];
}

function getNodeKey(node, index) {
  return isRecord(node) && typeof node.id === "string" && node.id.length > 0
    ? node.id
    : `node-${index}`;
}

function normalizeText(value, fallback) {
  if (value === null || value === undefined) {
    return fallback;
  }

  return typeof value === "string" ? value : String(value);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
