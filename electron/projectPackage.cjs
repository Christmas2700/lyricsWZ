const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL, fileURLToPath } = require("url");
const crypto = require("crypto");
const AdmZip = require("adm-zip");
const defaultProjectAssetHelpers = {
  buildProjectAssetUrl: ({ assetPath = "" } = {}) => String(assetPath || "").trim(),
  isProjectAssetUrl: () => false,
  resolveProjectAssetUrlToFilePath: () => ""
};
let projectAssetHelpers = { ...defaultProjectAssetHelpers };

try {
  projectAssetHelpers = {
    ...defaultProjectAssetHelpers,
    ...require("./projectAssets.cjs")
  };
} catch (error) {
  console.warn("[startup] projectAssets.cjs 不可用，projectPackage 进入降级模式", error);
}

const {
  buildProjectAssetUrl,
  isProjectAssetUrl,
  resolveProjectAssetUrlToFilePath
} = projectAssetHelpers;

const PROJECT_PACKAGE_EXTENSION = ".projectpkg";
const PROJECT_PACKAGE_SKIP_NAMES = new Set([
  "undo.json",
  ".ds_store"
]);
const PROJECT_PACKAGE_SKIP_DIR_NAMES = new Set([
  "logs",
  "log",
  "tmp",
  "temp"
]);
const TOP_LEVEL_PROJECT_ASSET_KEYS = ["cover", "thumbnailImage", "backgroundImage"];
const PATH_FIELD_KEYS = new Set([
  "filePath",
  "imagePath",
  "videoPath",
  "audioPath",
  "coverPath",
  "originalPath",
  "managedOriginalPath",
  "playbackPath"
]);
const URL_FIELD_KEYS = new Set(["fileUrl", "url"]);
const ASSET_URL_LIKE_FIELD_KEYS = new Set(["src"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv"]);
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"]);
const PROJECT_ASSET_SUBDIRS = ["backgrounds", "videos", "music", "images", "covers", "slides", "qrcodes"];

function normalizeProjectData(data = {}) {
  return {
    ...data,
    songs: Array.isArray(data.songs) ? data.songs : [],
    slides: Array.isArray(data.slides) ? data.slides : [],
    settings: data.settings && typeof data.settings === "object" ? data.settings : {},
    voiceSettings: data.voiceSettings && typeof data.voiceSettings === "object" ? data.voiceSettings : {},
    musicSettings: data.musicSettings && typeof data.musicSettings === "object" ? data.musicSettings : {},
    backgroundSettings: data.backgroundSettings && typeof data.backgroundSettings === "object" ? data.backgroundSettings : {}
  };
}

function normalizeProjectDocument(project = {}) {
  const now = new Date().toISOString();
  return {
    id: String(project.id || "").trim(),
    name: String(project.name || "未命名项目").trim() || "未命名项目",
    cover: typeof project.cover === "string" ? project.cover : "",
    thumbnailImage: typeof project.thumbnailImage === "string" ? project.thumbnailImage : "",
    backgroundImage: typeof project.backgroundImage === "string" ? project.backgroundImage : "",
    createdAt: project.createdAt || now,
    updatedAt: project.updatedAt || project.createdAt || now,
    data: normalizeProjectData(project.data || {})
  };
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function toPosixPath(value) {
  return String(value || "").replace(/\\/g, "/");
}

function sanitizeFileName(fileName, fallbackExtension = "") {
  const parsed = path.parse(String(fileName || ""));
  const safeBaseName = (parsed.name || "asset")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "asset";
  const safeExtension = (parsed.ext || fallbackExtension || "")
    .replace(/[^.\w-]+/g, "")
    .toLowerCase();
  return `${safeBaseName}${safeExtension ? (safeExtension.startsWith(".") ? safeExtension : `.${safeExtension}`) : ""}`;
}

function isLocalFileUrl(value) {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "file:";
  } catch {
    return false;
  }
}

function isAbsoluteFilePath(value) {
  if (typeof value !== "string") return false;
  return path.isAbsolute(value) || /^[a-zA-Z]:[\\/]/.test(value);
}

function isDataUrl(value) {
  return typeof value === "string" && /^data:/i.test(value);
}

function isHttpUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function isRelativeProjectPath(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  if (isLocalFileUrl(value) || isAbsoluteFilePath(value) || isDataUrl(value) || isHttpUrl(value)) {
    return false;
  }
  return !value.includes("\0");
}

function toLocalFilePath(value, projectDir = "") {
  if (typeof value !== "string" || !value.trim()) return null;
  if (isProjectAssetUrl(value)) {
    const resolvedProjectPath = resolveProjectAssetUrlToFilePath({
      projectsDir: projectDir ? path.dirname(projectDir) : "",
      url: value,
      getProjectDir: () => projectDir
    });
    return resolvedProjectPath || null;
  }
  if (isLocalFileUrl(value)) {
    try {
      return fileURLToPath(value);
    } catch {
      return null;
    }
  }
  if (isAbsoluteFilePath(value)) {
    return value;
  }
  if (projectDir && isRelativeProjectPath(value)) {
    return path.resolve(projectDir, value);
  }
  return null;
}

function pathExists(filePath) {
  try {
    return Boolean(filePath) && fs.existsSync(filePath);
  } catch {
    return false;
  }
}

function ensureDirectory(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function ensureProjectAssetDirectories(projectDir) {
  for (const assetSubdir of PROJECT_ASSET_SUBDIRS) {
    ensureDirectory(path.join(projectDir, "assets", assetSubdir));
  }
}

function isWithinDirectory(parentDir, candidatePath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedCandidate = path.resolve(candidatePath);
  return resolvedCandidate === resolvedParent || resolvedCandidate.startsWith(`${resolvedParent}${path.sep}`);
}

function readProjectDocumentFromFile(projectFilePath) {
  return normalizeProjectDocument(JSON.parse(fs.readFileSync(projectFilePath, "utf8")));
}

function isSkippableProjectEntry(entryName, isDirectory = false) {
  const lowerName = String(entryName || "").toLowerCase();
  if (isDirectory) {
    return PROJECT_PACKAGE_SKIP_DIR_NAMES.has(lowerName);
  }
  return PROJECT_PACKAGE_SKIP_NAMES.has(lowerName) || lowerName.endsWith(".log");
}

function copyDirectoryForExport(sourceDir, targetDir) {
  ensureDirectory(targetDir);
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      if (isSkippableProjectEntry(entry.name, true)) {
        continue;
      }
      copyDirectoryForExport(sourcePath, targetPath);
      continue;
    }

    if (isSkippableProjectEntry(entry.name, false)) {
      continue;
    }

    ensureDirectory(path.dirname(targetPath));
    fs.copyFileSync(sourcePath, targetPath);
  }
}

function walkMutable(node, visitor, trail = []) {
  if (Array.isArray(node)) {
    node.forEach((value, index) => {
      visitor({ parent: node, key: index, value, trail });
      walkMutable(value, visitor, trail.concat(index));
    });
    return;
  }

  if (!node || typeof node !== "object") {
    return;
  }

  for (const [key, value] of Object.entries(node)) {
    visitor({ parent: node, key, value, trail });
    walkMutable(value, visitor, trail.concat(key));
  }
}

function inferAssetSubdir({ key, trail, sourcePath }) {
  const context = trail.concat(key).map((segment) => String(segment).toLowerCase());
  const lowerKey = String(key || "").toLowerCase();
  const extension = path.extname(String(sourcePath || "")).toLowerCase();
  const hasContext = (value) => context.some((segment) => segment.includes(value));

  if (context.includes("cover") || lowerKey.includes("cover")) {
    return "covers";
  }
  if (hasContext("lyricsideimage") || hasContext("sideimage") || hasContext("qrcode") || hasContext("qr")) {
    return "qrcodes";
  }
  if (hasContext("music") || lowerKey.includes("music") || AUDIO_EXTENSIONS.has(extension)) {
    return "music";
  }
  if (hasContext("slide") || hasContext("slides")) {
    return VIDEO_EXTENSIONS.has(extension) ? "videos" : "slides";
  }
  if (hasContext("background") || lowerKey.includes("background") || lowerKey === "thumbnailimage") {
    return VIDEO_EXTENSIONS.has(extension) ? "videos" : "backgrounds";
  }
  if (VIDEO_EXTENSIONS.has(extension)) {
    return "videos";
  }
  if (lowerKey.includes("video")) {
    return "videos";
  }
  if (lowerKey.includes("image")) {
    return "images";
  }
  if (lowerKey.includes("background")) {
    return "backgrounds";
  }
  if (IMAGE_EXTENSIONS.has(extension)) {
    return "images";
  }
  return "images";
}

function createHashedAssetName(sourcePath, preferredName = "") {
  const extension = path.extname(preferredName || sourcePath || "").toLowerCase();
  const baseName = sanitizeFileName(path.basename(preferredName || sourcePath || "asset"), extension);
  const hash = crypto.createHash("sha1").update(String(sourcePath || preferredName || baseName)).digest("hex").slice(0, 8);
  return `${Date.now()}-${hash}-${baseName}`;
}

function parseBase64DataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) {
    throw new Error("无效的资源 Data URL");
  }

  const [, mimeType, base64Data] = match;
  return {
    mimeType: mimeType.toLowerCase(),
    buffer: Buffer.from(base64Data, "base64")
  };
}

