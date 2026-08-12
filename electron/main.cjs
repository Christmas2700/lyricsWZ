const { app, BrowserWindow, dialog, ipcMain, nativeImage, net, protocol, screen, session } = require("electron");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { pathToFileURL } = require("url");
const { execFile, spawn } = require("child_process");
const {
  MUSIC_FORMAT_SUPPORT_MESSAGE,
  convertToMp3Cache,
  deleteManagedMusicFiles,
  ensureMusicStorageDirs,
  getSupportedMusicExtension
} = require("./musicAssets.cjs");
const { buildProjectionDisplayStatus } = require("./projectionDisplays.cjs");
const {
  createProjectionSubmitter,
  selectSecondDisplay
} = require("./projectionSubmit.cjs");
const {
  DEFAULT_PROJECTOR_CONTROL_POLICY,
  createMainWindowControlInputBridge,
  restoreMainFocusIfProjectorFocused
} = require("./windowControlPolicy.cjs");
const {
  atomicWriteJsonSync,
  recoverJsonDocumentSync
} = require("./atomicJsonFile.cjs");
const {
  getProjectUndoJsonPath,
  hasProjectUndoSnapshot,
  saveProjectDocumentWithUndo,
  undoProjectDocument
} = require("./projectUndo.cjs");
const {
  PROJECT_PACKAGE_EXTENSION,
  copyAssetToProject,
  dehydrateProjectDocumentAssetPaths,
  ensureProjectAssetDirectories,
  exportProjectPackage,
  hydrateProjectDocumentAssetPaths,
  importProjectPackage,
  localizeProjectDocumentAssetPaths,
  writeDataUrlAssetToProject
} = require("./projectPackage.cjs");
const defaultProjectAssetHelpers = {
  PROJECT_ASSET_PROTOCOL: "project-asset",
  buildProjectAssetUrl: ({ assetPath = "" } = {}) => String(assetPath || "").trim(),
  resolveProjectAssetUrlToFilePath: () => ""
};
let projectAssetHelpers = { ...defaultProjectAssetHelpers };

try {
  projectAssetHelpers = {
    ...defaultProjectAssetHelpers,
    ...require("./projectAssets.cjs")
  };
} catch (error) {
  console.warn("[startup] projectAssets.cjs 不可用，继续以降级模式启动", error);
}

const {
  PROJECT_ASSET_PROTOCOL,
  buildProjectAssetUrl,
  resolveProjectAssetUrlToFilePath
} = projectAssetHelpers;

protocol.registerSchemesAsPrivileged([
  {
    scheme: PROJECT_ASSET_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

app.setName("歌词投影控制台");

let mainWindow;
let projectorWindow;
let mainWindowControlInputBridge;
let mainRendererControlInputTyping = false;
let mainWindowCloseConfirmed = false;
let mainWindowClosePending = false;
let voiceProcess = null;
let voiceStopRequested = false;
let selectedVoiceRecognitionModel = "vosk";
let runningVoiceRecognitionModel = "vosk";
let currentVoiceGrammar = ["[unk]"];
let currentVoiceGrammarSongTitle = "";
let currentVoiceLanguage = "zh";
let currentVoiceBlockSize = 2000;
let currentVoiceInputMode = "computer";
let currentVoiceInputDeviceIndex = null;
let currentVoiceInputDeviceName = "电脑默认输入设备";
let latestProjectorStatePayload = null;
let latestProgramProjectionPayload = null;
let standbyProjectorStatePayload = null;
let projectionRuntimeState = null;
let projectionSubmissionSequence = 0;
let projectionEnabled = false;
let projectionContentActive = false;
let projectionControlGeneration = 0;
let projectorWindowReady = false;
let preparedProjectionDisplayId = null;
let projectorPreparationPromise = null;
let isAppQuitting = false;
const pendingProjectionAcks = new Map();
const lastUndoSnapshotAtByProjectId = Object.create(null);
const projectSaveQueues = new Map();

function enqueueProjectSave(projectId, saveOperation) {
  const queueKey = String(projectId || "");
  const previous = projectSaveQueues.get(queueKey) || Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(saveOperation)
    .finally(() => {
      if (projectSaveQueues.get(queueKey) === current) {
        projectSaveQueues.delete(queueKey);
      }
    });
  projectSaveQueues.set(queueKey, current);
  return current;
}
let voiceStatus = {
  available: true,
  running: false,
  starting: false,
  stage: "idle",
  status: "idle",
  mode: "mock",
  reason: "真实离线语音识别尚未启动，当前可使用模拟识别。",
  modelStatus: "真实离线语音识别尚未启动，当前可使用模拟识别。",
  recognitionModel: selectedVoiceRecognitionModel,
  language: currentVoiceLanguage,
  grammarSize: currentVoiceGrammar.length,
  songTitle: currentVoiceGrammarSongTitle,
  inputMode: currentVoiceInputMode,
  inputDeviceIndex: currentVoiceInputDeviceIndex,
  inputDeviceName: currentVoiceInputDeviceName
};

function getProjectorWindowState() {
  const hasProjectorWindow = Boolean(projectorWindow && !projectorWindow.isDestroyed());
  return {
    isOpen: hasProjectorWindow && projectorWindow.isVisible(),
    isVisible: hasProjectorWindow && projectorWindow.isVisible(),
    projectionEnabled,
    projectionContentActive
  };
}

function notifyProjectorWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send("projector:window-state", getProjectorWindowState());
}

function getProjectionDisplayStatus() {
  try {
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    return buildProjectionDisplayStatus(displays, primaryDisplay, projectionRuntimeState);
  } catch (error) {
    return buildProjectionDisplayStatus([], null, {
      code: "DISPLAY_DETECTION_FAILED",
      reason: `第二屏检测异常：${error?.message || String(error)}`
    });
  }
}

function getProjectionDetectingStatus() {
  return {
    detecting: true,
    detectError: null,
    connected: false,
    displayCount: 0,
    displayInfo: null,
    status: "warning",
    code: "DETECTING",
    label: "正在检测",
    reason: "正在检测第二显示器",
    canSend: false
  };
}

function setProjectionRuntimeState(code = null, reason = "") {
  projectionRuntimeState = code ? { code, reason } : null;
  notifyProjectionDisplayStatus();
}

function notifyProjectionDisplayStatus(status = getProjectionDisplayStatus()) {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send("projection:display-status-changed", status);
}

function resetProjectionOutputState(reason = "projection unavailable") {
  projectionEnabled = false;
  projectionContentActive = false;
  projectionControlGeneration += 1;
  latestProjectorStatePayload = null;
  for (const pending of pendingProjectionAcks.values()) {
    pending.reject(new Error(reason));
  }
  pendingProjectionAcks.clear();
}

function refreshProjectionDisplayStatus() {
  notifyProjectionDisplayStatus(getProjectionDetectingStatus());
  const status = getProjectionDisplayStatus();
  if (!status.connected) {
    resetProjectionOutputState("second display disconnected");
    if (projectorWindow && !projectorWindow.isDestroyed()) {
      projectorWindow.webContents?.setAudioMuted(true);
      projectorWindow.hide();
    }
    preparedProjectionDisplayId = null;
  }
  notifyProjectionDisplayStatus(status);
  return status;
}

function registerProjectionDisplayEvents() {
  screen.on("display-added", refreshProjectionDisplayStatus);
  screen.on("display-removed", refreshProjectionDisplayStatus);
  screen.on("display-metrics-changed", refreshProjectionDisplayStatus);
}

function forwardProjectorStateToWindow() {
  if (
    !projectionEnabled
    || !projectionContentActive
    || !latestProjectorStatePayload
    || !projectorWindow
    || projectorWindow.isDestroyed()
    || projectorWindow.webContents.isDestroyed()
  ) {
    return;
  }

  const displayStatus = getProjectionDisplayStatus();
  if (!displayStatus.connected || displayStatus.detectError) {
    return;
  }

  try {
    projectorWindow.webContents.send("projector:update", latestProjectorStatePayload);
    setProjectionRuntimeState(null);
  } catch (error) {
    console.error("投影窗口通信失败", error);
    setProjectionRuntimeState("COMMUNICATION_FAILED", "控制台与投影窗口连接异常");
  }
}

const bundledModelNames = [
  "vosk-model-small-cn-0.22",
  "vosk-model-small-en-us-0.15"
];
let cachedNearbyProjectRoot;

function isNearbyProjectRoot(candidatePath) {
  if (!candidatePath) {
    return false;
  }

  return fs.existsSync(path.join(candidatePath, "package.json"))
    && fs.existsSync(path.join(candidatePath, "src", "App.jsx"))
    && fs.existsSync(path.join(candidatePath, "electron", "main.cjs"));
}

// Allow packaged builds stored inside the repo to reuse the local project runtime.
function getNearbyProjectRoot() {
  if (cachedNearbyProjectRoot !== undefined) {
    return cachedNearbyProjectRoot;
  }

  const searchBases = [];
  if (process.resourcesPath) {
    searchBases.push(process.resourcesPath);
  }
  if (process.execPath) {
    searchBases.push(path.dirname(process.execPath));
  }

  for (const basePath of searchBases) {
    let currentPath = path.resolve(basePath);

    for (let depth = 0; depth < 8; depth += 1) {
      if (isNearbyProjectRoot(currentPath)) {
        cachedNearbyProjectRoot = currentPath;
        return currentPath;
      }

      const parentPath = path.dirname(currentPath);
      if (parentPath === currentPath) {
        break;
      }
      currentPath = parentPath;
    }
  }

  cachedNearbyProjectRoot = null;
  return null;
}

function getDevRoot() {
  return process.cwd();
}

function getAppRoot() {
  if (app.isPackaged) {
    return app.getAppPath();
  }
  return getDevRoot();
}

function getWritableUserDataDir() {
  if (app.isPackaged) {
    return path.join(app.getPath("userData"), "user-data");
  }
  return path.join(getDevRoot(), "user-data");
}

function getPackagedResourcePath(...parts) {
  if (app.isPackaged) {
    const packagedPath = path.join(process.resourcesPath, ...parts);
    if (fs.existsSync(packagedPath)) {
      return packagedPath;
    }

    const nearbyProjectRoot = getNearbyProjectRoot();
    if (nearbyProjectRoot) {
      const fallbackPath = path.join(nearbyProjectRoot, ...parts);
      if (fs.existsSync(fallbackPath)) {
        return fallbackPath;
      }
    }

    return packagedPath;
  }
  return path.join(getDevRoot(), ...parts);
}

function getUserDataSubdir(...segments) {
  return path.join(getWritableUserDataDir(), ...segments);
}

function getProjectsDir() {
  return path.join(app.getPath("userData"), "projects");
}

function getProjectsTrashDir() {
  return path.join(app.getPath("userData"), "projects-trash");
}

function getProjectBackgroundsDir() {
  return getUserDataSubdir("project-backgrounds");
}

function getProjectDir(projectId) {
  const safeProjectId = String(projectId || "").trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(safeProjectId)) {
    throw new Error("项目ID无效");
  }
  return path.join(getProjectsDir(), safeProjectId);
}

function ensurePathInsideDir(baseDir, targetPath, description) {
  const resolvedBaseDir = path.resolve(baseDir);
  const resolvedTargetPath = path.resolve(targetPath);
  const relativePath = path.relative(resolvedBaseDir, resolvedTargetPath);

  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    throw new Error(`${description}无效`);
  }

  return resolvedTargetPath;
}

function createDeletedProjectTargetDir(projectId) {
  const trashDir = getProjectsTrashDir();
  const timestamp = Date.now();
  let suffix = 0;

  while (true) {
    const name = `${projectId}-deleted-${timestamp}${suffix > 0 ? `-${suffix}` : ""}`;
    const candidatePath = ensurePathInsideDir(
      trashDir,
      path.join(trashDir, name),
      "项目回收站路径"
    );

    if (!fs.existsSync(candidatePath)) {
      return candidatePath;
    }

    suffix += 1;
  }
}

