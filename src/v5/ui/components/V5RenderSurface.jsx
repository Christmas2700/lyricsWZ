import { RenderRoot } from "../../render/RenderRoot.jsx";
import { useV5LegacyProjectionRender } from "../hooks/useV5LegacyProjectionRender.js";

export function V5RenderSurface({
  source,
  legacyState,
  resources,
  fallback = null,
  renderRootClassName = ""
}) {
  const renderState = useV5LegacyProjectionRender({
    source,
    legacyState,
    resources
  });

  return (
    <V5RenderSurfaceView
      fallback={fallback}
      renderRootClassName={renderRootClassName}
      renderState={renderState}
    />
  );
}

export function V5RenderSurfaceView({
  fallback = null,
  renderRootClassName = "",
  renderState = {}
}) {
  const renderResult = renderState.renderResult ?? null;

  if (renderResult) {
    return (
      <RenderRoot
        renderResult={renderResult}
        className={["v5-render-visible-root", renderRootClassName].filter(Boolean).join(" ")}
      />
    );
  }

  return fallback;
}
