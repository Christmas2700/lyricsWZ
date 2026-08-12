import { useEffect, useMemo, useState } from "react";
import {
  recoverProjectionMirrorOutput,
  renderLegacyProjectionOutput
} from "../../runtime/projectionRuntimeAdapter.js";

const EMPTY_RENDER_STATE = Object.freeze({
  snapshot: null,
  renderResult: null,
  error: null
});

export function useV5LegacyProjectionRender({
  source,
  legacyState,
  resources,
  recoverProjectionOutput = recoverProjectionMirrorOutput,
  renderProjectionOutput = renderLegacyProjectionOutput
} = {}) {
  const [renderState, setRenderState] = useState(EMPTY_RENDER_STATE);
  const renderKey = useMemo(
    () => createStableRenderKey({ source, legacyState, resources }),
    [source, legacyState, resources]
  );

  useEffect(() => {
    let isStale = false;
    const request = parseStableRenderKey(renderKey);

    Promise.resolve()
      .then(() =>
        resolveV5LegacyProjectionRenderRequest({
          source: request.source,
          legacyState: request.legacyState,
          resources: request.resources,
          recoverProjectionOutput,
          renderProjectionOutput
        })
      )
      .then((result) => {
        if (isStale) {
          return;
        }

        setRenderState({
          snapshot: result?.snapshot ?? null,
          renderResult: result?.renderResult ?? null,
          error: null
        });
      })
      .catch((error) => {
        if (isStale) {
          return;
        }

        setRenderState({
          snapshot: null,
          renderResult: null,
          error: normalizeRenderError(error)
        });
      });

    return () => {
      isStale = true;
    };
  }, [renderKey, recoverProjectionOutput, renderProjectionOutput]);

  return renderState;
}

export function resolveV5LegacyProjectionRenderRequest({
  source,
  legacyState,
  resources,
  recoverProjectionOutput = recoverProjectionMirrorOutput,
  renderProjectionOutput = renderLegacyProjectionOutput
} = {}) {
  if (source === "projection") {
    const recoveredOutput = recoverProjectionOutput();

    if (recoveredOutput) {
      return recoveredOutput;
    }

    return renderProjectionOutput({
      source: "program",
      legacyState,
      resources
    });
  }

  return renderProjectionOutput({
    source,
    legacyState,
    resources
  });
}

function createStableRenderKey(value) {
  return JSON.stringify(sanitizeForKey(value));
}

function parseStableRenderKey(renderKey) {
  try {
    const parsedValue = JSON.parse(renderKey);

    return {
      source: parsedValue.source,
      legacyState: parsedValue.legacyState,
      resources: parsedValue.resources
    };
  } catch {
    return {};
  }
}

function sanitizeForKey(value, seen = new WeakSet()) {
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return null;
    }

    seen.add(value);

    return value.map((item) => sanitizeForKey(item, seen));
  }

  if (value !== null && typeof value === "object") {
    if (seen.has(value)) {
      return null;
    }

    seen.add(value);

    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        sanitizeForKey(nestedValue, seen)
      ])
    );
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

function normalizeRenderError(error) {
  if (error instanceof Error) {
    return error;
  }

  return new Error(typeof error === "string" ? error : "V5 shadow render failed.");
}