function getProjectJsonPath(projectId) {
  return path.join(getProjectDir(projectId), "project.json");
}

function createProjectId() {
  return `project-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createEmptyProjectData() {
  return {
    songs: [],
    slides: [],
    settings: {},
    voiceSettings: {},
    musicSettings: {},
    backgroundSettings: {}
  };
}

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
    cover: project.cover || "",
    thumbnailImage: typeof project.thumbnailImage === "string" ? project.thumbnailImage : "",
    backgroundImage: typeof project.backgroundImage === "string" ? project.backgroundImage : "",
    createdAt: project.createdAt || now,
    updatedAt: project.updatedAt || project.createdAt || now,
    data: normalizeProjectData(project.data || {})
  };
}

function toProjectSummary(project) {
  return {
    id: project.id,
    name: project.name,
    cover: project.cover || "",
    thumbnailImage: project.thumbnailImage || "",
    backgroundImage: project.backgroundImage || "",
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

function ensureProjectAssetsDir(projectId) {
  ensureProjectAssetDirectories(getProjectDir(projectId));
}

function readStoredProjectDocument(projectId) {
  const projectPath = getProjectJsonPath(projectId);
  const projectDir = getProjectDir(projectId);
  ensureProjectAssetsDir(projectId);
  const storedProject = normalizeProjectDocument(recoverJsonDocumentSync(projectPath));
  const migrationResult = localizeProjectDocumentAssetPaths(storedProject, projectDir);

  if (migrationResult.didChange) {
    atomicWriteJsonSync(projectPath, migrationResult.project);
  }

  return migrationResult.project;
}

function readProjectDocument(projectId) {
  return hydrateProjectDocumentAssetPaths(readStoredProjectDocument(projectId), getProjectDir(projectId));
}

function writeProjectDocument(project) {
  const normalizedProject = normalizeProjectDocument(project);
  const projectDir = getProjectDir(normalizedProject.id);
  fs.mkdirSync(projectDir, { recursive: true });
  ensureProjectAssetsDir(normalizedProject.id);
  const storedProject = localizeProjectDocumentAssetPaths(normalizedProject, projectDir).project;
  atomicWriteJsonSync(getProjectJsonPath(normalizedProject.id), storedProject);
  return hydrateProjectDocumentAssetPaths(storedProject, projectDir);
}

function sanitizeProjectPackageFileName(projectName) {
  const trimmedName = String(projectName || "未命名项目").trim() || "未命名项目";
  const safeName = trimmedName.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim() || "未命名项目";
  return `${safeName}${PROJECT_PACKAGE_EXTENSION}`;
}

function registerProjectAssetProtocol() {
  protocol.handle(PROJECT_ASSET_PROTOCOL, async (request) => {
    try {
      const filePath = resolveProjectAssetUrlToFilePath({
        projectsDir: getProjectsDir(),
        url: request.url,
        getProjectDir
      });

      if (!filePath || !fs.existsSync(filePath)) {
        return new Response("Not Found", { status: 404 });
      }

      return net.fetch(pathToFileURL(filePath).href);
    } catch (error) {
      console.error("[assets] 解析项目资源失败", {
        url: request.url,
        reason: error.message
      });
      return new Response("Bad Request", { status: 400 });
    }
  });
}

function ensureDirectory(dirPath, description) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    return { ok: true, dirPath };
  } catch (error) {
    console.error(`[user-data] 创建${description}失败:`, error);
    return {
      ok: false,
      dirPath,
      message: `创建${description}失败：${error.message}`
    };
  }
}

function ensureUserDataDir() {
  return ensureDirectory(getWritableUserDataDir(), "用户数据目录");
}

function getSongsDir() {
  return getUserDataSubdir("songs");
}

function getDatabaseDir() {
  return getUserDataSubdir("database");
}

function getExternalDbDir() {
  return getUserDataSubdir("external-db");
}

function getBackgroundsDir() {
  return getUserDataSubdir("backgrounds");
}

function getMusicDir() {
  return getUserDataSubdir("music");
}

function getProjectBackgroundsLibraryDir() {
  return getUserDataSubdir("project-backgrounds");
}

function getModelsDir() {
  return getUserDataSubdir("models");
}

function getWritableModelsDir() {
  return path.join(getWritableUserDataDir(), "models");
}

function getBundledModelsDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "bundled-models");
  }
  return path.join(getDevRoot(), "user-data", "models");
}

function getJiyanDbPath() {
  return path.join(getExternalDbDir(), "JiyanSongs.db");
}

function getBundledJiyanDbPath() {
  return getPackagedResourcePath("user-data", "external-db", "JiyanSongs.db");
}

function directoryHasContents(dirPath) {
  try {
    return fs.existsSync(dirPath) && fs.readdirSync(dirPath).length > 0;
  } catch (error) {
    console.error(`[models] 检查目录内容失败: ${dirPath}`, error);
    return false;
  }
}

function copyDirRecursive(sourceDir, targetDir) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copyDirRecursive(sourcePath, targetPath);
      continue;
    }

    fs.copyFileSync(sourcePath, targetPath);
  }
}

function copyDirIfMissing(sourceDir, targetDir) {
  if (directoryHasContents(targetDir)) {
    return false;
  }

  if (!fs.existsSync(sourceDir)) {
    throw new Error(`源目录不存在：${sourceDir}`);
  }

  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  copyDirRecursive(sourceDir, targetDir);
  return true;
}

function ensureBundledModelsInstalled() {
  if (!app.isPackaged) {
    return;
  }

  const bundledModelsDir = getBundledModelsDir();
  const writableModelsDir = getWritableModelsDir();

  if (!fs.existsSync(bundledModelsDir)) {
    console.log("[models] 未找到内置模型目录，跳过安装", bundledModelsDir);
    return;
  }

  console.log("[models] 发现内置模型", bundledModelsDir);

  for (const modelName of bundledModelNames) {
    const sourceDir = path.join(bundledModelsDir, modelName);
    const targetDir = path.join(writableModelsDir, modelName);
    const modelLabel = modelName.includes("-en-") ? "英文模型" : "中文模型";

    if (!fs.existsSync(sourceDir)) {
      console.log(`[models] 内置${modelLabel}不存在，跳过`, sourceDir);
      continue;
    }

    try {
      if (directoryHasContents(targetDir)) {
        console.log(`[models] ${modelLabel}已存在，跳过复制`, targetDir);
        continue;
      }

      console.log(`[models] 正在复制${modelLabel}`, {
        sourceDir,
        targetDir
      });
      copyDirIfMissing(sourceDir, targetDir);
    } catch (error) {
      console.error(`[models] 复制${modelLabel}失败`, {
        sourceDir,
        targetDir,
        reason: error.message
      });
    }
  }
}

function ensureExternalDbDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getExternalDbDir(), "诗歌数据库目录");
}

function ensureBackgroundsDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getBackgroundsDir(), "背景图片目录");
}

function ensureMusicDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getMusicDir(), "背景音乐目录");
}

function ensureProjectBackgroundsLibraryDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getProjectBackgroundsLibraryDir(), "项目背景图片目录");
}

function ensureSongsDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getSongsDir(), "歌曲目录");
}

function ensureDatabaseDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getDatabaseDir(), "数据库目录");
}

function ensureModelsDir() {
  const userDataResult = ensureUserDataDir();
  if (!userDataResult.ok) {
    return userDataResult;
  }
  return ensureDirectory(getWritableModelsDir(), "模型目录");
}

function initializeWritableUserDataDirs() {
  const ensureResults = [
    ensureUserDataDir(),
    ensureBackgroundsDir(),
    ensureProjectBackgroundsLibraryDir(),
    ensureSongsDir(),
    ensureDatabaseDir(),
    ensureExternalDbDir(),
    ensureModelsDir()
  ];

  for (const result of ensureResults) {
    if (!result.ok) {
      console.error(`[startup] ${result.message}`);
    }
  }
}

function ensureJiyanDbReady() {
  const externalDbDirResult = ensureExternalDbDir();
  if (!externalDbDirResult.ok) {
    return {
      ok: false,
      message: externalDbDirResult.message
    };
  }

  const dbPath = getJiyanDbPath();
  if (fs.existsSync(dbPath)) {
    return {
      ok: true,
      dbPath,
      source: "writable"
    };
  }

  const bundledDbPath = getBundledJiyanDbPath();
  if (!fs.existsSync(bundledDbPath)) {
    return {
      ok: false,
      message: "未找到内置诗歌数据库，请确认应用资源完整"
    };
  }

  try {
    fs.copyFileSync(bundledDbPath, dbPath);
    return {
      ok: true,
      dbPath,
      source: "bundled"
    };
  } catch (error) {
    return {
      ok: false,
      message: `初始化诗歌数据库失败：${error.message}`
    };
  }
}

function registerProjectIpc() {
  ipcMain.handle("list-projects", async () => {
    try {
      fs.mkdirSync(getProjectsDir(), { recursive: true });
      const projects = fs.readdirSync(getProjectsDir(), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => {
          try {
            return toProjectSummary(readProjectDocument(entry.name));
          } catch (error) {
            console.error(`[projects] 读取项目失败: ${entry.name}`, error);
            return null;
          }
        })
        .filter(Boolean)
        .sort((left, right) => String(right.updatedAt || "").localeCompare(String(left.updatedAt || "")));

      return { ok: true, projects };
    } catch (error) {
      console.error("[projects] 获取项目列表失败", error);
      return { ok: false, message: `获取项目列表失败：${error.message}`, projects: [] };
    }
  });

  ipcMain.handle("create-project", async (_event, payload = {}) => {
    try {
      const now = new Date().toISOString();
      const id = createProjectId();
      const project = writeProjectDocument({
        id,
        name: String(payload.name || "新项目").trim() || "新项目",
        cover: payload.cover || "",
        createdAt: now,
        updatedAt: now,
        data: normalizeProjectData(payload.data || createEmptyProjectData())
      });

      return { ok: true, project, hasUndo: false };
    } catch (error) {
      console.error("[projects] 创建项目失败", error);
      return { ok: false, message: `创建项目失败：${error.message}` };
    }
  });

  ipcMain.handle("read-project", async (_event, payload = {}) => {
    try {
      const projectId = payload.projectId;
      const project = readProjectDocument(projectId);
      const hasUndo = hasProjectUndoSnapshot({
        undoFilePath: getProjectUndoJsonPath(getProjectDir(projectId))
      });
      return { ok: true, project, hasUndo };
    } catch (error) {
      console.error("[projects] 读取项目失败", error);
      return { ok: false, message: `读取项目失败：${error.message}` };
    }
  });

  ipcMain.handle("save-project", async (_event, payload = {}) => enqueueProjectSave(payload.projectId, async () => {
    try {
      const existingProject = readProjectDocument(payload.projectId);
      const nextData = payload.projectData?.data || payload.projectData || {};
      const project = normalizeProjectDocument({
        ...existingProject,
        data: normalizeProjectData(nextData),
        updatedAt: new Date().toISOString()
      });
      const projectDir = getProjectDir(project.id);
      fs.mkdirSync(projectDir, { recursive: true });
      ensureProjectAssetsDir(project.id);
      const storedProject = localizeProjectDocumentAssetPaths(project, projectDir).project;
      const saveResult = saveProjectDocumentWithUndo({
        projectId: project.id,
        nextProjectDocument: storedProject,
        projectFilePath: getProjectJsonPath(project.id),
        undoFilePath: getProjectUndoJsonPath(projectDir),
        lastUndoSnapshotAtByProjectId,
        now: Date.now(),
        skipUndoSnapshot: payload.skipUndoSnapshot === true
      });

      return {
        ok: true,
        project: hydrateProjectDocumentAssetPaths(saveResult.projectDocument, projectDir),
        hasUndo: saveResult.hasUndo,
        didWriteUndoSnapshot: saveResult.didWriteUndoSnapshot
      };
    } catch (error) {
      console.error("[projects] 保存项目失败", error);
      return { ok: false, message: `保存项目失败：${error.message}` };
    }
  }));

  ipcMain.handle("update-project-meta", async (_event, payload = {}) => {
    try {
      const existingProject = readProjectDocument(payload.projectId);
      const project = writeProjectDocument({
        ...existingProject,
        name: payload.name !== undefined ? String(payload.name || "").trim() || existingProject.name : existingProject.name,
        cover: payload.cover !== undefined ? payload.cover || "" : existingProject.cover,
        updatedAt: new Date().toISOString()
      });

      return { ok: true, project: toProjectSummary(project) };
    } catch (error) {
      console.error("[projects] 更新项目失败", error);
      return { ok: false, message: `更新项目失败：${error.message}` };
    }
  });

  ipcMain.handle("has-project-undo", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      return {
        ok: true,
        hasUndo: hasProjectUndoSnapshot({
          undoFilePath: getProjectUndoJsonPath(getProjectDir(projectId))
        })
      };
    } catch (error) {
      console.error("[projects] 查询撤回快照失败", error);
      return { ok: false, message: `查询撤回快照失败：${error.message}`, hasUndo: false };
    }
  });

  ipcMain.handle("undo-project", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      const projectDir = getProjectDir(projectId);
      const projectFilePath = getProjectJsonPath(projectId);
      const undoFilePath = getProjectUndoJsonPath(projectDir);
      const restoredDocument = undoProjectDocument({ projectFilePath, undoFilePath });
      const project = writeProjectDocument({
        ...normalizeProjectDocument(restoredDocument),
        id: projectId,
        updatedAt: new Date().toISOString()
      });
      delete lastUndoSnapshotAtByProjectId[projectId];

      return { ok: true, project, hasUndo: false };
    } catch (error) {
      console.error("[projects] 撤回项目失败", error);
      return { ok: false, message: error.message || `撤回项目失败：${error.message}` };
    }
  });

  ipcMain.handle("delete-project", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      const projectsDir = getProjectsDir();
      const trashDir = getProjectsTrashDir();
      const projectDir = ensurePathInsideDir(projectsDir, getProjectDir(projectId), "项目路径");

      if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
        throw new Error("项目不存在");
      }

      fs.mkdirSync(trashDir, { recursive: true });
      const trashProjectDir = createDeletedProjectTargetDir(projectId);
      fs.renameSync(projectDir, trashProjectDir);
      delete lastUndoSnapshotAtByProjectId[projectId];

      return { ok: true };
    } catch (error) {
      console.error("[projects] 删除项目失败", error);
      return { ok: false, message: `删除项目失败：${error.message}` };
    }
  });

  ipcMain.handle("select-project-background-image", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      if (!projectId) {
        throw new Error("项目ID无效");
      }

      const project = readProjectDocument(projectId);
      const openResult = await dialog.showOpenDialog(mainWindow, {
        title: "设置项目背景图",
        properties: ["openFile"],
        filters: [
          { name: "图片", extensions: ["jpg", "jpeg", "png", "webp"] }
        ]
      });

      if (openResult.canceled || !openResult.filePaths?.[0]) {
        return { ok: true, canceled: true, project: toProjectSummary(project) };
      }

      const sourcePath = openResult.filePaths[0];
      const extension = path.extname(sourcePath).toLowerCase();
      if (![".jpg", ".jpeg", ".png", ".webp"].includes(extension)) {
        throw new Error("仅支持 jpg、jpeg、png、webp 图片");
      }

      const copiedAsset = copyAssetToProject({
        projectDir: getProjectDir(projectId),
        sourcePath,
        assetType: "backgrounds",
        fileName: path.basename(sourcePath)
      });

      const updatedProject = writeProjectDocument({
        ...project,
        thumbnailImage: copiedAsset.fileUrl,
        backgroundImage: copiedAsset.fileUrl,
        updatedAt: new Date().toISOString()
      });

      return {
        ok: true,
        canceled: false,
        project: toProjectSummary(updatedProject)
      };
    } catch (error) {
      console.error("[projects] 设置项目背景图失败", error);
      return { ok: false, message: `设置项目背景图失败：${error.message}` };
    }
  });

  async function selectProjectionImages(payload = {}) {
    try {
      const projectId = String(payload.projectId || "").trim();
      if (!projectId) {
        throw new Error("请先保存项目，再添加图片");
      }

      readProjectDocument(projectId);
      const projectDir = ensurePathInsideDir(getProjectsDir(), getProjectDir(projectId), "项目路径");

      const openResult = await dialog.showOpenDialog(mainWindow, {
        title: "选择投影图片",
        properties: ["openFile", "multiSelections"],
        filters: [
          { name: "图片", extensions: ["jpg", "jpeg", "png", "webp", "gif"] }
        ]
      });

      if (openResult.canceled || !openResult.filePaths?.length) {
        return { ok: true, canceled: true, images: [] };
      }

      const images = openResult.filePaths.map((sourcePath) => {
        const extension = path.extname(sourcePath).toLowerCase();
        if (![".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(extension)) {
          throw new Error("仅支持 jpg、jpeg、png、webp、gif 图片");
        }
        const copiedAsset = copyAssetToProject({
          projectDir,
          sourcePath,
          assetType: "images",
          fileName: path.basename(sourcePath)
        });
        const imageSize = nativeImage.createFromPath(sourcePath).getSize();
        return {
          src: copiedAsset.fileUrl,
          url: copiedAsset.fileUrl,
          name: copiedAsset.name,
          filePath: copiedAsset.filePath,
          relativePath: copiedAsset.relativePath,
          naturalWidth: Number(imageSize.width) || 0,
          naturalHeight: Number(imageSize.height) || 0
        };
      });

      return {
        ok: true,
        canceled: false,
        images: images
      };
    } catch (error) {
      console.error("[projects] 选择投影图片失败", error);
      return { ok: false, message: `选择投影图片失败：${error.message}`, images: [] };
    }
  }

  ipcMain.handle("select-projection-images", async (_event, payload = {}) =>
    selectProjectionImages(payload)
  );

  ipcMain.handle("select-slide-image", async (_event, payload = {}) => {
    const result = await selectProjectionImages(payload);
    return { ...result, image: result.images?.[0] || null };
  });

  ipcMain.handle("remove-project-background-image", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      if (!projectId) {
        throw new Error("项目ID无效");
      }

      const project = readProjectDocument(projectId);
      const updatedProject = writeProjectDocument({
        ...project,
        thumbnailImage: "",
        backgroundImage: "",
        updatedAt: new Date().toISOString()
      });

      return {
        ok: true,
        project: toProjectSummary(updatedProject)
      };
    } catch (error) {
      console.error("[projects] 移除项目背景图失败", error);
      return { ok: false, message: `移除项目背景图失败：${error.message}` };
    }
  });

  ipcMain.handle("export-project", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      if (!projectId) {
        throw new Error("项目ID无效");
      }

      const storedProject = readStoredProjectDocument(projectId);
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: "导出项目",
        defaultPath: sanitizeProjectPackageFileName(storedProject.name),
        filters: [
          { name: "项目包", extensions: ["projectpkg"] },
          { name: "Zip 压缩包", extensions: ["zip"] }
        ]
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: true, canceled: true };
      }

      const requestedPath = saveResult.filePath;
      const finalPath = requestedPath.endsWith(".projectpkg") || requestedPath.endsWith(".zip")
        ? requestedPath
        : `${requestedPath}${PROJECT_PACKAGE_EXTENSION}`;
      const exportResult = await exportProjectPackage({
        projectId,
        projectDir: getProjectDir(projectId),
        outputFilePath: finalPath,
        projectDocument: storedProject
      });

      return {
        ok: true,
        canceled: false,
        filePath: exportResult.outputFilePath,
        warnings: exportResult.warnings
      };
    } catch (error) {
      console.error("[projects] 导出项目失败", error);
      return { ok: false, message: `导出项目失败：${error.message}` };
    }
  });

  ipcMain.handle("import-project", async () => {
    try {
      const openResult = await dialog.showOpenDialog(mainWindow, {
        title: "导入项目",
        properties: ["openFile"],
        filters: [
          { name: "项目包", extensions: ["projectpkg", "zip"] }
        ]
      });

      if (openResult.canceled || !openResult.filePaths?.[0]) {
        return { ok: true, canceled: true };
      }

      const importResult = await importProjectPackage({
        packageFilePath: openResult.filePaths[0],
        projectsDir: getProjectsDir(),
        createProjectId,
        now: new Date().toISOString()
      });
      const importedProject = hydrateProjectDocumentAssetPaths(importResult.project, importResult.projectDir);

      return {
        ok: true,
        canceled: false,
        project: toProjectSummary(importedProject)
      };
    } catch (error) {
      console.error("[projects] 导入项目失败", error);
      return { ok: false, message: `导入项目失败：${error.message}` };
    }
  });

  ipcMain.handle("copy-project-asset", async (_event, payload = {}) => {
    try {
      const projectId = String(payload.projectId || "").trim();
      const sourcePath = String(payload.sourcePath || "").trim();
      const dataUrl = String(payload.dataUrl || "").trim();
      const assetType = String(payload.assetType || "images").trim();
      const fileName = String(payload.fileName || path.basename(sourcePath || "")).trim();

      if (!projectId) {
        throw new Error("项目ID无效");
      }
      if (!sourcePath && !dataUrl) {
        throw new Error("资源路径无效");
      }

      readProjectDocument(projectId);
      const asset = sourcePath
        ? copyAssetToProject({
            projectDir: getProjectDir(projectId),
            sourcePath,
            assetType,
            fileName
          })
        : writeDataUrlAssetToProject({
            projectDir: getProjectDir(projectId),
            dataUrl,
            assetType,
            fileName
          });

      return {
        ok: true,
        asset
      };
    } catch (error) {
      console.error("[projects] 复制项目资源失败", error);
      return { ok: false, message: `复制项目资源失败：${error.message}` };
    }
  });
}

function normalizeVoiceRecognitionModel(model) {
  return model === "sensevoice" ? "sensevoice" : "vosk";
}

function getVoiceWorkerPath(model = "vosk") {
  return model === "sensevoice"
    ? getPackagedResourcePath("scripts", "sensevoice_worker.py")
    : getPackagedResourcePath("voice", "vosk_worker.py");
}

function getVoiceProjectRoot() {
  if (app.isPackaged) {
    return app.getPath("userData");
  }
  return getDevRoot();
}

function getSenseVoiceModelDir() {
  const runtimeModelDir = path.join(getVoiceProjectRoot(), "models", "SenseVoiceSmall");
  if (fs.existsSync(path.join(runtimeModelDir, "model.pt"))) {
    return runtimeModelDir;
  }

  if (app.isPackaged) {
    const nearbyProjectRoot = getNearbyProjectRoot();
    if (nearbyProjectRoot) {
      const fallbackModelDir = path.join(nearbyProjectRoot, "models", "SenseVoiceSmall");
      if (fs.existsSync(path.join(fallbackModelDir, "model.pt"))) {
        return fallbackModelDir;
      }
    }
  }

  return runtimeModelDir;
}

function getPythonExecutable(model = "vosk") {
  const appRoot = getAppRoot();
  const nearbyProjectRoot = app.isPackaged ? getNearbyProjectRoot() : null;
  if (model === "sensevoice") {
    const senseVoiceCandidates = [
      path.join(appRoot, ".venv-sensevoice", "bin", "python"),
      path.join(appRoot, ".venv-sensevoice", "bin", "python3"),
      nearbyProjectRoot ? path.join(nearbyProjectRoot, ".venv-sensevoice", "bin", "python") : null,
      nearbyProjectRoot ? path.join(nearbyProjectRoot, ".venv-sensevoice", "bin", "python3") : null
    ];
    return senseVoiceCandidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
  }

  const voskCandidates = [
    path.join(appRoot, ".venv", "bin", "python"),
    path.join(appRoot, ".venv", "bin", "python3"),
    nearbyProjectRoot ? path.join(nearbyProjectRoot, ".venv", "bin", "python") : null,
    nearbyProjectRoot ? path.join(nearbyProjectRoot, ".venv", "bin", "python3") : null
  ];
  return voskCandidates.find((candidate) => candidate && fs.existsSync(candidate)) || "python3";
}

function sendVoiceMessage(data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("voice:message", data);
  }
}

function isVoiceStatusActive(status) {
  const stage = String(status?.stage || "");
  const normalizedStatus = String(status?.status || "");

  return status?.running === true
    || ["ready", "running", "recognizing"].includes(stage)
    || ["running", "recognizing"].includes(normalizedStatus);
}

function isVoiceStatusTerminal(status) {
  const stage = String(status?.stage || "");
  const normalizedStatus = String(status?.status || "");

  return ["error", "failed", "exit", "exited", "stopped"].includes(stage)
    || ["error", "failed", "exit", "exited", "stopped"].includes(normalizedStatus);
}

function updateVoiceStatus(status) {
  const running = isVoiceStatusActive(status)
    ? true
    : typeof status?.running === "boolean"
      ? status.running
      : voiceStatus.running;

  voiceStatus = {
    ...voiceStatus,
    ...status,
    running,
    starting: typeof status?.starting === "boolean"
      ? status.starting
      : running || status?.available === false || isVoiceStatusTerminal(status)
        ? false
        : voiceStatus.starting,
    stage: status?.stage || voiceStatus.stage,
    status: status?.status || voiceStatus.status,
    recognitionModel: normalizeVoiceRecognitionModel(
      status?.recognitionModel
        || (voiceProcess ? runningVoiceRecognitionModel : selectedVoiceRecognitionModel)
    ),
    language: status?.language ? normalizeVoiceLanguage(status.language) : currentVoiceLanguage,
    grammarSize: status?.grammarSize ?? currentVoiceGrammar.length,
    songTitle: status?.songTitle ?? currentVoiceGrammarSongTitle,
    modelStatus: status?.modelStatus || status?.reason || voiceStatus.modelStatus,
    type: "status"
  };
  sendVoiceMessage(voiceStatus);
  return voiceStatus;
}

function buildVoiceStartingStatus(model, workerPath) {
  const isSenseVoice = model === "sensevoice";
  const message = isSenseVoice ? "SenseVoice 模型加载中..." : "Vosk 启动中...";

  return {
    ok: true,
    status: "starting",
    stage: "starting",
    starting: true,
    available: true,
    running: false,
    mode: "offline",
    reason: message,
    modelStatus: message,
    recognitionModel: model,
    language: isSenseVoice ? "zh" : currentVoiceLanguage,
    grammarSize: currentVoiceGrammar.length,
    songTitle: currentVoiceGrammarSongTitle,
    workerPath,
    inputMode: currentVoiceInputMode,
    inputDeviceIndex: currentVoiceInputDeviceIndex,
    inputDeviceName: currentVoiceInputDeviceName
  };
}

function startVoskVoiceWorker(workerPath, projectRoot) {
  if (!fs.existsSync(workerPath)) {
    return {
      ok: false,
      message: "未找到离线语音识别 worker"
    };
  }

  const pythonPath = getPythonExecutable("vosk");
  const workerArgs = [
    workerPath,
    projectRoot,
    String(currentVoiceBlockSize),
    currentVoiceLanguage
  ];
  if (currentVoiceInputDeviceIndex !== null) {
    workerArgs.push(String(currentVoiceInputDeviceIndex));
  }

  return {
    ok: true,
    pythonPath,
    process: spawn(
      pythonPath,
      workerArgs,
      {
        cwd: projectRoot,
        stdio: ["pipe", "pipe", "pipe"]
      }
    )
  };
}

function startSenseVoiceWorker(workerPath, projectRoot) {
  if (!fs.existsSync(workerPath)) {
    return {
      ok: false,
      message: "未找到 SenseVoice worker"
    };
  }

  const pythonPath = getPythonExecutable("sensevoice");
  if (!pythonPath) {
    return {
      ok: false,
      message: "SenseVoice 启动失败，请确认已安装 .venv-sensevoice 依赖并下载模型；可切回 Vosk 快速模式",
      modelStatus: "SenseVoice 启动失败，请确认已安装依赖并下载模型"
    };
  }

  const modelDir = getSenseVoiceModelDir();
  if (!fs.existsSync(modelDir)) {
    return {
      ok: false,
      message: "未找到 SenseVoice 模型目录，请确认 models/SenseVoiceSmall 已准备完成",
      modelStatus: "未找到 SenseVoice 模型目录"
    };
  }

  const workerArgs = [
    workerPath,
    projectRoot,
    String(currentVoiceBlockSize),
    currentVoiceLanguage
  ];
  if (currentVoiceInputDeviceIndex !== null) {
    workerArgs.push(String(currentVoiceInputDeviceIndex));
  }

  return {
    ok: true,
    pythonPath,
    process: spawn(
      pythonPath,
      workerArgs,
      {
        cwd: projectRoot,
        stdio: ["pipe", "pipe", "pipe"]
      }
    )
  };
}

function stopVoiceProcess() {
  if (voiceProcess) {
    voiceStopRequested = true;
    voiceProcess.kill();
    voiceProcess = null;
  }
}

function normalizeVoiceGrammar(grammar) {
  const normalized = Array.isArray(grammar)
    ? grammar
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    : [];
  const uniqueGrammar = Array.from(new Set(normalized)).slice(0, 800);
  if (!uniqueGrammar.includes("[unk]")) {
    uniqueGrammar.push("[unk]");
  }
  return uniqueGrammar;
}

function normalizeVoiceBlockSize(blockSize) {
  const number = Number(blockSize);
  if ([1600, 2000, 4000].includes(number)) return number;
  return 2000;
}

function normalizeVoiceLanguage(language) {
  return language === "en" ? "en" : "zh";
}

function normalizeVoiceInputMode(mode) {
  return mode === "mixer" ? "mixer" : "computer";
}

function normalizeVoiceInputDeviceIndex(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

function normalizeVoiceInputDeviceName(name, inputMode = "computer") {
  const trimmedName = String(name || "").trim();
  if (trimmedName) return trimmedName;
  return inputMode === "mixer" ? "调音台输入设备" : "电脑默认输入设备";
}

function getImageExtensionFromMime(mimeType) {
  const mimeMap = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "image/svg+xml": ".svg"
  };
  return mimeMap[mimeType] || "";
}

function sanitizeFileName(fileName, fallbackExtension = ".png") {
  const parsed = path.parse(String(fileName || ""));
  const safeBaseName = (parsed.name || "image")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "image";
  const safeExtension = (parsed.ext || fallbackExtension || ".png")
    .replace(/[^.\w-]+/g, "")
    .toLowerCase() || ".png";
  return `${safeBaseName}${safeExtension.startsWith(".") ? safeExtension : `.${safeExtension}`}`;
}

function parseDataUrlImage(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) {
    throw new Error("无效的图片 Data URL");
  }

  const [, mimeType, base64Data] = match;
  return {
    mimeType,
    buffer: Buffer.from(base64Data, "base64")
  };
}

function parseDataUrlAudio(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(audio\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) {
    throw new Error("无效的音频 Data URL");
  }

  const [, mimeType, base64Data] = match;
  return {
    mimeType,
    buffer: Buffer.from(base64Data, "base64")
  };
}

function getAudioExtensionFromMime(mimeType) {
  const normalizedMimeType = String(mimeType || "").toLowerCase();
  if (normalizedMimeType === "audio/mpeg" || normalizedMimeType === "audio/mp3") return ".mp3";
  if (normalizedMimeType === "audio/wav" || normalizedMimeType === "audio/x-wav" || normalizedMimeType === "audio/wave") return ".wav";
  if (normalizedMimeType === "audio/mp4" || normalizedMimeType === "audio/x-m4a") return ".m4a";
  if (normalizedMimeType === "audio/aac") return ".aac";
  if (normalizedMimeType === "audio/ogg") return ".ogg";
  if (normalizedMimeType === "audio/flac" || normalizedMimeType === "audio/x-flac") return ".flac";
  return "";
}

function getAudioOnlyFfmpegPath() {
  const target = process.platform === "darwin" && process.arch === "arm64"
    ? ["darwin-arm64", "ffmpeg"]
    : process.platform === "win32" && process.arch === "x64"
      ? ["win32-x64", "ffmpeg.exe"]
      : null;
  if (!target) {
    throw new Error(`当前平台不支持离线音频转换：${process.platform}-${process.arch}`);
  }
  return app.isPackaged
    ? path.join(process.resourcesPath, "ffmpeg", ...target)
    : path.join(getDevRoot(), "resources", "ffmpeg", ...target);
}

function registerImageIpc() {
  ipcMain.handle("image:save-to-backgrounds", async (_event, payload = {}) => {
    try {
      const { dataUrl, fileName, category } = payload;
      if (!dataUrl || !fileName) {
        return {
          ok: false,
          message: "缺少图片数据或文件名"
        };
      }

      const { mimeType, buffer } = parseDataUrlImage(dataUrl);
      const backgroundsDirResult = ensureBackgroundsDir();
      if (!backgroundsDirResult.ok) {
        return {
          ok: false,
          message: backgroundsDirResult.message
        };
      }

      const safeCategory = String(category || "image")
        .replace(/[^\w-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase();
      const extensionFromMime = getImageExtensionFromMime(mimeType);
      const safeOriginalName = sanitizeFileName(fileName, extensionFromMime || ".png");
      const generatedFileName = `${Date.now()}${safeCategory ? `-${safeCategory}` : ""}-${safeOriginalName}`;
      const filePath = path.join(getBackgroundsDir(), generatedFileName);

      await fs.promises.writeFile(filePath, buffer);

      return {
        ok: true,
        filePath,
        fileUrl: buildProjectAssetUrl({ assetPath: filePath }),
        nativeFileUrl: pathToFileURL(filePath).href,
        fileName: generatedFileName
      };
    } catch (error) {
      return {
        ok: false,
        message: `保存图片失败：${error.message}`
      };
    }
  });
}

function registerMusicIpc() {
  ipcMain.handle("inspect-music-file", async (_event, payload = {}) => {
    const filePath = String(payload?.filePath || "").trim();
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, code: "FILE_NOT_FOUND", message: "音乐文件不存在" };
    }

    const extension = path.extname(filePath).toLowerCase();
    if (!getSupportedMusicExtension(filePath)) {
      return { ok: false, code: "UNSUPPORTED_FORMAT", message: MUSIC_FORMAT_SUPPORT_MESSAGE };
    }

    try {
      const stats = await fs.promises.stat(filePath);
      if (!stats.isFile()) {
        return { ok: false, code: "READ_FAILED", message: "音乐文件读取失败" };
      }
      await fs.promises.access(filePath, fs.constants.R_OK);
      return { ok: true, filePath };
    } catch (error) {
      const permissionDenied = error?.code === "EACCES" || error?.code === "EPERM";
      return {
        ok: false,
        code: permissionDenied ? "PERMISSION_DENIED" : "READ_FAILED",
        message: permissionDenied ? "无权限读取音乐文件" : `音乐文件读取失败：${error.message}`
      };
    }
  });

  ipcMain.handle("import-music-file", async (_event, payload = {}) => {
    let managedTargetPath = "";
    try {
      const sourcePath = typeof payload === "string" ? payload : payload?.sourcePath;
      const fileName =
        typeof payload === "string"
          ? path.basename(payload)
          : String(payload?.fileName || path.basename(sourcePath || "") || "").trim();
      const musicDirResult = ensureMusicDir();
      if (!musicDirResult.ok) {
        return {
          ok: false,
          message: musicDirResult.message
        };
      }
      const { originalDir, cacheDir } = ensureMusicStorageDirs(getMusicDir());

      if (sourcePath) {
        if (!fs.existsSync(sourcePath)) {
          return {
            ok: false,
            message: "源音频文件不存在"
          };
        }

        const sourceStat = await fs.promises.stat(sourcePath);
        const sourceExtension = getSupportedMusicExtension(sourcePath);
        if (!sourceExtension) {
          return {
            ok: false,
            message: MUSIC_FORMAT_SUPPORT_MESSAGE
          };
        }

        const safeOriginalName = sanitizeFileName(path.basename(sourcePath), sourceExtension || ".mp3");
        const targetFileName = `${Date.now()}-music-${safeOriginalName}`;
        const targetPath = path.join(originalDir, targetFileName);
        managedTargetPath = targetPath;
        await fs.promises.copyFile(sourcePath, targetPath);

        const conversion = sourceExtension === ".mp3"
          ? { playbackPath: targetPath, contentHash: "", cacheReused: true, conversionStatus: "ready" }
          : await convertToMp3Cache({
              originalPath: targetPath,
              cacheDir,
              ffmpegPath: getAudioOnlyFfmpegPath()
            });

        return {
          ok: true,
          id: `music-${randomUUID()}`,
          fileName: fileName || path.basename(sourcePath),
          filePath: conversion.playbackPath,
          originalPath: path.resolve(sourcePath),
          managedOriginalPath: targetPath,
          originalExtension: sourceExtension,
          playbackPath: conversion.playbackPath,
          contentHash: conversion.contentHash,
          cacheReused: conversion.cacheReused,
          conversionStatus: conversion.conversionStatus,
          fileSize: sourceStat.size,
          modifiedAt: sourceStat.mtimeMs,
          addedAt: Date.now(),
          fileUrl: buildProjectAssetUrl({ assetPath: conversion.playbackPath }),
          nativeFileUrl: pathToFileURL(conversion.playbackPath).href
        };
      }

      if (!payload?.dataUrl || !fileName) {
        return {
          ok: false,
          message: "缺少音频文件内容"
        };
      }

      const { mimeType, buffer } = parseDataUrlAudio(payload.dataUrl);
      const extensionFromMime = getAudioExtensionFromMime(mimeType);
      const fileExtension = path.extname(fileName).toLowerCase() || extensionFromMime;

      if (!getSupportedMusicExtension(fileName)) {
        return {
          ok: false,
          message: MUSIC_FORMAT_SUPPORT_MESSAGE
        };
      }

      const safeOriginalName = sanitizeFileName(fileName, fileExtension || ".mp3");
      const targetFileName = `${Date.now()}-music-${safeOriginalName}`;
      const targetPath = path.join(originalDir, targetFileName);
      managedTargetPath = targetPath;
      await fs.promises.writeFile(targetPath, buffer);

      const conversion = fileExtension === ".mp3"
        ? { playbackPath: targetPath, contentHash: "", cacheReused: true, conversionStatus: "ready" }
        : await convertToMp3Cache({
            originalPath: targetPath,
            cacheDir,
            ffmpegPath: getAudioOnlyFfmpegPath()
          });

      return {
        ok: true,
        id: `music-${randomUUID()}`,
        fileName,
        filePath: conversion.playbackPath,
        originalPath: "",
        managedOriginalPath: targetPath,
        originalExtension: fileExtension,
        playbackPath: conversion.playbackPath,
        contentHash: conversion.contentHash,
        cacheReused: conversion.cacheReused,
        conversionStatus: conversion.conversionStatus,
        fileSize: Number(payload?.fileSize) || buffer.length,
        modifiedAt: Number(payload?.modifiedAt) || 0,
        addedAt: Date.now(),
        fileUrl: buildProjectAssetUrl({ assetPath: conversion.playbackPath }),
        nativeFileUrl: pathToFileURL(conversion.playbackPath).href
      };
    } catch (error) {
      if (managedTargetPath) {
        await fs.promises.rm(managedTargetPath, { force: true }).catch(() => {});
      }
      return {
        ok: false,
        message: `导入音乐失败：${error.message}`
      };
    }
  });

  ipcMain.handle("delete-music-files", async (_event, payload = {}) => {
    try {
      const result = await deleteManagedMusicFiles({
        musicDir: getMusicDir(),
        originalPath: payload?.managedOriginalPath,
        playbackPath: payload?.playbackPath,
        retainedPlaybackPaths: payload?.retainedPlaybackPaths
      });
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, message: `删除音乐文件失败：${error.message}` };
    }
  });
}

function sendVoiceGrammarToWorker() {
  if (!voiceProcess || !voiceProcess.stdin || voiceProcess.stdin.destroyed) {
    return { ok: false, message: "语音识别未启动，词库将在启动后应用" };
  }

  try {
    voiceProcess.stdin.write(JSON.stringify({
      type: "updateGrammar",
      language: currentVoiceLanguage,
      grammar: currentVoiceGrammar,
      songTitle: currentVoiceGrammarSongTitle
    }) + "\n");
    return {
      ok: true,
      message: runningVoiceRecognitionModel === "sensevoice"
        ? "已发送当前歌曲上下文"
        : "已发送当前歌曲限定词库"
    };
  } catch (error) {
    return { ok: false, message: `发送语音词库失败：${error.message}` };
  }
}

function listVoiceInputDevices() {
  return new Promise((resolve) => {
    const workerPath = getVoiceWorkerPath("vosk");
    if (!fs.existsSync(workerPath)) {
      resolve({
        ok: false,
        message: "未找到离线语音识别 worker",
        devices: []
      });
      return;
    }

    const pythonPath = getPythonExecutable("vosk");
    execFile(
      pythonPath,
      [workerPath, "--list-devices"],
      { cwd: getVoiceProjectRoot() },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            ok: false,
            message: stderr?.trim() || error.message || "读取音频输入设备失败",
            devices: []
          });
          return;
        }

        const lines = String(stdout || "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        const lastLine = lines[lines.length - 1];
        if (!lastLine) {
          resolve({
            ok: false,
            message: stderr?.trim() || "未收到音频输入设备列表",
            devices: []
          });
          return;
        }

        try {
          const parsed = JSON.parse(lastLine);
          resolve({
            ok: parsed.ok !== false,
            message: parsed.message || "",
            devices: Array.isArray(parsed.devices) ? parsed.devices : [],
            defaultInputDeviceIndex: normalizeVoiceInputDeviceIndex(parsed.defaultInputDeviceIndex)
          });
        } catch (parseError) {
          resolve({
            ok: false,
            message: `解析音频输入设备列表失败：${parseError.message}`,
            devices: []
          });
        }
      }
    );
  });
}

function registerVoiceIpc() {
  ipcMain.handle("voice:get-status", async () => voiceStatus);

  ipcMain.handle("voice:list-input-devices", async () => listVoiceInputDevices());

  ipcMain.handle("voice:update-grammar", async (_event, payload = {}) => {
    selectedVoiceRecognitionModel = normalizeVoiceRecognitionModel(
      payload.voiceRecognitionModel || selectedVoiceRecognitionModel
    );
    currentVoiceGrammar = normalizeVoiceGrammar(payload.grammar);
    currentVoiceGrammarSongTitle = String(payload.songTitle || "").trim();
    currentVoiceLanguage = normalizeVoiceLanguage(payload.language);

    const sendResult = sendVoiceGrammarToWorker();
    return {
      ok: sendResult.ok || !voiceProcess,
      workerRunning: Boolean(voiceProcess),
      grammarSize: currentVoiceGrammar.length,
      songTitle: currentVoiceGrammarSongTitle,
      language: currentVoiceLanguage,
      recognitionModel: voiceProcess ? runningVoiceRecognitionModel : selectedVoiceRecognitionModel,
      message: sendResult.message
    };
  });

  ipcMain.handle("voice:start", async (_event, options = {}) => {
    selectedVoiceRecognitionModel = normalizeVoiceRecognitionModel(
      options.voiceRecognitionModel || selectedVoiceRecognitionModel
    );
    currentVoiceBlockSize = normalizeVoiceBlockSize(options.blockSize || currentVoiceBlockSize);
    currentVoiceLanguage = selectedVoiceRecognitionModel === "sensevoice"
      ? "zh"
      : normalizeVoiceLanguage(options.language || currentVoiceLanguage);
    currentVoiceInputMode = normalizeVoiceInputMode(options.inputMode);
    currentVoiceInputDeviceIndex = currentVoiceInputMode === "mixer"
      ? normalizeVoiceInputDeviceIndex(options.inputDeviceIndex)
      : null;
    currentVoiceInputDeviceName = normalizeVoiceInputDeviceName(
      options.inputDeviceName,
      currentVoiceInputMode
    );
    const workerPath = getVoiceWorkerPath(selectedVoiceRecognitionModel);
    const projectRoot = getVoiceProjectRoot();

    if (voiceProcess) {
      sendVoiceGrammarToWorker();
      return updateVoiceStatus({
        running: voiceStatus.running,
        available: voiceStatus.available,
        mode: voiceStatus.mode,
        reason: voiceStatus.reason,
        modelPath: voiceStatus.modelPath,
        workerPath: voiceStatus.workerPath || workerPath,
        recognitionModel: runningVoiceRecognitionModel,
        inputMode: voiceStatus.inputMode || currentVoiceInputMode,
        inputDeviceIndex: voiceStatus.inputDeviceIndex ?? currentVoiceInputDeviceIndex,
        inputDeviceName: voiceStatus.inputDeviceName || currentVoiceInputDeviceName
      });
    }

    if (currentVoiceInputMode === "mixer" && currentVoiceInputDeviceIndex === null) {
      return updateVoiceStatus({
        available: false,
        running: false,
        mode: "offline",
        reason: "请选择调音台输入设备后再启动识别",
        modelStatus: "请选择调音台输入设备后再启动识别",
        recognitionModel: selectedVoiceRecognitionModel,
        inputMode: currentVoiceInputMode,
        inputDeviceIndex: currentVoiceInputDeviceIndex,
        inputDeviceName: currentVoiceInputDeviceName,
        workerPath
      });
    }

    if (!fs.existsSync(workerPath)) {
      return updateVoiceStatus({
        available: false,
        running: false,
        starting: false,
        stage: "error",
        status: "error",
        mode: "offline",
        reason: "未找到离线语音识别 worker",
        recognitionModel: selectedVoiceRecognitionModel,
        workerPath,
        inputMode: currentVoiceInputMode,
        inputDeviceIndex: currentVoiceInputDeviceIndex,
        inputDeviceName: currentVoiceInputDeviceName
      });
    }

    let stdoutBuffer = "";
    let stderrBuffer = "";
    let voiceStartTotalTimerActive = false;
    let voiceStartTotalTimerEnded = false;
    voiceStopRequested = false;
    runningVoiceRecognitionModel = selectedVoiceRecognitionModel;

    console.log("[voice] current model:", selectedVoiceRecognitionModel);
    console.log("[voice] worker path:", workerPath);
    console.time("[voice] start total");
    voiceStartTotalTimerActive = true;

    try {
      console.time("[voice] spawn worker");
      const startResult = selectedVoiceRecognitionModel === "sensevoice"
        ? startSenseVoiceWorker(workerPath, projectRoot)
        : startVoskVoiceWorker(workerPath, projectRoot);
      console.timeEnd("[voice] spawn worker");

      if (!startResult.ok) {
        if (voiceStartTotalTimerActive && !voiceStartTotalTimerEnded) {
          console.timeEnd("[voice] start total");
          voiceStartTotalTimerEnded = true;
        }
        return updateVoiceStatus({
          available: false,
          running: false,
          starting: false,
          stage: "error",
          status: "error",
          mode: "offline",
          reason: startResult.message,
          modelStatus: startResult.modelStatus || startResult.message,
          recognitionModel: selectedVoiceRecognitionModel,
          workerPath,
          inputMode: currentVoiceInputMode,
          inputDeviceIndex: currentVoiceInputDeviceIndex,
          inputDeviceName: currentVoiceInputDeviceName
        });
      }

      console.log("[voice] python path:", startResult.pythonPath);
      voiceProcess = startResult.process;
    } catch (error) {
      console.timeEnd("[voice] spawn worker");
      voiceProcess = null;
      if (voiceStartTotalTimerActive && !voiceStartTotalTimerEnded) {
        console.timeEnd("[voice] start total");
        voiceStartTotalTimerEnded = true;
      }
      return updateVoiceStatus({
        available: false,
        running: false,
        starting: false,
        stage: "error",
        status: "error",
        mode: "offline",
        reason: `启动离线语音识别失败：${error.message}`,
        recognitionModel: selectedVoiceRecognitionModel,
        workerPath,
        inputMode: currentVoiceInputMode,
        inputDeviceIndex: currentVoiceInputDeviceIndex,
        inputDeviceName: currentVoiceInputDeviceName
      });
    }

    updateVoiceStatus(buildVoiceStartingStatus(selectedVoiceRecognitionModel, workerPath));

    voiceProcess.stdout.setEncoding("utf8");
    voiceProcess.stdout.on("data", (chunk) => {
      stdoutBuffer += chunk;
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || "";

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        try {
          const data = JSON.parse(trimmedLine);
          if (data.type === "status") {
            if ((data.stage === "ready" || data.running === true) && !voiceStartTotalTimerEnded) {
              console.timeEnd("[voice] start total");
              voiceStartTotalTimerEnded = true;
            }
            updateVoiceStatus(data);
          } else {
            sendVoiceMessage(data);
          }
        } catch {
          console.log("[voice][stdout]", trimmedLine);
        }
      }
    });

    voiceProcess.stderr.setEncoding("utf8");
    voiceProcess.stderr.on("data", (chunk) => {
      stderrBuffer += chunk;
    });

    sendVoiceGrammarToWorker();

    voiceProcess.on("error", (error) => {
      voiceProcess = null;
      if (voiceStartTotalTimerActive && !voiceStartTotalTimerEnded) {
        console.timeEnd("[voice] start total");
        voiceStartTotalTimerEnded = true;
      }
      updateVoiceStatus({
        available: false,
        running: false,
        starting: false,
        stage: "error",
        status: "error",
        mode: "offline",
        reason: `离线语音识别进程错误：${error.message}`,
        recognitionModel: runningVoiceRecognitionModel,
        workerPath
      });
    });

    voiceProcess.on("exit", () => {
      voiceProcess = null;
      if (voiceStartTotalTimerActive && !voiceStartTotalTimerEnded) {
        console.timeEnd("[voice] start total");
        voiceStartTotalTimerEnded = true;
      }
      if (voiceStopRequested) {
        voiceStopRequested = false;
        updateVoiceStatus({
          available: true,
          running: false,
          starting: false,
          stage: "stopped",
          status: "stopped",
          mode: "offline",
          reason: "语音识别已停止",
          recognitionModel: selectedVoiceRecognitionModel,
          inputMode: currentVoiceInputMode,
          inputDeviceIndex: currentVoiceInputDeviceIndex,
          inputDeviceName: currentVoiceInputDeviceName
        });
        return;
      }

      if (voiceStatus.running || voiceStatus.starting) {
        updateVoiceStatus({
          available: false,
          running: false,
          starting: false,
          stage: "error",
          status: "error",
          mode: "offline",
          reason: stderrBuffer.trim() || "离线语音识别进程已退出",
          recognitionModel: runningVoiceRecognitionModel,
          workerPath,
          inputMode: currentVoiceInputMode,
          inputDeviceIndex: currentVoiceInputDeviceIndex,
          inputDeviceName: currentVoiceInputDeviceName
        });
      }
    });

    return voiceStatus;
  });

  ipcMain.handle("voice:stop", async () => {
    stopVoiceProcess();
    return updateVoiceStatus({
      available: true,
      running: false,
      starting: false,
      stage: "stopped",
      status: "stopped",
      mode: "offline",
      reason: "语音识别已停止",
      recognitionModel: selectedVoiceRecognitionModel,
      inputMode: currentVoiceInputMode,
      inputDeviceIndex: currentVoiceInputDeviceIndex,
      inputDeviceName: currentVoiceInputDeviceName
    });
  });
}

function registerExternalSongsIpc() {
  ipcMain.handle("externalSongs:extractJiyanDb", async () => {
    const databaseResult = ensureJiyanDbReady();
    if (!databaseResult.ok) {
      return {
        ok: false,
        message: databaseResult.message
      };
    }

    return {
      ok: true,
      dbPath: databaseResult.dbPath,
      message: databaseResult.source === "bundled"
        ? "已初始化内置诗歌数据库，可以检查结构"
        : "诗歌数据库已就绪，可以检查结构"
    };
  });

  ipcMain.handle("externalSongs:inspectJiyanDb", async () => {
    const databaseResult = ensureJiyanDbReady();
    if (!databaseResult.ok) {
      return {
        ok: false,
        message: databaseResult.message
      };
    }
    const dbPath = databaseResult.dbPath;

    const pythonCode = `
import base64
import json
import sqlite3
import sys

db_path = sys.argv[1]

def quote_identifier(name):
    return '"' + str(name).replace('"', '""') + '"'

def normalize_value(value):
    if isinstance(value, bytes):
        return {"type": "bytes", "base64": base64.b64encode(value[:120]).decode("ascii"), "length": len(value)}
    if isinstance(value, str):
        return value[:300]
    return value

try:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    tables = [
        row["name"]
        for row in cursor.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]

    result = {"ok": True, "dbPath": db_path, "tables": []}
    for table_name in tables:
        quoted_name = quote_identifier(table_name)
        columns = [
            {
                "cid": row[0],
                "name": row[1],
                "type": row[2],
                "notnull": bool(row[3]),
                "defaultValue": row[4],
                "pk": bool(row[5])
            }
            for row in cursor.execute(f"PRAGMA table_info({quoted_name})")
        ]
        sample_rows = []
        for row in cursor.execute(f"SELECT * FROM {quoted_name} LIMIT 3"):
            sample_rows.append({key: normalize_value(row[key]) for key in row.keys()})

        result["tables"].append({
            "name": table_name,
            "columns": columns,
            "sampleRows": sample_rows
        })

    conn.close()
    print(json.dumps(result, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({"ok": False, "message": str(exc)}, ensure_ascii=False))
    sys.exit(1)
`;

    return new Promise((resolve) => {
      execFile("python3", ["-c", pythonCode, dbPath], { maxBuffer: 1024 * 1024 * 4 }, (error, stdout, stderr) => {
        const output = stdout.trim();
        if (!output) {
          resolve({
            ok: false,
            message: stderr.trim() || error?.message || "检查数据库结构失败"
          });
          return;
        }

        try {
          const result = JSON.parse(output);
          resolve(result);
        } catch (parseError) {
          resolve({
            ok: false,
            message: `解析 Python 输出失败：${parseError.message}`
          });
        }
      });
    });
  });

  ipcMain.handle("externalSongs:searchJiyanSongs", async (_event, payload = {}) => {
    const databaseResult = ensureJiyanDbReady();
    const keyword = String(payload.keyword || "").trim();

    if (!databaseResult.ok) {
      return {
        ok: false,
        message: databaseResult.message,
        songs: []
      };
    }
    const dbPath = databaseResult.dbPath;

    if (!keyword) {
      return {
        ok: false,
        message: "请输入关键词",
        songs: []
      };
    }

    const pythonCode = `
import json
import sqlite3
import sys

db_path = sys.argv[1]
keyword = sys.argv[2].strip()
keyword_lower = keyword.lower()

def split_lyrics(content):
    return [line.strip() for line in (content or "").splitlines() if line.strip()]

try:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    like_keyword = "%" + keyword + "%"
    lower_like_keyword = "%" + keyword_lower + "%"
    rows = cursor.execute(
        """
        SELECT
          si.id AS externalId,
          si.name AS title,
          COALESCE(ai.name, '') AS author,
          COALESCE(sc.content, '') AS content
        FROM song_info si
        LEFT JOIN song_content sc ON si.id = sc.songId
        LEFT JOIN song_author_info ai ON si.authorId = ai.id
        WHERE si.name LIKE ?
           OR sc.content LIKE ?
           OR ai.name LIKE ?
           OR lower(si.name) LIKE ?
           OR lower(sc.content) LIKE ?
           OR lower(ai.name) LIKE ?
        ORDER BY si.id
        LIMIT 50
        """,
        (like_keyword, like_keyword, like_keyword, lower_like_keyword, lower_like_keyword, lower_like_keyword)
    ).fetchall()

    songs = []
    for row in rows:
        lyrics = split_lyrics(row["content"])
        matched_line = ""
        for line in lyrics:
            if keyword_lower in line.lower():
                matched_line = line
                break
        if not matched_line and lyrics:
            matched_line = lyrics[0] if keyword_lower in str(row["title"] or "").lower() else ""

        author = row["author"] or ""
        songs.append({
            "externalId": row["externalId"],
            "title": row["title"] or "",
            "tag": author or "诗歌库",
            "author": author,
            "duration": "",
            "lyrics": lyrics,
            "matchedLine": matched_line,
            "source": "jiyan"
        })

    conn.close()
    print(json.dumps({"ok": True, "songs": songs}, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({"ok": False, "message": str(exc), "songs": []}, ensure_ascii=False))
    sys.exit(1)
`;

    return new Promise((resolve) => {
      execFile("python3", ["-c", pythonCode, dbPath, keyword], { maxBuffer: 1024 * 1024 * 4 }, (error, stdout, stderr) => {
        const output = stdout.trim();
        if (!output) {
          resolve({
            ok: false,
            message: stderr.trim() || error?.message || "搜索诗歌库失败",
            songs: []
          });
          return;
        }

        try {
          resolve(JSON.parse(output));
        } catch (parseError) {
          resolve({
            ok: false,
            message: `解析搜索结果失败：${parseError.message}`,
            songs: []
          });
        }
      });
    });
  });
}

function loadAppWindow(win, query = {}) {
  if (!app.isPackaged) {
    const queryString = query.screen ? `?screen=${query.screen}` : "";
    return win.loadURL(`http://localhost:5173${queryString}`);
  }

  const indexPath = path.join(app.getAppPath(), "dist", "index.html");
  return win.loadFile(indexPath, { query });
}

function resolvePreloadPath() {
  const preloadPath = path.join(__dirname, "preload.cjs");
  if (fs.existsSync(preloadPath)) {
    return preloadPath;
  }

  console.warn("[startup] preload 文件不可用，继续在无 preload 模式下启动", {
    preloadPath
  });
  return null;
}

function createWindowWebPreferences(overrides = {}) {
  const preloadPath = resolvePreloadPath();
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    ...overrides,
    ...(preloadPath ? { preload: preloadPath } : {})
  };
}