function getAssetExtensionFromMimeType(mimeType = "") {
  const mimeMap = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "image/svg+xml": ".svg",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
    "video/x-msvideo": ".avi",
    "video/x-matroska": ".mkv",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/mp4": ".m4a",
    "audio/aac": ".aac",
    "audio/ogg": ".ogg",
    "audio/flac": ".flac"
  };

  return mimeMap[String(mimeType || "").toLowerCase()] || "";
}

function normalizeAssetSubdir(assetType = "images") {
  const normalizedAssetType = String(assetType || "").trim().toLowerCase();

  switch (normalizedAssetType) {
    case "background":
    case "backgrounds":
      return "backgrounds";
    case "video":
    case "videos":
      return "videos";
    case "music":
      return "music";
    case "cover":
    case "covers":
      return "covers";
    case "slide":
    case "slides":
    case "slide-images":
      return "slides";
    case "qrcode":
    case "qrcodes":
      return "qrcodes";
    default:
      return "images";
  }
}

function copyAssetToProject({ projectDir, sourcePath, assetType = "images", fileName = "" }) {
  if (!projectDir) {
    throw new Error("缺少项目目录");
  }

  const localSourcePath = toLocalFilePath(sourcePath, projectDir);
  if (!localSourcePath || !pathExists(localSourcePath)) {
    throw new Error("资源文件不存在");
  }

  ensureProjectAssetDirectories(projectDir);

  if (isWithinDirectory(projectDir, localSourcePath)) {
    const relativePath = toPosixPath(path.relative(projectDir, localSourcePath));
    return {
      assetType: normalizeAssetSubdir(assetType),
      relativePath,
      absolutePath: localSourcePath,
      filePath: localSourcePath,
      fileUrl: pathToFileURL(localSourcePath).href,
      fileName: path.basename(fileName || localSourcePath),
      name: path.basename(fileName || localSourcePath)
    };
  }

  const targetAssetType = normalizeAssetSubdir(assetType);
  const targetRelativePath = toPosixPath(
    path.join("assets", targetAssetType, createHashedAssetName(localSourcePath, fileName || path.basename(localSourcePath)))
  );
  const targetAbsolutePath = path.join(projectDir, targetRelativePath);
  ensureDirectory(path.dirname(targetAbsolutePath));
  fs.copyFileSync(localSourcePath, targetAbsolutePath);

  return {
    assetType: targetAssetType,
    relativePath: targetRelativePath,
    absolutePath: targetAbsolutePath,
    filePath: targetAbsolutePath,
    fileUrl: buildProjectAssetUrl({ assetPath: targetAbsolutePath }),
    nativeFileUrl: pathToFileURL(targetAbsolutePath).href,
    fileName: path.basename(fileName || localSourcePath),
    name: path.basename(fileName || localSourcePath)
  };
}

