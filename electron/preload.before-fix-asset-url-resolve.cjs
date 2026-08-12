const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  extractJiyanDb: () => ipcRenderer.invoke("externalSongs:extractJiyanDb"),
  inspectJiyanDb: () => ipcRenderer.invoke("externalSongs:inspectJiyanDb"),
  searchJiyanSongs: (keyword) => ipcRenderer.invoke("externalSongs:searchJiyanSongs", { keyword }),
  listProjects: () => ipcRenderer.invoke("list-projects"),
  createProject: (payload) => ipcRenderer.invoke("create-project", payload || {}),
  readProject: (projectId) => ipcRenderer.invoke("read-project", { projectId }),
  saveProject: (payload) => ipcRenderer.invoke("save-project", payload || {}),
  updateProjectMeta: (payload) => ipcRenderer.invoke("update-project-meta", payload || {}),
  hasProjectUndo: (projectId) => ipcRenderer.invoke("has-project-undo", { projectId }),
  undoProject: (projectId) => ipcRenderer.invoke("undo-project", { projectId }),
  deleteProject: (projectId) => ipcRenderer.invoke("delete-project", { projectId }),
  selectProjectBackgroundImage: (projectId) => ipcRenderer.invoke("select-project-background-image", { projectId }),
  selectSlideImage: (projectId) => ipcRenderer.invoke("select-slide-image", { projectId }),
  removeProjectBackgroundImage: (projectId) => ipcRenderer.invoke("remove-project-background-image", { projectId }),
  exportProject: (projectId) => ipcRenderer.invoke("export-project", { projectId }),
  importProject: () => ipcRenderer.invoke("import-project"),
  copyProjectAsset: (payload) => ipcRenderer.invoke("copy-project-asset", payload || {}),
  saveImageToBackgrounds: (payload) => ipcRenderer.invoke("image:save-to-backgrounds", payload),
  importMusicFile: (payload) => ipcRenderer.invoke("import-music-file", payload),
  openProjectorWindow: () => ipcRenderer.invoke("projector:open"),
  closeProjectorWindow: () => ipcRenderer.invoke("projector:close"),
  getProjectorWindowState: () => ipcRenderer.invoke("projector:get-state"),
  toggleProjectorWindow: () => ipcRenderer.invoke("projection:toggle-window"),
  sendProjectorState: (payload) => ipcRenderer.send("projector:update", payload),
  sendProjectorMusicEnded: (payload) => ipcRenderer.send("projector-music-ended", payload),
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
  onProjectorState: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector:update", listener);
    return () => ipcRenderer.removeListener("projector:update", listener);
  },
  onProjectorMusicEnded: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("projector-music-ended", listener);
    return () => ipcRenderer.removeListener("projector-music-ended", listener);
  },
  onVoiceMessage: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("voice:message", listener);
    return () => ipcRenderer.removeListener("voice:message", listener);
  }
});