function buildContentSecurityPolicy(isPackaged = app.isPackaged) {
  const scriptSources = isPackaged
    ? ["'self'"]
    : [
        "'self'",
        "http://localhost:5173",
        "'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='"
      ];
  const connectSources = isPackaged
    ? ["'self'", "project-asset:"]
    : ["'self'", "http://localhost:5173", "ws://localhost:5173", "project-asset:"];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: file: project-asset:",
    "media-src 'self' data: blob: file: project-asset:",
    `connect-src ${connectSources.join(" ")}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'"
  ].join("; ");
}

function installContentSecurityPolicy() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...(details.responseHeaders || {}) };
    responseHeaders["Content-Security-Policy"] = [buildContentSecurityPolicy()];
    callback({ responseHeaders });
  });
}

function registerWindowLoadDiagnostics(win, windowName) {
  win.webContents.on("did-finish-load", () => {
    console.log(`[window:${windowName}] 页面加载完成`, {
      url: win.webContents.getURL()
    });
  });

  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    console.error(`[window:${windowName}] 页面加载失败`, {
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame
    });
  });

  win.webContents.on("render-process-gone", (_event, details) => {
    console.error(`[window:${windowName}] 渲染进程退出`, details);
  });

  win.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    console.log(`[window:${windowName}] console`, {
      level,
      message,
      line,
      sourceId
    });
  });
}

function createMainWindow() {
  mainWindowCloseConfirmed = false;
  mainWindowClosePending = false;
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1200,
    minHeight: 780,
    title: "歌词投影控制台",
    backgroundColor: "#020617",
    webPreferences: createWindowWebPreferences()
  });
  mainWindowControlInputBridge?.dispose();
  mainWindowControlInputBridge = createMainWindowControlInputBridge({
    webContents: mainWindow.webContents,
    isTyping: () => mainRendererControlInputTyping,
    sendControlInput: (payload) => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
      mainWindow.webContents.send("control:input", payload);
    }
  });

  registerWindowLoadDiagnostics(mainWindow, "main");
  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow.webContents.setZoomFactor(1);
    refreshProjectionDisplayStatus();
  });
  mainWindow.on("blur", () => {
    setImmediate(() => restoreMainFocusIfProjectorFocused({
      getFocusedWindow: () => BrowserWindow.getFocusedWindow(),
      mainWindow,
      projectorWindow
    }));
  });
  loadAppWindow(mainWindow);

  mainWindow.on("close", (event) => {
    if (mainWindowCloseConfirmed || !mainWindow || mainWindow.isDestroyed()) return;
    event.preventDefault();
    if (mainWindowClosePending) return;
    mainWindowClosePending = true;
    mainWindow.webContents.send("app:request-close");
  });

  mainWindow.on("closed", () => {
    stopVoiceProcess();
    mainWindowControlInputBridge?.dispose();
    mainWindowControlInputBridge = null;
    mainRendererControlInputTyping = false;
    mainWindow = null;
    mainWindowCloseConfirmed = false;
    mainWindowClosePending = false;
    closeProjectorWindow();
  });
}

function handleProjectorRuntimeFailure(code, reason, windowRef = projectorWindow) {
  resetProjectionOutputState(reason);
  projectorWindowReady = false;
  if (windowRef && !windowRef.isDestroyed()) {
    if (!windowRef.webContents.isDestroyed()) {
      windowRef.webContents.setAudioMuted(true);
    }
    windowRef.hide();
  }
  setProjectionRuntimeState(code, reason);
  notifyProjectorWindowState();
}

function registerAppLifecycleIpc() {
  ipcMain.on("control:set-input-context", (event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    mainRendererControlInputTyping = Boolean(payload.isTyping);
  });

  ipcMain.handle("app:confirm-close", async (event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      return { ok: false, message: "主窗口不可用" };
    }

    if (payload.ok === true) {
      mainWindowCloseConfirmed = true;
      mainWindowClosePending = false;
      app.quit();
      return { ok: true };
    }

    mainWindowClosePending = false;
    const result = await dialog.showMessageBox(mainWindow, {
      type: "error",
      title: "项目保存失败",
      message: "仍有项目修改未能保存。",
      detail: payload.message || "请取消退出并检查磁盘状态，或确认放弃未保存修改。",
      buttons: ["取消退出", "放弃修改并退出"],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (result.response === 1) {
      mainWindowCloseConfirmed = true;
      app.quit();
      return { ok: true, forced: true };
    }
    return { ok: false, canceled: true };
  });
}

function createProjectorWindow(targetDisplay) {
  if (projectorWindow && !projectorWindow.isDestroyed()) {
    return projectorWindow;
  }

  if (!targetDisplay?.bounds) {
    return null;
  }

  try {
    projectorWindow = new BrowserWindow({
      x: targetDisplay.bounds.x,
      y: targetDisplay.bounds.y,
      width: targetDisplay.bounds.width,
      height: targetDisplay.bounds.height,
      title: "投影窗口",
      backgroundColor: "#020617",
      frame: false,
      fullscreen: process.platform !== "darwin",
      alwaysOnTop: process.platform === "darwin",
      enableLargerThanScreen: process.platform === "darwin",
      hasShadow: false,
      roundedCorners: false,
      skipTaskbar: true,
      focusable: DEFAULT_PROJECTOR_CONTROL_POLICY.focusable,
      show: false,
      webPreferences: createWindowWebPreferences({
        backgroundThrottling: false,
        paintWhenInitiallyHidden: true
      })
    });
    if (process.platform === "darwin") {
      projectorWindow.setAlwaysOnTop(true, "screen-saver");
      projectorWindow.setBounds(targetDisplay.bounds, false);
    }
    projectorWindow.setIgnoreMouseEvents(DEFAULT_PROJECTOR_CONTROL_POLICY.ignoreMouseEvents);
  } catch (error) {
    console.error("Electron BrowserWindow 创建失败", error);
    projectorWindow = null;
    setProjectionRuntimeState("WINDOW_CREATE_FAILED", "投影窗口创建失败，请重新启动软件");
    return null;
  }
  const windowRef = projectorWindow;
  projectionRuntimeState = { code: "WINDOW_NOT_READY", reason: "投影窗口正在创建，请稍候" };
  notifyProjectionDisplayStatus();

  registerWindowLoadDiagnostics(windowRef, "projector");
  windowRef.webContents.setAudioMuted(true);
  windowRef.webContents.on("did-finish-load", () => {
    projectorWindowReady = true;
    setProjectionRuntimeState(null);
  });
  windowRef.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
    handleProjectorRuntimeFailure(
      "RENDER_FAILED",
      `投影窗口渲染异常（${errorCode}）：${errorDescription || "页面加载失败"}`,
      windowRef
    );
  });
  windowRef.webContents.on("render-process-gone", (_event, details = {}) => {
    handleProjectorRuntimeFailure(
      "RENDER_FAILED",
      `投影窗口渲染异常：${details.reason || "渲染进程退出"}`,
      windowRef
    );
  });
  windowRef.on("unresponsive", () => {
    handleProjectorRuntimeFailure("COMMUNICATION_FAILED", "控制台与投影窗口连接异常", windowRef);
  });
  windowRef.on("close", (event) => {
    if (isAppQuitting) return;
    event.preventDefault();
    closeProjectorWindow();
  });
  windowRef.on("focus", () => {
    setImmediate(() => restoreMainFocusIfProjectorFocused({
      getFocusedWindow: () => BrowserWindow.getFocusedWindow(),
      mainWindow,
      projectorWindow
    }));
  });
  notifyProjectorWindowState();

  windowRef.on("show", () => {
    projectorWindow?.webContents?.setAudioMuted(false);
    notifyProjectorWindowState();
  });

  windowRef.on("hide", () => {
    projectorWindow?.webContents?.setAudioMuted(true);
    notifyProjectorWindowState();
  });

  windowRef.on("closed", () => {
    if (projectorWindow !== windowRef) return;
    projectorWindow = null;
    projectorWindowReady = false;
    preparedProjectionDisplayId = null;
    resetProjectionOutputState("projector window closed unexpectedly");
    projectionRuntimeState = isAppQuitting
      ? null
      : { code: "RENDER_FAILED", reason: "投影窗口已意外关闭，请重新打开投影" };
    notifyProjectionDisplayStatus();
    notifyProjectorWindowState();
  });

  loadAppWindow(windowRef, { screen: "projector" });

  return windowRef;
}

function getExternalProjectionDisplay() {
  return selectSecondDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay());
}

function updateHiddenProjectorBounds(targetDisplay) {
  if (
    !targetDisplay?.bounds
    || !projectorWindow
    || projectorWindow.isDestroyed()
    || projectorWindow.isVisible()
  ) {
    return;
  }

  try {
    projectorWindow.setBounds(targetDisplay.bounds, false);
    preparedProjectionDisplayId = targetDisplay.id;
  } catch (error) {
    console.warn("[projector] 隐藏窗口尺寸更新失败", error);
  }
}

async function prepareProjectorWindow(targetDisplay = getExternalProjectionDisplay()) {
  if (isAppQuitting || !targetDisplay) return null;
  if (
    projectorWindowReady
    && projectorWindow
    && !projectorWindow.isDestroyed()
    && !projectorWindow.webContents.isDestroyed()
  ) {
    updateHiddenProjectorBounds(targetDisplay);
    return projectorWindow;
  }
  if (projectorPreparationPromise) return projectorPreparationPromise;

  projectorPreparationPromise = (async () => {
    const windowRef = createProjectorWindow(targetDisplay);
    if (!windowRef || windowRef.isDestroyed()) {
      throw new Error("projector window creation failed");
    }
    await waitForProjectorWindowReady(windowRef);
    projectorWindowReady = true;
    preparedProjectionDisplayId = targetDisplay.id;
    windowRef.webContents.setAudioMuted(true);
    if (windowRef.isVisible()) windowRef.hide();
    return windowRef;
  })().finally(() => {
    projectorPreparationPromise = null;
  });

  return projectorPreparationPromise;
}

function waitForProjectorWindowReady(windowRef) {
  if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isDestroyed()) {
    return Promise.reject(new Error("projector window unavailable"));
  }
  if (!windowRef.webContents.isLoading()) return Promise.resolve(windowRef);

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error("projector window load timeout")), 10000);
    const finish = (error = null) => {
      clearTimeout(timeout);
      windowRef.webContents.removeListener("did-finish-load", handleReady);
      windowRef.webContents.removeListener("did-fail-load", handleFailure);
      if (error) reject(error);
      else resolve(windowRef);
    };
    const handleReady = () => finish();
    const handleFailure = (_event, code, description) => finish(new Error(`${code}: ${description}`));
    windowRef.webContents.once("did-finish-load", handleReady);
    windowRef.webContents.once("did-fail-load", handleFailure);
  });
}

async function ensureProjectorWindow(targetDisplay, { show = true } = {}) {
  const windowRef = createProjectorWindow(targetDisplay);
  if (!windowRef || windowRef.isDestroyed()) {
    throw new Error("projector window creation failed");
  }

  await waitForProjectorWindowReady(windowRef);

  if (windowRef.isMinimized()) {
    windowRef.restore();
  }

  if (show && !windowRef.isVisible()) {
    windowRef.showInactive();
  }

  notifyProjectorWindowState();
  if (
    windowRef.isDestroyed()
    || windowRef.webContents.isDestroyed()
    || (show && !windowRef.isVisible())
  ) {
    throw new Error("projector window not visible");
  }
  return windowRef;
}

function closeProjectorWindow() {
  resetProjectionOutputState("projection closed by operator");

  if (projectorWindow && !projectorWindow.isDestroyed()) {
    projectorWindow.webContents?.setAudioMuted(true);
    projectorWindow.hide();
  }

  notifyProjectorWindowState();
  notifyProjectionDisplayStatus();
}

function destroyProjectorWindowForShutdown() {
  if (!isAppQuitting || !projectorWindow || projectorWindow.isDestroyed()) return;
  projectorWindow.webContents?.setAudioMuted(true);
  projectorWindow.destroy();
}

function getLatestProjectionPayload() {
  return latestProgramProjectionPayload || standbyProjectorStatePayload || {};
}

function forwardLatestProgramStateToWarmProjector() {
  if (
    !latestProgramProjectionPayload
    || !projectorWindowReady
    || !projectorWindow
    || projectorWindow.isDestroyed()
    || projectorWindow.webContents.isDestroyed()
  ) {
    return;
  }

  projectorWindow.webContents.send("projector:update", latestProgramProjectionPayload);
}

async function sendProjectorPayload(windowRef, payload) {
  if (windowRef.isDestroyed() || windowRef.webContents.isDestroyed()) {
    throw new Error("projector window unavailable");
  }
  const submissionId = `projection-${Date.now()}-${projectionSubmissionSequence += 1}`;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingProjectionAcks.delete(submissionId);
      reject(new Error("projector content acknowledgement timeout"));
    }, 5000);
    pendingProjectionAcks.set(submissionId, {
      resolve: () => {
        clearTimeout(timeout);
        pendingProjectionAcks.delete(submissionId);
        resolve();
      },
      reject: (error) => {
        clearTimeout(timeout);
        pendingProjectionAcks.delete(submissionId);
        reject(error);
      }
    });
    windowRef.webContents.send("projector:update", {
      ...payload,
      __projectionSubmissionId: submissionId
    });
  });
  latestProjectorStatePayload = payload;
  projectionRuntimeState = null;
  notifyProjectionDisplayStatus();
}

async function openProjectorWindowWithStandby(standbyPayload) {
  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();
  const targetDisplay = selectSecondDisplay(displays, primaryDisplay);
  if (!targetDisplay) {
    projectionEnabled = false;
    projectionContentActive = false;
    return {
      ...getProjectorWindowState(),
      success: false,
      code: "NO_SECOND_DISPLAY",
      message: "未检测到外接投影屏幕，请连接第二屏幕后重新打开投影。"
    };
  }

  standbyProjectorStatePayload = standbyPayload || standbyProjectorStatePayload || {};
  projectionControlGeneration += 1;
  const openingGeneration = projectionControlGeneration;
  projectionEnabled = true;
  projectionContentActive = false;
  notifyProjectorWindowState();

  try {
    const windowRef = await prepareProjectorWindow(targetDisplay);
    if (!windowRef) throw new Error("projector window unavailable");
    if (!projectionEnabled || projectionControlGeneration !== openingGeneration) {
      return { ...getProjectorWindowState(), success: false, code: "PROJECTION_DISABLED" };
    }
    const latestPayload = getLatestProjectionPayload();
    windowRef.webContents.send("projector:update", latestPayload);
    latestProjectorStatePayload = latestPayload;
    if (!projectionEnabled || projectionControlGeneration !== openingGeneration) {
      return { ...getProjectorWindowState(), success: false, code: "PROJECTION_DISABLED" };
    }
    windowRef.showInactive();
    windowRef.webContents.setAudioMuted(false);
    notifyProjectorWindowState();
    return { ...getProjectorWindowState(), success: true };
  } catch (error) {
    if (projectionControlGeneration === openingGeneration) {
      projectionEnabled = false;
      projectionContentActive = false;
      latestProjectorStatePayload = null;
      projectorWindow?.hide?.();
      notifyProjectorWindowState();
    }
    return {
      ...getProjectorWindowState(),
      success: false,
      code: "PROJECTOR_WINDOW_FAILED",
      message: "投影窗口创建失败，请重试。"
    };
  }
}

async function showProjectionStandby(standbyPayload) {
  if (!projectionEnabled || !projectorWindow || projectorWindow.isDestroyed()) {
    return { ...getProjectorWindowState(), success: false, code: "PROJECTION_DISABLED" };
  }
  const standbyGeneration = projectionControlGeneration;
  try {
    await sendProjectorPayload(projectorWindow, standbyPayload || {});
    if (!projectionEnabled || projectionControlGeneration !== standbyGeneration) {
      return { ...getProjectorWindowState(), success: false, code: "PROJECTION_DISABLED" };
    }
    projectionContentActive = false;
    notifyProjectorWindowState();
    return { ...getProjectorWindowState(), success: true };
  } catch (error) {
    return { ...getProjectorWindowState(), success: false, code: "PROJECTOR_WINDOW_FAILED" };
  }
}

const submitProjection = createProjectionSubmitter({
  getAllDisplays: () => screen.getAllDisplays(),
  getPrimaryDisplay: () => screen.getPrimaryDisplay(),
  ensureProjectorWindow,
  sendPayload: sendProjectorPayload,
  getProjectionControlState: () => ({
    projectionEnabled,
    projectionContentActive,
    generation: projectionControlGeneration
  }),
  markProjectionContentActive: () => {
    projectionContentActive = true;
    notifyProjectorWindowState();
  }
});

function registerProjectorWindowIpc() {
  ipcMain.handle("projection:get-display-status", () => getProjectionDisplayStatus());
  ipcMain.handle("projection:show-unavailable-dialog", () => dialog.showMessageBox(mainWindow || undefined, {
    type: "warning",
    title: "未检测到投影屏幕",
    message: "未检测到外接投影屏幕，请连接第二屏幕后重新打开投影。",
    buttons: ["知道了"],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }));
  ipcMain.handle("projection:confirm-close", () => dialog.showMessageBox(mainWindow || undefined, {
    type: "warning",
    title: "⚠ 关闭投影",
    message: "当前正在向第二屏输出内容。",
    detail: "关闭后第二屏将恢复电脑桌面。",
    buttons: ["取消", "关闭投影"],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }).then((result) => ({ confirmed: result.response === 1 })));
  ipcMain.handle("projection:show-status-dialog", () => {
    const status = getProjectionDisplayStatus();
    return dialog.showMessageBox(mainWindow || undefined, {
      type: status.status === "error" ? "error" : "warning",
      title: status.label,
      message: status.label,
      detail: status.reason,
      buttons: ["知道了"],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
  });
  ipcMain.handle("projector:open", (_event, { standbyPayload } = {}) => (
    openProjectorWindowWithStandby(standbyPayload)
  ));

  ipcMain.handle("projector:close", () => {
    closeProjectorWindow();
    return getProjectorWindowState();
  });

  ipcMain.handle("projector:get-state", () => getProjectorWindowState());
  ipcMain.on("projector:sync-state", (event, payload = null) => {
    if (
      !mainWindow
      || mainWindow.isDestroyed()
      || event.sender !== mainWindow.webContents
      || !payload
      || typeof payload !== "object"
    ) {
      return;
    }
    latestProgramProjectionPayload = payload;
    try {
      forwardLatestProgramStateToWarmProjector();
    } catch (error) {
      console.error("[projector] 隐藏窗口状态同步失败", error);
      handleProjectorRuntimeFailure("COMMUNICATION_FAILED", "控制台与投影窗口连接异常");
    }
  });
  ipcMain.on("projector:ready", (event) => {
    if (
      !projectorWindow
      || projectorWindow.isDestroyed()
      || event.sender !== projectorWindow.webContents
    ) {
      return;
    }
    projectorWindowReady = true;
    try {
      forwardLatestProgramStateToWarmProjector();
    } catch (error) {
      console.error("[projector] 初始状态同步失败", error);
    }
  });
  ipcMain.handle("projection:show-standby", (_event, payload = null) => showProjectionStandby(payload));
  ipcMain.handle("projection:submit", async (_event, payload = null) => {
    if (payload && typeof payload === "object") {
      latestProgramProjectionPayload = payload;
    }
    const result = await submitProjection(payload);
    if (result?.code === "PROJECTOR_WINDOW_FAILED") {
      setProjectionRuntimeState("COMMUNICATION_FAILED", result.message);
    }
    return result;
  });
  ipcMain.handle("projection:update-rhythm", (_event, rhythmSettings = {}) => {
    if (
      !projectionEnabled
      || !projectionContentActive
      || !projectorWindow
      || projectorWindow.isDestroyed()
      || projectorWindow.webContents.isDestroyed()
    ) {
      return { success: false, code: "PROJECTION_DISABLED" };
    }

    try {
      projectorWindow.webContents.send("projector:rhythm-update", rhythmSettings || {});
      return { success: true };
    } catch (error) {
      console.error("投影背景律动通信失败", error);
      setProjectionRuntimeState("COMMUNICATION_FAILED", "投影背景律动更新失败");
      return { success: false, code: "PROJECTOR_WINDOW_FAILED" };
    }
  });
  ipcMain.on("projector:applied", (event, submissionId) => {
    if (
      !projectorWindow
      || projectorWindow.isDestroyed()
      || event.sender !== projectorWindow.webContents
    ) {
      return;
    }
    pendingProjectionAcks.get(String(submissionId || ""))?.resolve();
  });
  ipcMain.on("projector:update", (_event, payload = null) => {
    if (!projectionEnabled || !projectionContentActive) return;
    const displayStatus = getProjectionDisplayStatus();
    if (!displayStatus.connected || displayStatus.detectError) return;
    latestProjectorStatePayload = payload;
    console.log("[projector latency main forward]", Date.now(), payload?.mode);
    forwardProjectorStateToWindow();
  });
  ipcMain.on("projector-music-ended", (_event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    mainWindow.webContents.send("projector-music-ended", payload);
  });
  ipcMain.on("projector-music-status", (_event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    mainWindow.webContents.send("projector-music-status", payload);
  });
  ipcMain.on("projector-music-seek", (_event, payload = {}) => {
    if (!projectorWindow || projectorWindow.isDestroyed()) {
      return;
    }

    projectorWindow.webContents.send("projector-music-seek", payload);
  });
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

app.whenReady().then(() => {
  console.log("isPackaged", app.isPackaged);
  console.log("cwd", process.cwd());
  console.log("appPath", app.getAppPath());
  console.log("resourcesPath", process.resourcesPath);
  console.log("userData", app.getPath("userData"));

  try {
    initializeWritableUserDataDirs();
  } catch (error) {
    console.error("[startup] 初始化用户数据目录失败:", error);
  }

  try {
    registerProjectAssetProtocol();
  } catch (error) {
    console.error("[startup] 注册项目资源协议失败:", error);
  }

  installContentSecurityPolicy();

  try {
    ensureBundledModelsInstalled();
  } catch (error) {
    console.error("安装内置 Vosk 模型失败", error);
  }

  try {
    const databaseResult = ensureJiyanDbReady();
    if (!databaseResult.ok) {
      console.warn("[songs] 内置诗歌数据库未就绪", databaseResult.message);
    }
  } catch (error) {
    console.error("[songs] 初始化内置诗歌数据库失败", error);
  }

  registerExternalSongsIpc();
  registerAppLifecycleIpc();
  registerProjectIpc();
  registerVoiceIpc();
  registerImageIpc();
  registerMusicIpc();
  registerProjectorWindowIpc();
  registerProjectionDisplayEvents();

  try {
    createMainWindow();
  } catch (error) {
    console.error("[startup] 创建窗口失败:", error);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      try {
        createMainWindow();
      } catch (error) {
        console.error("[startup] 激活时创建窗口失败:", error);
      }
    }
  });
}).catch((error) => {
  console.error("[startup] app.whenReady 失败:", error);
});
}

app.on("window-all-closed", () => {
  stopVoiceProcess();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  isAppQuitting = true;
  stopVoiceProcess();
  resetProjectionOutputState("application quitting");
  destroyProjectorWindowForShutdown();
});
