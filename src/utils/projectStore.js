export function createEmptyProjectData() {
  return {
    songs: [],
    slides: [],
    settings: {},
    voiceSettings: {},
    musicSettings: {},
    backgroundSettings: {}
  };
}

export function normalizeProjectDocument(project = {}) {
  const now = new Date().toISOString();
  const sourceData = project.data && typeof project.data === "object" ? project.data : {};
  return {
    id: String(project.id || "").trim(),
    name: String(project.name || "未命名项目").trim() || "未命名项目",
    cover: typeof project.cover === "string" ? project.cover : "",
    thumbnailImage: typeof project.thumbnailImage === "string" ? project.thumbnailImage : "",
    backgroundImage: typeof project.backgroundImage === "string" ? project.backgroundImage : "",
    createdAt: project.createdAt || now,
    updatedAt: project.updatedAt || project.createdAt || now,
    data: {
      ...sourceData,
      songs: Array.isArray(sourceData.songs) ? sourceData.songs : [],
      slides: Array.isArray(sourceData.slides) ? sourceData.slides : [],
      settings: sourceData.settings || (sourceData.displayStyle ? { displayStyle: sourceData.displayStyle } : {}),
      voiceSettings: sourceData.voiceSettings || (sourceData.voiceRecognitionModel ? { voiceRecognitionModel: sourceData.voiceRecognitionModel } : {}),
      musicSettings: sourceData.musicSettings || (sourceData.music ? { music: sourceData.music } : {}),
      backgroundSettings: sourceData.backgroundSettings || (sourceData.countdownSettings ? { countdownSettings: sourceData.countdownSettings } : {})
    }
  };
}

export function toProjectSummary(project = {}) {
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

export function createProjectDataFromWorkspace(workspaceState = {}) {
  return {
    schemaVersion: 1,
    workspaceState
  };
}

export function getWorkspaceStateFromProjectData(projectData = {}) {
  if (projectData?.workspaceState) {
    return {
      ...createEmptyProjectData(),
      ...projectData.workspaceState
    };
  }

  return {
    ...createEmptyProjectData(),
    ...(projectData || {})
  };
}