function writeDataUrlAssetToProject({ projectDir, dataUrl, fileName = "", assetType = "images" }) {
  if (!projectDir) {
    throw new Error("缺少项目目录");
  }
  if (!dataUrl) {
    throw new Error("缺少资源数据");
  }

  const { mimeType, buffer } = parseBase64DataUrl(dataUrl);
  const targetAssetType = normalizeAssetSubdir(assetType);
  ensureProjectAssetDirectories(projectDir);

  const preferredExtension = path.extname(fileName || "").toLowerCase() || getAssetExtensionFromMimeType(mimeType);
  const safeFileName = sanitizeFileName(fileName || `asset${preferredExtension || ""}`, preferredExtension || "");
  const targetRelativePath = toPosixPath(
    path.join("assets", targetAssetType, createHashedAssetName(fileName || mimeType || "asset", safeFileName))
  );
  const targetAbsolutePath = path.join(projectDir, targetRelativePath);
  ensureDirectory(path.dirname(targetAbsolutePath));
  fs.writeFileSync(targetAbsolutePath, buffer);

  return {
    assetType: targetAssetType,
    relativePath: targetRelativePath,
    absolutePath: targetAbsolutePath,
    filePath: targetAbsolutePath,
    fileUrl: buildProjectAssetUrl({ assetPath: targetAbsolutePath }),
    nativeFileUrl: pathToFileURL(targetAbsolutePath).href,
    fileName: path.basename(safeFileName),
    name: path.basename(fileName || safeFileName)
  };
}

