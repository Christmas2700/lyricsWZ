export function resolveProjectAssetUrl({
  assetPath = "",
  filePath = "",
  projectId = "",
  electronAPI = null
} = {}) {
  const preferredAssetPath = String(filePath || assetPath || "").trim();
  const fallbackAssetPath = String(assetPath || "").trim();

  if (!preferredAssetPath) {
    return fallbackAssetPath;
  }

  if (typeof electronAPI?.resolveProjectAssetUrl !== "function") {
    return fallbackAssetPath || preferredAssetPath;
  }

  return (
    electronAPI.resolveProjectAssetUrl({
      projectId: String(projectId || "").trim(),
      assetPath: preferredAssetPath
    })
    || fallbackAssetPath
    || preferredAssetPath
  );
}
