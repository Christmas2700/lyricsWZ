export function renderMediaScene(snapshot) {
  const request = snapshot?.scene?.request ?? {};
  const assetId = typeof request.assetId === "string" ? request.assetId : "";
  const reference = resolveRenderReference(snapshot?.assetManager, assetId);

  if (reference.status === "missing" || reference.status === "failed") {
    return [createFallbackNode(reference)];
  }

  return [
    {
      id: `media-${reference.assetId}`,
      kind: "media",
      assetId: reference.assetId,
      assetKind: reference.kind,
      status: reference.status
    }
  ];
}

function resolveRenderReference(assetManager, assetId) {
  try {
    if (typeof assetManager?.toRenderReference === "function") {
      return normalizeRenderReference(
        assetManager.toRenderReference(assetId),
        assetId
      );
    }
  } catch {
    return {
      assetId: assetId || "missing-asset",
      kind: "asset",
      status: "failed"
    };
  }

  return {
    assetId: assetId || "missing-asset",
    kind: "asset",
    status: "missing"
  };
}

function normalizeRenderReference(reference, fallbackAssetId) {
  const safeReference = isRecord(reference) ? reference : {};
  const assetId = normalizeReferenceText(
    safeReference.assetId,
    fallbackAssetId || "missing-asset"
  );
  const status = normalizeReferenceStatus(safeReference.status);

  return {
    assetId,
    kind: normalizeReferenceText(safeReference.kind, "asset"),
    status
  };
}

function normalizeReferenceText(value, fallback) {
  const normalizedValue = typeof value === "string" ? value.trim() : "";

  return normalizedValue || fallback;
}

function normalizeReferenceStatus(status) {
  return ["loading", "ready", "missing", "failed"].includes(status)
    ? status
    : "missing";
}

function createFallbackNode(reference) {
  return {
    id: `media-${reference.assetId}`,
    kind: "media-fallback",
    assetId: reference.assetId,
    status: reference.status,
    reason: "asset unavailable"
  };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