function rewriteProjectDocumentAssetPaths(projectDocument, options = {}) {
  const {
    projectDir = "",
    exportDir = "",
    copyExternalAssets = false
  } = options;
  const normalizedProject = normalizeProjectDocument(cloneJson(projectDocument));
  const warnings = [];
  const copiedAssetPathBySource = new Map();

  if (copyExternalAssets && exportDir) {
    ensureProjectAssetDirectories(exportDir);
  }

  function registerWarning(message) {
    if (!warnings.includes(message)) {
      warnings.push(message);
    }
  }

  function getPackagedRelativePath(sourcePath, context = {}) {
    if (!sourcePath) return null;
    if (!pathExists(sourcePath)) {
      registerWarning(`以下资源未能打包：${sourcePath}`);
      return null;
    }

    if (projectDir && isWithinDirectory(projectDir, sourcePath)) {
      return toPosixPath(path.relative(projectDir, sourcePath));
    }

    if (!copyExternalAssets || !exportDir) {
      return null;
    }

    if (copiedAssetPathBySource.has(sourcePath)) {
      return copiedAssetPathBySource.get(sourcePath);
    }

    const assetSubdir = inferAssetSubdir({ ...context, sourcePath });
    const targetRelativePath = toPosixPath(path.join("assets", assetSubdir, createHashedAssetName(sourcePath)));
    const targetAbsolutePath = path.join(exportDir, targetRelativePath);
    ensureDirectory(path.dirname(targetAbsolutePath));
    fs.copyFileSync(sourcePath, targetAbsolutePath);
    copiedAssetPathBySource.set(sourcePath, targetRelativePath);
    return targetRelativePath;
  }

  function rewriteStringField({ parent, key, value, trail }) {
    if (typeof value !== "string" || !value.trim()) {
      return;
    }

    if (isDataUrl(value) || isHttpUrl(value)) {
      return;
    }

    const sourcePath = toLocalFilePath(value, projectDir);
    if (!sourcePath) {
      return;
    }

    const relativeAssetPath = getPackagedRelativePath(sourcePath, { key, trail });
    if (!relativeAssetPath) {
      return;
    }

    parent[key] = relativeAssetPath;
  }

  for (const assetKey of TOP_LEVEL_PROJECT_ASSET_KEYS) {
    const assetValue = normalizedProject[assetKey];
    if (typeof assetValue !== "string" || !assetValue.trim()) {
      continue;
    }
    const assetSourcePath = toLocalFilePath(assetValue, projectDir);
    if (!assetSourcePath) {
      continue;
    }
    const packagedAssetPath = getPackagedRelativePath(assetSourcePath, { key: assetKey, trail: [] });
    if (packagedAssetPath) {
      normalizedProject[assetKey] = packagedAssetPath;
    }
  }

  walkMutable(normalizedProject.data, ({ parent, key, value, trail }) => {
    if (typeof key !== "string") {
      return;
    }

    if (PATH_FIELD_KEYS.has(key) || URL_FIELD_KEYS.has(key) || ASSET_URL_LIKE_FIELD_KEYS.has(key) || key === "cover") {
      rewriteStringField({ parent, key, value, trail });
      return;
    }

    if (key.toLowerCase().endsWith("path")) {
      rewriteStringField({ parent, key, value, trail });
    }
  });

  return {
    project: normalizedProject,
    warnings
  };
}

