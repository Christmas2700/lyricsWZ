const { contextBridge, ipcRenderer, webUtils } = require("electron");
let buildProjectAssetUrl = ({ assetPath = "" } = {}) => String(assetPath || "").trim();

try {
  ({ buildProjectAssetUrl } = require("./projectAssets.cjs"));
} catch (error) {
  console.error("[preload] projectAssets.cjs 加载失败", {
    preloadDir: __dirname,
    helperPath: require.resolve?.paths?.("./projectAssets.cjs") || [],
    message: error?.message || String(error)
  });
}

contextBridge.exposeInMainWorld("electronAPI", {
  extractJiyanDb: () => ipcRenderer.invoke("externalSongs:extractJiyanDb"),
  inspectJiyanDb: () => ipcRenderer.invoke("externalSongs:inspectJiyanDb"),
  searchJiyanSongs: (keyword) => ipcRenderer.invoke("externalSongs:searchJiyanSongs", { keyword }),
  listProjects: () => ipcRenderer.invoke("list-projects"),
  createProject: (payload) => ipcRenderer.invoke("create-project", payload || {}),
  readProject: (projectId) => ipcRenderer.invoke("read-project", { projectId }),
  saveProject: (payload) => ipcRenderer.invoke("save-project", payload || {}),
  confirmAppClose: (payload) => ipcRenderer.invoke("app:confirm-close", payload || {}),
  updateProjectMeta: (payload) => ipcRenderer.invoke("update-project-meta", payload || {}),
  hasProjectUndo: (projectId) => ipcRenderer.invoke("has-project-undo", { projectId }),
  undoProject: (projectId) => ipcRenderer.invoke("undo-project", { projectId }),
  deleteProject: (projectId) => ipcRenderer.invoke("delete-project", { projectId }),
  selectProjectBackgroundImage: (projectId) => ipcRenderer.invoke("select-project-background-image", { projectId }),
  selectProjectionImages: (projectId) => ipcRenderer.invoke("select-projection-images", { projectId }),
  selectSlideImage: (projectId) => ipcRenderer.invoke("select-slide-image", { projectId }),
  removeProjectBackgroundImage: (projectId) => ipcRenderer.invoke("remove-project-background-image", { projectId }),
  exportProject: (projectId) => ipcRenderer.invoke("export-project", { projectId }),
  importProject: () => ipcRenderer.invoke("import-project"),
  copyProjectAsset: (payload) => ipcRenderer.invoke("copy-project-asset", payload || {}),
  resolveProjectAssetUrl: (projectIdOrPayload, assetPath) => {
    if (projectIdOrPayload && typeof projectIdOrPayload === "object") {
      return buildProjectAssetUrl(projectIdOrPayload);
    }
    return buildProjectAssetUrl({
      projectId: projectIdOrPayload,
      assetPath
    });
  },
  saveImageToBackgrounds: (payload) => ipcRenderer.invoke("image:save-to-backgrounds", payload),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  importMusicFile: (payload) => ipcRenderer.invoke("import-music-file", payload),
  deleteMusicFiles: (payload) => ipcRenderer.invoke("delete-music-files", payload),
  inspectMusicFile: (payload) => ipcRenderer.invoke("inspect-music-file", payload),
  setControlInputTyping: (isTyping) => ipcRenderer.send("control:set-input-context", {
    isTyping: Boolean(isTyping)
  }),
  openProjectorWindow: (standbyPayload) => ipcRenderer.invoke("projector:open", { standbyPayload }),
  closeProjectorWindow: () => ipcRenderer.invoke("projector:close"),
  confirmCloseProjection: () => ipcRenderer.invoke("projection:confirm-close"),
  showProjectionStandby: (payload) => ipcRenderer.invoke("projection:show-standby", payload),
  getProjectorWindowState: () => ipcRenderer.invoke("projector:get-state"),
  getProjectionDisplayStatus: () => ipcRenderer.invoke("projection:get-display-status"),
  showProjectionUnavailableDialog: () => ipcRenderer.invoke("projection:show-unavailable-dialog"),
  showProjectionStatusDialog: () => ipcRenderer.invoke("projection:show-status-dialog"),
  syncProjectorState: (payload) => ipcRenderer.send("projector:sync-state", payload),
  notifyProjectorReady: () => ipcRenderer.send("projector:ready"),
  sendProjectorState: (payload) => ipcRenderer.send("projector:update", payload),
  submitProjection: (payload) => ipcRenderer.invoke("projection:submit", payload),
  updateProjectorRhythm: (rhythmSettings) => ipcRenderer.invoke("projection:update-rhythm", rhythmSettings || {}),
  acknowledgeProjectionApplied: (submissionId) => ipcRenderer.send("projector:applied", submissionId),
  sendProjectorMusicEnded: (payload) => ipcRenderer.send("projector-music-ended", payload),
  sendProjectorMusicStatus: (payload) => ipcRenderer.send("projector-music-status", payload),
  seekProjectorMusic: (payload) => ipcRenderer.send("projector-music-seek", payload),
  startVoiceRecognition: (options) => ipcRenderer.invoke("voice:start", options || {}),
  stopVoiceRecognition: () => ipcRenderer.invoke("voice:stop"),
  getVoiceStatus: () => ipcRenderer.invoke("voice:get-status"),
  getVoiceInputDevices: () => ipcRenderer.invoke("voice:list-input-devices"),
  updateVoiceGrammar: (payload) => ipcRenderer.invoke("voice:update-grammar", payload),
  onProjectorWindowStateChange: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector:window-state", listener);
    return () => ipcRenderer.removeListener("projector:window-state", listener);
  },
  onControlInput: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("control:input", listener);
    return () => ipcRenderer.removeListener("control:input", listener);
  },
  onAppCloseRequested: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("app:request-close", listener);
    return () => ipcRenderer.removeListener("app:request-close", listener);
  },
  onProjectionDisplayStatusChange: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projection:display-status-changed", listener);
    return () => ipcRenderer.removeListener("projection:display-status-changed", listener);
  },
  onProjectorState: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector:update", listener);
    return () => ipcRenderer.removeListener("projector:update", listener);
  },
  onProjectorRhythmUpdate: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector:rhythm-update", listener);
    return () => ipcRenderer.removeListener("projector:rhythm-update", listener);
  },
  onProjectorMusicEnded: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector-music-ended", listener);
    return () => ipcRenderer.removeListener("projector-music-ended", listener);
  },
  onProjectorMusicStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector-music-status", listener);
    return () => ipcRenderer.removeListener("projector-music-status", listener);
  },
  onProjectorMusicSeek: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector-music-seek", listener);
    return () => ipcRenderer.removeListener("projector-music-seek", listener);
  },
  onVoiceMessage: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("voice:message", listener);
    return () => ipcRenderer.removeListener("voice:message", listener);
  }
});
