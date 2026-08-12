import { cloneElement } from "react";
import { useV5LegacyProjectionRender } from "../hooks/useV5LegacyProjectionRender.js";
import { RenderRoot } from "../../render/RenderRoot.jsx";

const HIDDEN_SHADOW_STYLE = Object.freeze({
  display: "none",
  pointerEvents: "none"
});

export function V5RenderShadowLayer({ source, legacyState, resources }) {
  const renderState = useV5LegacyProjectionRender({
    source,
    legacyState,
    resources
  });

  return (
    <V5RenderShadowLayerView
      source={source}
      renderState={renderState}
    />
  );
}

export function V5RenderShadowLayerView({ source, renderState = {} }) {
  const renderResult = renderState.renderResult ?? null;
  const error = renderState.error ?? null;
  const nodes = Array.isArray(renderResult?.nodes) ? renderResult.nodes : [];
  const status = error ? "error" : renderResult ? "ready" : "pending";
  const children = [
    <span key="status" data-v5-render-status={status} />,
    ...nodes.map((node, index) => (
      <span
        key={node?.id || index}
        data-v5-render-node={node?.kind || "unknown"}
        data-node-id={node?.id || ""}
        data-node-index={index}
      >
        {JSON.stringify(node)}
      </span>
    )),
    renderResult
      ? cloneElement(
          RenderRoot({
            renderResult,
            className: "v5-render-shadow-root"
          }),
          { key: "render-root" }
        )
      : null
  ];

  return (
    <div
      hidden
      aria-hidden="true"
      data-v5-render-shadow
      data-source={source}
      data-render-generation={renderResult?.generation ?? undefined}
      data-render-id={renderResult?.renderId || undefined}
      data-render-error={error?.message || undefined}
      style={HIDDEN_SHADOW_STYLE}
    >
      {children}
    </div>
  );
}