function localizeProjectDocumentAssetPaths(projectDocument, projectDir) {
  const normalizedInput = normalizeProjectDocument(cloneJson(projectDocument));
  const rewritten = rewriteProjectDocumentAssetPaths(normalizedInput, {
    projectDir,
    exportDir: projectDir,
    copyExternalAssets: true
  });

  return {
    ...rewritten,
    didChange: JSON.stringify(normalizedInput) !== JSON.stringify(rewritten.project)
  };
}

function hydrateProjectDocumentAssetPaths(projectDocument, projectDir) {
  const normalizedProject = normalizeProjectDocument(cloneJson(projectDocument));

  function hydrateValue(value, key) {
    if (typeof value !== "string" || !value.trim()) {
      return value;
    }
    if (isDataUrl(value) || isHttpUrl(value)) {
      return value;
    }

    if (PATH_FIELD_KEYS.has(key)) {
      if (isAbsoluteFilePath(value)) {
        return value;
      }
      if (isLocalFileUrl(value)) {
        return fileURLToPath(value);
      }
      if (projectDir && isRelativeProjectPath(value)) {
        return path.resolve(projectDir, value);
      }
      return value;
    }

    if (URL_FIELD_KEYS.has(key) || ASSET_URL_LIKE_FIELD_KEYS.has(key) || TOP_LEVEL_PROJECT_ASSET_KEYS.includes(key)) {
      if (isLocalFileUrl(value)) {
        return value;
      }
      if (isAbsoluteFilePath(value)) {
        return buildProjectAssetUrl({ assetPath: value });
      }
      if (projectDir && isRelativeProjectPath(value)) {
        return buildProjectAssetUrl({
          projectId: normalizedProject.id,
          assetPath: value
        });
      }
    }

    return value;
  }

  for (const assetKey of TOP_LEVEL_PROJECT_ASSET_KEYS) {
    normalizedProject[assetKey] = hydrateValue(normalizedProject[assetKey], assetKey);
  }

  walkMutable(normalizedProject.data, ({ parent, key, value }) => {
    if (typeof key === "string") {
      parent[key] = hydrateValue(value, key);
    }
  });

  return normalizedProject;
}

