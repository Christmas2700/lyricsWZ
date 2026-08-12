const path = require("path");
const { fileURLToPath } = require("url");

const PROJECT_ASSET_PROTOCOL = "project-asset";

function isHttpUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function isDataUrl(value) {
  return typeof value === "string" && /^data:/i.test(value);
}

function isBlobUrl(value) {
  return typeof value === "string" && /^blob:/i.test(value);
}

function isFileUrl(value) {
  return typeof value === "string" && /^file:\/\//i.test(value);
}

function isProjectAssetUrl(value) {
  return typeof value === "string" && value.startsWith(`${PROJECT_ASSET_PROTOCOL}://`);
}

function isAbsoluteFilePath(value) {
  if (typeof value !== "string") return false;
  return path.isAbsolute(value) || /^[a-zA-Z]:[\\/]/.test(value);
}

function isSafeProjectId(projectId) {
  return /^[a-zA-Z0-9_-]+$/.test(String(projectId || "").trim());
}

function isWithinDirectory(parentDir, candidatePath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedCandidate = path.resolve(candidatePath);
  return resolvedCandidate === resolvedParent || resolvedCandidate.startsWith(`${resolvedParent}${path.sep}`);
}

function buildProjectAssetUrl({ projectId = "", assetPath = "" } = {}) {
  const rawAssetPath = String(assetPath || "").trim();
  const safeProjectId = String(projectId || "").trim();

  if (!rawAssetPath) {
    return "";
  }

  if (
    isDataUrl(rawAssetPath)
    || isHttpUrl(rawAssetPath)
    || isBlobUrl(rawAssetPath)
    || isProjectAssetUrl(rawAssetPath)
  ) {
    return rawAssetPath;
  }

  let normalizedAssetPath = rawAssetPath;
  if (isFileUrl(normalizedAssetPath)) {
    try {
      normalizedAssetPath = fileURLToPath(normalizedAssetPath);
    } catch {
      return "";
    }
  }

  const params = new URLSearchParams();
  if (isAbsoluteFilePath(normalizedAssetPath)) {
    params.set("absolutePath", path.resolve(normalizedAssetPath));
    return `${PROJECT_ASSET_PROTOCOL}://asset?${params.toString()}`;
  }

  if (safeProjectId) {
    params.set("projectId", safeProjectId);
    params.set("assetPath", normalizedAssetPath.replace(/\\/g, "/").replace(/^\/+/, ""));
    return `${PROJECT_ASSET_PROTOCOL}://asset?${params.toString()}`;
  }

  return normalizedAssetPath;
}

function resolveProjectAssetUrlToFilePath({ projectsDir = "", url = "", getProjectDir = null } = {}) {
  const rawUrl = String(url || "").trim();
  if (!rawUrl) {
    return "";
  }

  if (isFileUrl(rawUrl)) {
    try {
      return fileURLToPath(rawUrl);
    } catch {
      return "";
    }
  }

  if (isAbsoluteFilePath(rawUrl)) {
    return path.resolve(rawUrl);
  }

  if (!isProjectAssetUrl(rawUrl)) {
    return "";
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return "";
  }

  const absolutePath = parsedUrl.searchParams.get("absolutePath");
  if (absolutePath) {
    return path.resolve(absolutePath);
  }

  const projectId = String(parsedUrl.searchParams.get("projectId") || "").trim();
  const assetPath = String(parsedUrl.searchParams.get("assetPath") || "").trim();
  if (!isSafeProjectId(projectId) || !assetPath) {
    return "";
  }

  const projectDir = typeof getProjectDir === "function"
    ? getProjectDir(projectId)
    : path.join(projectsDir, projectId);
  const resolvedProjectDir = path.resolve(projectDir);
  const resolvedAssetPath = path.resolve(resolvedProjectDir, assetPath);
  if (!isWithinDirectory(resolvedProjectDir, resolvedAssetPath)) {
    return "";
  }

  return resolvedAssetPath;
}

module.exports = {
  PROJECT_ASSET_PROTOCOL,
  buildProjectAssetUrl,
  isProjectAssetUrl,
  resolveProjectAssetUrlToFilePath
};
