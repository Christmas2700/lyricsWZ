const ASSET_STATUSES = new Set(["loading", "ready", "missing", "failed"]);
const ABSOLUTE_PATH_KEYS = new Set([
  "absolutePath",
  "filePath",
  "path",
  "sourcePath"
]);

export function createAssetManager() {
  const definitions = new Map();
  const cache = new Map();
  const pendingLoads = new Map();
  const statuses = new Map();
  const errors = new Map();

  function registerAsset(definition) {
    const safeDefinition = normalizeAssetDefinition(definition);

    definitions.set(safeDefinition.assetId, safeDefinition);
    cache.delete(safeDefinition.assetId);
    pendingLoads.delete(safeDefinition.assetId);
    errors.delete(safeDefinition.assetId);
    statuses.set(safeDefinition.assetId, "loading");

    return toRenderReference(safeDefinition.assetId);
  }

  async function load(assetId) {
    const safeAssetId = normalizeAssetId(assetId);
    const status = getStatus(safeAssetId);

    if (status === "ready" && cache.has(safeAssetId)) {
      return cache.get(safeAssetId);
    }

    if (pendingLoads.has(safeAssetId)) {
      return pendingLoads.get(safeAssetId);
    }

    const definition = definitions.get(safeAssetId);
    if (!definition) {
      statuses.set(safeAssetId, "missing");
      throw new Error(`missing asset: ${safeAssetId}`);
    }

    statuses.set(safeAssetId, "loading");

    const pendingLoad = Promise.resolve()
      .then(() => definition.loader())
      .then((result) => {
        const safeResult = sanitizeAssetPayload(result);

        cache.set(safeAssetId, safeResult);
        errors.delete(safeAssetId);
        statuses.set(safeAssetId, "ready");

        return safeResult;
      })
      .catch((error) => {
        markFailed(safeAssetId, error);
        throw error;
      })
      .finally(() => {
        pendingLoads.delete(safeAssetId);
      });

    pendingLoads.set(safeAssetId, pendingLoad);

    return pendingLoad;
  }

  function resolve(assetId) {
    const safeAssetId = normalizeAssetId(assetId);

    return cache.get(safeAssetId) ?? null;
  }

  function release(assetId) {
    const safeAssetId = normalizeAssetId(assetId);

    definitions.delete(safeAssetId);
    cache.delete(safeAssetId);
    pendingLoads.delete(safeAssetId);
    errors.delete(safeAssetId);
    statuses.set(safeAssetId, "missing");
  }

  function getStatus(assetId) {
    const safeAssetId = normalizeAssetId(assetId);
    const status = statuses.get(safeAssetId);

    return ASSET_STATUSES.has(status) ? status : "missing";
  }

  function markFailed(assetId, error = new Error("asset failed")) {
    const safeAssetId = normalizeAssetId(assetId);

    cache.delete(safeAssetId);
    errors.set(safeAssetId, String(error?.message || error || "asset failed"));
    statuses.set(safeAssetId, "failed");
  }

  function toRenderReference(assetId) {
    const safeAssetId = normalizeAssetId(assetId);
    const definition = definitions.get(safeAssetId);

    return {
      assetId: safeAssetId,
      kind: definition?.kind ?? "unknown",
      status: getStatus(safeAssetId)
    };
  }

  function getError(assetId) {
    return errors.get(normalizeAssetId(assetId)) ?? null;
  }

  return {
    registerAsset,
    load,
    resolve,
    release,
    getStatus,
    markFailed,
    toRenderReference,
    getError
  };
}

function normalizeAssetDefinition(definition) {
  if (!isRecord(definition)) {
    throw new TypeError("AssetManager requires an asset definition.");
  }

  const assetId = normalizeAssetId(definition.assetId);

  if (isAbsoluteFilesystemPath(assetId)) {
    throw new Error("assetId must be a stable assetId reference, not an absolute filesystem path.");
  }

  assertNoAbsoluteFilesystemPaths(definition);

  if (typeof definition.loader !== "function") {
    throw new TypeError("AssetManager requires an asset loader.");
  }

  return {
    ...sanitizeAssetPayload(definition),
    assetId,
    kind: normalizeAssetKind(definition.kind),
    loader: definition.loader
  };
}

function normalizeAssetId(assetId) {
  const safeAssetId = String(assetId ?? "").trim();

  if (!safeAssetId) {
    throw new TypeError("AssetManager requires a non-empty assetId.");
  }

  return safeAssetId;
}

function normalizeAssetKind(kind) {
  const safeKind = String(kind ?? "").trim();

  return safeKind || "unknown";
}

function assertNoAbsoluteFilesystemPaths(value, key = "") {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoAbsoluteFilesystemPaths(item);
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const [nestedKey, nestedValue] of Object.entries(value)) {
    if (
      ABSOLUTE_PATH_KEYS.has(nestedKey) &&
      typeof nestedValue === "string" &&
      isAbsoluteFilesystemPath(nestedValue)
    ) {
      throw new Error(`absolute filesystem path is forbidden for asset ${nestedKey}.`);
    }

    assertNoAbsoluteFilesystemPaths(nestedValue, nestedKey || key);
  }
}

function sanitizeAssetPayload(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeAssetPayload);
  }

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "loader")
        .map(([key, nestedValue]) => [key, sanitizeAssetPayload(nestedValue)])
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

function isAbsoluteFilesystemPath(value) {
  return (
    value.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(value) ||
    value.startsWith("\\\\")
  );
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