function dehydrateProjectDocumentAssetPaths(projectDocument, projectDir) {
  const normalizedProject = normalizeProjectDocument(cloneJson(projectDocument));

  function dehydrateValue(value, key) {
    if (typeof value !== "string" || !value.trim()) {
      return value;
    }
    if (isDataUrl(value) || isHttpUrl(value)) {
      return value;
    }

    const sourcePath = toLocalFilePath(value, projectDir);
    if (!sourcePath || !projectDir || !isWithinDirectory(projectDir, sourcePath)) {
      return value;
    }

    const relativePath = toPosixPath(path.relative(projectDir, sourcePath));
    if (
      PATH_FIELD_KEYS.has(key)
      || URL_FIELD_KEYS.has(key)
      || ASSET_URL_LIKE_FIELD_KEYS.has(key)
      || TOP_LEVEL_PROJECT_ASSET_KEYS.includes(key)
    ) {
      return relativePath;
    }

    return value;
  }

  for (const assetKey of TOP_LEVEL_PROJECT_ASSET_KEYS) {
    normalizedProject[assetKey] = dehydrateValue(normalizedProject[assetKey], assetKey);
  }

  walkMutable(normalizedProject.data, ({ parent, key, value }) => {
    if (typeof key === "string") {
      parent[key] = dehydrateValue(value, key);
    }
  });

  return normalizedProject;
}

function addDirectoryContentsToZip(zip, baseDir, currentDir = baseDir) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relativePath = toPosixPath(path.relative(baseDir, fullPath));
    if (entry.isDirectory()) {
      addDirectoryContentsToZip(zip, baseDir, fullPath);
      continue;
    }
    zip.addLocalFile(fullPath, path.posix.dirname(relativePath) === "." ? "" : path.posix.dirname(relativePath));
  }
}

async function exportProjectPackage({ projectId = "", projectDir, outputFilePath, projectDocument = null }) {
  const safeProjectId = String(projectId || "").trim();
  const sourceProjectDir = projectDir || "";
  const projectFilePath = path.join(sourceProjectDir, "project.json");

  if (!safeProjectId) {
    throw new Error("项目ID无效");
  }
  if (!sourceProjectDir || !pathExists(projectFilePath)) {
    throw new Error("项目不存在或缺少 project.json");
  }
  if (!outputFilePath) {
    throw new Error("缺少导出路径");
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-projection-export-"));
  const exportDir = path.join(tempDir, safeProjectId);
  ensureDirectory(exportDir);

  try {
    copyDirectoryForExport(sourceProjectDir, exportDir);
    const originalProject = projectDocument || readProjectDocumentFromFile(projectFilePath);
    const rewritten = rewriteProjectDocumentAssetPaths(originalProject, {
      projectDir: sourceProjectDir,
      exportDir,
      copyExternalAssets: true
    });
    fs.writeFileSync(
      path.join(exportDir, "project.json"),
      JSON.stringify(rewritten.project, null, 2),
      "utf8"
    );

    const archive = new AdmZip();
    addDirectoryContentsToZip(archive, exportDir);
    archive.writeZip(outputFilePath);

    return {
      ok: true,
      project: rewritten.project,
      outputFilePath,
      warnings: rewritten.warnings
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function isSafeArchiveEntryName(entryName) {
  const normalized = toPosixPath(String(entryName || ""));
  if (!normalized || normalized.startsWith("/") || normalized.startsWith("\\") || /^[a-zA-Z]:\//.test(normalized)) {
    return false;
  }
  return !normalized.split("/").includes("..");
}

function extractArchiveSafely(packageFilePath, extractDir) {
  const archive = new AdmZip(packageFilePath);
  const entries = archive.getEntries();

  for (const entry of entries) {
    const entryName = toPosixPath(entry.entryName);
    if (!isSafeArchiveEntryName(entryName)) {
      throw new Error(`导入失败：压缩包包含不安全路径 ${entry.entryName}`);
    }

    const targetPath = path.resolve(extractDir, entryName);
    if (!isWithinDirectory(extractDir, targetPath)) {
      throw new Error(`导入失败：压缩包包含越界路径 ${entry.entryName}`);
    }

    if (entry.isDirectory) {
      ensureDirectory(targetPath);
      continue;
    }

    ensureDirectory(path.dirname(targetPath));
    fs.writeFileSync(targetPath, entry.getData());
  }
}

function makeUniqueImportedProjectName(baseName, existingNames = new Set()) {
  const normalizedBaseName = String(baseName || "未命名项目").trim() || "未命名项目";
  if (!existingNames.has(normalizedBaseName)) {
    return normalizedBaseName;
  }

  const firstImportName = `${normalizedBaseName} - 导入`;
  if (!existingNames.has(firstImportName)) {
    return firstImportName;
  }

  let counter = 2;
  while (existingNames.has(`${normalizedBaseName} - 导入 ${counter}`)) {
    counter += 1;
  }
  return `${normalizedBaseName} - 导入 ${counter}`;
}

function collectExistingProjectNames(projectsDir) {
  if (!pathExists(projectsDir)) {
    return new Set();
  }

  const names = new Set();
  const entries = fs.readdirSync(projectsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const projectFilePath = path.join(projectsDir, entry.name, "project.json");
    if (!pathExists(projectFilePath)) continue;
    try {
      names.add(readProjectDocumentFromFile(projectFilePath).name);
    } catch {
      // Ignore broken project folders when generating a unique imported name.
    }
  }
  return names;
}

function copyDirectoryContents(sourceDir, targetDir) {
  ensureDirectory(targetDir);
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryContents(sourcePath, targetPath);
      continue;
    }
    ensureDirectory(path.dirname(targetPath));
    fs.copyFileSync(sourcePath, targetPath);
  }
}

async function importProjectPackage({ packageFilePath, projectsDir, createProjectId, now = new Date().toISOString() }) {
  if (!packageFilePath || !pathExists(packageFilePath)) {
    throw new Error("导入文件不存在");
  }
  if (typeof createProjectId !== "function") {
    throw new Error("缺少项目ID生成函数");
  }

  ensureDirectory(projectsDir);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-projection-import-"));
  try {
    extractArchiveSafely(packageFilePath, tempDir);

    const projectFilePath = path.join(tempDir, "project.json");
    if (!pathExists(projectFilePath)) {
      throw new Error("导入失败：压缩包缺少 project.json");
    }

    const importedProject = readProjectDocumentFromFile(projectFilePath);
    const existingNames = collectExistingProjectNames(projectsDir);

    let nextProjectId = String(createProjectId() || "").trim();
    if (!nextProjectId) {
      throw new Error("导入失败：生成项目ID失败");
    }
    while (pathExists(path.join(projectsDir, nextProjectId))) {
      nextProjectId = String(createProjectId() || "").trim();
      if (!nextProjectId) {
        throw new Error("导入失败：生成项目ID失败");
      }
    }

    const targetProjectDir = path.join(projectsDir, nextProjectId);
    copyDirectoryContents(tempDir, targetProjectDir);

    const rewrittenProject = normalizeProjectDocument({
      ...importedProject,
      id: nextProjectId,
      name: makeUniqueImportedProjectName(importedProject.name, existingNames),
      createdAt: now,
      updatedAt: now
    });
    const storedProject = localizeProjectDocumentAssetPaths(rewrittenProject, targetProjectDir).project;
    fs.writeFileSync(
      path.join(targetProjectDir, "project.json"),
      JSON.stringify(storedProject, null, 2),
      "utf8"
    );

    return {
      ok: true,
      project: storedProject,
      projectDir: targetProjectDir
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  AdmZip,
  PROJECT_PACKAGE_EXTENSION,
  copyAssetToProject,
  dehydrateProjectDocumentAssetPaths,
  ensureProjectAssetDirectories,
  exportProjectPackage,
  hydrateProjectDocumentAssetPaths,
  importProjectPackage,
  isSafeArchiveEntryName,
  localizeProjectDocumentAssetPaths,
  makeUniqueImportedProjectName,
  normalizeProjectDocument,
  rewriteProjectDocumentAssetPaths,
  writeDataUrlAssetToProject
};
