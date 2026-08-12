import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import "../../App.css";
import { useStableViewport } from "../../layout/useStableViewport.js";
import {
  CONSOLE_STAGE_OUTER_PADDING_PX,
  CONSOLE_STAGE_OVERLAY_GAP_PX
} from "../../layout/consoleStageLayout.js";
import {
  createEmptyProjectData,
  createProjectDataFromWorkspace,
  getWorkspaceStateFromProjectData
} from "../../utils/projectStore.js";
import {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  createDirtySaveCoordinator
} from "../../utils/dirtySaveCoordinator.js";
import { runProjectManagerTransition } from "../../utils/projectManagerTransition.js";
import {
  createPersistableWorkspaceState,
  createProjectContentSignature
} from "../../utils/projectPersistence.js";
import {
  APP_ROUTES,
  createRuntimeProjectMeta,
  getProjectGateRoute,
  getProjectFallbackMessage,
  getProjectViewMode,
  isProjectGateRoute,
  resolveStartupProjectStrategy
} from "../../utils/appStartup.js";
import { resolveLyricPageNavigationTarget } from "../../utils/lyricPageNavigation.js";
import { getChinesePhoneticSimilarity } from "../../utils/voicePhoneticMatch.js";
import {
  buildBlankProgramState,
  buildCountdownProgramState,
  buildLyricProgramState,
  buildSlideProgramState,
  buildSongTitleProgramState,
  cloneProjectionData,
  hydrateProgramSnapshotFromSavedState
} from "../../utils/projectionSnapshot.js";
import {
  createProjectorPayload,
  submitProjectorProgramState
} from "../../utils/projectorSync.js";
import { normalizeRhythmSettings } from "../rhythm/rhythmSettings.js";
import {
  VOICE_FOLLOW_DECISIONS,
  evaluateVoiceFollowDecision
} from "../voice/voiceFollowDecision.js";
import {
  VOICE_FOLLOW_EVENTS,
  createVoiceFollowMachine,
  transitionVoiceFollowMachine
} from "../voice/voiceFollowMachine.js";
import {
  WORSHIP_FLOW_EVENTS,
  createWorshipFlowState,
  transitionWorshipFlowState
} from "../voice/worshipFlowState.js";
import {
  DEFAULT_VOICE_HIGHLIGHT_TIMEOUT,
  createVoiceHighlightController
} from "../voice/voiceHighlight.js";
import { executeVoiceProjection } from "../voice/voiceProjectionController.js";
import {
  appendImportedTracks,
  deriveCurrentTrackFields,
  getPlaybackEndDecision,
  getMusicFileValidationError,
  markMusicSourceMissing,
  migrateLegacyMusicTracks,
  moveTrackByOffset,
  removeTrackById,
  reorderTracksById,
  selectTrackById
} from "../music/musicPlaylist.js";
import { OUTPUT_RESOLUTION_PRESETS, normalizeOutputSettings } from "../outputs/outputSettings.js";
import {
  getKeyboardNavigationAction,
  isArrowNavigationKey,
  isTypingTarget
} from "../../utils/keyboardNavigation.js";
import {
  buildSlideDraft,
  getPreviewSlideSource,
  saveSlideDraftToList
} from "../../utils/slideEditorState.js";
import {
  buildSlideTextStyles,
  normalizeSlideTextStyle
} from "../../utils/slideTextStyle.js";
import {
  getSlideTextElementById,
  normalizeSlideTextElements,
  parseSlideTextAdapterKey,
  replaceSlideTextElement
} from "../../utils/slideTextElements.js";
import {
  appendImageElements,
  composeLyricProjectionElements,
  getPrimaryLyricTextElement,
  getProjectionElementById,
  normalizeLyricPageElements,
  normalizeProjectionBackgroundLayerIndex,
  normalizeSongGlobalElements,
  normalizeSlideProjectionElements,
  promotePageImageToSongGlobal,
  removeProjectionElement,
  replaceProjectionElement,
  synchronizePrimaryLyricTextElementLayout,
  synchronizeLyricPageTextElement
} from "../../utils/projectionElements.js";
import {
  createPreviewPositionLegacyState,
  createPositionHistory,
  createPositionSaveScheduler
} from "./previewPositionEditor.js";
import {
  maskDeferredTextInWorkspace,
  replaceLyricPageText
} from "./previewTextContent.js";
import { SongLibraryDock } from "./components/SongLibraryDock.jsx";
import { LyricsControlDock } from "./components/LyricsControlDock.jsx";
import { OutputWorkspace } from "./components/OutputWorkspace.jsx";
import StatusIndicator from "./components/StatusIndicator.jsx";
import FloatingWindow from "./components/FloatingWindow.jsx";
import CreateProjectDialog from "./components/CreateProjectDialog.jsx";
import Toast from "./components/Toast.jsx";
import {
  CONSOLE_DOCK_LAYOUT_LIMITS,
  clampConsoleDockWidths,
  resizeConsoleDockWidths
} from "./dockLayout.js";
import { useV5LegacyProjectionRender } from "./hooks/useV5LegacyProjectionRender.js";
import {
  PROJECTION_DEFAULT,
  buildProjectionCenteredBlockStyle,
  buildProjectionSideBlockStyle,
  buildProjectionStackStyle,
  resolveProjectionFontSize,
  resolveProjectionGap
} from "../../utils/projectionTextLayout.js";
import {
  DEFAULT_LEGACY_SLIDE_GROUP_TITLE,
  createBlankSlidePage,
  duplicateSlidePage,
  flattenSlideGroups,
  getFlatSlideIndexFromGroupPage,
  getGroupPageForFlatSlideIndex,
  getSafeSlideGroupIndex,
  getSafeSlidePageIndex,
  getSlideGroupIndexById,
  getSlideGroupPageIndicator,
  insertSlidePage,
  moveSlideGroup,
  moveSlidePage,
  normalizeSlidePagePreviewState,
  normalizeSlideProjectionMode,
  normalizeSlideGroupsData,
  removeSlidePage,
  replaceSlideAtFlatIndex
} from "../../utils/slideGroups.js";

function ProjectionCanvas({
  className,
  stageFillTarget = "unknown",
  isBlank,
  background,
  showCountdownBadge,
  estimatedRemainingTime,
  children
}) {
  return (
    <div
      className={[className, "projection-stage", isBlank ? "is-blank" : ""].filter(Boolean).join(" ")}
      data-stage-fill-target={stageFillTarget}
    >
      {background}
      {showCountdownBadge && (
        <div className="projector-only-countdown">
          倒计时 {estimatedRemainingTime}
        </div>
      )}
      {children}
    </div>
  );
}

const CONSOLE_LEFT_SIDEBAR_WIDTH_PX = 300;
const CONSOLE_LEFT_SIDEBAR_SLIDES_WIDTH_PX = 420;
const CONSOLE_CENTER_CONTROL_WIDTH_PX = 440;
const CONSOLE_HEADER_HEIGHT_PX = 64;
const PROJECTOR_MUSIC_PROGRESS_THROTTLE_MS = 500;
const PREVIEW_TEXT_DIRTY_KEY = "preview-text";

function resolveConsoleLeftSidebarWidth(activeResource) {
  return activeResource === "slides"
    ? CONSOLE_LEFT_SIDEBAR_SLIDES_WIDTH_PX
    : CONSOLE_LEFT_SIDEBAR_WIDTH_PX;
}

function buildConsoleOverlayStyle({ leftSidebarWidth, centerControlWidth }) {
  return {
    "--console-left-sidebar-width": `${leftSidebarWidth}px`,
    "--console-center-control-width": `${centerControlWidth}px`,
    "--console-left-dock-min-width": `${CONSOLE_DOCK_LAYOUT_LIMITS.minLeftWidth}px`,
    "--console-center-dock-min-width": `${CONSOLE_DOCK_LAYOUT_LIMITS.minCenterWidth}px`,
    "--console-output-dock-min-width": `${CONSOLE_DOCK_LAYOUT_LIMITS.minOutputWidth}px`,
    "--console-dock-divider-width": `${CONSOLE_DOCK_LAYOUT_LIMITS.dividerWidth}px`,
    "--console-shell-padding": `${CONSOLE_STAGE_OUTER_PADDING_PX}px`,
    "--console-overlay-gap": `${CONSOLE_STAGE_OVERLAY_GAP_PX}px`
  };
}

function resolveFixedOutputWorkspaceViewport({
  viewportWidth = 0,
  viewportHeight = 0,
  leftSidebarWidth = 0,
  centerControlWidth = CONSOLE_CENTER_CONTROL_WIDTH_PX,
  dividerWidth = CONSOLE_DOCK_LAYOUT_LIMITS.dividerWidth
} = {}) {
  const safeViewportWidth = Math.max(0, Number(viewportWidth) || 0);
  const safeViewportHeight = Math.max(0, Number(viewportHeight) || 0);
  const safeLeftSidebarWidth = Math.max(0, Number(leftSidebarWidth) || 0);
  const safeCenterControlWidth = Math.max(0, Number(centerControlWidth) || 0);
  const safeDividerWidth = Math.max(0, Number(dividerWidth) || 0);
  const horizontalChrome =
    (CONSOLE_STAGE_OUTER_PADDING_PX * 2)
    + safeLeftSidebarWidth
    + safeCenterControlWidth
    + (safeDividerWidth * 2);
  const verticalChrome =
    (CONSOLE_STAGE_OUTER_PADDING_PX * 2)
    + CONSOLE_HEADER_HEIGHT_PX
    + CONSOLE_STAGE_OVERLAY_GAP_PX;

  return {
    width: Math.max(0, safeViewportWidth - horizontalChrome),
    height: Math.max(0, safeViewportHeight - verticalChrome)
  };
}

function formatProjectUpdatedAt(value) {
  if (!value) return "暂无修改记录";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "暂无修改记录";
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getProjectInitial(name) {
  const trimmedName = String(name || "项").trim();
  return trimmedName.slice(0, 1).toUpperCase();
}

function getProjectThumbnailImage(project) {
  return String(project?.thumbnailImage || project?.backgroundImage || "").trim();
}

function clampProjectContextMenuPosition(x, y, hasBackgroundImage) {
  const menuWidth = 188;
  const menuHeight = hasBackgroundImage ? 236 : 204;
  const viewportWidth = window.innerWidth || 1280;
  const viewportHeight = window.innerHeight || 720;

  return {
    x: Math.max(12, Math.min(x, viewportWidth - menuWidth - 12)),
    y: Math.max(12, Math.min(y, viewportHeight - menuHeight - 12))
  };
}

function createProjectCardBackgroundStyle(backgroundImage) {
  if (!backgroundImage) return undefined;
  const safeUrl = String(backgroundImage).replace(/"/g, "%22");
  return {
    backgroundImage: `url("${safeUrl}")`
  };
}

function ProjectHomePanel({
  route,
  currentProjectId,
  onCreateProject,
  onOpenProject,
  onRenameProject,
  onImportProject,
  onExportProject,
  onDeleteProject,
  onSelectProjectBackgroundImage,
  onRemoveProjectBackgroundImage
}) {
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [exportingProjectId, setExportingProjectId] = useState("");
  const [deletingProjectId, setDeletingProjectId] = useState("");
  const [backgroundUpdatingProjectId, setBackgroundUpdatingProjectId] = useState("");
  const [projectName, setProjectName] = useState("");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isPageMenuOpen, setIsPageMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [projectContextMenu, setProjectContextMenu] = useState(null);
  const hasLoadedProjectsRef = useRef(false);
  const toastIdRef = useRef(0);
  const isProjectSelectorRoute = route === APP_ROUTES.PROJECT_SELECTOR;
  const pageTitle = isProjectSelectorRoute ? "选择项目" : "项目管理";
  const pageSubtitle = isProjectSelectorRoute
    ? "请选择一个项目进入主控制台，或新建/导入项目"
    : "管理、创建、导入或打开项目";

  function closeProjectContextMenu() {
    setProjectContextMenu(null);
  }

  function showToast(message, type = "success") {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message, type });
  }

  function openCreateProjectDialog() {
    setProjectName("");
    setIsPageMenuOpen(false);
    setIsCreateDialogOpen(true);
  }

  function closeCreateProjectDialog() {
    if (isCreating) return;
    setIsCreateDialogOpen(false);
    setProjectName("");
  }

  function updateProjectInList(updatedProject) {
    if (!updatedProject?.id) return;
    setProjects((oldProjects) =>
      oldProjects
        .map((candidate) =>
          candidate.id === updatedProject.id ? { ...candidate, ...updatedProject } : candidate
        )
        .sort((left, right) => String(right.updatedAt || "").localeCompare(String(left.updatedAt || "")))
    );
  }

  async function refreshProjects(options = {}) {
    const silent = options.silent === true;
    if (!window.electronAPI?.listProjects) {
      setProjects([]);
      setIsLoading(false);
      return;
    }

    if (!silent && projects.length === 0) {
      setIsLoading(true);
    }

    console.log("[projects] loadProjects start", { silent, currentCount: projects.length });

    try {
      const result = await window.electronAPI.listProjects();
      setProjects(result?.projects || []);
      if (result?.ok === false) {
        showToast(result.message || "读取项目列表失败。", "error");
      }
      console.log("[projects] loadProjects done", (result?.projects || []).length);
    } catch (error) {
      showToast(error.message || "读取项目列表失败。", "error");
      throw error;
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (hasLoadedProjectsRef.current) return;
    hasLoadedProjectsRef.current = true;
    refreshProjects().catch(() => {});
  }, []);

  useEffect(() => {
    if (!projectContextMenu && !isPageMenuOpen) return undefined;

    function handleEscape(event) {
      if (event.key === "Escape") {
        closeProjectContextMenu();
        setIsPageMenuOpen(false);
      }
    }

    function closeMenus() {
      closeProjectContextMenu();
      setIsPageMenuOpen(false);
    }

    window.addEventListener("click", closeMenus);
    window.addEventListener("scroll", closeMenus, true);
    window.addEventListener("resize", closeMenus);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("click", closeMenus);
      window.removeEventListener("scroll", closeMenus, true);
      window.removeEventListener("resize", closeMenus);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [projectContextMenu, isPageMenuOpen]);

  async function handleCreateProject(name) {
    const trimmedName = name.trim();
    if (!trimmedName || isCreating) return;
    setIsCreating(true);
    try {
      const createdProject = await onCreateProject(trimmedName);
      await refreshProjects({ silent: true });
      setIsCreateDialogOpen(false);
      setProjectName("");
      showToast(`项目已创建：${createdProject?.name || trimmedName}`, "success");
    } catch (error) {
      showToast(error.message || "创建项目失败。", "error");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleOpenProject(projectId) {
    try {
      await onOpenProject(projectId);
    } catch (error) {
      showToast(error.message || "打开项目失败。", "error");
    }
  }

  function startRename(project) {
    setEditingProjectId(project.id);
    setEditingName(project.name || "");
  }

  async function saveRename(project) {
    const nextName = editingName.trim();
    if (!nextName || nextName === project.name) {
      setEditingProjectId(null);
      return;
    }

    try {
      const updatedProject = await onRenameProject(project.id, nextName);
      updateProjectInList(updatedProject);
      setEditingProjectId(null);
      showToast("项目名称已更新", "success");
    } catch (error) {
      showToast(error.message || "更新项目名称失败。", "error");
    }
  }

  async function handleImportClick() {
    setIsImporting(true);
    setIsPageMenuOpen(false);
    try {
      const result = await onImportProject();
      if (result?.canceled) {
        return;
      }
      await refreshProjects({ silent: true });
      showToast(`导入成功：${result?.project?.name || "项目已导入"}`, "success");
    } catch (error) {
      showToast(error.message || "导入失败：导入项目失败。", "error");
    } finally {
      setIsImporting(false);
    }
  }

  async function handleExportClick(project) {
    setExportingProjectId(project.id);
    try {
      const result = await onExportProject(project.id);
      if (result?.canceled) {
        return;
      }
      const warningText = Array.isArray(result?.warnings) && result.warnings.length > 0
        ? `\n${result.warnings.join("\n")}`
        : "";
      showToast(`项目已导出：${result?.filePath || ""}${warningText}`, "success");
    } catch (error) {
      showToast(error.message || "导出失败：导出项目失败。", "error");
    } finally {
      setExportingProjectId("");
    }
  }

  async function handleDeleteClick(project) {
    const projectId = String(project?.id || "").trim();
    if (!projectId) {
      showToast("删除失败：项目ID无效", "error");
      return;
    }

    if (currentProjectId === projectId) {
      showToast("请先退出项目后再删除", "error");
      return;
    }

    const confirmed = window.confirm(
      `确定要删除项目「${project.name || "未命名项目"}」吗？\n删除后项目会移入回收站，不会立即永久删除。`
    );
    if (!confirmed) {
      return;
    }

    setDeletingProjectId(projectId);
    closeProjectContextMenu();

    try {
      await onDeleteProject(projectId);
      setProjects((prev) => prev.filter((project) => project.id !== projectId));
      if (editingProjectId === projectId) {
        setEditingProjectId(null);
        setEditingName("");
      }
      showToast("项目已删除", "success");
    } catch (error) {
      const message = String(error?.message || "删除项目失败。");
      showToast(message.startsWith("删除失败：") ? message : `删除失败：${message}`, "error");
    } finally {
      setDeletingProjectId("");
    }
  }

  function openProjectContextMenu(event, project) {
    event.preventDefault();
    event.stopPropagation();
    const position = clampProjectContextMenuPosition(
      event.clientX,
      event.clientY,
      Boolean(getProjectThumbnailImage(project))
    );
    setProjectContextMenu({
      project,
      x: position.x,
      y: position.y
    });
  }

  async function handleSelectProjectBackgroundImage(project) {
    const projectId = String(project?.id || "").trim();
    if (!projectId) {
      showToast("设置项目缩略图失败：项目ID无效", "error");
      return;
    }

    setBackgroundUpdatingProjectId(projectId);
    closeProjectContextMenu();

    try {
      const result = await onSelectProjectBackgroundImage(projectId);
      if (result?.canceled) {
        return;
      }
      updateProjectInList(result?.project);
      showToast("项目缩略图已更新", "success");
    } catch (error) {
      showToast(error.message || "设置项目缩略图失败。", "error");
    } finally {
      setBackgroundUpdatingProjectId("");
    }
  }

  async function handleRemoveProjectBackgroundImage(project) {
    const projectId = String(project?.id || "").trim();
    if (!projectId) {
      showToast("移除项目缩略图失败：项目ID无效", "error");
      return;
    }

    setBackgroundUpdatingProjectId(projectId);
    closeProjectContextMenu();

    try {
      const updatedProject = await onRemoveProjectBackgroundImage(projectId);
      updateProjectInList(updatedProject);
      showToast("项目缩略图已移除", "success");
    } catch (error) {
      showToast(error.message || "移除项目缩略图失败。", "error");
    } finally {
      setBackgroundUpdatingProjectId("");
    }
  }

  return (
    <div className="app project-home-page project-home-screen">
      <header className="project-manager-app-nav">
        <div className="project-manager-brand">
          <span className="project-manager-brand-mark" aria-hidden="true">词</span>
          <strong>歌词投影控制台</strong>
        </div>
        <nav aria-label="软件主导航">
          <span className="project-manager-nav-item is-active">项目管理</span>
        </nav>
      </header>
      <main className="project-home-shell project-home-content">
        <section className="project-home-header">
          <div className="project-home-heading">
            <h1 className="project-home-title">{pageTitle}</h1>
            <p className="project-home-subtitle">{pageSubtitle}</p>
          </div>
          <div className="project-home-primary-actions">
            <button className="success" type="button" onClick={openCreateProjectDialog}>
              新建项目
            </button>
            <div className="project-page-menu-wrap">
              <button
                className="secondary project-page-menu-button"
                type="button"
                aria-label="更多项目操作"
                aria-expanded={isPageMenuOpen}
                onClick={(event) => {
                  event.stopPropagation();
                  setIsPageMenuOpen((isOpen) => !isOpen);
                }}
              >
                ⋯
              </button>
              {isPageMenuOpen && (
                <div
                  className="project-page-menu"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button type="button" disabled={isImporting} onClick={handleImportClick}>
                    {isImporting ? "导入中..." : "导入项目"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="project-grid project-home-list" aria-label="项目列表">
          {isLoading && projects.length === 0 && <div className="project-empty-state">正在读取项目...</div>}

          {!isLoading && projects.length === 0 && (
            <div className="project-empty-state">还没有项目，创建一个项目后即可进入主控制台。</div>
          )}

          {isLoading && projects.length > 0 && (
            <div className="project-refresh-state">正在刷新项目...</div>
          )}

          {projects.length > 0 && projects.map((project) => {
            const isEditing = editingProjectId === project.id;
            const isExporting = exportingProjectId === project.id;
            const isDeleting = deletingProjectId === project.id;
            const isUpdatingBackground = backgroundUpdatingProjectId === project.id;
            const thumbnailImage = project.thumbnailImage || project.backgroundImage || "";
            const hasBackgroundImage = Boolean(thumbnailImage);

            return (
              <article
                key={project.id}
                className={`project-card project-home-card${hasBackgroundImage ? " has-background-image" : ""}`}
                onContextMenu={(event) => {
                  openProjectContextMenu(event, project);
                }}
                onClick={() => {
                  if (!isEditing && !isExporting && !isDeleting && !isUpdatingBackground) {
                    handleOpenProject(project.id);
                  }
                }}
              >
                {hasBackgroundImage && (
                  <div
                    className="project-card-background"
                    style={createProjectCardBackgroundStyle(thumbnailImage)}
                    aria-hidden="true"
                  />
                )}
                <div className="project-card-overlay project-home-card-layout">
                  <div className="project-cover project-home-cover" title={hasBackgroundImage ? "项目缩略图" : "默认项目封面"}>
                    {hasBackgroundImage ? (
                      <img
                        className="project-cover-image"
                        src={thumbnailImage}
                        alt={`${project.name || "未命名项目"} 缩略图`}
                      />
                    ) : (
                      getProjectInitial(project.name)
                    )}
                  </div>
                  <div className="project-card-content project-home-info">
                    {isEditing ? (
                      <form
                        className="project-name-edit-row"
                        onSubmit={(event) => {
                          event.preventDefault();
                          saveRename(project);
                        }}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          className="project-name-input"
                          value={editingName}
                          autoFocus
                          onChange={(event) => setEditingName(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              setEditingProjectId(null);
                            }
                          }}
                        />
                        <button className="project-name-save-button" type="submit">保存</button>
                      </form>
                    ) : (
                      <div className="project-card-meta project-home-info-meta">
                        <strong className="project-name project-home-title">{project.name || "未命名项目"}</strong>
                        <span className="project-card-updated-at project-home-meta">
                          最后修改：{formatProjectUpdatedAt(project.updatedAt)}
                        </span>
                      </div>
                    )}
                    <div className="project-card-footer">
                      {!isEditing && (
                        <div
                          className="project-card-actions project-home-card-actions"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <button
                            className="secondary small-button project-card-action-button"
                            type="button"
                            disabled={isDeleting || isUpdatingBackground}
                            onClick={() => startRename(project)}
                          >
                            编辑名称
                          </button>
                          <button
                            className="secondary small-button project-card-action-button"
                            type="button"
                            disabled={isExporting || isDeleting || isUpdatingBackground}
                            onClick={() => handleExportClick(project)}
                          >
                            {isExporting ? "导出中..." : "导出"}
                          </button>
                          <button
                            className="secondary small-button project-card-action-button project-card-background-button"
                            type="button"
                            disabled={isExporting || isDeleting || isUpdatingBackground}
                            onClick={() => handleSelectProjectBackgroundImage(project)}
                          >
                            {isUpdatingBackground ? "设置中..." : "设置背景图"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
        {projectContextMenu && (
          <div
            className="project-context-menu"
            style={{
              left: projectContextMenu.x,
              top: projectContextMenu.y
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                closeProjectContextMenu();
                handleOpenProject(projectContextMenu.project.id);
              }}
            >
              打开项目
            </button>
            <button
              type="button"
              onClick={() => {
                startRename(projectContextMenu.project);
                closeProjectContextMenu();
              }}
            >
              编辑名称
            </button>
            <button
              type="button"
              onClick={() => handleSelectProjectBackgroundImage(projectContextMenu.project)}
            >
              设置背景图
            </button>
            {getProjectThumbnailImage(projectContextMenu.project) && (
              <button
                className="danger"
                type="button"
                onClick={() => handleRemoveProjectBackgroundImage(projectContextMenu.project)}
              >
                移除缩略图
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                closeProjectContextMenu();
                handleExportClick(projectContextMenu.project);
              }}
            >
              导出项目
            </button>
            <button
              className="danger"
              type="button"
              onClick={() => handleDeleteClick(projectContextMenu.project)}
            >
              删除项目
            </button>
          </div>
        )}
      </main>
      <CreateProjectDialog
        isOpen={isCreateDialogOpen}
        projectName={projectName}
        isCreating={isCreating}
        onProjectNameChange={setProjectName}
        onConfirm={handleCreateProject}
        onCancel={closeCreateProjectDialog}
      />
      <Toast
        notification={toast}
        onDismiss={(toastId) => {
          setToast((currentToast) => currentToast?.id === toastId ? null : currentToast);
        }}
      />
    </div>
  );
}

const emptyBackground = { type: "none", url: "", name: "", filePath: "", layerIndex: 0 };
const defaultLyricSideImage = {
  enabled: false,
  url: "",
  name: "",
  filePath: "",
  position: "right",
  widthPercent: 34,
  xPercent: 68,
  yPercent: 50,
  heightPercent: 70,
  objectFit: "contain"
};
const defaultLyricStyle = {
  lyricMain: {
    fontSize: PROJECTION_DEFAULT.titleFontSize,
    color: "#ffffff",
    fontFamily: "Microsoft YaHei",
    xPercent: 50,
    yPercent: 72,
    textAlign: "center"
  },
  lyricNext: {
    fontSize: 30,
    color: "#cbd5e1",
    show: false
  }
};
const defaultOfferingTemplateSong = {
  title: "奉献诗歌",
  tag: "奉献",
  templateType: "offering",
  lyrics: ["请在这里输入奉献诗歌歌词"],
  lyricPages: [],
  lyricSideImage: {
    enabled: true,
    url: "",
    name: "",
    filePath: "",
    widthPercent: 34,
    heightPercent: 70,
    xPercent: 68,
    yPercent: 50,
    objectFit: "contain"
  }
};

const defaultCountdownSettings = {
  mode: "duration",
  durationPreset: "5",
  customMinutes: "15",
  targetTime: "22:00",
  status: "idle",
  remainingSeconds: 300,
  endsAt: null,
  background: emptyBackground
};

const defaultMusicState = {
  tracks: [],
  currentTrackId: "",
  fileName: "",
  fileUrl: "",
  filePath: "",
  isPlaying: false,
  status: "paused",
  errorMessage: "",
  playMode: "stop",
  volume: 0.8,
  outputTarget: "host"
};

function normalizeMusicTime(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) && numericValue >= 0 ? numericValue : 0;
}

function normalizeMusicPlaybackStatus(status, isPlaying = false) {
  return ["loading", "playing", "paused", "error"].includes(status)
    ? status
    : isPlaying ? "playing" : "paused";
}

function getMusicPlaybackErrorMessage(error, audio = null) {
  const mediaErrorCode = audio?.error?.code;
  if (mediaErrorCode === 1) return "音频加载已中止";
  if (mediaErrorCode === 2) return "音乐文件读取失败";
  if (mediaErrorCode === 3) return "音频解码失败，文件可能已损坏";
  if (mediaErrorCode === 4) return "文件格式不支持或音频加载失败";
  if (error?.name === "NotAllowedError") return "播放被系统拦截，请再次点击播放";
  if (error?.name === "NotSupportedError") return "文件格式不支持";
  return error?.message ? `音频加载失败：${error.message}` : "音频加载失败";
}

const defaultProjectionDisplayStatus = {
  detecting: true,
  detectError: null,
  connected: false,
  status: "warning",
  code: "DETECTING",
  label: "正在检测",
  reason: "正在检测第二显示器",
  canSend: false,
  displayCount: 0,
  displayInfo: null
};

const fontOptions = [
  "Microsoft YaHei",
  "SimSun",
  "KaiTi",
  "Arial",
  "Georgia",
  "Times New Roman"
];

const defaultDisplayStyle = {
  lyricMain: {
    ...defaultLyricStyle.lyricMain,
    verticalPosition: 72,
  },
  lyricNext: {
    ...defaultLyricStyle.lyricNext
  },
  slideTitle: {
    fontSize: PROJECTION_DEFAULT.titleFontSize,
    color: "#fef3c7",
    fontFamily: "Microsoft YaHei",
    xPercent: 50,
    yPercent: 40,
    verticalPosition: 40,
    textAlign: "center"
  },
  slideContent: {
    fontSize: PROJECTION_DEFAULT.titleFontSize,
    color: "#e5e7eb",
    fontFamily: "Microsoft YaHei",
    xPercent: 50,
    yPercent: 58,
    verticalPosition: 58,
    textAlign: "center"
  }
};

const defaultSongs = [
  {
    id: 1,
    title: "奇异恩典",
    tag: "圣诗",
    duration: "04:32",
    lyrics: [
      "奇异恩典，何等甘甜",
      "将亡之人蒙拯救",
      "前我失丧，今被寻回",
      "瞎眼今得看见",
      "前我失丧，今被寻回",
      "瞎眼今得看见"
    ]
  },
  {
    id: 2,
    title: "全然为你",
    tag: "敬拜",
    duration: "05:18",
    lyrics: [
      "我愿全然为你",
      "献上生命成为活祭",
      "愿你旨意成就在我心里"
    ]
  },
  {
    id: 3,
    title: "Here I Am To Worship",
    tag: "Worship",
    duration: "04:09",
    lyrics: [
      "Here I am to worship",
      "Here I am to bow down",
      "Here I am to say that You're my God"
    ]
  }
];

const defaultSlides = [
  {
    type: "通知公告",
    title: "聚会通知",
    content: "本周小组聚会将在周五晚上 7:30 开始，请弟兄姐妹准时参加。"
  },
  {
    type: "生日祝福",
    title: "生日祝福",
    content: "祝本月生日的弟兄姐妹生日快乐！愿新的一岁满有恩典与喜乐。"
  },
  {
    type: "奉献说明",
    title: "奉献提醒",
    content: "如需奉献，请按照现场指引或使用指定方式。感谢大家的支持与摆上。"
  },
  {
    type: "活动提醒",
    title: "下周活动",
    content: "下周主日后将有新人欢迎会，欢迎新朋友留下参加。"
  }
];

const slideDisplayModes = ["titleOnly", "contentOnly", "titleAndContent"];
const defaultSlideImage = {
  src: "",
  name: "",
  x: 50,
  y: 50,
  width: 35,
  opacity: 1,
  visible: true
};

function createBlankPreviewState() {
  return {
    mode: "blank",
    songId: null,
    lyricIndex: -1,
    lyricPageIndex: -1,
    lyricPageLineIndexes: [],
    lyricLines: [],
    slideIndex: 0
  };
}

function createUndoSafeWorkspaceState(workspaceState = {}) {
  return {
    ...workspaceState,
    currentLyric: "",
    currentLyricLines: [],
    nextLyric: "",
    projectionMode: "blank",
    projectedSongId: null,
    currentLyricIndex: -1,
    currentLyricPageIndex: -1,
    currentLyricPageLineIndexes: [],
    projectionPausedByBlank: true,
    showCountdownOverlay: false,
    previewState: createBlankPreviewState(),
    music: normalizeMusicState({
      ...(workspaceState.music || {}),
      isPlaying: false
    })
  };
}

function loadSavedState() {
  try {
    const saved = localStorage.getItem("lyricsProjectionState");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function getSongLevelLyricSideImage(song) {
  if (normalizeSongTemplateType(song?.templateType) === "offering") {
    return normalizeLyricSideImage({
      ...defaultOfferingTemplateSong.lyricSideImage,
      ...(song?.lyricSideImage || {})
    });
  }

  return normalizeLyricSideImage(song?.lyricSideImage);
}

function createSongForm(song, linesPerScreen = 1) {
  const lyrics = song?.lyrics || [];
  const defaultLinesPerPage = normalizeLyricsLinesPerScreen(
    song?.defaultLinesPerPage ?? linesPerScreen
  );
  return {
    id: song?.id || null,
    title: song?.title || "",
    tag: song?.tag || "",
    templateType: normalizeSongTemplateType(song?.templateType),
    duration: song?.duration || "",
    defaultLinesPerPage,
    lyricsText: lyrics.join("\n") || "",
    lyricPages: normalizeLyricPages(lyrics, song?.lyricPages, defaultLinesPerPage),
    globalElements: normalizeSongGlobalElements(song?.globalElements, { songId: song?.id }),
    lyricStyle: normalizeLyricStyle(song?.lyricStyle),
    followFollowingLyricPosition: song?.followFollowingLyricPosition === true,
    background: normalizeBackground(song?.background),
    lyricSideImage: getSongLevelLyricSideImage(song),
    source: song?.source || "",
    externalId: song?.externalId ?? null
  };
}

function parseLyricsText(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function createLyricPageId(prefix = "page") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createSlideId() {
  return `slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createSlideGroupId() {
  return `slide-group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createLegacyLyricPageId(songId, pageIndex) {
  const stableSongId = String(songId ?? "song").trim().replace(/[^a-zA-Z0-9_-]+/g, "-") || "song";
  return `${stableSongId}-page-${pageIndex + 1}`;
}

function getSafeSongIndexFromList(songList, index) {
  if (!Array.isArray(songList) || songList.length === 0) return 0;
  return Math.min(Math.max(Number(index) || 0, 0), songList.length - 1);
}

function getSongIndexById(songList, songId, fallbackIndex = 0) {
  if (!Array.isArray(songList) || songList.length === 0) return 0;
  if (songId !== null && songId !== undefined) {
    const matchedIndex = songList.findIndex((song) => song.id === songId);
    if (matchedIndex >= 0) return matchedIndex;
  }
  return getSafeSongIndexFromList(songList, fallbackIndex);
}

function getSafeSlideIndexFromList(slideList, index) {
  if (!Array.isArray(slideList) || slideList.length === 0) return 0;
  return Math.min(Math.max(Number(index) || 0, 0), slideList.length - 1);
}

function getSlideIndexById(slideList, slideId, fallbackIndex = 0) {
  if (!Array.isArray(slideList) || slideList.length === 0) return 0;
  if (slideId) {
    const matchedIndex = slideList.findIndex((slide) => slide.id === slideId);
    if (matchedIndex >= 0) return matchedIndex;
  }
  return getSafeSlideIndexFromList(slideList, fallbackIndex);
}

function buildDefaultLyricPages(
  lyrics,
  linesPerScreen = 1,
  stableSongId = null,
  { includeElements = true } = {}
) {
  const normalizedLyrics = Array.isArray(lyrics) ? lyrics : [];
  const safeLinesPerScreen = Math.min(Math.max(Number(linesPerScreen) || 1, 1), 4);
  if (normalizedLyrics.length === 0) return [];

  const pages = [];
  for (let index = 0; index < normalizedLyrics.length; index += safeLinesPerScreen) {
    const lineIndexes = normalizedLyrics
      .slice(index, index + safeLinesPerScreen)
      .map((_, offset) => index + offset);
    const page = {
      id: stableSongId === null
        ? createLyricPageId("page")
        : createLegacyLyricPageId(stableSongId, pages.length),
      startIndex: lineIndexes[0] ?? 0,
      lineIndexes,
      sideImage: normalizeLyricSideImage()
    };
    pages.push(includeElements
      ? normalizeLyricPageElements({
          songId: stableSongId || "song",
          lyrics: normalizedLyrics,
          page
        })
      : page);
  }

  return pages;
}

function normalizeLyricPages(
  lyrics,
  lyricPages,
  linesPerScreen = 1,
  stableSongId = null,
  {
    preserveCanonicalText = false,
    fallbackSideImage = null,
    fallbackStyle = {}
  } = {}
) {
  const normalizedLyrics = Array.isArray(lyrics) ? lyrics : [];
  const maxIndex = normalizedLyrics.length - 1;
  const normalizedPages = Array.isArray(lyricPages)
    ? lyricPages
        .map((page, index) => {
          const lineIndexes = Array.from(new Set(
            Array.isArray(page?.lineIndexes)
              ? page.lineIndexes
                  .map((lineIndex) => Number(lineIndex))
                  .filter((lineIndex) => Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex <= maxIndex)
              : []
          )).sort((left, right) => left - right);

          if (
            lineIndexes.length === 0
            && !(preserveCanonicalText && Array.isArray(page?.elements))
          ) return null;

          const normalizedPage = normalizeLyricPageElements({
            songId: stableSongId || "song",
            lyrics: normalizedLyrics,
            page: {
              ...page,
              id: page?.id || (stableSongId === null
              ? createLyricPageId(`page-${index + 1}`)
              : createLegacyLyricPageId(stableSongId, index)),
              startIndex: (lineIndexes[0] ?? Number(page?.startIndex)) || 0,
              lineIndexes,
              excludedGlobalElementIds: Array.from(new Set(
                Array.isArray(page?.excludedGlobalElementIds)
                  ? page.excludedGlobalElementIds.filter((id) => typeof id === "string" && id)
                  : []
              )),
              sideImage: normalizeLyricSideImage(page?.sideImage),
              lyricStyle: page?.lyricStyle ? cloneLyricStyle(normalizeLyricStyle(page.lyricStyle)) : undefined
            },
            fallbackSideImage,
            fallbackStyle
          });
          return preserveCanonicalText
            ? normalizedPage
            : synchronizeLyricPageTextElement(normalizedPage, normalizedLyrics);
        })
        .filter(Boolean)
    : [];

  if (normalizedLyrics.length > 0 && normalizedPages.length === 0) {
    return buildDefaultLyricPages(
      normalizedLyrics,
      linesPerScreen,
      stableSongId,
      { includeElements: false }
    )
      .map((page) => normalizeLyricPageElements({
        songId: stableSongId || "song",
        lyrics: normalizedLyrics,
        page,
        fallbackSideImage,
        fallbackStyle
      }));
  }

  return normalizedPages;
}

function sanitizeLyricPageLineIndexes(lineIndexes, lyricCount) {
  const maxIndex = Math.max(Number(lyricCount) - 1, -1);
  return Array.from(new Set(
    Array.isArray(lineIndexes)
      ? lineIndexes
          .map((lineIndex) => Number(lineIndex))
          .filter((lineIndex) => Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex <= maxIndex)
      : []
  )).sort((left, right) => left - right);
}

function createLyricPageTextDraft(lyrics) {
  return Object.fromEntries(
    (Array.isArray(lyrics) ? lyrics : []).map((line, index) => [index, String(line ?? "")])
  );
}

function getLyricPageDraftText(textDraft, lyrics, lineIndex) {
  if (!Number.isInteger(lineIndex) || lineIndex < 0) return "";
  if (typeof textDraft?.[lineIndex] === "string") {
    return textDraft[lineIndex];
  }
  return String(lyrics?.[lineIndex] ?? "");
}

function buildLyricsFromLyricPageTextDraft(lyrics, lyricPageTextDraft) {
  const nextLyrics = Array.isArray(lyrics) ? [...lyrics] : [];

  if (!lyricPageTextDraft) {
    return nextLyrics;
  }

  Object.entries(lyricPageTextDraft).forEach(([lineIndex, text]) => {
    const safeLineIndex = Number(lineIndex);
    if (!Number.isInteger(safeLineIndex) || safeLineIndex < 0 || safeLineIndex >= nextLyrics.length) {
      return;
    }

    const textValue = String(text ?? "");
    nextLyrics[safeLineIndex] = textValue;
  });

  return nextLyrics;
}

function areNumberArraysEqual(left, right) {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;

  return left.every((value, index) => value === right[index]);
}

function areStringArraysEqual(left, right) {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;

  return left.every((value, index) => value === right[index]);
}

function collectUnusedLyricIndexes(lyrics, lyricPages) {
  const normalizedLyrics = Array.isArray(lyrics) ? lyrics : [];
  const usedIndexes = new Set(
    normalizeLyricPages(normalizedLyrics, lyricPages, 1).flatMap((page) => page.lineIndexes)
  );

  return normalizedLyrics
    .map((_, index) => index)
    .filter((index) => !usedIndexes.has(index));
}

function findLyricPageIndexByLineIndex(song, lineIndex) {
  if (!song || !Array.isArray(song.lyricPages)) return -1;

  const safeLineIndex = Number(lineIndex);
  if (!Number.isInteger(safeLineIndex) || safeLineIndex < 0) return -1;

  return song.lyricPages.findIndex((page) =>
    Array.isArray(page?.lineIndexes) &&
    page.lineIndexes.some((candidateIndex) => Number(candidateIndex) === safeLineIndex)
  );
}

function normalizeBackground(background) {
  if (!background || !["image", "video", "none"].includes(background.type)) {
    return emptyBackground;
  }

  return {
    type: background.type,
    url: background.url || "",
    name: background.name || "",
    filePath: background.filePath || "",
    layerIndex: normalizeProjectionBackgroundLayerIndex(background)
  };
}

function normalizeLyricSideImage(sideImage) {
  return {
    enabled: sideImage?.enabled === true,
    url: typeof sideImage?.url === "string" ? sideImage.url : "",
    name: typeof sideImage?.name === "string" ? sideImage.name : "",
    filePath: typeof sideImage?.filePath === "string" ? sideImage.filePath : "",
    position: sideImage?.position === "right" ? "right" : "right",
    widthPercent: Math.min(Math.max(Number(sideImage?.widthPercent) || defaultLyricSideImage.widthPercent, 10), 60),
    xPercent: Math.min(Math.max(Number(sideImage?.xPercent) || defaultLyricSideImage.xPercent, 50), 95),
    yPercent: Math.min(Math.max(Number(sideImage?.yPercent) || defaultLyricSideImage.yPercent, 10), 90),
    heightPercent: Math.min(Math.max(Number(sideImage?.heightPercent) || defaultLyricSideImage.heightPercent, 20), 100),
    objectFit: sideImage?.objectFit === "cover" ? "cover" : "contain"
  };
}

function normalizeSongTemplateType(templateType) {
  return templateType === "offering" ? "offering" : "default";
}

function normalizeTextAlign(textAlign, fallback = defaultLyricStyle.lyricMain.textAlign) {
  return ["left", "center", "right"].includes(textAlign) ? textAlign : fallback;
}

function cloneLyricStyle(lyricStyle) {
  if (!lyricStyle) return undefined;

  return {
    lyricMain: lyricStyle.lyricMain ? { ...lyricStyle.lyricMain } : undefined,
    lyricNext: lyricStyle.lyricNext ? { ...lyricStyle.lyricNext } : undefined
  };
}

function pickLyricPositionFields(source = {}) {
  const keys = [
    "xPercent",
    "yPercent",
    "x",
    "y",
    "top",
    "left",
    "right",
    "bottom",
    "translateX",
    "translateY",
    "position",
    "verticalPosition",
    "horizontalPosition"
  ];

  return keys.reduce((result, key) => {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      result[key] = source[key];
    }
    return result;
  }, {});
}

function pickLyricStyleSyncFields(source = {}) {
  const keys = [
    "fontSize",
    "size",
    "mainFontSize",
    "nextFontSize",
    "primaryFontSize",
    "secondaryFontSize"
  ];
  const positionFields = pickLyricPositionFields(source);

  return keys.reduce((result, key) => {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      result[key] = source[key];
    }
    return result;
  }, positionFields);
}

function normalizeLyricStyle(lyricStyle, fallbackStyle = defaultLyricStyle) {
  const fallbackMainXPercent = clampNumber(
    fallbackStyle?.lyricMain?.xPercent,
    0,
    100,
    defaultLyricStyle.lyricMain.xPercent
  );
  const fallbackMainYPercent = clampNumber(
    fallbackStyle?.lyricMain?.yPercent ?? fallbackStyle?.lyricMain?.verticalPosition,
    0,
    100,
    defaultLyricStyle.lyricMain.yPercent
  );

  return {
    lyricMain: {
      ...defaultLyricStyle.lyricMain,
      ...(fallbackStyle?.lyricMain || {}),
      ...(lyricStyle?.lyricMain || {}),
      xPercent: resolveFinitePosition(
        lyricStyle?.lyricMain?.xPercent ?? fallbackStyle?.lyricMain?.xPercent,
        fallbackMainXPercent
      ),
      yPercent: resolveFinitePosition(
        lyricStyle?.lyricMain?.yPercent ??
          lyricStyle?.lyricMain?.verticalPosition ??
          fallbackStyle?.lyricMain?.yPercent ??
          fallbackStyle?.lyricMain?.verticalPosition,
        fallbackMainYPercent
      ),
      textAlign: normalizeTextAlign(
        lyricStyle?.lyricMain?.textAlign,
        normalizeTextAlign(fallbackStyle?.lyricMain?.textAlign)
      )
    },
    lyricNext: {
      ...defaultLyricStyle.lyricNext,
      ...(fallbackStyle?.lyricNext || {}),
      ...(lyricStyle?.lyricNext || {}),
      show:
        lyricStyle?.lyricNext?.show ??
        fallbackStyle?.lyricNext?.show ??
        defaultLyricStyle.lyricNext.show
    }
  };
}

function resolveFinitePosition(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function extractLyricStyleFromPage(page, fallbackStyle = defaultLyricStyle) {
  return cloneLyricStyle(normalizeLyricStyle(page?.lyricStyle, fallbackStyle));
}

function withNormalizedSong(song, linesPerScreen = 1, fallbackLyricStyle = defaultLyricStyle) {
  const lyrics = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const defaultLinesPerPage = normalizeLyricsLinesPerScreen(
    song?.defaultLinesPerPage ?? linesPerScreen
  );
  const normalizedLyricStyle = normalizeLyricStyle(song?.lyricStyle, fallbackLyricStyle);
  const normalizedPages = normalizeLyricPages(
    lyrics,
    song?.lyricPages,
    defaultLinesPerPage,
    song?.id,
    {
      preserveCanonicalText: true,
      fallbackSideImage: getSongLevelLyricSideImage(song),
      fallbackStyle: normalizedLyricStyle.lyricMain
    }
  );
  return {
    ...song,
    templateType: normalizeSongTemplateType(song?.templateType),
    defaultLinesPerPage,
    lyrics,
    background: normalizeBackground(song.background),
    lyricSideImage: getSongLevelLyricSideImage(song),
    lyricPages: normalizedPages,
    globalElements: normalizeSongGlobalElements(song?.globalElements, { songId: song?.id }),
    lyricStyle: normalizedLyricStyle,
    followFollowingLyricPosition: song?.followFollowingLyricPosition === true
  };
}

function normalizeSlideImage(image = {}) {
  return {
    src: typeof image?.src === "string"
      ? image.src
      : typeof image?.url === "string"
        ? image.url
        : typeof image?.imagePath === "string"
          ? image.imagePath
          : "",
    name: typeof image?.name === "string" ? image.name : "",
    x: clampNumber(image?.x, 0, 100, defaultSlideImage.x),
    y: clampNumber(image?.y, 0, 100, defaultSlideImage.y),
    width: clampNumber(image?.width, 5, 100, defaultSlideImage.width),
    opacity: clampNumber(image?.opacity, 0, 1, defaultSlideImage.opacity),
    visible: image?.visible !== false
  };
}

function withNormalizedSlide(slide = {}, fallbackDisplayStyle = defaultDisplayStyle) {
  const id = slide.id || createSlideId();
  const style = normalizeSlideTextStyle(slide.style, normalizeDisplayStyle(fallbackDisplayStyle));
  const legacyNormalizedSlide = normalizeSlideTextElements({
    ...slide,
    id,
    background: normalizeBackground(slide.background),
    style,
    image: normalizeSlideImage(slide.image)
  }, style);
  return normalizeSlideProjectionElements(legacyNormalizedSlide, style.slideContent);
}

function normalizeDisplayStyle(displayStyle) {
  const normalizedLyricMain = {
    ...defaultDisplayStyle.lyricMain,
    ...(displayStyle?.lyricMain || {})
  };

  const normalizedSlideStyle = normalizeSlideTextStyle(displayStyle, defaultDisplayStyle);

  return {
    lyricMain: {
      ...normalizedLyricMain,
      xPercent: clampNumber(
        displayStyle?.lyricMain?.xPercent,
        0,
        100,
        defaultDisplayStyle.lyricMain.xPercent
      ),
      yPercent: clampNumber(
        displayStyle?.lyricMain?.yPercent ?? displayStyle?.lyricMain?.verticalPosition,
        0,
        100,
        defaultDisplayStyle.lyricMain.yPercent
      )
    },
    lyricNext: {
      ...defaultDisplayStyle.lyricNext,
      ...(displayStyle?.lyricNext || {})
    },
    slideTitle: normalizedSlideStyle.slideTitle,
    slideContent: normalizedSlideStyle.slideContent
  };
}

function normalizeSongList(songList, linesPerScreen = 1, fallbackLyricStyle = defaultLyricStyle) {
  const usedIds = new Set();

  return (Array.isArray(songList) ? songList : []).map((song, index) => {
    let normalizedId = song?.id;
    const hasExistingId = normalizedId !== null && normalizedId !== undefined && normalizedId !== "";

    if (!hasExistingId || usedIds.has(String(normalizedId))) {
      normalizedId = index + 1;
      while (usedIds.has(String(normalizedId))) {
        normalizedId += 1;
      }
    }

    usedIds.add(String(normalizedId));
    return withNormalizedSong(
      {
        ...song,
        id: normalizedId
      },
      linesPerScreen,
      fallbackLyricStyle
    );
  });
}

function getTextAlignLabel(textAlign) {
  if (textAlign === "left") return "左";
  if (textAlign === "right") return "右";
  return "中";
}

function getCountdownDurationMinutes(settings) {
  if (settings.durationPreset === "custom") {
    return Math.max(1, Number(settings.customMinutes) || 1);
  }

  return Number(settings.durationPreset) || 5;
}

function getTargetTimeRemainingSeconds(targetTime) {
  if (!targetTime) return null;
  const [hours, minutes] = targetTime.split(":").map((part) => Number(part));
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  const now = new Date();
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / 1000);
}

function getConfiguredCountdownSeconds(settings) {
  if (settings.mode === "target") {
    return Math.max(0, getTargetTimeRemainingSeconds(settings.targetTime) || 0);
  }

  return getCountdownDurationMinutes(settings) * 60;
}

function normalizeCountdownSettings(settings) {
  const merged = {
    ...defaultCountdownSettings,
    ...(settings || {}),
    background: normalizeBackground(settings?.background)
  };

  if (merged.mode === "target") {
    const remainingSeconds = getTargetTimeRemainingSeconds(merged.targetTime);
    if (remainingSeconds === null || remainingSeconds <= 0) {
      return {
        ...merged,
        status: merged.status === "running" ? "ended" : merged.status,
        remainingSeconds: 0,
        endsAt: null
      };
    }

    return {
      ...merged,
      remainingSeconds:
        merged.status === "running" || merged.status === "idle"
          ? remainingSeconds
          : Math.max(0, Number(merged.remainingSeconds) || remainingSeconds)
    };
  }

  if (merged.status === "running" && merged.endsAt) {
    const remainingSeconds = Math.max(0, Math.ceil((merged.endsAt - Date.now()) / 1000));
    return {
      ...merged,
      status: remainingSeconds === 0 ? "ended" : "running",
      remainingSeconds
    };
  }

  return {
    ...merged,
    remainingSeconds: Math.max(
      0,
      Number(merged.remainingSeconds) || getConfiguredCountdownSeconds(merged)
    )
  };
}

function normalizeMusicState(music) {
  const playMode = ["loop", "single", "stop"].includes(music?.playMode)
    ? music.playMode
    : defaultMusicState.playMode;
  const outputTarget = ["host", "projector"].includes(music?.outputTarget)
    ? music.outputTarget
    : defaultMusicState.outputTarget;

  const { tracks, currentTrackId } = migrateLegacyMusicTracks(music);
  const currentTrackFields = deriveCurrentTrackFields(tracks, currentTrackId);
  const isPlaying = music?.isPlaying === true && currentTrackFields.fileUrl.length > 0;
  return {
    tracks,
    currentTrackId,
    ...currentTrackFields,
    isPlaying,
    status: normalizeMusicPlaybackStatus(music?.status, isPlaying),
    errorMessage: typeof music?.errorMessage === "string" ? music.errorMessage : "",
    playMode,
    volume: clampNumber(music?.volume, 0, 1, defaultMusicState.volume),
    outputTarget
  };
}

function getNextSongId(songs) {
  return Math.max(0, ...songs.map((song) => Number(song.id) || 0)) + 1;
}

function getUniqueSongTitle(songList, baseTitle) {
  const existingTitles = new Set(
    (Array.isArray(songList) ? songList : []).map((song) => String(song?.title || "").trim())
  );
  if (!existingTitles.has(baseTitle)) return baseTitle;

  let suffix = 2;
  while (existingTitles.has(`${baseTitle} ${suffix}`)) {
    suffix += 1;
  }

  return `${baseTitle} ${suffix}`;
}

function getSafeLyricIndex(song, index) {
  if (!song?.lyrics?.length) return 0;
  return Math.min(Math.max(Number(index) || 0, 0), song.lyrics.length - 1);
}

function getProjectionStatus(projectionMode, slidePageLabel = "") {
  if (projectionMode === "songTitle") return "正在投影歌名页";
  if (projectionMode === "countdown") return "正在投影倒计时";
  if (projectionMode === "slide") {
    return slidePageLabel ? `幻灯片 ${slidePageLabel}` : "正在投影幻灯片";
  }
  if (projectionMode === "blank") return "已进入空白页";
  return "正在投影歌词";
}

function isLegacyInlineImageUrl(url) {
  return typeof url === "string" && url.startsWith("data:image/");
}

function getSavedSlideDisplayMode(mode) {
  return slideDisplayModes.includes(mode) ? mode : "titleAndContent";
}

function getSavedKeyboardControlMode(mode) {
  if (mode === "disabled") return "disabled";
  return mode === "slides" ? "slides" : "songs";
}

function getSavedVoiceInputMode(mode) {
  return mode === "mixer" ? "mixer" : "computer";
}

function normalizeVoiceInputDeviceIndex(value) {
  const normalizedValue = Number(value);
  return Number.isInteger(normalizedValue) && normalizedValue >= 0 ? normalizedValue : null;
}

function getSavedVoiceRecognitionModel(model) {
  return model === "sensevoice" ? "sensevoice" : "vosk";
}

function getVoiceRecognitionModelLabel(model) {
  return model === "sensevoice" ? "SenseVoice 中文增强" : "Vosk 快速";
}

function getVoiceInputModeLabel(mode) {
  return mode === "mixer" ? "调音台输入" : "电脑麦克风";
}

function loadSavedVoiceInputMode(savedState) {
  if (savedState?.voiceInputMode !== undefined) {
    return getSavedVoiceInputMode(savedState.voiceInputMode);
  }

  try {
    return getSavedVoiceInputMode(localStorage.getItem("lyricsProjectionVoiceInputMode"));
  } catch {
    return "computer";
  }
}

function loadSavedMixerInputDeviceIndex(savedState) {
  if (savedState?.selectedMixerInputDeviceIndex !== undefined) {
    return normalizeVoiceInputDeviceIndex(savedState.selectedMixerInputDeviceIndex);
  }

  try {
    return normalizeVoiceInputDeviceIndex(localStorage.getItem("lyricsProjectionSelectedMixerInputDeviceIndex"));
  } catch {
    return null;
  }
}

function normalizeLyricsLinesPerScreen(value) {
  const normalizedValue = Number(value);
  return [1, 2, 3, 4].includes(normalizedValue) ? normalizedValue : 1;
}

function isVoiceRuntimeActiveStage(stage, status) {
  return ["ready", "running", "recognizing"].includes(stage)
    || ["running", "recognizing"].includes(status);
}

function isVoiceRuntimeTerminalStage(stage, status) {
  return ["error", "failed", "exit", "exited", "stopped"].includes(stage)
    || ["error", "failed", "exit", "exited", "stopped"].includes(status);
}

function normalizeVoiceRuntimeStatus(status) {
  const stage = String(status?.stage || "");
  const normalizedStatus = String(status?.status || "");
  const available = status?.available !== false;
  const running = status?.running === true || isVoiceRuntimeActiveStage(stage, normalizedStatus);
  const starting =
    status?.starting === true
    && !running
    && available
    && !isVoiceRuntimeTerminalStage(stage, normalizedStatus);

  return {
    available,
    running,
    starting,
    stage,
    status: normalizedStatus,
    mode: status?.mode || "mock",
    reason: status?.reason || "真实离线语音识别尚未启动，当前可使用模拟识别。",
    recognitionModel: getSavedVoiceRecognitionModel(status?.recognitionModel),
    modelPath: status?.modelPath || "",
    language: status?.language === "en" ? "en" : "zh",
    modelStatus: status?.modelStatus || status?.reason || "真实离线语音识别尚未启动，当前可使用模拟识别。",
    inputMode: getSavedVoiceInputMode(status?.inputMode),
    inputDeviceIndex: normalizeVoiceInputDeviceIndex(status?.inputDeviceIndex),
    inputDeviceName: String(status?.inputDeviceName || "").trim()
  };
}

function getExpectedVoiceModelPath(recognitionModel, language) {
  if (recognitionModel === "sensevoice") {
    return "models/SenseVoiceSmall";
  }

  return language === "en"
    ? "user-data/models/vosk-model-small-en-us-0.15"
    : "user-data/models/vosk-model-small-cn-0.22";
}

function getCountdownStatusLabel(status) {
  if (status === "running") return "运行中";
  if (status === "paused") return "已暂停";
  if (status === "ended") return "已结束";
  return "未开始";
}

function parseDurationToSeconds(duration) {
  if (typeof duration !== "string") return null;
  const parts = duration.split(":").map((part) => Number(part));
  if (parts.length !== 2 || parts.some((part) => Number.isNaN(part))) return null;
  const [minutes, seconds] = parts;
  return minutes * 60 + seconds;
}

function formatDuration(seconds) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getEstimatedRemainingTime(song, currentIndex) {
  const totalSeconds = parseDurationToSeconds(song?.duration);
  if (!totalSeconds || !song?.lyrics?.length) return song?.duration || "--:--";
  const passedRatio = Math.min(Math.max((currentIndex + 1) / song.lyrics.length, 0), 1);
  return formatDuration(totalSeconds * (1 - passedRatio));
}

const similarChineseCharMap = {
  地: "的",
  得: "的",
  祢: "你",
  妳: "你",
  祂: "他",
  她: "他",
  它: "他",
  再: "在",
  住: "主",
  哀: "爱",
  因: "恩",
  意: "义",
  忘: "望",
  新: "心"
};

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(Math.max(number, min), max);
}

function positionsMatch(left, right) {
  return Math.abs(Number(left?.xPercent) - Number(right?.xPercent)) < 0.0001
    && Math.abs(Number(left?.yPercent) - Number(right?.yPercent)) < 0.0001;
}

function normalizeRecognizedText(text) {
  const withoutSingingNoise = String(text || "")
    .toLowerCase()
    .replace(/<\|[^|]+\|>/gu, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/[—\-~～…]/gu, "")
    .replace(/([\u4e00-\u9fff])\1+/gu, "$1")
    .replace(/^[喔哦噢嗯呜]+/gu, "")
    .replace(/[啊呀啦喔哦噢嗯呜]{2,}/gu, "")
    .replace(/[啊呀啦喔哦噢嗯呜]+$/gu, "");

  return withoutSingingNoise
    .replace(/[啊呀啦呢喔哦噢嗯呜]/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/[地得祢妳祂她它再住哀因意忘新]/gu, (char) => similarChineseCharMap[char] || char);
}

function getLevenshteinSimilarity(a, b) {
  if (!a && !b) return 1;
  if (!a || !b) return 0;

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      previous[j] = current[j];
    }
  }

  return Math.max(0, 1 - previous[b.length] / Math.max(a.length, b.length));
}

function getLongestCommonSubsequenceLength(a, b) {
  if (!a || !b) return 0;
  const previous = Array.from({ length: b.length + 1 }, () => 0);
  const current = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1]
          ? previous[j - 1] + 1
          : Math.max(previous[j], current[j - 1]);
    }
    for (let j = 0; j <= b.length; j += 1) {
      previous[j] = current[j];
      current[j] = 0;
    }
  }

  return previous[b.length];
}

function getCharacterOverlapRatio(a, b) {
  if (!a || !b) return 0;
  const counts = new Map();
  for (const char of a) {
    counts.set(char, (counts.get(char) || 0) + 1);
  }

  let overlap = 0;
  for (const char of b) {
    const count = counts.get(char) || 0;
    if (count > 0) {
      overlap += 1;
      counts.set(char, count - 1);
    }
  }

  return overlap / Math.max(a.length, b.length);
}

function getBigramOverlapRatio(a, b) {
  if (!a || !b || a.length < 2 || b.length < 2) return 0;
  const getBigrams = (value) => {
    const bigrams = [];
    for (let index = 0; index < value.length - 1; index += 1) {
      bigrams.push(value.slice(index, index + 2));
    }
    return bigrams;
  };
  const aBigrams = getBigrams(a);
  const bBigrams = getBigrams(b);
  const counts = new Map();
  for (const bigram of aBigrams) {
    counts.set(bigram, (counts.get(bigram) || 0) + 1);
  }

  let overlap = 0;
  for (const bigram of bBigrams) {
    const count = counts.get(bigram) || 0;
    if (count > 0) {
      overlap += 1;
      counts.set(bigram, count - 1);
    }
  }

  return overlap / Math.max(aBigrams.length, bBigrams.length);
}

function normalizeEnglishMatchText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getTokenOverlapRatio(a, b) {
  const aTokens = normalizeEnglishMatchText(a).split(/\s+/).filter(Boolean);
  const bTokens = normalizeEnglishMatchText(b).split(/\s+/).filter(Boolean);
  if (!aTokens.length || !bTokens.length) return 0;
  const counts = new Map();
  for (const token of aTokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }

  let overlap = 0;
  for (const token of bTokens) {
    const count = counts.get(token) || 0;
    if (count > 0) {
      overlap += 1;
      counts.set(token, count - 1);
    }
  }

  return overlap / Math.max(aTokens.length, bTokens.length);
}

function getTokenSubsequenceRatio(a, b) {
  const recognizedTokens = normalizeEnglishMatchText(a).split(/\s+/).filter(Boolean);
  const lineTokens = normalizeEnglishMatchText(b).split(/\s+/).filter(Boolean);
  if (!recognizedTokens.length || !lineTokens.length) return 0;
  let matched = 0;
  let lineIndex = 0;
  for (const token of recognizedTokens) {
    while (lineIndex < lineTokens.length && lineTokens[lineIndex] !== token) {
      lineIndex += 1;
    }
    if (lineIndex < lineTokens.length) {
      matched += 1;
      lineIndex += 1;
    }
  }
  return matched / Math.max(recognizedTokens.length, lineTokens.length);
}

const voiceGrammarStopWords = new Set(["的", "了", "和", "在", "是", "我", "你", "他", "她", "它"]);
const englishVoiceGrammarStopWords = new Set(["the", "a", "an", "and", "of", "to"]);
const worshipVoiceKeywords = [
  "耶稣",
  "基督",
  "十字架",
  "恩典",
  "赞美",
  "敬拜",
  "哈利路亚",
  "圣灵",
  "天父",
  "救主",
  "真爱",
  "呼唤",
  "生命",
  "荣耀",
  "盼望",
  "平安",
  "主爱",
  "救恩",
  "宝血",
  "复活"
];
const worshipEnglishVoiceKeywords = [
  "Jesus",
  "Lord",
  "God",
  "Holy Spirit",
  "Hallelujah",
  "grace",
  "love",
  "worship",
  "glory",
  "praise",
  "cross",
  "mercy",
  "faith",
  "hope"
];

function detectSongLanguage(song) {
  const haystack = [
    song?.title || "",
    song?.tag || "",
    song?.lang || "",
    ...(Array.isArray(song?.lyrics) ? song.lyrics : [])
  ].join(" ");
  const lowerHaystack = haystack.toLowerCase();
  if (/(english|worship|en\b|英文)/i.test(lowerHaystack)) return "en";

  const englishCount = (haystack.match(/[a-z]/gi) || []).length;
  const chineseCount = (haystack.match(/[\u4e00-\u9fff]/g) || []).length;
  return englishCount > chineseCount * 1.4 && englishCount >= 12 ? "en" : "zh";
}

function getVoiceLanguageLabel(language) {
  return language === "en" ? "English" : "中文";
}

function normalizeVoiceGrammarPhrase(text, language = "zh") {
  if (language === "en") {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  return String(text || "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .trim();
}

function addVoiceGrammarPhrase(phrases, phrase, language = "zh") {
  const normalizedPhrase = normalizeVoiceGrammarPhrase(phrase, language);
  if (!normalizedPhrase) return;
  if (language === "en") {
    const words = normalizedPhrase.split(/\s+/).filter(Boolean);
    if (words.length === 1 && englishVoiceGrammarStopWords.has(words[0])) return;
  } else {
    if (normalizedPhrase.length === 1 && !worshipVoiceKeywords.includes(normalizedPhrase)) return;
    if (voiceGrammarStopWords.has(normalizedPhrase)) return;
  }
  phrases.add(normalizedPhrase);
}

function buildVoiceGrammarForSong(song, language = "zh") {
  const phrases = new Set();
  const lines = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const maxGrammarItems = 399;

  addVoiceGrammarPhrase(phrases, song?.title || "", language);

  if (language === "en") {
    for (const line of lines) {
      const normalizedLine = normalizeVoiceGrammarPhrase(line, "en");
      if (!normalizedLine) continue;
      addVoiceGrammarPhrase(phrases, normalizedLine, "en");
      if (phrases.size >= maxGrammarItems) break;
    }

    for (const keyword of worshipEnglishVoiceKeywords) {
      addVoiceGrammarPhrase(phrases, keyword, "en");
      if (phrases.size >= maxGrammarItems) break;
    }

    for (const line of lines) {
      const words = normalizeVoiceGrammarPhrase(line, "en").split(/\s+/).filter(Boolean);
      for (let size = 1; size <= 5; size += 1) {
        if (words.length < size) continue;
        for (let index = 0; index <= words.length - size; index += 1) {
          addVoiceGrammarPhrase(phrases, words.slice(index, index + size).join(" "), "en");
          if (phrases.size >= maxGrammarItems) break;
        }
        if (phrases.size >= maxGrammarItems) break;
      }
      if (phrases.size >= maxGrammarItems) break;
    }

    const grammar = Array.from(phrases).slice(0, maxGrammarItems);
    grammar.push("[unk]");
    return Array.from(new Set(grammar));
  }

  for (const line of lines) {
    const normalizedLine = normalizeVoiceGrammarPhrase(line, "zh");
    if (!normalizedLine) continue;

    addVoiceGrammarPhrase(phrases, normalizedLine, "zh");
    if (phrases.size >= maxGrammarItems) break;
  }

  for (const line of lines) {
    const normalizedLine = normalizeVoiceGrammarPhrase(line, "zh");
    if (!normalizedLine) continue;
    for (const keyword of worshipVoiceKeywords) {
      if (normalizedLine.includes(keyword)) {
        addVoiceGrammarPhrase(phrases, keyword, "zh");
      }
    }
    if (phrases.size >= maxGrammarItems) break;
  }

  for (const keyword of worshipVoiceKeywords) {
    addVoiceGrammarPhrase(phrases, keyword, "zh");
    if (phrases.size >= maxGrammarItems) break;
  }

  for (const line of lines) {
    const normalizedLine = normalizeVoiceGrammarPhrase(line, "zh");
    if (!normalizedLine) continue;

    for (const size of [2, 3, 4, 5, 6]) {
      if (normalizedLine.length < size) continue;
      for (let index = 0; index <= normalizedLine.length - size; index += 1) {
        addVoiceGrammarPhrase(phrases, normalizedLine.slice(index, index + size), "zh");
        if (phrases.size >= maxGrammarItems) break;
      }
      if (phrases.size >= maxGrammarItems) break;
    }

    if (phrases.size >= maxGrammarItems) break;
  }

  const grammar = Array.from(phrases).slice(0, maxGrammarItems);
  grammar.push("[unk]");
  return Array.from(new Set(grammar));
}

function scoreRecognizedTextAgainstLine(recognizedText, lyricLine) {
  const englishRecognized = normalizeEnglishMatchText(recognizedText);
  const englishLine = normalizeEnglishMatchText(lyricLine);
  const hasEnglish = /[a-z]/i.test(`${recognizedText} ${lyricLine}`);
  if (hasEnglish && englishRecognized && englishLine) {
    if (englishRecognized === englishLine) return 1;
    if (englishLine.includes(englishRecognized) && englishRecognized.length >= 3) {
      return Math.min(0.98, 0.82 + (englishRecognized.length / englishLine.length) * 0.16);
    }
    if (englishRecognized.includes(englishLine) && englishLine.length >= 3) {
      return Math.min(0.96, 0.78 + (englishLine.length / englishRecognized.length) * 0.16);
    }

    const tokenOverlap = getTokenOverlapRatio(englishRecognized, englishLine);
    const tokenSubsequence = getTokenSubsequenceRatio(englishRecognized, englishLine);
    const compactRecognized = englishRecognized.replace(/\s+/g, "");
    const compactLine = englishLine.replace(/\s+/g, "");
    const editSimilarity = getLevenshteinSimilarity(compactRecognized, compactLine);
    const lcsLength = getLongestCommonSubsequenceLength(compactRecognized, compactLine);
    const lcsRatio = lcsLength / Math.max(compactRecognized.length, compactLine.length);

    return Math.max(
      tokenOverlap * 0.95,
      tokenSubsequence * 1.05,
      editSimilarity,
      lcsRatio * 0.88
    );
  }

  const recognized = normalizeRecognizedText(recognizedText);
  const line = normalizeRecognizedText(lyricLine);
  if (!recognized || !line) return 0;
  if (recognized.length < 2) return 0;

  if (recognized === line) return 1;
  if (line.includes(recognized) && recognized.length >= 2) {
    const baseScore = recognized.length < 4 ? 0.78 : 0.86;
    return Math.min(0.98, baseScore + (recognized.length / line.length) * 0.14);
  }
  if (recognized.includes(line) && line.length >= 2) {
    return Math.min(0.96, 0.8 + (line.length / recognized.length) * 0.16);
  }

  const editSimilarity = getLevenshteinSimilarity(recognized, line);
  const lcsLength = getLongestCommonSubsequenceLength(recognized, line);
  const lcsShortRatio = lcsLength / Math.min(recognized.length, line.length);
  const lcsLongRatio = lcsLength / Math.max(recognized.length, line.length);
  const overlapRatio = getCharacterOverlapRatio(recognized, line);
  const bigramRatio = getBigramOverlapRatio(recognized, line);
  const phoneticSimilarity = getChinesePhoneticSimilarity(recognized, line);

  return Math.max(
    editSimilarity,
    lcsShortRatio * 0.96,
    lcsLongRatio * 0.86,
    overlapRatio * 0.8,
    bigramRatio * 0.92,
    phoneticSimilarity * 0.94
  );
}

function matchRecognizedTextToLyrics(recognizedText, lyrics, currentLyricIndex = 0, options = {}) {
  const normalizedRecognized = normalizeRecognizedText(recognizedText);
  const safeLyrics = Array.isArray(lyrics) ? lyrics : [];
  const singingMode = options.singingToleranceEnabled === true;
  const sourceType = options.sourceType || "final";

  if (!normalizedRecognized || safeLyrics.length === 0) {
    return {
      matchedIndex: -1,
      matchedLine: "",
      score: 0,
      reason: "没有可匹配的识别文本或歌词"
    };
  }

  if (normalizedRecognized.length < 2) {
    return {
      matchedIndex: -1,
      matchedLine: "",
      score: 0,
      reason: "识别文本太短，不跳转"
    };
  }

  const safeCurrentIndex = Math.min(
    Math.max(Number(currentLyricIndex) || 0, 0),
    Math.max(safeLyrics.length - 1, 0)
  );
  const scoredLines = safeLyrics.map((line, index) => {
    const score = scoreRecognizedTextAgainstLine(normalizedRecognized, line);
    const distance = Math.abs(index - safeCurrentIndex);
    const singingBonus = (() => {
      if (!singingMode) return 0;
      if (index === safeCurrentIndex + 1) return 0.1;
      if (index === safeCurrentIndex) return 0.08;
      if (index === safeCurrentIndex - 1) return 0.055;
      if (index > safeCurrentIndex && index <= safeCurrentIndex + 3) return 0.055;
      if (distance <= 2) return 0.035;
      return 0;
    })();
    const proximityBonus = singingMode ? singingBonus : Math.max(0, 0.04 - distance * 0.008);
    return {
      index,
      line,
      score,
      weightedScore: score + proximityBonus,
      distance
    };
  });

  const highestScore = Math.max(...scoredLines.map((item) => item.score));
  const matchingThreshold = Number(options.threshold) || (singingMode ? 0.4 : 0.55);
  const nearbyIndexes = new Set([
    safeCurrentIndex,
    safeCurrentIndex + 1,
    safeCurrentIndex + 2,
    safeCurrentIndex + 3,
    safeCurrentIndex - 1,
    safeCurrentIndex - 2
  ].filter((index) => index >= 0 && index < safeLyrics.length));
  const nearbyBest = scoredLines
    .filter((item) => nearbyIndexes.has(item.index))
    .sort((a, b) => b.weightedScore - a.weightedScore || a.distance - b.distance)[0];

  if (nearbyBest && nearbyBest.score >= matchingThreshold) {
    return {
      matchedIndex: nearbyBest.index,
      matchedLine: nearbyBest.line,
      score: Number(nearbyBest.score.toFixed(3)),
      reason: "当前附近快速匹配"
    };
  }

  const closeCandidates = scoredLines
    .filter((item) => highestScore - item.score <= (singingMode ? 0.06 : 0.03))
    .sort((a, b) => {
      const aIsNext = a.index >= safeCurrentIndex ? 0 : 1;
      const bIsNext = b.index >= safeCurrentIndex ? 0 : 1;
      return aIsNext - bIsNext || a.distance - b.distance || a.index - b.index;
    });
  const weightedBest = [...scoredLines].sort((a, b) => b.weightedScore - a.weightedScore)[0];
  const best = closeCandidates[0] || weightedBest;
  const currentScore = scoredLines[safeCurrentIndex]?.score || 0;
  const hasRepeatedCloseMatch = closeCandidates.length > 1;
  const reason =
    best.score < 0.35
      ? "低置信度，不跳转"
      : singingMode && sourceType === "partial"
        ? "唱歌片段匹配"
      : singingMode && sourceType === "buffer"
        ? "识别缓冲匹配"
      : hasRepeatedCloseMatch
        ? "重复段落：选择最近匹配行"
        : best.index === safeCurrentIndex || best.distance <= 2 || best.score - currentScore <= 0.08
        ? "当前附近匹配"
        : "全曲重复段落匹配";

  return {
    matchedIndex: best.index,
    matchedLine: best.line,
    score: Number(best.score.toFixed(3)),
    reason
  };
}

function BackgroundPicker({ title, background, onImageSelect, onVideoSelect, onClear }) {
  const normalizedBackground = normalizeBackground(background);
  const hasBackground = normalizedBackground.type !== "none" && normalizedBackground.url;
  const isLegacyInlineImage = normalizedBackground.type === "image" && isLegacyInlineImageUrl(normalizedBackground.url);

  return (
    <div className="background-picker">
      <div className="background-picker-header">
        <strong>{title}</strong>
        <span>
          {normalizedBackground.type === "image"
            ? "图片背景"
            : normalizedBackground.type === "video"
              ? "视频背景"
              : "无背景 / 默认背景"}
        </span>
      </div>

      <div className="background-preview">
        {!hasBackground && <span>默认渐变背景</span>}
        {hasBackground && normalizedBackground.type === "image" && (
          <img src={normalizedBackground.url} alt="" />
        )}
        {hasBackground && normalizedBackground.type === "video" && (
          <video src={normalizedBackground.url} muted loop controls />
        )}
      </div>

      {normalizedBackground.name && (
        <p className="background-name">{normalizedBackground.name}</p>
      )}

      <div className="background-actions">
        <label className="file-button">
          选择图片
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              onImageSelect(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <label className="file-button">
          选择视频
          <input
            type="file"
            accept="video/*"
            onChange={(event) => {
              onVideoSelect(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <button className="secondary" onClick={onClear}>清除背景</button>
      </div>

      <p className="storage-note">
        图片已保存到 user-data/backgrounds，本地数据只保存文件路径，性能更稳定。
      </p>
      {isLegacyInlineImage && (
        <p className="storage-note">
          当前图片为旧版内嵌图片，重新选择图片后会自动转为本地文件保存。
        </p>
      )}
    </div>
  );
}

function StyleFieldset({
  title,
  settings,
  onChange,
  includeShow = false,
  showPositionSliders = false,
  showVerticalPosition = settings.verticalPosition !== undefined,
  disabled = false,
  className = "",
  titleClassName = ""
}) {
  const xPercent = settings.xPercent ?? 50;
  const yPercent = settings.yPercent ?? settings.verticalPosition ?? 50;

  return (
    <fieldset className={["style-fieldset", className].filter(Boolean).join(" ")}>
      <legend className={titleClassName}>{title}</legend>
      <label>字号</label>
      <input
        type="number"
        min="12"
        max="180"
        value={settings.fontSize}
        disabled={disabled}
        onChange={(event) => onChange("fontSize", Number(event.target.value))}
      />

      <label>颜色</label>
      <input
        type="color"
        value={settings.color}
        disabled={disabled}
        onChange={(event) => onChange("color", event.target.value)}
      />

      {settings.fontFamily !== undefined && (
        <>
          <label>字体</label>
          <select
            value={settings.fontFamily}
            disabled={disabled}
            onChange={(event) => onChange("fontFamily", event.target.value)}
          >
            {fontOptions.map((font) => (
              <option key={font} value={font}>{font}</option>
            ))}
          </select>
        </>
      )}

      {showPositionSliders && (
        <>
          <label>横向位置：{xPercent}</label>
          <input
            type="range"
            min="0"
            max="100"
            value={xPercent}
            disabled={disabled}
            onChange={(event) => onChange("xPercent", Number(event.target.value))}
          />

          <label>纵向位置：{yPercent}</label>
          <input
            type="range"
            min="0"
            max="100"
            value={yPercent}
            disabled={disabled}
            onChange={(event) => onChange("yPercent", Number(event.target.value))}
          />
        </>
      )}

      {showVerticalPosition && settings.verticalPosition !== undefined && (
        <>
          <label>垂直位置：{settings.verticalPosition}</label>
          <input
            type="range"
            min="0"
            max="100"
            value={settings.verticalPosition}
            disabled={disabled}
            onChange={(event) => onChange("verticalPosition", Number(event.target.value))}
          />
        </>
      )}

      {settings.textAlign !== undefined && (
        <>
          <label>对齐：{getTextAlignLabel(settings.textAlign)}</label>
          <select
            value={settings.textAlign}
            disabled={disabled}
            onChange={(event) => onChange("textAlign", event.target.value)}
          >
            <option value="left">左</option>
            <option value="center">中</option>
            <option value="right">右</option>
          </select>
        </>
      )}

      {includeShow && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.show}
            disabled={disabled}
            onChange={(event) => onChange("show", event.target.checked)}
          />
          显示下一句
        </label>
      )}
    </fieldset>
  );
}

export default function V5AppShell() {
  const isProjectorWindow = window.location.search.includes("screen=projector");
  const consoleViewport = useStableViewport();
  const projectorViewport = useStableViewport({
    source: "window"
  });
  const isDevEnvironment = import.meta.env.DEV;
  const saved = isProjectorWindow ? null : loadSavedState();
  const savedLyricsLinesPerScreen = normalizeLyricsLinesPerScreen(saved?.lyricsLinesPerScreen);

  const [songs, setSongs] = useState(
    saved?.songs?.length
      ? normalizeSongList(saved.songs, savedLyricsLinesPerScreen, saved?.displayStyle)
      : normalizeSongList(defaultSongs, savedLyricsLinesPerScreen)
  );
  const [selectedSongId, setSelectedSongId] = useState(saved?.selectedSongId || 1);
  const [currentLyric, setCurrentLyric] = useState(saved?.currentLyric || "将亡之人蒙拯救");
  const [currentLyricLines, setCurrentLyricLines] = useState(
    Array.isArray(saved?.currentLyricLines) ? saved.currentLyricLines : []
  );
  const [nextLyric, setNextLyric] = useState(saved?.nextLyric || "前我失丧，今被寻回");
  const [projectionMode, setProjectionMode] = useState(
    normalizeSlideProjectionMode(saved?.projectionMode || "lyric")
  );
  const [projectedSongId, setProjectedSongId] = useState(saved?.projectedSongId || saved?.selectedSongId || 1);
  const [currentLyricIndex, setCurrentLyricIndex] = useState(saved?.currentLyricIndex ?? 1);
  const [currentLyricPageIndex, setCurrentLyricPageIndex] = useState(saved?.currentLyricPageIndex ?? 0);
  const [currentLyricPageLineIndexes, setCurrentLyricPageLineIndexes] = useState(
    Array.isArray(saved?.currentLyricPageLineIndexes) ? saved.currentLyricPageLineIndexes : []
  );
  const [selectedLyricPageIndex, setSelectedLyricPageIndex] = useState(
    Number.isInteger(saved?.previewState?.lyricPageIndex)
      ? saved.previewState.lyricPageIndex
      : Number.isInteger(saved?.currentLyricPageIndex)
        ? saved.currentLyricPageIndex
        : 0
  );
  const [mode, setMode] = useState(saved?.mode || "auto");
  const initialSlideGroups = normalizeSlideGroupsData(
    {
      slideGroups: saved?.slideGroups,
      slides: saved?.slides?.length ? saved.slides : defaultSlides
    },
    (slide) => withNormalizedSlide(slide, saved?.displayStyle)
  );
  const initialSlides = flattenSlideGroups(initialSlideGroups);
  const initialSlideEditorIndex = getSafeSlideIndexFromList(
    initialSlides,
    saved?.currentSlideIndex || 0
  );
  const initialSlideGroupIndex = getGroupPageForFlatSlideIndex(
    initialSlideGroups,
    initialSlideEditorIndex
  ).groupIndex;
  const [slideGroups, setSlideGroups] = useState(initialSlideGroups);
  const [selectedSlideGroupId, setSelectedSlideGroupId] = useState(
    saved?.selectedSlideGroupId || initialSlideGroups[initialSlideGroupIndex]?.id || initialSlideGroups[0]?.id || null
  );
  const [currentSlideIndex, setCurrentSlideIndex] = useState(initialSlideEditorIndex);
  const [slideEditMode, setSlideEditMode] = useState("selected");
  const [editingSlideIndex, setEditingSlideIndex] = useState(initialSlideEditorIndex);
  const [slideForm, setSlideForm] = useState(() =>
    buildSlideDraft(initialSlides[initialSlideEditorIndex], withNormalizedSlide)
  );
  const [liveSlideIndex, setLiveSlideIndex] = useState(saved?.liveSlideIndex || 0);
  const [draggingSongId, setDraggingSongId] = useState(null);
  const [dropTargetSongId, setDropTargetSongId] = useState(null);
  const [songContextMenu, setSongContextMenu] = useState(null);
  const [draggingSlideId, setDraggingSlideId] = useState(null);
  const [dropTargetSlideId, setDropTargetSlideId] = useState(null);
  const [slideContextMenu, setSlideContextMenu] = useState(null);
  const [slideGroupContextMenu, setSlideGroupContextMenu] = useState(null);
  const [backgroundType] = useState(saved?.backgroundType || "视频背景");
  const [showCountdownOverlay, setShowCountdownOverlay] = useState(Boolean(saved?.showCountdownOverlay));
  const [countdownSettings, setCountdownSettings] = useState(() =>
    normalizeCountdownSettings(saved?.countdownSettings)
  );
  const [blankBackgroundMode, setBlankBackgroundMode] = useState(
    saved?.blankBackgroundMode === "last" ? "last" : "default"
  );
  const [lastProjectedBackground, setLastProjectedBackground] = useState(() =>
    normalizeBackground(saved?.lastProjectedBackground)
  );
  const [displayStyle, setDisplayStyle] = useState(() =>
    normalizeDisplayStyle(saved?.displayStyle)
  );
  const [showSongTitlePage, setShowSongTitlePage] = useState(
    saved?.showSongTitlePage ?? saved?.showSongTitleOnSelect ?? true
  );
  const [showSongTagOnTitlePage, setShowSongTagOnTitlePage] = useState(
    saved?.showSongTagOnTitlePage === true
  );
  const [showNextLyric, setShowNextLyric] = useState(saved?.showNextLyric === true);
  const [lyricsLinesPerScreen, setLyricsLinesPerScreen] = useState(savedLyricsLinesPerScreen);
  const [slideDisplayMode, setSlideDisplayMode] = useState(() =>
    getSavedSlideDisplayMode(saved?.slideDisplayMode)
  );
  const [keyboardControlMode, setKeyboardControlMode] = useState(() =>
    getSavedKeyboardControlMode(saved?.keyboardControlMode)
  );
  const [projectionPausedByBlank, setProjectionPausedByBlank] = useState(
    saved?.projectionPausedByBlank === true && (saved?.projectionMode || "lyric") === "blank"
  );
  const [rhythmSettings, setRhythmSettings] = useState(() =>
    normalizeRhythmSettings(saved?.rhythmSettings, saved?.lyricRhythmSpeed)
  );
  const [voiceFollowAutoMode, setVoiceFollowAutoMode] = useState(() => (
    saved?.voiceFollowAutoMode === true
    || saved?.voiceFollowMode === "auto"
    || saved?.autoFollowEnabled === true
  ));
  const [minimumStayTime, setMinimumStayTime] = useState(() => {
    const migratedValue = Number(saved?.minimumStayTime ?? saved?.minAutoProjectIntervalMs);
    return [800, 1000, 1200].includes(migratedValue) ? migratedValue : 1000;
  });
  const [voiceFollowMachine, setVoiceFollowMachine] = useState(() => createVoiceFollowMachine());
  const [worshipFlowState, setWorshipFlowState] = useState(() => createWorshipFlowState({
    state: "TRANSITION",
    songId: saved?.selectedSongId ?? null,
    songEndPendingDuration: saved?.songEndPendingDuration
  }));
  const [voiceHighlightedIndex, setVoiceHighlightedIndex] = useState(null);
  const [voiceCandidate, setVoiceCandidate] = useState(null);
  const voiceHighlightTimeout = DEFAULT_VOICE_HIGHLIGHT_TIMEOUT;
  const controlRevisionRef = useRef(0);
  const projectionIntentSequenceRef = useRef(0);
  const lastSuccessfulProjectionAtRef = useRef(0);
  const voiceHighlightControllerRef = useRef(null);
  if (!voiceHighlightControllerRef.current) {
    voiceHighlightControllerRef.current = createVoiceHighlightController({
      timeoutMs: voiceHighlightTimeout,
      schedule: (callback, timeoutMs) => window.setTimeout(callback, timeoutMs),
      cancel: (timerId) => window.clearTimeout(timerId),
      onChange: setVoiceHighlightedIndex
    });
  }
  const [recognizedText, setRecognizedText] = useState("");
  const [voiceMatchResult, setVoiceMatchResult] = useState(null);
  const [voiceRuntimeStatus, setVoiceRuntimeStatus] = useState(() =>
    normalizeVoiceRuntimeStatus({
      available: true,
      running: false,
      starting: false,
      mode: "mock",
      reason: "真实离线语音识别尚未启动，当前可使用模拟识别。"
    })
  );
  const [isVoiceStarting, setIsVoiceStarting] = useState(false);
  const [matchThreshold, setMatchThreshold] = useState(() =>
    Math.min(Math.max(Number(saved?.matchThreshold) || 0.6, 0.35), 0.9)
  );
  const [reverbToleranceEnabled, setReverbToleranceEnabled] = useState(
    saved?.reverbToleranceEnabled === true
  );
  const [voiceLanguageMode, setVoiceLanguageMode] = useState(
    ["auto", "zh", "en"].includes(saved?.voiceLanguageMode) ? saved.voiceLanguageMode : "auto"
  );
  const [useSongVoiceGrammar, setUseSongVoiceGrammar] = useState(
    saved?.useSongVoiceGrammar !== false
  );
  const [voiceGrammarStatus, setVoiceGrammarStatus] = useState({
    ok: false,
    songTitle: "",
    grammarSize: 0,
    message: "当前歌曲限定词库尚未更新"
  });
  const [singingToleranceEnabled, setSingingToleranceEnabled] = useState(
    saved?.singingToleranceEnabled !== false
  );
  const [singingMatchThreshold, setSingingMatchThreshold] = useState(() =>
    clampNumber(saved?.singingMatchThreshold, 0.3, 0.75, 0.4)
  );
  const [partialConfirmCount, setPartialConfirmCount] = useState(() =>
    Math.round(clampNumber(saved?.partialConfirmCount, 1, 4, 2))
  );
  const [recognitionBufferSeconds, setRecognitionBufferSeconds] = useState(() =>
    clampNumber(saved?.recognitionBufferSeconds, 0.3, 3, 0.6)
  );
  const [recognitionBufferText, setRecognitionBufferText] = useState("");
  const [voiceBlockSize, setVoiceBlockSize] = useState(() =>
    Math.round(clampNumber(saved?.voiceBlockSize, 1600, 4000, 2000))
  );
  const [voiceRecognitionModel, setVoiceRecognitionModel] = useState(() =>
    getSavedVoiceRecognitionModel(saved?.voiceRecognitionModel)
  );
  const [voiceInputMode, setVoiceInputMode] = useState(() =>
    loadSavedVoiceInputMode(saved)
  );
  const [selectedMixerInputDeviceIndex, setSelectedMixerInputDeviceIndex] = useState(() =>
    loadSavedMixerInputDeviceIndex(saved)
  );
  const [mixerInputDevices, setMixerInputDevices] = useState([]);
  const [isRefreshingVoiceInputDevices, setIsRefreshingVoiceInputDevices] = useState(false);
  const [voiceInputNotice, setVoiceInputNotice] = useState({ tone: "", message: "" });
  const [voiceRecognitionModelNotice, setVoiceRecognitionModelNotice] = useState("");
  const [nextLineAdvanceMs, setNextLineAdvanceMs] = useState(
    Number(saved?.nextLineAdvanceMs) || 300
  );
  const [consecutiveConfirmCount, setConsecutiveConfirmCount] = useState(
    [1, 2, 3].includes(Number(saved?.consecutiveConfirmCount))
      ? Number(saved?.consecutiveConfirmCount)
      : 1
  );
  const [saveStatusText, setSaveStatusText] = useState("已保存");
  const [appRoute, setAppRoute] = useState(() => (isProjectorWindow ? APP_ROUTES.CONSOLE : null));
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [currentProject, setCurrentProject] = useState(null);
  const [hasProjectUndo, setHasProjectUndo] = useState(false);
  const [isUndoingProject, setIsUndoingProject] = useState(false);
  const [projectActionText, setProjectActionText] = useState("");
  const [isLyricStyleEditorOpen, setIsLyricStyleEditorOpen] = useState(false);
  const [isProjectorWindowOpen, setIsProjectorWindowOpen] = useState(isProjectorWindow);
  const [projectionEnabled, setProjectionEnabled] = useState(false);
  const [projectionContentActive, setProjectionContentActive] = useState(false);
  const [isProjectorWindowPending, setIsProjectorWindowPending] = useState(false);
  const [projectionDisplayStatus, setProjectionDisplayStatus] = useState(defaultProjectionDisplayStatus);
  const [hasSuccessfulProjectionOutput, setHasSuccessfulProjectionOutput] = useState(false);
  const [previewPositionEditing, setPreviewPositionEditing] = useState(true);
  const [selectedPreviewNodeId, setSelectedPreviewNodeId] = useState(null);
  const [editingPreviewNodeId, setEditingPreviewNodeId] = useState(null);
  const [previewTextMeasureRevision, setPreviewTextMeasureRevision] = useState(0);
  const [projectionImageScope, setProjectionImageScope] = useState("page");
  const [musicState, setMusicState] = useState(() => normalizeMusicState(saved?.music));
  const [currentSequenceIndex, setCurrentSequenceIndex] = useState(saved?.currentSequenceIndex || 1);
  const [previewState, setPreviewState] = useState(() => {
    if (saved?.previewState) {
      const normalizedPreviewState = normalizeSlidePagePreviewState(
        saved.previewState,
        initialSlideEditorIndex
      );
      return {
        ...normalizedPreviewState,
        lyricPageIndex: normalizedPreviewState.lyricPageIndex ?? saved?.currentLyricPageIndex ?? 0,
        lyricPageLineIndexes: Array.isArray(normalizedPreviewState.lyricPageLineIndexes)
          ? normalizedPreviewState.lyricPageLineIndexes
          : [],
        lyricLines: Array.isArray(normalizedPreviewState.lyricLines)
          ? normalizedPreviewState.lyricLines
          : []
      };
    }

    return {
      mode: normalizeSlideProjectionMode(saved?.projectionMode || "lyric"),
      songId: saved?.projectedSongId || saved?.selectedSongId || 1,
      lyricIndex: saved?.currentLyricIndex ?? 0,
      lyricPageIndex: saved?.currentLyricPageIndex ?? 0,
      lyricPageLineIndexes: Array.isArray(saved?.currentLyricPageLineIndexes)
        ? saved.currentLyricPageLineIndexes
        : [],
      lyricLines: Array.isArray(saved?.currentLyricLines)
        ? saved.currentLyricLines
        : [],
      slideIndex: saved?.liveSlideIndex || 0
    };
  });
  const [programSnapshot, setProgramSnapshot] = useState(() => {
    const snapshot = hydrateProgramSnapshotFromSavedState(saved);
    return snapshot?.mode === "slideGroupTitle" ? null : snapshot;
  });
  const [editingLyricPage, setEditingLyricPage] = useState(null);
  const [lyricPageDraftLineIndexes, setLyricPageDraftLineIndexes] = useState([]);
  const [lyricPageTextDraft, setLyricPageTextDraft] = useState({});
  const [lyricPageDraftSideImage, setLyricPageDraftSideImage] = useState(() => normalizeLyricSideImage());

  const selectedSong = songs.find((song) => song.id === selectedSongId) || songs[0];
  const effectiveVoiceLanguage =
    voiceLanguageMode === "auto" ? detectSongLanguage(selectedSong) : voiceLanguageMode;
  const [songForm, setSongForm] = useState(() => createSongForm(selectedSong, savedLyricsLinesPerScreen));
  const [songFormSavedDefaultLinesPerPage, setSongFormSavedDefaultLinesPerPage] = useState(
    () => createSongForm(selectedSong, savedLyricsLinesPerScreen).defaultLinesPerPage
  );
  const [songFormNeedsPaginationRegeneration, setSongFormNeedsPaginationRegeneration] = useState(false);
  const [activeResource, setActiveResource] = useState("songs");
  const [consoleDockWidths, setConsoleDockWidths] = useState(() => ({
    leftWidth: CONSOLE_LEFT_SIDEBAR_WIDTH_PX,
    centerWidth: CONSOLE_CENTER_CONTROL_WIDTH_PX
  }));
  const [draggingConsoleDivider, setDraggingConsoleDivider] = useState(null);
  const consoleDockUserResizedRef = useRef(false);
  const consoleDockDragRef = useRef(null);
  const consoleDockAvailableWidth = Math.max(
    0,
    (Number(consoleViewport.viewport.width) || 0) - (CONSOLE_STAGE_OUTER_PADDING_PX * 2)
  );
  const [showAddSongMenu, setShowAddSongMenu] = useState(false);
  const [showJiyanPanel, setShowJiyanPanel] = useState(false);
  const [showSongEditModal, setShowSongEditModal] = useState(false);
  const [showOutputSettingsModal, setShowOutputSettingsModal] = useState(false);
  const [showVoiceFollowDebugInfo, setShowVoiceFollowDebugInfo] = useState(false);
  const [showSlideEditor, setShowSlideEditor] = useState(false);
  const [outputSettings, setOutputSettings] = useState(() => normalizeOutputSettings(saved?.outputSettings));
  const [jiyanStatus, setJiyanStatus] = useState("");
  const [jiyanInspectResult, setJiyanInspectResult] = useState(null);
  const [jiyanKeyword, setJiyanKeyword] = useState("");
  const [jiyanSearchResults, setJiyanSearchResults] = useState([]);

  useEffect(() => {
    if (!draggingConsoleDivider) return undefined;

    function handleDocumentMouseMove(event) {
      const dragState = consoleDockDragRef.current;
      if (!dragState) return;
      const nextLayout = resizeConsoleDockWidths({
        availableWidth: dragState.availableWidth,
        divider: dragState.divider,
        deltaX: event.clientX - dragState.startX,
        leftWidth: dragState.leftWidth,
        centerWidth: dragState.centerWidth
      });
      setConsoleDockWidths({
        leftWidth: nextLayout.leftWidth,
        centerWidth: nextLayout.centerWidth
      });
    }

    function handleDocumentMouseUp() {
      consoleDockDragRef.current = null;
      setDraggingConsoleDivider(null);
    }

    document.addEventListener("mousemove", handleDocumentMouseMove);
    document.addEventListener("mouseup", handleDocumentMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleDocumentMouseMove);
      document.removeEventListener("mouseup", handleDocumentMouseUp);
    };
  }, [draggingConsoleDivider]);
  const [jiyanLoading, setJiyanLoading] = useState(false);
  const [offeringSongSearchKeyword, setOfferingSongSearchKeyword] = useState("");
  const songFormLyrics = parseLyricsText(songForm.lyricsText);
  const songFormDefaultLinesPerPage = normalizeLyricsLinesPerScreen(
    songForm.defaultLinesPerPage ?? lyricsLinesPerScreen
  );
  const songFormLyricPages = normalizeLyricPages(
    songFormLyrics,
    songForm.lyricPages,
    songFormDefaultLinesPerPage
  );
  const songFormLyricStyle = normalizeLyricStyle(songForm.lyricStyle, displayStyle);
  const songFormGlobalElements = normalizeSongGlobalElements(songForm.globalElements, {
    songId: songForm.id
  });
  const songFormLyricSideImage = normalizeLyricSideImage(songForm.lyricSideImage);
  const isOfferingTemplateSong = songForm.templateType === "offering";
  const unusedSongFormLyricIndexes = collectUnusedLyricIndexes(songFormLyrics, songFormLyricPages);
  const currentSongFormLyricPageIndex =
    previewState.mode === "lyric" &&
    previewState.songId === songForm.id &&
    Number.isInteger(previewState.lyricPageIndex) &&
    previewState.lyricPageIndex >= 0 &&
    previewState.lyricPageIndex < songFormLyricPages.length
      ? previewState.lyricPageIndex
      : projectionMode === "lyric" &&
          projectedSongId === songForm.id &&
          Number.isInteger(currentLyricPageIndex) &&
          currentLyricPageIndex >= 0 &&
          currentLyricPageIndex < songFormLyricPages.length
        ? currentLyricPageIndex
        : -1;
  const currentSongFormLyricPage =
    currentSongFormLyricPageIndex >= 0 ? songFormLyricPages[currentSongFormLyricPageIndex] : null;
  const currentSongFormPageLyricStyle = (() => {
    if (!currentSongFormLyricPage) return songFormLyricStyle;
    const fallbackStyle = extractLyricStyleFromPage(currentSongFormLyricPage, songFormLyricStyle);
    const primaryTextElement = getPrimaryLyricTextElement(currentSongFormLyricPage.elements);
    return {
      ...fallbackStyle,
      lyricMain: {
        ...fallbackStyle.lyricMain,
        ...(primaryTextElement?.style || {})
      }
    };
  })();
  const followFollowingLyricPosition = songForm.followFollowingLyricPosition === true;
  const slides = flattenSlideGroups(slideGroups);
  const currentSlideLocation = getGroupPageForFlatSlideIndex(slideGroups, currentSlideIndex);
  const editingSlideLocation = getGroupPageForFlatSlideIndex(slideGroups, editingSlideIndex);
  const selectedSlideGroupIndex = slideGroups.length > 0
    ? getSlideGroupIndexById(slideGroups, selectedSlideGroupId, currentSlideLocation.groupIndex)
    : 0;
  const selectedSlideGroup = slideGroups[selectedSlideGroupIndex] || null;
  const selectedSlidePages = Array.isArray(selectedSlideGroup?.pages) ? selectedSlideGroup.pages : [];
  const previewSlidePageIndicator = getSlideGroupPageIndicator(
    slideGroups,
    previewState.mode === "slide" ? previewState.slideIndex : currentSlideIndex
  );
  const projectedSlidePageIndicator = getSlideGroupPageIndicator(slideGroups, liveSlideIndex);
  const songsForSequence = songs.map((song) =>
    song.id === songForm.id
      ? {
          ...song,
          title: songForm.title.trim() || song.title,
          tag: songForm.tag.trim() || song.tag,
          templateType: normalizeSongTemplateType(songForm.templateType),
          duration: songForm.duration.trim() || song.duration,
          defaultLinesPerPage: songFormDefaultLinesPerPage,
          lyrics: songFormLyrics,
          lyricPages: songFormLyricPages,
          globalElements: songFormGlobalElements,
          lyricStyle: songFormLyricStyle,
          followFollowingLyricPosition,
          background: normalizeBackground(songForm.background),
          lyricSideImage: songFormLyricSideImage
        }
      : song
  );
  const v5ShadowResources = {
    songs: songsForSequence,
    slideGroups,
    slides,
    styles: {
      globalSafeArea: {}
    }
  };
  const editSlideIndex = editingSlideIndex;
  const editSlide = slideForm;
  const editingSlideIndexRef = useRef(editingSlideIndex);
  const slideFormRef = useRef(slideForm);
  const hasInitializedStartupRouteRef = useRef(false);
  const projectedSong = getEditableSong(songs.find((song) => song.id === projectedSongId) || selectedSong);
  const filteredOfferingSourceSongs = songs
    .filter((song) => song.id !== songForm.id && normalizeSongTemplateType(song.templateType) !== "offering")
    .filter((song) => {
      const keyword = offeringSongSearchKeyword.trim().toLowerCase();
      if (!keyword) return true;
      return [song.title, song.tag].filter(Boolean).some((value) => value.toLowerCase().includes(keyword));
    });
  const songProjectionSequence = songsForSequence.flatMap((song) => {
    const items = [];
    if (showSongTitlePage) {
      items.push({ kind: "songTitle", songId: song.id });
    }

    return items.concat(
      normalizeLyricPages(
        song.lyrics || [],
        song.lyricPages,
        normalizeLyricsLinesPerScreen(song?.defaultLinesPerPage ?? lyricsLinesPerScreen)
      ).map((page, index) => ({
        kind: "lyric",
        songId: song.id,
        lyricPageIndex: index,
        lyricPageId: page.id,
        lyricIndex: page.startIndex,
        lineIndexes: page.lineIndexes
      }))
    );
  });
  const previewProjectionStatus = getProjectionStatus(
    previewState.mode,
    previewSlidePageIndicator.label
  );
  const projectionStatus = getProjectionStatus(
    projectionMode,
    projectedSlidePageIndicator.label
  );
  const countdownStatusLabel = getCountdownStatusLabel(countdownSettings.status);
  const countdownRemainingText = formatDuration(countdownSettings.remainingSeconds);
  const estimatedRemainingTime = getEstimatedRemainingTime(
    selectedSong,
    projectionMode === "lyric" && selectedSong?.id === projectedSongId ? currentLyricIndex : 0
  );
  const isVoiceRunning = voiceRuntimeStatus.running;
  const isVoiceStartPending = !isVoiceRunning && (isVoiceStarting || voiceRuntimeStatus.starting);
  const isVoiceBusy = isVoiceRunning || isVoiceStartPending;
  const voiceStatus = (() => {
    if (voiceRuntimeStatus.available === false) {
      return {
        ...voiceRuntimeStatus,
        className: "error",
        label: "语音识别不可用"
      };
    }

    if (isVoiceRunning) {
      return {
        ...voiceRuntimeStatus,
        className: "running",
        label: "语音识别：离线运行中"
      };
    }

    if (isVoiceStartPending) {
      return {
        ...voiceRuntimeStatus,
        className: "standby",
        label: getSavedVoiceRecognitionModel(
          voiceRuntimeStatus.recognitionModel || voiceRecognitionModel
        ) === "sensevoice"
          ? "语音识别：模型加载中"
          : "语音识别：启动中"
      };
    }

    if (voiceFollowAutoMode) {
      return {
        ...voiceRuntimeStatus,
        className: "standby",
        label: "语音跟随：模拟模式"
      };
    }

    return {
      ...voiceRuntimeStatus,
      className: "off",
      label: "语音跟随：仅高亮"
    };
  })();
  const voiceStatusText = voiceRuntimeStatus.modelStatus || voiceStatus.reason;
  const voiceIndicatorStatus = isVoiceRunning
    ? "normal"
    : voiceRuntimeStatus.available === false
      ? "error"
      : "warning";
  const saveIndicatorStatus = saveStatusText === "保存失败"
    ? "error"
    : ["待保存", "保存中"].includes(saveStatusText)
      ? "warning"
      : "normal";
  const projectionIndicator = (() => {
    if (projectionDisplayStatus.detecting) {
      return {
        status: "warning",
        label: "🔴 投影异常",
        detail: "正在检测第二显示器"
      };
    }
    if (projectionDisplayStatus.detectError) {
      return {
        status: "error",
        label: "🔴 投影异常",
        detail: "显示器检测失败，请检查系统权限。"
      };
    }
    if (!projectionDisplayStatus.connected) {
      return {
        status: "error",
        label: "🔴 投影异常",
        detail: "未连接投影屏幕：未检测到第二显示器，请连接投影设备后重试。"
      };
    }

    if (projectionDisplayStatus.status === "error") {
      return {
        status: "error",
        label: "🔴 投影异常",
        detail: projectionDisplayStatus.reason || "投影窗口运行异常。"
      };
    }

    const displayInfo = projectionDisplayStatus.displayInfo;
    if (!projectionEnabled) {
      return {
        status: "warning",
        label: "⚪ 投影关闭",
        detail: `投影已关闭·${displayInfo?.name || "外接显示器"} 保持扩展屏模式`
      };
    }
    return {
      status: "normal",
      label: "🟢 投影开启",
      detail: `已连接第二屏·${displayInfo?.name || "外接显示器"} · ${displayInfo?.width || 0}×${displayInfo?.height || 0} · (${displayInfo?.x || 0}, ${displayInfo?.y || 0})`
    };
  })();
  const isVoiceRhythmActive =
    voiceRuntimeStatus?.running ||
    (
      voiceFollowAutoMode &&
      (
        voiceRuntimeStatus?.mode === "mock" ||
        voiceStatus?.label?.includes("模拟")
      )
    );
  const activeVoiceRecognitionModel = getSavedVoiceRecognitionModel(
    voiceRuntimeStatus.recognitionModel || voiceRecognitionModel
  );
  const voiceSelectedModelLabel = getVoiceRecognitionModelLabel(voiceRecognitionModel);
  const voiceRuntimeModelLabel = getVoiceRecognitionModelLabel(activeVoiceRecognitionModel);
  const voiceDebugLanguage = activeVoiceRecognitionModel === "sensevoice"
    ? "zh"
    : (voiceRuntimeStatus.language || voiceGrammarStatus.language || effectiveVoiceLanguage);
  const voiceDebugModelPath = voiceRuntimeStatus.modelPath
    || getExpectedVoiceModelPath(activeVoiceRecognitionModel, voiceDebugLanguage);
  const voiceDebugGrammarSize = voiceGrammarStatus.grammarSize ?? 0;
  const selectedMixerInputDevice = mixerInputDevices.find(
    (device) => device.index === selectedMixerInputDeviceIndex
  ) || null;
  const isSelectedMixerInputDeviceMissing =
    voiceInputMode === "mixer" &&
    selectedMixerInputDeviceIndex !== null &&
    !selectedMixerInputDevice;
  const voiceRuntimeInputMode = getSavedVoiceInputMode(voiceRuntimeStatus.inputMode);
  const voiceRuntimeInputDeviceName = voiceRuntimeStatus.inputDeviceName
    || (voiceRuntimeInputMode === "mixer" ? "未指定调音台设备" : "电脑默认输入设备");
  const voiceStartButtonLabel = isVoiceRunning
    ? "停止识别"
    : isVoiceStartPending
      ? (
        getSavedVoiceRecognitionModel(voiceRuntimeStatus.recognitionModel || voiceRecognitionModel) === "sensevoice"
          ? "模型加载中..."
          : "启动中..."
      )
      : "启动离线识别";
  const voiceHeaderStatusLabel = isVoiceRunning
    ? "离线运行"
    : isVoiceStartPending
      ? (
        getSavedVoiceRecognitionModel(voiceRuntimeStatus.recognitionModel || voiceRecognitionModel) === "sensevoice"
          ? "模型加载中"
          : "启动中"
      )
      : voiceFollowAutoMode
        ? "自动跟随"
        : "只高亮";
  const voiceInputStatusMessage = isSelectedMixerInputDeviceMissing
    ? "当前调音台输入设备不可用，请重新选择设备"
    : voiceInputNotice.message;
  const effectivePreviewState = previewState;
  const effectivePreviewSong = effectivePreviewState.mode === "lyric"
    ? v5ShadowResources.songs.find((song) => song?.id === effectivePreviewState.songId)
    : null;
  const effectivePreviewLyricPages = effectivePreviewSong
    ? getSongLyricPages(effectivePreviewSong)
    : [];
  const effectivePreviewLegacyState = createPreviewPositionLegacyState(
    effectivePreviewState,
    effectivePreviewLyricPages[effectivePreviewState.lyricPageIndex],
    effectivePreviewSong
  );
  const programState = useMemo(() => ({
    mode: projectionMode,
    songId: projectedSongId,
    lyricIndex: currentLyricIndex,
    lyricPageIndex: currentLyricPageIndex,
    lineIndexes: currentLyricPageLineIndexes,
    lyricPageLineIndexes: currentLyricPageLineIndexes,
    lyricLines: currentLyricLines,
    lyricText: currentLyric,
    nextLyricText: nextLyric,
    slideIndex: liveSlideIndex,
    snapshot: programSnapshot,
    music: musicState
  }), [
    projectionMode,
    projectedSongId,
    currentLyricIndex,
    currentLyricPageIndex,
    currentLyricPageLineIndexes,
    currentLyricLines,
    currentLyric,
    nextLyric,
    liveSlideIndex,
    programSnapshot,
    musicState
  ]);
  const previewOutputRenderState = useV5LegacyProjectionRender({
    source: "preview",
    legacyState: {
      ...effectivePreviewLegacyState,
      outputSettings
    },
    resources: v5ShadowResources
  });
  const effectivePreviewOutputRenderState = previewOutputRenderState;
  const programOutputRenderState = useV5LegacyProjectionRender({
    source: "program",
    legacyState: {
      ...programState,
      outputSettings
    },
    resources: v5ShadowResources
  });
  const previewOutputRhythmSettings = {
    ...rhythmSettings,
    active: getProjectionStateRhythm(effectivePreviewLegacyState).active
  };
  const programOutputRhythmSettings = {
    ...rhythmSettings,
    active: getProjectionStateRhythm(programState).active
  };
  const blankTimerRef = useRef(null);
  const addSongMenuRef = useRef(null);
  const recognitionBufferRef = useRef([]);
  const nextLineAdvanceTimerRef = useRef(null);
  const dirtySaveCoordinatorRef = useRef(null);
  const projectManagerTransitionRef = useRef(null);
  const projectSaveSnapshotRef = useRef(null);
  const previewTextTransactionRef = useRef(null);
  const projectContentBaselineRef = useRef(null);
  const persistenceProjectIdRef = useRef(null);
  const projectHydrationRef = useRef(false);
  const songContextMenuRef = useRef(null);
  const songClickSuppressedUntilRef = useRef(0);
  const slideContextMenuRef = useRef(null);
  const slideGroupContextMenuRef = useRef(null);
  const slideClickSuppressedUntilRef = useRef(0);
  const projectorAudioRef = useRef(null);
  const pendingProjectionSubmissionIdRef = useRef(null);
  const projectorAudioSourceRef = useRef("");
  const lastProjectorMusicProgressSentAtRef = useRef(0);
  const voiceStartRequestIdRef = useRef(0);
  const previewPositionHistoryRef = useRef(createPositionHistory(10));
  const previewPositionDragRef = useRef(null);
  const previewPositionSaveSchedulerRef = useRef(null);

  if (!previewPositionSaveSchedulerRef.current) {
    previewPositionSaveSchedulerRef.current = createPositionSaveScheduler({
      delayMs: 500,
      flush: () => flushProjectSave()
    });
  }

  useEffect(() => {
    editingSlideIndexRef.current = editingSlideIndex;
  }, [editingSlideIndex]);

  useEffect(() => {
    slideFormRef.current = slideForm;
  }, [slideForm]);

  useEffect(() => () => {
    previewPositionSaveSchedulerRef.current?.cancel();
  }, []);

  useEffect(() => () => {
    voiceHighlightControllerRef.current?.dispose();
  }, []);

  useEffect(() => {
    voiceHighlightControllerRef.current?.clear();
    controlRevisionRef.current += 1;
    projectionIntentSequenceRef.current += 1;
    setVoiceCandidate(null);
    setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
      type: VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE,
      at: Date.now(),
      reason: "Selected song changed"
    }));
    setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
      type: WORSHIP_FLOW_EVENTS.SELECT_SONG,
      songId: selectedSongId,
      at: Date.now(),
      reason: "Operator selected song"
    }));
  }, [selectedSongId]);

  useEffect(() => {
    if (
      worshipFlowState.state !== "SONG_END_PENDING"
      || !Number.isFinite(worshipFlowState.pendingDeadline)
    ) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
        type: WORSHIP_FLOW_EVENTS.PENDING_TIMEOUT,
        at: Date.now(),
        reason: "Song end pending elapsed"
      }));
    }, Math.max(0, worshipFlowState.pendingDeadline - Date.now()));

    return () => window.clearTimeout(timerId);
  }, [worshipFlowState.pendingDeadline, worshipFlowState.state]);

  const hasProjectManagement = Boolean(window.electronAPI?.listProjects);
  const projectViewMode = getProjectViewMode(appRoute);
  const isConsoleRoute = isProjectorWindow || appRoute === APP_ROUTES.CONSOLE;
  const shouldShowProjectGate = !isProjectorWindow && isProjectGateRoute(appRoute);
  const getCanvasFontSize = (fontSize) => `${Number(fontSize) || 16}px`;
  const buildProjectionTextStyle = (style = {}, fallbackStyle = {}) => ({
    textAlign: style.textAlign || fallbackStyle.textAlign || "center",
    fontSize: getCanvasFontSize(resolveProjectionFontSize(style, fallbackStyle)),
    color: style.color || fallbackStyle.color || "#ffffff",
    fontFamily: style.fontFamily || fallbackStyle.fontFamily || "Microsoft YaHei"
  });
  const getSongLyricStyle = (song) => normalizeLyricStyle(song?.lyricStyle, displayStyle);
  const getEffectiveLyricStyle = (song, lyricPage) =>
    normalizeLyricStyle(lyricPage?.lyricStyle, getSongLyricStyle(song));
  const getLyricCanvasStyles = (song, lyricPage = null) => {
    const lyricStyle = getEffectiveLyricStyle(song, lyricPage);
    const lyricMainXPercent = clampNumber(
      lyricStyle.lyricMain.xPercent,
      0,
      100,
      defaultLyricStyle.lyricMain.xPercent
    );
    const lyricSideLayoutOffsetPercent = ((lyricMainXPercent - 50) / 50) * 10;
    const lyricGap = resolveProjectionGap(lyricStyle.lyricMain);

    return {
      lyricStyle,
      lyricBlockStyle: {
        ...buildProjectionCenteredBlockStyle([
          {
            source: lyricStyle.lyricMain,
            legacyPercentFallback: defaultLyricStyle.lyricMain.yPercent
          }
        ]),
        left: `${lyricMainXPercent}%`,
        textAlign: lyricStyle.lyricMain.textAlign
      },
      lyricSideLayoutBlockStyle: {
        ...buildProjectionSideBlockStyle([
          {
            source: lyricStyle.lyricMain,
            legacyPercentFallback: defaultLyricStyle.lyricMain.yPercent
          }
        ]),
        textAlign: lyricStyle.lyricMain.textAlign
      },
      lyricSideLayoutInnerStyle: {
        width: "100%",
        maxWidth: "100%",
        transform: `translateX(${lyricSideLayoutOffsetPercent}%)`
      },
      lyricLinesStyle: {
        gap: `${lyricGap}px`
      },
      lyricMainStyle: {
        fontSize: getCanvasFontSize(resolveProjectionFontSize(lyricStyle.lyricMain)),
        color: lyricStyle.lyricMain.color,
        fontFamily: lyricStyle.lyricMain.fontFamily
      }
    };
  };
  function buildPersistedState(
    nextSongs = songs,
    nextSlideGroups = slideGroups,
    nextCurrentSlideIndex = currentSlideIndex
  ) {
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    return {
      songs: nextSongs,
      selectedSongId,
      currentLyric,
      currentLyricLines,
      nextLyric,
      projectionMode,
      projectedSongId,
      currentLyricIndex,
      currentLyricPageIndex,
      currentLyricPageLineIndexes,
      mode,
      slideGroups: nextSlideGroups,
      slides: nextSlides,
      selectedSlideGroupId,
      currentSlideIndex: nextCurrentSlideIndex,
      liveSlideIndex,
      backgroundType,
      showCountdownOverlay,
      countdownSettings,
      blankBackgroundMode,
      lastProjectedBackground,
      displayStyle,
      showSongTitlePage,
      showSongTitleOnSelect: showSongTitlePage,
      showSongTagOnTitlePage,
      showNextLyric,
      lyricsLinesPerScreen,
      slideDisplayMode,
      keyboardControlMode,
      projectionPausedByBlank,
      rhythmSettings,
      voiceFollowAutoMode,
      minimumStayTime,
      songEndPendingDuration: worshipFlowState.songEndPendingDuration,
      matchThreshold,
      reverbToleranceEnabled,
      voiceLanguageMode,
      useSongVoiceGrammar,
      singingToleranceEnabled,
      singingMatchThreshold,
      partialConfirmCount,
      recognitionBufferSeconds,
      voiceBlockSize,
      voiceRecognitionModel,
      voiceInputMode,
      selectedMixerInputDeviceIndex,
      nextLineAdvanceMs,
      consecutiveConfirmCount,
      previewState,
      programSnapshot,
      currentSequenceIndex,
      music: musicState,
      outputSettings
    };
  }

  function applyPersistedWorkspaceState(rawData = {}) {
    const data = getWorkspaceStateFromProjectData(rawData);
    const normalizedLinesPerScreen = normalizeLyricsLinesPerScreen(data.lyricsLinesPerScreen);
    const normalizedDisplayStyle = normalizeDisplayStyle(data.displayStyle);
    const nextSongs = Array.isArray(data.songs)
      ? normalizeSongList(data.songs, normalizedLinesPerScreen, normalizedDisplayStyle)
      : [];
    const nextSlideGroups = normalizeSlideGroupsData(data, (slide) =>
      withNormalizedSlide(slide, normalizedDisplayStyle)
    );
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    const nextSelectedSongId = data.selectedSongId ?? nextSongs[0]?.id ?? null;
    const nextSelectedSong = nextSongs.find((song) => song.id === nextSelectedSongId) || nextSongs[0];
    const nextProjectionMode = normalizeSlideProjectionMode(data.projectionMode);
    const normalizedSavedPreviewState = data.previewState?.mode
      ? normalizeSlidePagePreviewState(data.previewState, 0)
      : null;
    const nextPreviewState = normalizedSavedPreviewState
      ? {
          ...normalizedSavedPreviewState,
          lyricPageIndex: normalizedSavedPreviewState.lyricPageIndex
            ?? data.currentLyricPageIndex
            ?? 0,
          lyricPageLineIndexes: Array.isArray(normalizedSavedPreviewState.lyricPageLineIndexes)
            ? normalizedSavedPreviewState.lyricPageLineIndexes
            : [],
          lyricLines: Array.isArray(normalizedSavedPreviewState.lyricLines)
            ? normalizedSavedPreviewState.lyricLines
            : []
        }
      : {
          mode: "blank",
          songId: nextSelectedSongId,
          lyricIndex: -1,
          lyricPageIndex: -1,
          lyricPageLineIndexes: [],
          lyricLines: [],
          slideIndex: 0
        };

    setSongs(nextSongs);
    setSelectedSongId(nextSelectedSongId);
    setCurrentLyric(typeof data.currentLyric === "string" ? data.currentLyric : "");
    setCurrentLyricLines(Array.isArray(data.currentLyricLines) ? data.currentLyricLines : []);
    setNextLyric(typeof data.nextLyric === "string" ? data.nextLyric : "");
    setProjectionMode(nextProjectionMode);
    setProjectedSongId(data.projectedSongId ?? null);
    setCurrentLyricIndex(Number.isInteger(data.currentLyricIndex) ? data.currentLyricIndex : -1);
    setCurrentLyricPageIndex(Number.isInteger(data.currentLyricPageIndex) ? data.currentLyricPageIndex : -1);
    setCurrentLyricPageLineIndexes(Array.isArray(data.currentLyricPageLineIndexes) ? data.currentLyricPageLineIndexes : []);
    setMode(data.mode || "auto");
    const nextCurrentSlideIndex = Number.isInteger(data.currentSlideIndex)
      ? getSafeSlideIndexFromList(nextSlides, data.currentSlideIndex)
      : 0;
    const nextSelectedSlideGroupId = data.selectedSlideGroupId
      || nextSlideGroups[getGroupPageForFlatSlideIndex(nextSlideGroups, nextCurrentSlideIndex).groupIndex]?.id
      || nextSlideGroups[0]?.id
      || null;
    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSelectedSlideGroupId);
    setCurrentSlideIndex(nextCurrentSlideIndex);
    setEditingSlideIndex(nextCurrentSlideIndex);
    setSlideForm(createSlideDraft(nextSlides[nextCurrentSlideIndex] || createDefaultSlide()));
    setSlideEditMode("selected");
    setLiveSlideIndex(Number.isInteger(data.liveSlideIndex) ? getSafeSlideIndexFromList(nextSlides, data.liveSlideIndex) : 0);
    setDraggingSongId(null);
    setDropTargetSongId(null);
    setSongContextMenu(null);
    setDraggingSlideId(null);
    setDropTargetSlideId(null);
    setSlideContextMenu(null);
    setSlideGroupContextMenu(null);
    setShowCountdownOverlay(Boolean(data.showCountdownOverlay));
    setCountdownSettings(normalizeCountdownSettings(data.countdownSettings));
    setBlankBackgroundMode(data.blankBackgroundMode === "last" ? "last" : "default");
    setLastProjectedBackground(normalizeBackground(data.lastProjectedBackground));
    setDisplayStyle(normalizedDisplayStyle);
    setShowSongTitlePage(data.showSongTitlePage ?? data.showSongTitleOnSelect ?? true);
    setShowSongTagOnTitlePage(data.showSongTagOnTitlePage === true);
    setShowNextLyric(data.showNextLyric === true);
    setLyricsLinesPerScreen(normalizedLinesPerScreen);
    setSlideDisplayMode(getSavedSlideDisplayMode(data.slideDisplayMode));
    setKeyboardControlMode(getSavedKeyboardControlMode(data.keyboardControlMode));
    setProjectionPausedByBlank(data.projectionPausedByBlank === true && nextProjectionMode === "blank");
    setRhythmSettings(
      normalizeRhythmSettings(data.rhythmSettings, data.lyricRhythmSpeed)
    );
    setOutputSettings(normalizeOutputSettings(data.outputSettings));
    setVoiceFollowAutoMode(
      data.voiceFollowAutoMode === true
      || data.voiceFollowMode === "auto"
      || data.autoFollowEnabled === true
    );
    const migratedMinimumStayTime = Number(
      data.minimumStayTime ?? data.minAutoProjectIntervalMs
    );
    setMinimumStayTime(
      [800, 1000, 1200].includes(migratedMinimumStayTime)
        ? migratedMinimumStayTime
        : 1000
    );
    setVoiceFollowMachine(createVoiceFollowMachine());
    setWorshipFlowState(createWorshipFlowState({
      state: "TRANSITION",
      songId: nextSelectedSongId,
      songEndPendingDuration: data.songEndPendingDuration
    }));
    setVoiceCandidate(null);
    voiceHighlightControllerRef.current?.clear();
    setRecognizedText("");
    setVoiceMatchResult(null);
    setMatchThreshold(Math.min(Math.max(Number(data.matchThreshold) || 0.6, 0.35), 0.9));
    setReverbToleranceEnabled(data.reverbToleranceEnabled === true);
    setVoiceLanguageMode(["auto", "zh", "en"].includes(data.voiceLanguageMode) ? data.voiceLanguageMode : "auto");
    setUseSongVoiceGrammar(data.useSongVoiceGrammar !== false);
    setSingingToleranceEnabled(data.singingToleranceEnabled !== false);
    setSingingMatchThreshold(clampNumber(data.singingMatchThreshold, 0.3, 0.75, 0.4));
    setPartialConfirmCount(Math.round(clampNumber(data.partialConfirmCount, 1, 4, 2)));
    setRecognitionBufferSeconds(clampNumber(data.recognitionBufferSeconds, 0.3, 3, 0.6));
    setRecognitionBufferText("");
    setVoiceBlockSize(Math.round(clampNumber(data.voiceBlockSize, 1600, 4000, 2000)));
    setVoiceRecognitionModel(getSavedVoiceRecognitionModel(data.voiceRecognitionModel));
    setVoiceInputMode(loadSavedVoiceInputMode(data));
    setSelectedMixerInputDeviceIndex(loadSavedMixerInputDeviceIndex(data));
    setNextLineAdvanceMs(Number(data.nextLineAdvanceMs) || 300);
    setConsecutiveConfirmCount([1, 2, 3].includes(Number(data.consecutiveConfirmCount)) ? Number(data.consecutiveConfirmCount) : 1);
    setPreviewState(nextPreviewState);
    const nextProgramSnapshot = hydrateProgramSnapshotFromSavedState(data);
    setProgramSnapshot(nextProgramSnapshot?.mode === "slideGroupTitle" ? null : nextProgramSnapshot);
    setMusicState(normalizeMusicState(data.music));
    setCurrentSequenceIndex(data.currentSequenceIndex || 1);

    const nextForm = createSongForm(nextSelectedSong, normalizedLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setActiveResource("songs");
    setShowAddSongMenu(false);
    setShowJiyanPanel(false);
    setShowSongEditModal(false);
    clearVoiceRecognition();
  }

  function buildCurrentProjectSaveSnapshot() {
    const nextSongs = commitDraftSongToSongs(songs, { allowOutsideModal: true });
    const nextSlideGroups = commitSlideDraftToGroups(slideGroups);
    const maskedWorkspaceState = maskDeferredTextInWorkspace(
      buildPersistedState(nextSongs, nextSlideGroups, editingSlideIndex),
      previewTextTransactionRef.current
    );
    const workspaceState = createPersistableWorkspaceState(maskedWorkspaceState);
    return {
      projectId: currentProjectId,
      workspaceState,
      signature: createProjectContentSignature(workspaceState)
    };
  }

  function updateProjectSaveSnapshot(workspaceState, projectId = currentProjectId) {
    const maskedWorkspaceState = maskDeferredTextInWorkspace(
      workspaceState,
      previewTextTransactionRef.current
    );
    const persistableWorkspaceState = createPersistableWorkspaceState(maskedWorkspaceState);
    const snapshot = {
      projectId,
      workspaceState: persistableWorkspaceState,
      signature: createProjectContentSignature(persistableWorkspaceState)
    };
    projectSaveSnapshotRef.current = snapshot;
    return snapshot;
  }

  function ensureDirtySaveCoordinator() {
    if (dirtySaveCoordinatorRef.current) return dirtySaveCoordinatorRef.current;

    const statusText = {
      pending: "待保存",
      saving: "保存中",
      saved: "已保存",
      failed: "保存失败"
    };
    dirtySaveCoordinatorRef.current = createDirtySaveCoordinator({
      debounceMs: DEFAULT_AUTOSAVE_DEBOUNCE_MS,
      getSnapshot: () => projectSaveSnapshotRef.current,
      onStatusChange: (status) => setSaveStatusText(statusText[status] || "保存失败"),
      save: async (snapshot) => {
        if (!snapshot) return;
        localStorage.setItem("lyricsProjectionState", JSON.stringify(snapshot.workspaceState));
        if (snapshot.projectId && window.electronAPI?.saveProject) {
          console.log("[autosave] save-project start", { projectId: snapshot.projectId });
          const result = await window.electronAPI.saveProject({
            projectId: snapshot.projectId,
            projectData: createProjectDataFromWorkspace(snapshot.workspaceState)
          });
          if (!result?.ok) {
            throw new Error(result?.message || "保存项目失败");
          }
          if (result.project) setCurrentProject(result.project);
          if (typeof result.hasUndo === "boolean") setHasProjectUndo(result.hasUndo);
          console.log("[autosave] save-project complete", { projectId: snapshot.projectId });
        }
        projectContentBaselineRef.current = snapshot.signature;
      }
    });
    return dirtySaveCoordinatorRef.current;
  }

  function resetProjectPersistenceBaseline(workspaceState, projectId = currentProjectId) {
    const snapshot = updateProjectSaveSnapshot(workspaceState, projectId);
    persistenceProjectIdRef.current = projectId;
    projectContentBaselineRef.current = snapshot.signature;
    ensureDirtySaveCoordinator().reset();
  }

  function markProjectDirty(workspaceState = null) {
    const snapshot = workspaceState
      ? updateProjectSaveSnapshot(workspaceState)
      : projectSaveSnapshotRef.current;
    if (!snapshot || snapshot.signature === projectContentBaselineRef.current) return false;
    ensureDirtySaveCoordinator().markDirty();
    return true;
  }

  async function flushProjectSave() {
    await ensureDirtySaveCoordinator().flush();
  }

  async function saveIfDirty() {
    return ensureDirtySaveCoordinator().saveIfDirty();
  }

  const currentProjectSaveSnapshot = buildCurrentProjectSaveSnapshot();
  projectSaveSnapshotRef.current = currentProjectSaveSnapshot;
  ensureDirtySaveCoordinator();
  const handleProjectContentChange = useEffectEvent(() => {
    if (
      persistenceProjectIdRef.current !== currentProjectId
      || projectContentBaselineRef.current === null
    ) {
      resetProjectPersistenceBaseline(currentProjectSaveSnapshot.workspaceState, currentProjectId);
      return;
    }
    if (currentProjectSaveSnapshot.signature !== projectContentBaselineRef.current) {
      markProjectDirty();
    }
  });
  const handleAppCloseRequest = useEffectEvent(async () => {
    try {
      await commitPendingPreviewTextEdit({ flush: false });
      await flushProjectSave();
      await window.electronAPI.confirmAppClose?.({ ok: true });
    } catch (error) {
      console.error("退出前保存项目失败", error);
      setSaveStatusText("保存失败");
      await window.electronAPI.confirmAppClose?.({
        ok: false,
        message: error?.message || "退出前保存项目失败"
      });
    }
  });

  function renderSlideProjection(slide, displayMode, textStyles, stackStyle = null) {
    const title = slide?.title?.trim() || "";
    const content = slide?.content?.trim() || "";
    const image = normalizeSlideImage(slide?.image);
    const textElements = Array.isArray(slide?.textElements) ? slide.textElements : null;
    const showTitle = displayMode !== "contentOnly" && Boolean(title);
    const showContent = displayMode !== "titleOnly" && Boolean(content);

    return (
      <div className="projected-slide">
        {image.visible && image.src && (
          <img
            className="slide-page-image"
            src={image.src}
            alt=""
            style={{
              left: `${image.x}%`,
              top: `${image.y}%`,
              width: `${image.width}%`,
              opacity: image.opacity,
              transform: "translate(-50%, -50%)"
            }}
          />
        )}
        <div className="slide-content-layer">
          {textElements ? textElements.map((element, index) => {
            const elementStyle = {
              ...textStyles.content,
              ...(element?.style || {})
            };
            const xPercent = Number(elementStyle.xPercent ?? elementStyle.x);
            const yPercent = Number(
              elementStyle.yPercent ?? elementStyle.y ?? elementStyle.verticalPosition
            );
            return (
              <div
                key={element?.id || `slide-text-${index}`}
                className="projected-slide-text-element"
                style={{
                  position: "absolute",
                  left: `${Number.isFinite(xPercent) ? xPercent : 50}%`,
                  top: `${Number.isFinite(yPercent) ? yPercent : 58}%`,
                  transform: "translate(-50%, -50%)",
                  fontSize: getCanvasFontSize(resolveProjectionFontSize(
                    elementStyle,
                    defaultDisplayStyle.slideContent
                  )),
                  color: elementStyle.color || defaultDisplayStyle.slideContent.color,
                  fontFamily: elementStyle.fontFamily || defaultDisplayStyle.slideContent.fontFamily,
                  fontWeight: elementStyle.fontWeight,
                  lineHeight: elementStyle.lineHeight,
                  letterSpacing: elementStyle.letterSpacing,
                  textAlign: elementStyle.textAlign || elementStyle.align || "center",
                  whiteSpace: "pre-wrap"
                }}
              >
                {String(element?.text ?? "")}
              </div>
            );
          }) : (showTitle || showContent) && (
            <div style={stackStyle}>
              {showTitle && (
                <h1 className="projected-slide-title" style={textStyles.title}>{title}</h1>
              )}
              {showContent && (
                <p className="projected-slide-content" style={textStyles.content}>{content}</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  function getProjectionStateBackground(state) {
    if (state.snapshot?.background) {
      return normalizeBackground(state.snapshot.background);
    }

    if (state.snapshot?.mode === "songTitle" || state.snapshot?.mode === "lyric") {
      return normalizeBackground(state.snapshot?.song?.background);
    }

    if (state.snapshot?.mode === "slide") {
      return normalizeBackground(state.snapshot?.slide?.background);
    }

    if (state.snapshot?.mode === "countdown") {
      return normalizeBackground(state.snapshot?.countdownSettings?.background);
    }

    if (state.mode === "songTitle" || state.mode === "lyric") {
      if (state.externalSong) return emptyBackground;
      const baseSong = songs.find((candidate) => candidate.id === state.songId) || selectedSong;
      const song = baseSong?.id === songForm.id ? getEditableSong(baseSong) : baseSong;
      return normalizeBackground(song?.background);
    }

    if (state.mode === "slide") {
      const slide = getPreviewSlideSource({
        slideList: slides,
        previewSlideIndex: state.slideIndex,
        editingSlideIndex,
        slideForm,
        normalizeSlide: withNormalizedSlide
      });
      return normalizeBackground(slide?.background);
    }

    if (state.mode === "countdown") {
      return normalizeBackground(countdownSettings.background);
    }

    if (state.mode === "blank" && blankBackgroundMode === "last") {
      return normalizeBackground(lastProjectedBackground);
    }

    return emptyBackground;
  }

  function getProjectionStateRhythm(state) {
    const snapshotRhythm = state?.snapshot?.rhythm || null;

    return {
      enabled: ["lyric", "blank"].includes(state?.mode) && rhythmSettings.enabled,
      active: typeof snapshotRhythm?.active === "boolean"
        ? snapshotRhythm.active
        : isVoiceRhythmActive
    };
  }

  function getCurrentProgramProjectionState() {
    return {
      mode: projectionMode,
      songId: projectedSongId,
      lyricIndex: currentLyricIndex,
      lyricPageIndex: currentLyricPageIndex,
      lyricPageLineIndexes: currentLyricPageLineIndexes,
      lyricLines: currentLyricLines,
      lyricText: currentLyric,
      nextLyricText: nextLyric,
      slideIndex: liveSlideIndex,
      snapshot: programSnapshot
    };
  }

  function createBlankProgramState(previousState = getCurrentProgramProjectionState()) {
    const sourceState = previousState || getCurrentProgramProjectionState();

    return buildBlankProgramState({
      previousMode: sourceState?.mode || "blank",
      previousSnapshot: sourceState?.snapshot || null,
      fallbackBackground: getProjectionStateBackground(sourceState),
      fallbackRhythm: {
        enabled: rhythmSettings.enabled,
        active: isVoiceRhythmActive
      }
    });
  }

  function createProjectionStandbyState() {
    return buildBlankProgramState({
      previousMode: "blank",
      previousSnapshot: null,
      fallbackBackground: emptyBackground,
      fallbackRhythm: {
        enabled: rhythmSettings.enabled,
        active: false
      }
    });
  }

  function createProjectionStandbyPayload() {
    return createProjectorPayload(createProjectionStandbyState(), {
      showCountdownOverlay: false,
      music: normalizeMusicState({
        ...musicState,
        isPlaying: false,
        status: "paused"
      }),
      outputSettings,
      rhythmSettings
    });
  }

  function renderProjectionContent(state) {
    const snapshotSong = state.snapshot?.song || null;
    const snapshotSlide = state.snapshot?.slide || null;
    const baseSong = snapshotSong || state.externalSong || songs.find((candidate) => candidate.id === state.songId) || selectedSong;
    const song = snapshotSong || (baseSong?.id === songForm.id ? getEditableSong(baseSong) : baseSong);
    const resolvedDisplayStyle = state.snapshot?.displayStyle
      ? normalizeDisplayStyle(state.snapshot.displayStyle)
      : displayStyle;
    const resolvedTitleStyle = buildProjectionTextStyle(
      resolvedDisplayStyle.slideTitle,
      defaultDisplayStyle.slideTitle
    );
    const songTitleStackStyle = {
      ...buildProjectionStackStyle([
        {
          source: resolvedDisplayStyle.slideTitle,
          legacyPercentFallback: defaultDisplayStyle.slideTitle.verticalPosition
        }
      ]),
      gap: `${resolveProjectionGap(resolvedDisplayStyle.slideTitle)}px`
    };

    if (state.mode === "blank") return null;

    if (state.mode === "lyric") {
      const stateLyricLines = Array.isArray(state.lyricLines)
        ? state.lyricLines.filter(Boolean)
        : [];
      const hasStateLyricLines = stateLyricLines.length > 0;
      const programLyricLines = [];
      const hasProgramLyricLines = programLyricLines.length > 0;
      const lyricPages = getSongLyricPages(song);
      const explicitLineIndexes = Array.isArray(state.lineIndexes)
        ? state.lineIndexes
        : state.lyricPageLineIndexes;
      const lyricPageLineIndexes = Array.isArray(explicitLineIndexes)
        ? explicitLineIndexes
            .map((lineIndex) => Number(lineIndex))
            .filter((lineIndex) => Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex < (song?.lyrics?.length || 0))
        : [];
      const currentProgramLineIndexes =
        Array.isArray(currentLyricPageLineIndexes) &&
        state.songId === projectedSongId &&
        state.mode === "lyric"
          ? currentLyricPageLineIndexes
              .map((lineIndex) => Number(lineIndex))
              .filter((lineIndex) => Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex < (song?.lyrics?.length || 0))
          : [];
      const hasLyricPageIndex =
        Number.isInteger(state.lyricPageIndex) &&
        state.lyricPageIndex >= 0 &&
        state.lyricPageIndex < lyricPages.length;
      const hasFallbackLineIndexes = lyricPageLineIndexes.length > 0;
      const hasCurrentProgramLineIndexes = currentProgramLineIndexes.length > 0;
      const pageIndexPayload = hasLyricPageIndex
        ? getLyricPagePayload(song, state.lyricPageIndex)
        : null;
      const explicitLinePayload = hasFallbackLineIndexes
        ? getLyricPagePayload(
            song,
            -1,
            lyricPageLineIndexes,
            { preferFallbackLineIndexes: true, allowUnmatchedPageIndex: true }
          )
        : null;
      const currentProgramLinePayload = hasCurrentProgramLineIndexes
        ? getLyricPagePayload(
            song,
            -1,
            currentProgramLineIndexes,
            { preferFallbackLineIndexes: true, allowUnmatchedPageIndex: true }
          )
        : null;
      const resolvedLyricLines = hasStateLyricLines
        ? stateLyricLines
        : hasProgramLyricLines
          ? programLyricLines
          : hasFallbackLineIndexes && explicitLinePayload?.lyricLines?.length > 0
            ? explicitLinePayload.lyricLines
            : hasCurrentProgramLineIndexes && currentProgramLinePayload?.lyricLines?.length > 0
              ? currentProgramLinePayload.lyricLines
              : hasLyricPageIndex && pageIndexPayload?.lyricLines?.length > 0
                ? pageIndexPayload.lyricLines
            : [];
      const sideImage = hasLyricPageIndex && pageIndexPayload?.sideImage
        ? pageIndexPayload.sideImage
        : explicitLinePayload?.sideImage || currentProgramLinePayload?.sideImage || pageIndexPayload?.sideImage;
      const primaryLineIndex =
        hasStateLyricLines && Number.isInteger(state.lyricIndex)
        ? state.lyricIndex
        : hasProgramLyricLines
          ? currentLyricIndex
            : hasFallbackLineIndexes && explicitLinePayload
              ? explicitLinePayload.primaryLineIndex
              : hasCurrentProgramLineIndexes && currentProgramLinePayload
                ? currentProgramLinePayload.primaryLineIndex
                : hasLyricPageIndex && pageIndexPayload
                  ? pageIndexPayload.primaryLineIndex
                  : 0;
      const resolvedLyricPage =
        hasLyricPageIndex && pageIndexPayload?.lyricPage
          ? pageIndexPayload.lyricPage
          : state.songId === projectedSongId &&
              projectionMode === "lyric" &&
              currentLyricPageIndex >= 0 &&
              currentLyricPageIndex < lyricPages.length
            ? lyricPages[currentLyricPageIndex]
            : null;
      const {
        lyricBlockStyle,
        lyricSideLayoutBlockStyle,
        lyricSideLayoutInnerStyle,
        lyricLinesStyle,
        lyricMainStyle
      } = getLyricCanvasStyles(song, resolvedLyricPage);
      const lyricLines = resolvedLyricLines.length > 0
        ? resolvedLyricLines
        : [state.lyricText || song?.lyrics?.[primaryLineIndex] || ""].filter(Boolean);
      const useSideImageLayout = Boolean(sideImage && sideImage.position === "right");
      const blockClass = "projected-text";
      const mainClass = "main-lyric";
      const linesClassName = [
        "lyric-lines",
        "page-lines",
        lyricLines.length > 1 ? "multi-lines" : "single-line",
        useSideImageLayout ? "side-image-layout" : ""
      ].filter(Boolean).join(" ");

      if (useSideImageLayout) {
        const sideImageStyle = {
          width: `${sideImage.widthPercent}%`,
          height: `${sideImage.heightPercent}%`,
          left: `${sideImage.xPercent}%`,
          top: `${sideImage.yPercent}%`,
          transform: "translate(-50%, -50%)",
          objectFit: sideImage.objectFit
        };

        return (
          <div className="lyric-with-side-image">
            <div className={`${blockClass} lyric-left-zone`} style={lyricSideLayoutBlockStyle}>
              <div className={linesClassName} style={{ ...lyricSideLayoutInnerStyle, ...lyricLinesStyle }}>
                {lyricLines.map((line, index) => (
                  <div
                    key={`${primaryLineIndex}-${index}-${line}`}
                    className={`${mainClass} lyric-page-line`}
                    style={lyricMainStyle}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>
            <img className="lyric-side-image" src={sideImage.url} alt="" style={sideImageStyle} />
          </div>
        );
      }

      return (
        <div className={blockClass} style={lyricBlockStyle}>
          <div className={linesClassName} style={lyricLinesStyle}>
            {lyricLines.map((line, index) => (
              <div
                key={`${primaryLineIndex}-${index}-${line}`}
                className={`${mainClass} lyric-page-line`}
                style={lyricMainStyle}
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (state.mode === "slide") {
      const previewSlideIndex = Number.isInteger(state.slideIndex)
        ? state.slideIndex
        : currentSlideIndex;
      const liveSlide = getPreviewSlideSource({
        slideList: slides,
        previewSlideIndex,
        editingSlideIndex,
        slideForm,
        normalizeSlide: withNormalizedSlide
      });
      const slide = state.snapshot?.page || snapshotSlide || liveSlide;
      if (!slide) return null;
      const slideStyleSource = state.snapshot?.style || slide?.style || {};
      const slideTitleStyleSource = slideStyleSource.slideTitle || slideStyleSource.title || {};
      const slideContentStyleSource = slideStyleSource.slideContent || slideStyleSource.content || {};
      const slideDisplayStyleSource = state.snapshot?.displayStyle || {};
      const slideTextStyles = buildSlideTextStyles(
        slideStyleSource,
        defaultDisplayStyle,
        getCanvasFontSize
      );
      const slideStackStyle = {
        ...buildProjectionStackStyle([
          {
            source: slideTitleStyleSource,
            legacyPercentFallback: defaultDisplayStyle.slideTitle.verticalPosition
          },
          {
            source: slideContentStyleSource,
            legacyPercentFallback: defaultDisplayStyle.slideContent.verticalPosition
          },
          {
            source: slideDisplayStyleSource?.slideTitle,
            legacyPercentFallback: defaultDisplayStyle.slideTitle.verticalPosition
          },
          {
            source: slideDisplayStyleSource?.slideContent,
            legacyPercentFallback: defaultDisplayStyle.slideContent.verticalPosition
          }
        ]),
        gap: `${resolveProjectionGap(
          slideTitleStyleSource,
          slideContentStyleSource,
          slideDisplayStyleSource?.slideTitle,
          slideDisplayStyleSource?.slideContent
        )}px`
      };

      return renderSlideProjection(
        slide,
        slideDisplayMode,
        {
          ...slideTextStyles
        },
        slideStackStyle
      );
    }

    if (state.mode === "songTitle") {
      if (isDevEnvironment) {
        console.log("[title style render]", {
          mode: state?.mode,
          fontSize: resolvedTitleStyle?.fontSize,
          resolvedTitleStyle
        });
      }
      return (
        <div className="projected-song-title">
          <div style={songTitleStackStyle}>
            <h2 style={resolvedTitleStyle}>{song?.title || ""}</h2>
          </div>
        </div>
      );
    }

    if (state.mode === "countdown") {
      return (
        <div className="projected-countdown">
          <span>聚会即将开始</span>
          <strong>{countdownRemainingText}</strong>
          <p>请预备心，聚会即将开始</p>
        </div>
      );
    }

    return null;
  }

  function applyProgramProjectionState(nextProgramState) {
    if (nextProgramState.outputSettings) {
      setOutputSettings(normalizeOutputSettings(nextProgramState.outputSettings));
    }
    if (nextProgramState.rhythmSettings) {
      setRhythmSettings(
        normalizeRhythmSettings(nextProgramState.rhythmSettings)
      );
    }
    const nextProjectionMode = normalizeSlideProjectionMode(nextProgramState.mode || "blank");
    setProjectionMode(nextProjectionMode);
    setProjectedSongId(nextProgramState.songId ?? null);
    setCurrentLyricIndex(Number.isInteger(nextProgramState.lyricIndex) ? nextProgramState.lyricIndex : -1);
    setCurrentLyricPageIndex(
      Number.isInteger(nextProgramState.lyricPageIndex) ? nextProgramState.lyricPageIndex : -1
    );
    setCurrentLyricPageLineIndexes(
      Array.isArray(nextProgramState.lyricPageLineIndexes) ? nextProgramState.lyricPageLineIndexes : []
    );
    setCurrentLyricLines(Array.isArray(nextProgramState.lyricLines) ? nextProgramState.lyricLines : []);
    setCurrentLyric(typeof nextProgramState.lyricText === "string" ? nextProgramState.lyricText : "");
    setNextLyric(typeof nextProgramState.nextLyricText === "string" ? nextProgramState.nextLyricText : "");
    if (Number.isInteger(nextProgramState.slideIndex)) {
      setLiveSlideIndex(nextProgramState.slideIndex);
    }
    if (typeof nextProgramState.showCountdownOverlay === "boolean") {
      setShowCountdownOverlay(nextProgramState.showCountdownOverlay);
    }
    if (nextProgramState.music) {
      setMusicState(normalizeMusicState(nextProgramState.music));
    }
    setProgramSnapshot(
      nextProgramState.snapshot?.mode === "slideGroupTitle"
        ? null
        : nextProgramState.snapshot || null
    );
  }

  async function commitProgramState(nextProgramState, payloadOverrides = {}) {
    const activateProjectionContent = payloadOverrides.controlSource === "manual";
    const result = await submitProjectorProgramState(nextProgramState, {
      applyProgramState: applyProgramProjectionState,
      submitProjection: window.electronAPI?.submitProjection,
      extras: {
        showCountdownOverlay,
        music: normalizeMusicState(musicState),
        outputSettings,
        activateProjectionContent,
        ...payloadOverrides
      },
    });
    if (result?.success === true) {
      setHasSuccessfulProjectionOutput(true);
      setProjectionContentActive(true);
      return result;
    }
    if (["PROJECTION_SUPERSEDED", "PROJECTION_WAITING_FOR_USER"].includes(result?.code)) {
      return result;
    }
    setHasSuccessfulProjectionOutput(false);
    if (payloadOverrides.controlSource === "voice") {
      return result;
    }
    if (window.electronAPI?.showProjectionStatusDialog) {
      await window.electronAPI.showProjectionStatusDialog();
    } else if (result?.message) {
      window.alert(result.message);
    }
    return result;
  }

  // Retained as the emergency legacy renderer if the V5 surface cannot initialize.
  // eslint-disable-next-line no-unused-vars
  function renderProjectionCanvas(
    state,
    variant = "preview",
    className = "",
    showCountdownBadge = false,
    stageFillTarget = "unknown"
  ) {
    const isProjector = variant === "projector";
    const isConsoleMonitor = variant === "console";
    const viewportVariantClassName = isProjector
      ? "projector-only-screen"
      : isConsoleMonitor
        ? "console-projection-screen"
        : "preview-projector";
    const canvasClassName = [
      "projection-viewport",
      viewportVariantClassName,
      state.mode === "blank" ? "is-blank" : "",
      className
    ].filter(Boolean).join(" ");

    return (
      <ProjectionCanvas
        className={canvasClassName}
        stageFillTarget={stageFillTarget}
        isBlank={state.mode === "blank"}
        background={renderProjectionBackground(getProjectionStateBackground(state))}
        showCountdownBadge={showCountdownBadge && ["lyric", "slide"].includes(state.mode)}
        estimatedRemainingTime={estimatedRemainingTime}
      >
        {renderProjectionContent(state)}
      </ProjectionCanvas>
    );
  }

  function clearBlankTimer() {
    if (blankTimerRef.current) {
      window.clearTimeout(blankTimerRef.current);
      blankTimerRef.current = null;
    }
  }

  function findSongSequenceIndex(predicate) {
    return songProjectionSequence.findIndex(predicate);
  }

  function getSongTitleSequenceIndex(song) {
    const titleIndex = findSongSequenceIndex((item) =>
      item.kind === "songTitle" && item.songId === song.id
    );
    if (titleIndex >= 0) return titleIndex;

    const firstLyricIndex = findSongSequenceIndex((item) =>
      item.kind === "lyric" && item.songId === song.id && item.lyricPageIndex === 0
    );
    return firstLyricIndex > 0 ? firstLyricIndex - 1 : -1;
  }

  function getLyricSequenceIndex(song, lyricPageIndex) {
    const index = findSongSequenceIndex((item) =>
      item.kind === "lyric" && item.songId === song.id && item.lyricPageIndex === lyricPageIndex
    );
    return index >= 0 ? index : 0;
  }

  function getCurrentSongSequenceIndex() {
    if (projectionMode === "songTitle" && projectedSong) {
      return getSongTitleSequenceIndex(projectedSong);
    }

    if (projectionMode === "lyric" && projectedSong) {
      return getLyricSequenceIndex(projectedSong, currentLyricPageIndex);
    }

    const selectedSongIndex = findSongSequenceIndex((item) => item.songId === selectedSong?.id);
    return selectedSongIndex >= 0 ? selectedSongIndex : 0;
  }

  function getSongById(songId) {
    return songs.find((song) => song.id === songId) || selectedSong || songs[0];
  }

  function getSongDraft(currentSongs = songs, { allowOutsideModal = false } = {}) {
    if ((!showSongEditModal && !allowOutsideModal) || !songForm.id) return null;

    const existingSong = currentSongs.find((candidate) => candidate.id === songForm.id);
    if (!existingSong) return null;

    const lyrics = parseLyricsText(songForm.lyricsText);
    const defaultLinesPerPage = songFormDefaultLinesPerPage;

    return {
      ...existingSong,
      title: songForm.title.trim() || existingSong.title,
      tag: songForm.tag.trim() || "未分类",
      templateType: normalizeSongTemplateType(songForm.templateType),
      duration: songForm.duration.trim() || "--:--",
      defaultLinesPerPage,
      lyrics,
      lyricPages: normalizeLyricPages(lyrics, songFormLyricPages, defaultLinesPerPage),
      lyricStyle: songFormLyricStyle,
      followFollowingLyricPosition,
      background: normalizeBackground(songForm.background),
      lyricSideImage: songFormLyricSideImage,
      source: songForm.source || existingSong.source || undefined,
      externalId: songForm.externalId ?? existingSong.externalId ?? undefined
    };
  }

  function commitDraftSongToSongs(currentSongs = songs, options) {
    const draftSong = getSongDraft(currentSongs, options);
    if (!draftSong) return currentSongs;

    return currentSongs.map((song) =>
      song.id === draftSong.id ? draftSong : song
    );
  }

  function getEditableSong(song) {
    if (!song || song.id !== songForm.id) return song;

    return getSongDraft(songs) || song;
  }

  function getLiveSongForVoiceProjection(songId) {
    const baseSong = getSongById(songId);
    if (!baseSong) return null;

    if (songForm?.id === songId) {
      return {
        ...baseSong,
        ...songForm,
        defaultLinesPerPage: songFormDefaultLinesPerPage,
        lyrics: songFormLyrics,
        lyricPages: songFormLyricPages,
        lyricStyle: songFormLyricStyle,
        followFollowingLyricPosition,
        background: normalizeBackground(songForm.background),
        lyricSideImage: songFormLyricSideImage
      };
    }

    return getEditableSong(baseSong) || baseSong;
  }

  function getSongLyricPages(song) {
    return normalizeLyricPages(
      song?.lyrics || [],
      song?.lyricPages,
      normalizeLyricsLinesPerScreen(song?.defaultLinesPerPage ?? lyricsLinesPerScreen)
    );
  }

  function getEffectiveLyricSideImage(song, lyricPage) {
    const pageSideImage = normalizeLyricSideImage(lyricPage?.sideImage);
    if (pageSideImage.enabled && pageSideImage.url) {
      return pageSideImage;
    }

    const songSideImage = getSongLevelLyricSideImage(song);
    if (songSideImage.enabled && songSideImage.url) {
      return songSideImage;
    }

    return null;
  }

  function getLyricPagePayload(song, pageIndex, fallbackLineIndexes = [], options = {}) {
    const { preferFallbackLineIndexes = false, allowUnmatchedPageIndex = false } = options;
    const lyricPages = getSongLyricPages(song);
    const safeFallbackLineIndexes = Array.isArray(fallbackLineIndexes)
      ? Array.from(new Set(
          fallbackLineIndexes
            .map((lineIndex) => Number(lineIndex))
            .filter((lineIndex) => Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex < (song?.lyrics?.length || 0))
        )).sort((left, right) => left - right)
      : [];
    const requestedPageIndex = Number(pageIndex);
    const safePageIndex = lyricPages.length > 0
      ? allowUnmatchedPageIndex && requestedPageIndex < 0
        ? -1
        : Math.min(Math.max(requestedPageIndex || 0, 0), lyricPages.length - 1)
      : -1;
    const pageLineIndexesFromSong =
      safePageIndex >= 0 && Array.isArray(lyricPages[safePageIndex]?.lineIndexes)
        ? lyricPages[safePageIndex].lineIndexes
        : [];
    const pageLineIndexes =
      preferFallbackLineIndexes && safeFallbackLineIndexes.length > 0
        ? safeFallbackLineIndexes
        : pageLineIndexesFromSong.length > 0
          ? pageLineIndexesFromSong
          : safeFallbackLineIndexes.length > 0
            ? safeFallbackLineIndexes
            : [Math.min(Math.max(Number(pageIndex) || 0, 0), Math.max((song?.lyrics?.length || 1) - 1, 0))];
    const lyricLines = pageLineIndexes
      .map((lineIndex) => song?.lyrics?.[lineIndex] || "")
      .filter(Boolean);
    const primaryLineIndex = pageLineIndexes[0] ?? 0;
    const lyricPage = safePageIndex >= 0 ? lyricPages[safePageIndex] : null;

    return {
      lyricPages,
      lyricPage,
      pageIndex: safePageIndex,
      pageLineIndexes,
      lyricLines,
      primaryLineIndex,
      sideImage: getEffectiveLyricSideImage(song, lyricPage),
      hasPageSideImage: Boolean(normalizeLyricSideImage(lyricPage?.sideImage).enabled && normalizeLyricSideImage(lyricPage?.sideImage).url),
      lyricText: lyricLines[0] || "",
      nextLyricText: lyricLines[1] || song?.lyrics?.[primaryLineIndex + 1] || ""
    };
  }

  function getLyricPagePayloadByLineIndex(song, lyricIndex) {
    const safeLineIndex = getSafeLyricIndex(song, lyricIndex);
    const pageIndex = findLyricPageIndexByLineIndex(song, safeLineIndex);

    if (pageIndex >= 0) {
      return getLyricPagePayload(song, pageIndex);
    }

    return getLyricPagePayload(song, -1, [safeLineIndex], {
      preferFallbackLineIndexes: true,
      allowUnmatchedPageIndex: true
    });
  }

  function getSafeSlideIndex(index) {
    return getSafeSlideIndexFromList(slides, index);
  }

  function buildSlidePreviewState(
    index,
    {
      slideList = slides,
      previewEditingSlideIndex = editingSlideIndex,
      previewSlideForm = slideForm
    } = {}
  ) {
    const safeIndex = getSafeSlideIndexFromList(slideList, index);
    const slide = getPreviewSlideSource({
      slideList,
      previewSlideIndex: safeIndex,
      editingSlideIndex: previewEditingSlideIndex,
      slideForm: previewSlideForm,
      normalizeSlide: withNormalizedSlide
    });

    if (!slide) {
      return {
        mode: "blank",
        explicitlyCleared: true,
        songId: null,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null
      };
    }

    return buildSlideProgramState({
      slide,
      slideIndex: safeIndex,
      background: cloneProjectionData(slide.background || emptyBackground),
      style: cloneProjectionData(slide.style || {}),
      displayStyle: cloneProjectionData(slide.style || {}),
      now: () => 0
    });
  }

  function createSlideDraft(slide) {
    return buildSlideDraft(slide || createDefaultSlide(), withNormalizedSlide);
  }

  function commitSlideDraftToGroups(groupList, slideIndex = editingSlideIndex, draft = slideForm) {
    const slideList = flattenSlideGroups(groupList);
    if (slideList.length === 0) return groupList;

    const nextSlides = saveSlideDraftToList(slideList, slideIndex, draft, withNormalizedSlide);
    if (nextSlides === slideList) {
      return groupList;
    }

    const safeIndex = getSafeSlideIndexFromList(nextSlides, slideIndex);
    return replaceSlideAtFlatIndex(groupList, safeIndex, nextSlides[safeIndex], withNormalizedSlide);
  }

  function loadSlideIntoEditor(nextSlideList, nextIndex, nextMode = "selected", groupList = slideGroups) {
    const safeIndex = getSafeSlideIndexFromList(nextSlideList, nextIndex);
    const nextLocation = getGroupPageForFlatSlideIndex(groupList, safeIndex);
    setCurrentSlideIndex(safeIndex);
    setEditingSlideIndex(safeIndex);
    setSlideEditMode(nextMode);
    setSlideForm(createSlideDraft(nextSlideList[safeIndex]));
    setSelectedSlideGroupId(groupList[nextLocation.groupIndex]?.id || null);
    return safeIndex;
  }

  function selectSlideForEditing(index, nextMode = "selected", { openEditor = true } = {}) {
    if (slides.length === 0) return null;
    const previousIndex = editingSlideIndexRef.current;
    const previousSlideForm = slideFormRef.current;
    const safeIndex = getSafeSlideIndex(index);
    const nextSlides = saveSlideDraftToList(slides, previousIndex, previousSlideForm, withNormalizedSlide);
    const nextSlideGroups = nextSlides === slides
      ? slideGroups
      : replaceSlideAtFlatIndex(slideGroups, previousIndex, nextSlides[previousIndex], withNormalizedSlide);
    const nextSlide = nextSlides[safeIndex];
    const nextSlideForm = createSlideDraft(nextSlide);

    if (nextSlides !== slides) {
      setSlideGroups(nextSlideGroups);
    }

    setActiveResource("slides");
    if (openEditor) {
      setShowSlideEditor(true);
      setPreviewPositionEditing(true);
      setSelectedPreviewNodeId(null);
      setEditingPreviewNodeId(null);
    }
    setKeyboardControlMode("slides");
    setCurrentSlideIndex(safeIndex);
    setEditingSlideIndex(safeIndex);
    setSlideEditMode(nextMode);
    setSlideForm(nextSlideForm);
    setSelectedSlideGroupId(
      nextSlideGroups[getGroupPageForFlatSlideIndex(nextSlideGroups, safeIndex).groupIndex]?.id || null
    );
    console.log("[slide select sync fixed]", JSON.stringify({
      previousIndex,
      nextIndex: safeIndex,
      currentSlideIndexAfter: safeIndex,
      editingSlideIndexShouldBe: safeIndex,
      editSlideIndexShouldBe: safeIndex,
      nextSlideTitle: nextSlide?.title || ""
    }));

    return {
      slideList: nextSlides,
      slideGroups: nextSlideGroups,
      selectedSlideIndex: safeIndex,
      editingSlideIndex: safeIndex,
      slideForm: nextSlideForm
    };
  }

  function buildSongTitlePreviewState(songOrId) {
    const song = typeof songOrId === "object"
      ? songOrId
      : getEditableSong(getSongById(songOrId));

    if (!song) {
      return {
        mode: "blank",
        explicitlyCleared: true,
        songId: null,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null
      };
    }

    return buildSongTitleProgramState({
      song,
      displayStyle,
      now: () => 0
    });
  }

  function buildSongLyricPreviewState(song, pageIndex = 0, fallbackLineIndexes = [], explicitLyricLines = []) {
    const pagePayload = getLyricPagePayload(song, pageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: Array.isArray(fallbackLineIndexes) && fallbackLineIndexes.length > 0,
      allowUnmatchedPageIndex: Number(pageIndex) < 0
    });
    const lyricLines = Array.isArray(explicitLyricLines) && explicitLyricLines.length > 0
      ? explicitLyricLines.filter(Boolean)
      : pagePayload.lyricLines;

    return buildLyricProgramState({
      song,
      pagePayload,
      lyricLines,
      displayStyle,
      rhythm: {
        enabled: rhythmSettings.enabled,
        active: isVoiceRhythmActive
      },
      now: () => 0
    });
  }

  function buildDefaultSongPreviewState(song) {
    if (showSongTitlePage) {
      return buildSongTitlePreviewState(song.id);
    }

    return buildSongLyricPreviewState(song, 0);
  }

  function buildPreviewStateForSong(song, preferredMode = null) {
    if (!song) {
      return {
        mode: "blank",
        songId: null,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null
      };
    }

    if (preferredMode === "songTitle") {
      return buildSongTitlePreviewState(song.id);
    }

    if (preferredMode === "lyric") {
      return buildSongLyricPreviewState(song, 0);
    }

    if (previewState.mode === "songTitle" && previewState.songId === song.id) {
      return buildSongTitlePreviewState(song.id);
    }

    if (previewState.mode === "lyric" && previewState.songId === song.id) {
      return buildSongLyricPreviewState(
        song,
        previewState.lyricPageIndex ?? 0,
        previewState.lyricPageLineIndexes,
        previewState.lyricLines
      );
    }

    if (projectionMode === "songTitle" && projectedSongId === song.id) {
      return buildSongTitlePreviewState(song.id);
    }

    if (projectionMode === "lyric" && projectedSongId === song.id) {
      return buildSongLyricPreviewState(
        song,
        currentLyricPageIndex,
        currentLyricPageLineIndexes,
        currentLyricLines
      );
    }

    return buildDefaultSongPreviewState(song);
  }

  function updateDisplayStyle(section, field, value) {
    setDisplayStyle((oldStyle) => {
      const nextSectionStyle = {
        ...oldStyle[section],
        [field]: value
      };
      if (isDevEnvironment && section === "slideTitle" && field === "fontSize") {
        console.log("[title font size change]", {
          nextFontSize: Number(nextSectionStyle.fontSize),
          nextTitleStyle: nextSectionStyle
        });
      }
      return {
        ...oldStyle,
        [section]: nextSectionStyle
      };
    });
  }

  function getPreviewProjectionElementTarget(payload = {}) {
    const adapterKey = payload?.adapterKey || "";
    const adapterMatch = /^(lyric|slide)-element:(.+)$/.exec(adapterKey);
    const scope = adapterMatch?.[1]
      || (effectivePreviewState.mode === "lyric" ? "lyric" : effectivePreviewState.mode === "slide" ? "slide" : "");
    const elementId = payload?.elementId || adapterMatch?.[2] || "";
    if (!elementId) return null;

    if (scope === "lyric" && effectivePreviewState.mode === "lyric") {
      const pageIndex = Number(effectivePreviewState.lyricPageIndex);
      const songId = effectivePreviewState.songId;
      const sourceSong = songForm.id === songId
        ? {
            id: songId,
            lyricPages: songFormLyricPages,
            globalElements: songFormGlobalElements
          }
        : songs.find((song) => song.id === songId);
      const page = Number.isInteger(pageIndex) ? sourceSong?.lyricPages?.[pageIndex] : null;
      if (!page) return null;
      const globalElements = normalizeSongGlobalElements(sourceSong?.globalElements, { songId });
      const composedElements = composeLyricProjectionElements(
        { ...sourceSong, id: songId, globalElements },
        page
      );
      if (!getProjectionElementById(composedElements, elementId)) return null;
      const elementLayer = payload?.elementLayer === "song-global"
        || globalElements.some((element) => element.id === elementId)
        ? "song-global"
        : "page";
      const element = getProjectionElementById(
        elementLayer === "song-global" ? globalElements : page.elements,
        elementId
      );
      return element ? {
        type: "projection-element",
        scope: "lyric",
        songId,
        pageIndex,
        pageId: page.id,
        elementId,
        elementType: element.type,
        elementLayer
      } : null;
    }

    if (scope === "slide" && effectivePreviewState.mode === "slide") {
      const slideIndex = Number(effectivePreviewState.slideIndex);
      const slide = slideIndex === editingSlideIndexRef.current
        ? slideFormRef.current
        : slides[slideIndex];
      const element = getProjectionElementById(slide?.elements, elementId);
      return element ? {
        type: "projection-element",
        scope: "slide",
        slideId: slide.id,
        slideIndex,
        elementId,
        elementType: element.type,
        elementLayer: "page"
      } : null;
    }

    return null;
  }

  function updatePreviewProjectionElement(target, patch) {
    if (!target?.elementId) return false;
    if (target.scope === "lyric") {
      if (target.elementLayer === "song-global") {
        const updateGlobalElements = (elements) => replaceProjectionElement(
          normalizeSongGlobalElements(elements, { songId: target.songId }),
          target.elementId,
          patch
        );
        setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
          ? { ...song, globalElements: updateGlobalElements(song.globalElements) }
          : song
        ));
        setSongForm((currentForm) => currentForm.id === target.songId
          ? { ...currentForm, globalElements: updateGlobalElements(currentForm.globalElements) }
          : currentForm
        );
        return true;
      }
      const updatePages = (pages) => {
        if (!Array.isArray(pages)) return pages;
        const updatedPages = pages.map((page, index) => index === target.pageIndex && page?.id === target.pageId
          ? {
              ...page,
              elements: replaceProjectionElement(page.elements, target.elementId, patch)
            }
          : page);
        const updatedSourcePage = updatedPages[target.pageIndex];
        const primaryTextElement = getPrimaryLyricTextElement(updatedSourcePage?.elements);
        if (
          !followFollowingLyricPosition
          || target.elementType !== "text"
          || primaryTextElement?.id !== target.elementId
        ) {
          return updatedPages;
        }
        return synchronizePrimaryLyricTextElementLayout(updatedPages, updatedSourcePage);
      };
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? { ...song, lyricPages: updatePages(song.lyricPages) }
        : song
      ));
      setSongForm((currentForm) => currentForm.id === target.songId
        ? { ...currentForm, lyricPages: updatePages(currentForm.lyricPages) }
        : currentForm
      );
      return true;
    }

    if (target.scope === "slide") {
      const source = target.slideIndex === editingSlideIndexRef.current
        ? slideFormRef.current
        : slides[target.slideIndex];
      if (!source || source.id !== target.slideId) return false;
      const nextElements = replaceProjectionElement(source.elements, target.elementId, patch);
      if (nextElements === source.elements) return false;
      const nextSlide = { ...source, elements: nextElements };
      if (target.slideIndex === editingSlideIndexRef.current) {
        slideFormRef.current = nextSlide;
        setSlideForm(nextSlide);
      }
      setSlideGroups((currentGroups) => replaceSlideAtFlatIndex(
        currentGroups,
        target.slideIndex,
        nextSlide,
        withNormalizedSlide
      ));
      return true;
    }

    return false;
  }

  function replacePreviewProjectionPageElements(target, elements) {
    if (!target || !Array.isArray(elements)) return false;
    if (target.scope === "lyric") {
      const updatePages = (pages) => Array.isArray(pages)
        ? pages.map((page, index) => index === target.pageIndex && page?.id === target.pageId
          ? { ...page, elements }
          : page)
        : pages;
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? { ...song, lyricPages: updatePages(song.lyricPages) }
        : song
      ));
      setSongForm((currentForm) => currentForm.id === target.songId
        ? { ...currentForm, lyricPages: updatePages(currentForm.lyricPages) }
        : currentForm
      );
      return true;
    }
    if (target.scope === "slide") {
      const source = target.slideIndex === editingSlideIndexRef.current
        ? slideFormRef.current
        : slides[target.slideIndex];
      if (!source || source.id !== target.slideId) return false;
      const nextSlide = { ...source, elements };
      if (target.slideIndex === editingSlideIndexRef.current) {
        slideFormRef.current = nextSlide;
        setSlideForm(nextSlide);
      }
      setSlideGroups((currentGroups) => replaceSlideAtFlatIndex(
        currentGroups,
        target.slideIndex,
        nextSlide,
        withNormalizedSlide
      ));
      return true;
    }
    return false;
  }

  function getActiveProjectionPageTarget() {
    if (effectivePreviewState.mode === "lyric") {
      const pageIndex = Number(effectivePreviewState.lyricPageIndex);
      const songId = effectivePreviewState.songId;
      const sourceSong = songForm.id === songId
        ? {
            id: songId,
            lyricPages: songFormLyricPages,
            globalElements: songFormGlobalElements
          }
        : songs.find((song) => song.id === songId);
      const page = Number.isInteger(pageIndex) ? sourceSong?.lyricPages?.[pageIndex] : null;
      return page ? {
        scope: "lyric",
        songId,
        pageIndex,
        pageId: page.id,
        elements: page.elements,
        globalElements: normalizeSongGlobalElements(sourceSong?.globalElements, { songId })
      } : null;
    }
    if (effectivePreviewState.mode === "slide") {
      const slideIndex = Number(effectivePreviewState.slideIndex);
      const slide = slideIndex === editingSlideIndexRef.current
        ? slideFormRef.current
        : slides[slideIndex];
      return slide ? {
        scope: "slide",
        slideId: slide.id,
        slideIndex,
        elements: slide.elements
      } : null;
    }
    return null;
  }

  async function handleAddProjectionImages() {
    if (!currentProjectId) {
      alert("请先保存项目，再添加图片。");
      return;
    }
    const target = getActiveProjectionPageTarget();
    if (!target) {
      alert("请先在 Preview 选择歌词页或幻灯片页。");
      return;
    }
    const result = await window.electronAPI?.selectProjectionImages?.(currentProjectId);
    if (!result?.ok) {
      alert(result?.message || "选择图片失败");
      return;
    }
    if (result.canceled || !Array.isArray(result.images) || result.images.length === 0) return;
    if (target.scope === "lyric" && projectionImageScope === "song-global") {
      const nextGlobalElements = appendImageElements(
        target.globalElements,
        result.images,
        { resourceId: `${target.songId}-global` }
      );
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? { ...song, globalElements: nextGlobalElements }
        : song
      ));
      setSongForm((currentForm) => currentForm.id === target.songId
        ? { ...currentForm, globalElements: nextGlobalElements }
        : currentForm
      );
      const addedElement = nextGlobalElements.at(-1);
      setPreviewPositionEditing(true);
      setSelectedPreviewNodeId(addedElement?.id || null);
      setEditingPreviewNodeId(null);
      return;
    }
    const resourceId = target.pageId || target.slideId;
    const nextElements = appendImageElements(target.elements, result.images, { resourceId });
    if (!replacePreviewProjectionPageElements(target, nextElements)) return;
    const addedElement = nextElements.at(-1);
    setPreviewPositionEditing(true);
    setSelectedPreviewNodeId(addedElement?.id || null);
    setEditingPreviewNodeId(null);
  }

  function handleDeleteSelectedProjectionImage() {
    const target = getPreviewProjectionElementTarget({ elementId: selectedPreviewNodeId });
    if (!target || target.elementType !== "image") return;
    if (target.scope === "lyric" && target.elementLayer === "song-global") {
      const removeGlobalElement = (elements) => removeProjectionElement(
        normalizeSongGlobalElements(elements, { songId: target.songId }),
        target.elementId
      );
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? { ...song, globalElements: removeGlobalElement(song.globalElements) }
        : song
      ));
      setSongForm((currentForm) => currentForm.id === target.songId
        ? { ...currentForm, globalElements: removeGlobalElement(currentForm.globalElements) }
        : currentForm
      );
      setSelectedPreviewNodeId(null);
      setEditingPreviewNodeId(null);
      return;
    }
    const activePage = getActiveProjectionPageTarget();
    if (!activePage) return;
    const nextElements = removeProjectionElement(activePage.elements, target.elementId);
    if (!replacePreviewProjectionPageElements(activePage, nextElements)) return;
    setSelectedPreviewNodeId(null);
    setEditingPreviewNodeId(null);
  }

  function handleSyncSelectedProjectionImageToSong() {
    const target = getPreviewProjectionElementTarget({ elementId: selectedPreviewNodeId });
    if (
      !target
      || target.scope !== "lyric"
      || target.elementType !== "image"
      || target.elementLayer !== "page"
    ) return false;
    const activePage = getActiveProjectionPageTarget();
    if (
      !activePage
      || activePage.scope !== "lyric"
      || activePage.songId !== target.songId
      || activePage.pageId !== target.pageId
    ) return false;
    const promoted = promotePageImageToSongGlobal({
      songId: target.songId,
      globalElements: activePage.globalElements,
      pageElements: activePage.elements,
      elementId: target.elementId
    });
    if (!promoted) return false;
    const updatePages = (pages) => Array.isArray(pages)
      ? pages.map((page, index) => index === target.pageIndex && page?.id === target.pageId
        ? { ...page, elements: promoted.pageElements }
        : page)
      : pages;
    setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
      ? {
          ...song,
          globalElements: promoted.globalElements,
          lyricPages: updatePages(song.lyricPages)
        }
      : song
    ));
    setSongForm((currentForm) => currentForm.id === target.songId
      ? {
          ...currentForm,
          globalElements: promoted.globalElements,
          lyricPages: updatePages(currentForm.lyricPages)
        }
      : currentForm
    );
    setPreviewPositionEditing(true);
    setSelectedPreviewNodeId(promoted.globalElementId);
    setEditingPreviewNodeId(null);
    return true;
  }

  function updatePreviewSlideTextElement(target, patch) {
    const source = target?.slideIndex === editingSlideIndexRef.current
      ? slideFormRef.current
      : slides[target?.slideIndex];
    if (!source || source.id !== target?.slideId || !target?.textElementId) return false;
    const canonicalElement = getProjectionElementById(source.elements, target.textElementId);
    const canonicalSlide = canonicalElement
      ? {
          ...source,
          elements: replaceProjectionElement(source.elements, target.textElementId, patch)
        }
      : source;
    const nextSlide = replaceSlideTextElement(canonicalSlide, target.textElementId, patch);
    if (nextSlide === source) return false;
    if (target.slideIndex === editingSlideIndexRef.current) {
      slideFormRef.current = nextSlide;
      setSlideForm(nextSlide);
    }
    setSlideGroups((currentGroups) => replaceSlideAtFlatIndex(
      currentGroups,
      target.slideIndex,
      nextSlide,
      withNormalizedSlide
    ));
    return true;
  }

  function updateSlideTextElementStyle(textElementId, field, value) {
    return updatePreviewSlideTextElement({
      slideId: slideFormRef.current?.id,
      slideIndex: editingSlideIndexRef.current,
      textElementId
    }, {
      style: { [field]: value }
    });
  }

  function getPreviewTextTarget(adapterKey) {
    const projectionElementTarget = getPreviewProjectionElementTarget({ adapterKey });
    if (projectionElementTarget?.elementType === "text") return projectionElementTarget;
    if (adapterKey === "lyric" && effectivePreviewState.mode === "lyric") {
      const pageIndex = Number(effectivePreviewState.lyricPageIndex);
      return Number.isInteger(pageIndex) && pageIndex >= 0
        ? { songId: effectivePreviewState.songId, pageIndex }
        : null;
    }
    const textElementId = parseSlideTextAdapterKey(adapterKey);
    if (textElementId && effectivePreviewState.mode === "slide") {
      const slideIndex = Number(effectivePreviewState.slideIndex);
      const slide = Number.isInteger(slideIndex) ? slides[slideIndex] : null;
      return slide && getSlideTextElementById(slide, textElementId)
        ? { slideId: slide.id, slideIndex, textElementId }
        : null;
    }
    if (["song-title", "song-tag"].includes(adapterKey) && effectivePreviewState.mode === "songTitle") {
      return effectivePreviewState.songId !== null
        ? { songId: effectivePreviewState.songId }
        : null;
    }
    return null;
  }

  function readPreviewLyricText(target) {
    const baseSong = songs.find((song) => song.id === target?.songId);
    if (!baseSong) return "";
    const lyrics = songForm.id === target.songId ? songFormLyrics : baseSong.lyrics || [];
    const pages = songForm.id === target.songId ? songFormLyricPages : baseSong.lyricPages || [];
    const page = pages[target.pageIndex];
    return (Array.isArray(page?.lineIndexes) ? page.lineIndexes : [])
      .map((lineIndex) => lyrics[lineIndex] || "")
      .filter(Boolean)
      .join("\n");
  }

  function applyPreviewLyricText(target, nextText) {
    const baseSong = songs.find((song) => song.id === target?.songId);
    if (!baseSong) return false;
    const sourceLyrics = songForm.id === target.songId ? songFormLyrics : baseSong.lyrics || [];
    const sourcePages = songForm.id === target.songId ? songFormLyricPages : baseSong.lyricPages || [];
    const replacement = replaceLyricPageText({
      lyrics: sourceLyrics,
      pages: sourcePages,
      pageIndex: target.pageIndex,
      text: nextText
    });
    const nextSong = {
      ...baseSong,
      lyrics: replacement.lyrics,
      lyricPages: replacement.pages
    };
    setSongs((currentSongs) => currentSongs.map((song) =>
      song.id === target.songId ? nextSong : song
    ));
    setSongForm((currentForm) => currentForm.id === target.songId
      ? {
          ...currentForm,
          lyricsText: replacement.lyrics.join("\n"),
          lyricPages: replacement.pages
        }
      : currentForm
    );
    setPreviewState((currentPreview) => {
      if (
        currentPreview.mode !== "lyric"
        || currentPreview.songId !== target.songId
        || currentPreview.lyricPageIndex !== target.pageIndex
      ) {
        return currentPreview;
      }
      const pageLineIndexes = replacement.pages[target.pageIndex]?.lineIndexes || [];
      const lyricLines = pageLineIndexes
        .map((lineIndex) => replacement.lyrics[lineIndex] || "")
        .filter(Boolean);
      const lastLineIndex = pageLineIndexes.at(-1);
      return {
        ...currentPreview,
        lyricIndex: pageLineIndexes[0] ?? currentPreview.lyricIndex,
        lineIndexes: pageLineIndexes,
        lyricPageLineIndexes: pageLineIndexes,
        lyricLines,
        lyricText: lyricLines[0] || "",
        nextLyricText: lyricLines[1]
          || (Number.isInteger(lastLineIndex) ? replacement.lyrics[lastLineIndex + 1] : "")
          || ""
      };
    });
    return true;
  }

  function capturePreviewLyricPersistedValue(target) {
    const baseSong = songs.find((song) => song.id === target?.songId);
    return {
      lyrics: cloneProjectionData(songForm.id === target?.songId ? songFormLyrics : baseSong?.lyrics || []),
      lyricPages: cloneProjectionData(songForm.id === target?.songId ? songFormLyricPages : baseSong?.lyricPages || [])
    };
  }

  function createSlideTextElementAdapter() {
    return {
      read(target) {
        const source = target?.slideIndex === editingSlideIndexRef.current
          ? slideFormRef.current
          : slides[target?.slideIndex];
        return String(getSlideTextElementById(source, target?.textElementId)?.text ?? "");
      },
      apply(target, nextText) {
        return updatePreviewSlideTextElement(target, { text: nextText });
      },
      capturePersisted(target) {
        return this.read(target);
      }
    };
  }

  const projectionTextElementAdapter = {
    read(target) {
      if (target?.scope === "lyric") {
        const pages = songForm.id === target.songId
          ? songFormLyricPages
          : songs.find((song) => song.id === target.songId)?.lyricPages;
        return String(getProjectionElementById(pages?.[target.pageIndex]?.elements, target.elementId)?.text ?? "");
      }
      const slide = target?.slideIndex === editingSlideIndexRef.current
        ? slideFormRef.current
        : slides[target?.slideIndex];
      return String(getProjectionElementById(slide?.elements, target?.elementId)?.text ?? "");
    },
    apply(target, nextText) {
      if (target?.scope === "lyric" && !applyPreviewLyricText(target, nextText)) return false;
      return updatePreviewProjectionElement(target, { text: nextText });
    },
    capturePersisted(target) {
      return target?.scope === "lyric"
        ? capturePreviewLyricPersistedValue(target)
        : this.read(target);
    }
  };

  function createSongTextAdapter(field) {
    return {
      read(target) {
        if (songForm.id === target?.songId) return String(songForm[field] ?? "");
        return String(songs.find((song) => song.id === target?.songId)?.[field] ?? "");
      },
      apply(target, nextText) {
        if (!target?.songId) return false;
        setSongs((currentSongs) => currentSongs.map((song) =>
          song.id === target.songId ? { ...song, [field]: nextText } : song
        ));
        setSongForm((currentForm) => currentForm.id === target.songId
          ? { ...currentForm, [field]: nextText }
          : currentForm
        );
        return true;
      },
      capturePersisted(target) {
        return this.read(target);
      }
    };
  }

  const previewTextAdapters = {
    lyric: {
      read: readPreviewLyricText,
      apply: applyPreviewLyricText,
      capturePersisted: capturePreviewLyricPersistedValue
    },
    "song-title": createSongTextAdapter("title"),
    "song-tag": createSongTextAdapter("tag")
  };
  const slideTextElementAdapter = createSlideTextElementAdapter();

  function getPreviewTextAdapter(adapterKey) {
    if (/^(lyric|slide)-element:/.test(adapterKey)) return projectionTextElementAdapter;
    return parseSlideTextAdapterKey(adapterKey)
      ? slideTextElementAdapter
      : previewTextAdapters[adapterKey];
  }

  async function handlePreviewTextEditStart(nodeId, editableText) {
    const adapterKey = editableText?.adapterKey;
    const adapter = getPreviewTextAdapter(adapterKey);
    if (!adapter) return false;
    const pending = previewTextTransactionRef.current;
    if (pending && pending.nodeId !== nodeId) {
      const didCommit = await commitPendingPreviewTextEdit({ flush: true });
      if (!didCommit) return false;
    }
    const target = getPreviewTextTarget(adapterKey);
    if (!target) return false;
    const currentText = adapter.read(target);
    const existing = previewTextTransactionRef.current;
    previewTextTransactionRef.current = {
      nodeId,
      adapterKey,
      target,
      beforePersistedValue: existing?.nodeId === nodeId
        ? existing.beforePersistedValue
        : adapter.capturePersisted(target),
      persistedText: existing?.nodeId === nodeId ? existing.persistedText : currentText,
      sessionBeforeText: currentText,
      currentText,
      hadPendingBeforeSession: existing?.nodeId === nodeId
    };
    setSelectedPreviewNodeId(nodeId);
    setEditingPreviewNodeId(nodeId);
    return true;
  }

  function handlePreviewTextInput(nodeId, nextText) {
    const transaction = previewTextTransactionRef.current;
    const adapter = transaction && getPreviewTextAdapter(transaction.adapterKey);
    if (!transaction || transaction.nodeId !== nodeId || !adapter) return;
    if (!adapter.apply(transaction.target, nextText)) return;
    previewTextTransactionRef.current = { ...transaction, currentText: nextText };
    ensureDirtySaveCoordinator().markDeferredDirty(PREVIEW_TEXT_DIRTY_KEY);
  }

  function handlePreviewTextEditEnd(nodeId) {
    if (editingPreviewNodeId === nodeId) setEditingPreviewNodeId(null);
  }

  function handlePreviewTextEditCancel(nodeId) {
    const transaction = previewTextTransactionRef.current;
    const adapter = transaction && getPreviewTextAdapter(transaction.adapterKey);
    if (!transaction || transaction.nodeId !== nodeId || !adapter) return;
    adapter.apply(transaction.target, transaction.sessionBeforeText);
    setEditingPreviewNodeId(null);
    setPreviewTextMeasureRevision((revision) => revision + 1);
    if (transaction.hadPendingBeforeSession) {
      previewTextTransactionRef.current = {
        ...transaction,
        currentText: transaction.sessionBeforeText,
        sessionBeforeText: transaction.sessionBeforeText
      };
      return;
    }
    previewTextTransactionRef.current = null;
    ensureDirtySaveCoordinator().clearDeferredDirty(PREVIEW_TEXT_DIRTY_KEY);
  }

  async function commitPendingPreviewTextEdit({ flush = true } = {}) {
    const transaction = previewTextTransactionRef.current;
    if (!transaction) return true;
    previewTextTransactionRef.current = null;
    setEditingPreviewNodeId(null);
    const coordinator = ensureDirtySaveCoordinator();
    const changed = transaction.currentText !== transaction.persistedText;
    if (changed) {
      coordinator.commitDeferredDirty(PREVIEW_TEXT_DIRTY_KEY, { schedule: false });
    } else {
      coordinator.clearDeferredDirty(PREVIEW_TEXT_DIRTY_KEY);
    }
    projectSaveSnapshotRef.current = buildCurrentProjectSaveSnapshot();
    if (!changed || !flush) return true;
    try {
      await flushProjectSave();
      return true;
    } catch {
      if (!previewTextTransactionRef.current) {
        previewTextTransactionRef.current = transaction;
      }
      setSaveStatusText("保存失败");
      setPreviewTextMeasureRevision((revision) => revision + 1);
      return false;
    }
  }

  async function settlePreviewTextBeforeSlideStructure() {
    if (!previewTextTransactionRef.current) return true;
    return commitPendingPreviewTextEdit({ flush: true });
  }

  function updatePreviewLyricPosition(target, position) {
    const xPercent = Number(position?.xPercent);
    const yPercent = Number(position?.yPercent);
    const fontSize = Number(position?.fontSize);
    if (
      target?.songId !== songForm.id
      || !Number.isInteger(target?.pageIndex)
      || target.pageIndex < 0
      || target.pageIndex >= songFormLyricPages.length
      || !Number.isFinite(xPercent)
      || !Number.isFinite(yPercent)
    ) {
      return false;
    }

    const sourcePage = songFormLyricPages[target.pageIndex];
    const sourceStyle = extractLyricStyleFromPage(sourcePage, songFormLyricStyle);
    const nextPage = {
      ...sourcePage,
      lyricStyle: {
        ...sourceStyle,
        lyricMain: {
          ...sourceStyle.lyricMain,
          xPercent,
          yPercent,
          ...(Number.isFinite(fontSize) ? { fontSize } : {})
        }
      }
    };
    const nextPages = songFormLyricPages.map((page, index) =>
      index === target.pageIndex ? nextPage : page
    );

    setSongForm((currentForm) =>
      currentForm.id === target.songId
        ? { ...currentForm, lyricPages: nextPages }
        : currentForm
    );
    setSongs((currentSongs) => currentSongs.map((song) =>
      song.id === target.songId
        ? { ...song, lyricPages: nextPages }
        : song
    ));
    return true;
  }

  function getPreviewPositionTarget(payload) {
    const projectionElementTarget = getPreviewProjectionElementTarget(payload);
    if (projectionElementTarget) return projectionElementTarget;
    if (payload?.adapterKey === "lyric" && effectivePreviewState.mode === "lyric") {
      const pageIndex = Number(effectivePreviewState.lyricPageIndex);
      if (
        effectivePreviewState.songId === songForm.id
        && Number.isInteger(pageIndex)
        && pageIndex >= 0
      ) {
        return {
          type: "lyric",
          songId: effectivePreviewState.songId,
          pageIndex
        };
      }
    }

    const textElementId = parseSlideTextAdapterKey(payload?.adapterKey);
    if (
      effectivePreviewState.mode === "slide"
      && textElementId
      && Number(effectivePreviewState.slideIndex) === editingSlideIndexRef.current
    ) {
      return {
        type: "slide-text",
        slideId: slideFormRef.current?.id,
        slideIndex: editingSlideIndexRef.current,
        textElementId
      };
    }

    if (
      ["song-title", "song-tag"].includes(payload?.adapterKey)
      && effectivePreviewState.mode === "songTitle"
    ) {
      return { type: payload.adapterKey, songId: effectivePreviewState.songId };
    }

    return null;
  }

  function applyPreviewPosition(target, position) {
    const xPercent = Number(position?.xPercent);
    const yPercent = Number(position?.yPercent);
    if (!Number.isFinite(xPercent) || !Number.isFinite(yPercent)) return false;
    if (target?.type === "projection-element") {
      return updatePreviewProjectionElement(target, target.elementType === "image"
        ? { position: { xPercent, yPercent } }
        : { style: { xPercent, yPercent } }
      );
    }
    if (target?.type === "lyric") {
      return updatePreviewLyricPosition(target, { xPercent, yPercent });
    }
    if (target?.type === "slide-text") {
      return updatePreviewSlideTextElement(target, {
        style: { xPercent, yPercent }
      });
    }
    if (["song-title", "song-tag"].includes(target?.type)) {
      const styleKey = target.type === "song-title" ? "titleStyle" : "tagStyle";
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? { ...song, [styleKey]: { ...(song[styleKey] || {}), xPercent, yPercent } }
        : song
      ));
      return true;
    }
    return false;
  }

  function handlePreviewPositionDragStart(payload) {
    const target = getPreviewPositionTarget(payload);
    previewPositionDragRef.current = target
      ? { target, before: payload.before }
      : null;
  }

  function handlePreviewPositionSelectionChange(nodeId) {
    const transaction = previewTextTransactionRef.current;
    if (transaction && transaction.nodeId !== nodeId) {
      void commitPendingPreviewTextEdit({ flush: true });
    }
    setSelectedPreviewNodeId(nodeId);
  }

  function handlePreviewPositionEditToggle() {
    if (previewPositionEditing) setEditingPreviewNodeId(null);
    setPreviewPositionEditing((current) => !current);
  }

  function handlePreviewPositionChange(payload) {
    const drag = previewPositionDragRef.current;
    if (!drag) return;
    applyPreviewPosition(drag.target, payload.after);
  }

  function handlePreviewPositionDragEnd(payload) {
    const drag = previewPositionDragRef.current;
    previewPositionDragRef.current = null;
    if (!drag || !applyPreviewPosition(drag.target, payload.after)) return;
    if (positionsMatch(drag.before, payload.after)) return;

    previewPositionHistoryRef.current.push({
      target: drag.target,
      before: drag.before,
      after: payload.after
    });
    previewPositionSaveSchedulerRef.current.schedule();
  }

  function handlePreviewElementGeometryChange(payload) {
    const target = getPreviewPositionTarget(payload);
    if (!target || !payload?.after) return false;
    if (payload.elementType === "image" && target.type === "projection-element") {
      const patch = {
        position: payload.after.position,
        size: payload.after.size,
        scale: 1
      };
      if (Number.isFinite(Number(payload.after.rotation))) {
        patch.rotation = Number(payload.after.rotation);
      }
      return updatePreviewProjectionElement(target, patch);
    }
    const fontSize = Number(payload.after.fontSize);
    if (payload.elementType !== "text" || !Number.isFinite(fontSize)) return false;
    if (target.type === "projection-element") {
      return updatePreviewProjectionElement(target, {
        style: {
          ...payload.after.position,
          fontSize
        }
      });
    }
    if (target.type === "lyric") {
      return updatePreviewLyricPosition(target, {
        ...payload.after.position,
        fontSize
      });
    }
    if (target.type === "slide-text") {
      return updatePreviewSlideTextElement(target, {
        style: {
          ...payload.after.position,
          fontSize
        }
      });
    }
    if (["song-title", "song-tag"].includes(target.type)) {
      const styleKey = target.type === "song-title" ? "titleStyle" : "tagStyle";
      setSongs((currentSongs) => currentSongs.map((song) => song.id === target.songId
        ? {
            ...song,
            [styleKey]: {
              ...(song[styleKey] || {}),
              ...payload.after.position,
              fontSize
            }
          }
        : song
      ));
      return true;
    }
    return false;
  }

  function handlePreviewElementGeometryEnd(payload) {
    if (!payload?.after) return;
    previewPositionSaveSchedulerRef.current.schedule();
  }

  function handlePreviewPositionUndo() {
    const entry = previewPositionHistoryRef.current.undo();
    if (!entry || !applyPreviewPosition(entry.target, entry.before)) return false;
    previewPositionSaveSchedulerRef.current.schedule();
    return true;
  }

  function handlePreviewPositionRedo() {
    const entry = previewPositionHistoryRef.current.redo();
    if (!entry || !applyPreviewPosition(entry.target, entry.after)) return false;
    previewPositionSaveSchedulerRef.current.schedule();
    return true;
  }

  function updateSongLyricStyle(section, field, value) {
    setSongForm((oldForm) => {
      const resolvedLyricStyle = normalizeLyricStyle(oldForm.lyricStyle, displayStyle);
      return {
        ...oldForm,
        lyricStyle: {
          ...resolvedLyricStyle,
          [section]: {
            ...resolvedLyricStyle[section],
            [field]: value
          }
        }
      };
    });

    if (showSongEditModal) {
      ensureEditingSongLyricPreview();
    }
  }

  function ensureEditingSongLyricPreview() {
    if (!songForm.id) return;

    const editingSong = getEditableSong(getSongById(songForm.id));
    if (!editingSong?.lyrics?.length) return;

    const previewPageIndex =
      previewState.mode === "lyric" && previewState.songId === editingSong.id
        ? previewState.lyricPageIndex ?? 0
        : projectionMode === "lyric" && projectedSongId === editingSong.id
          ? currentLyricPageIndex
          : 0;
    const fallbackLineIndexes =
      previewState.mode === "lyric" && previewState.songId === editingSong.id
        ? previewState.lyricPageLineIndexes
        : [];
    const pagePayload = getLyricPagePayload(editingSong, previewPageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: previewPageIndex < 0,
      allowUnmatchedPageIndex: previewPageIndex < 0
    });

    setActiveResource("songs");
    setKeyboardControlMode("songs");
    setSelectedSongId(editingSong.id);
    setCurrentSequenceIndex(getLyricSequenceIndex(editingSong, pagePayload.pageIndex));
    setPreviewState({
      mode: "lyric",
      songId: editingSong.id,
      lyricIndex: pagePayload.primaryLineIndex,
      lyricPageIndex: pagePayload.pageIndex,
      lyricPageLineIndexes: pagePayload.pageLineIndexes,
      lyricText: pagePayload.lyricText,
      nextLyricText: pagePayload.nextLyricText,
      slideIndex: null
    });
  }

  async function projectSongTitle(song = selectedSong) {
    if (!song) return;
    const controlContext = beginManualProjectionControl("Operator projected song title", {
      type: WORSHIP_FLOW_EVENTS.START_SONG,
      songId: song.id,
      reason: "Operator started song projection"
    });
    const nextProgramState = buildSongTitleProgramState({ song, displayStyle });
    const result = await commitProgramState(
      nextProgramState,
      { controlSource: "manual", ...controlContext }
    );
    if (result?.success !== true) return;
    setPreviewState(cloneProjectionData(nextProgramState));
    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    const nextForm = createSongForm(song, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setLastProjectedBackground(normalizeBackground(song.background));
    setCurrentSequenceIndex(getSongTitleSequenceIndex(song));
  }

  function projectSongSequenceItem(index) {
    if (songProjectionSequence.length === 0) return;
    const safeIndex = Math.min(Math.max(index, 0), songProjectionSequence.length - 1);
    const item = songProjectionSequence[safeIndex];
    if (!item) return;

    setCurrentSequenceIndex(safeIndex);
    const song = songsForSequence.find((candidate) => candidate.id === item.songId) || selectedSong;

    if (item.kind === "songTitle") {
      projectSongTitle(song);
      return;
    }

    if (item.kind === "lyric") {
      projectLyricPage(song, item.lyricPageIndex);
    }
  }

  function getSongNavigationIndex() {
    if (previewState.mode === "songTitle" || previewState.mode === "lyric") {
      return getPreviewSongSequenceIndex();
    }

    if (projectionMode === "songTitle" || projectionMode === "lyric") {
      return getCurrentSongSequenceIndex();
    }

    return Math.min(Math.max(currentSequenceIndex, 0), Math.max(songProjectionSequence.length - 1, 0));
  }

  function projectNextSongItem() {
    projectSongSequenceItem(getSongNavigationIndex() + 1);
  }

  function projectPreviousSongItem() {
    projectSongSequenceItem(getSongNavigationIndex() - 1);
  }

  function projectNextSlideItem() {
    projectAdjacentSlide(1);
  }

  function projectPreviousSlideItem() {
    projectAdjacentSlide(-1);
  }

  function projectPreviewSongIfDifferent() {
    if (previewState.mode === "songTitle") {
      const isSameTitle =
        projectionMode === "songTitle" &&
        projectedSongId === previewState.songId;

      if (!isSameTitle) {
        projectSongTitle(getSongById(previewState.songId));
        return true;
      }
    }

    if (previewState.mode === "lyric") {
      const previewSong = getEditableSong(getSongById(previewState.songId));
      const previewPayload = getLyricPagePayload(
        previewSong,
        previewState.lyricPageIndex ?? 0,
        previewState.lyricPageLineIndexes,
        {
          preferFallbackLineIndexes: (previewState.lyricPageIndex ?? 0) < 0,
          allowUnmatchedPageIndex: (previewState.lyricPageIndex ?? 0) < 0
        }
      );
      const previewText = previewState.lyricText ?? "";
      const isSameLyric =
        projectionMode === "lyric" &&
        projectedSongId === previewState.songId &&
        currentLyricPageIndex === previewPayload.pageIndex &&
        (!previewText || currentLyric === previewText);

      if (!isSameLyric) {
        projectLyricPage(previewSong, previewPayload.pageIndex, previewPayload.pageLineIndexes);
        return true;
      }
    }

    return false;
  }

  function projectPreviewSlideIfDifferent() {
    if (previewState.mode !== "slide") return false;

    const safeIndex = getSafeSlideIndex(previewState.slideIndex);
    const isSameSlide = projectionMode === "slide" && liveSlideIndex === safeIndex;
    if (isSameSlide) return false;

    projectSlide(safeIndex);
    return true;
  }

  function getAdjacentSlideIndexWithinGroup(baseFlatIndex, direction, groupList = slideGroups) {
    if (!Array.isArray(groupList) || groupList.length === 0) {
      return 0;
    }

    const baseLocation = getGroupPageForFlatSlideIndex(groupList, baseFlatIndex);
    const targetPageIndex = getSafeSlidePageIndex(
      groupList,
      baseLocation.groupIndex,
      baseLocation.pageIndex + direction
    );
    return getFlatSlideIndexFromGroupPage(groupList, baseLocation.groupIndex, targetPageIndex);
  }

  function projectAdjacentSlide(direction) {
    const baseIndex = projectionMode === "slide"
      ? liveSlideIndex
      : previewState.mode === "slide"
        ? previewState.slideIndex
        : currentSlideIndex;
    const safeIndex = getAdjacentSlideIndexWithinGroup(baseIndex, direction);
    projectSlide(safeIndex);
  }

  function getKeyboardLyricNavigationSong() {
    if (previewState.mode === "lyric" && previewState.songId) {
      return getLiveSongForVoiceProjection(previewState.songId);
    }

    if (projectionMode === "lyric" && projectedSongId) {
      return getLiveSongForVoiceProjection(projectedSongId);
    }

    return null;
  }

  function projectAdjacentLyricPage(direction) {
    const song = getKeyboardLyricNavigationSong();
    if (!song) return false;

    const lyricPages = getSongLyricPages(song);
    if (lyricPages.length === 0) return false;

    const navigationTarget = resolveLyricPageNavigationTarget({
      direction,
      lyricPageCount: lyricPages.length,
      selectedLyricPageIndex:
        previewState.mode === "lyric" &&
        previewState.songId === song.id &&
        previewState.lyricPageIndex === selectedLyricPageIndex
          ? selectedLyricPageIndex
          : null,
      previewState,
      projectionMode,
      projectedSongId,
      currentLyricPageIndex,
      songId: song.id
    });

    if (!navigationTarget) return false;

    const targetPage = lyricPages[navigationTarget.targetPageIndex];
    if (!targetPage) return false;

    const pageLines = targetPage.lineIndexes
      .map((lineIndex) => song?.lyrics?.[lineIndex] || "")
      .filter(Boolean);

    console.log("[lyric project keyboard before]", JSON.stringify({
      delta: direction,
      basePageIndex: navigationTarget.basePageIndex,
      targetPageIndex: navigationTarget.targetPageIndex,
      targetLineIndexes: targetPage?.lineIndexes,
      targetLineCount: targetPage?.lineIndexes?.length,
      pageLines,
      pageLinesCount: Array.isArray(pageLines) ? pageLines.length : null
    }));

    setSelectedLyricPageIndex(navigationTarget.targetPageIndex);
    projectLyricPage(song, navigationTarget.targetPageIndex, targetPage.lineIndexes, pageLines);
    return true;
  }

  function movePreviewAdjacent(direction, navigationMode = keyboardControlMode) {
    if (previewTextTransactionRef.current) {
      void commitPendingPreviewTextEdit({ flush: true });
    }
    if (navigationMode === "slides") {
      const baseIndex = previewState.mode === "slide" ? previewState.slideIndex : currentSlideIndex;
      const slideIndex = getAdjacentSlideIndexWithinGroup(baseIndex, direction);
      selectSlideForPreview(slideIndex);
      return { navigationMode: "slides", slideIndex };
    }

    if (songProjectionSequence.length === 0) return null;
    const safeIndex = Math.min(
      Math.max(getPreviewSongSequenceIndex() + direction, 0),
      songProjectionSequence.length - 1
    );
    const item = songProjectionSequence[safeIndex];
    if (!item) return null;

    if (item.kind === "songTitle") {
      selectSongTitleForPreview(item.songId);
    } else {
      selectLyricPageForPreview(item.songId, item.lyricPageIndex, item.lineIndexes);
    }
    return { navigationMode: "songs", item };
  }

  function movePreviewNext() {
    movePreviewAdjacent(1);
  }

  function movePreviewPrevious() {
    movePreviewAdjacent(-1);
  }

  function navigateKeyboardContent(direction, navigationMode = keyboardControlMode) {
    const target = movePreviewAdjacent(direction, navigationMode);
    if (!target) return;
    if (!projectionContentActive) return;

    if (target.navigationMode === "slides") {
      projectSlide(target.slideIndex);
      return;
    }

    const song = getLiveSongForVoiceProjection(target.item.songId);
    if (!song) return;
    if (target.item.kind === "songTitle") {
      projectSongTitle(song);
      return;
    }
    projectLyricPage(song, target.item.lyricPageIndex, target.item.lineIndexes);
  }

  function projectNextProgram(navigationMode = keyboardControlMode) {
    if (navigationMode === "slides") {
      if (projectPreviewSlideIfDifferent()) return;
      projectNextSlideItem();
    } else {
      if (projectAdjacentLyricPage(1)) return;
      if (projectPreviewSongIfDifferent()) return;
      projectNextSongItem();
    }
  }

  function projectPreviousProgram(navigationMode = keyboardControlMode) {
    if (navigationMode === "slides") {
      if (projectPreviewSlideIfDifferent()) return;
      projectPreviousSlideItem();
    } else {
      if (projectAdjacentLyricPage(-1)) return;
      if (projectPreviewSongIfDifferent()) return;
      projectPreviousSongItem();
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function saveImageFileToLocalBackgrounds(file, category) {
    if (!file) return null;

    const dataUrl = await readFileAsDataUrl(file);
    if (!window.electronAPI?.saveImageToBackgrounds) {
      throw new Error("当前环境未提供图片保存接口");
    }

    const result = await window.electronAPI.saveImageToBackgrounds({
      dataUrl,
      fileName: file.name,
      category
    });

    if (!result?.ok || !result.fileUrl) {
      throw new Error(result?.message || "图片保存失败");
    }

    return {
      url: result.fileUrl,
      filePath: result.filePath || "",
      name: result.fileName || file.name
    };
  }

  async function importMusicFileToLocalLibrary(file) {
    if (!file) return null;
    const validationError = getMusicFileValidationError(file.name);
    if (validationError) throw new Error(validationError);
    if (!window.electronAPI?.importMusicFile) {
      throw new Error("当前环境未提供音乐导入接口");
    }

    const sourcePath = window.electronAPI?.getPathForFile
      ? window.electronAPI.getPathForFile(file)
      : typeof file.path === "string" ? file.path : "";
    const payload = sourcePath
      ? {
          sourcePath,
          fileName: file.name
        }
      : {
          dataUrl: await readFileAsDataUrl(file),
          fileName: file.name,
          fileSize: file.size,
          modifiedAt: file.lastModified
        };

    const result = await window.electronAPI.importMusicFile(payload);
    if (!result?.ok || !result.fileUrl) {
      throw new Error(result?.message || "音乐导入失败");
    }

    return {
      id: result.id || `music-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`}`,
      name: result.fileName || file.name,
      source: result.fileUrl,
      filePath: result.filePath || "",
      originalPath: result.originalPath || sourcePath,
      managedOriginalPath: result.managedOriginalPath || "",
      originalExtension: result.originalExtension || "",
      playbackPath: result.playbackPath || result.filePath || "",
      contentHash: result.contentHash || "",
      conversionStatus: result.conversionStatus || "ready",
      fileSize: Number(result.fileSize) || Number(file.size) || 0,
      modifiedAt: Number(result.modifiedAt) || Number(file.lastModified) || 0,
      duration: 0,
      addedAt: Number(result.addedAt) || Date.now()
    };
  }

  async function handleBackgroundFile(target, type, file) {
    if (!file) return;

    if (type === "video" && file.size > 10 * 1024 * 1024) {
      alert("视频文件较大时，建议正式版改用本地文件路径保存。");
    }

    try {
      if (type === "video") {
        const url = await readFileAsDataUrl(file);
        const background = { type, url, name: file.name, filePath: "" };
        updateBackground(target, background);
        return;
      }

      const imageAsset = await saveImageFileToLocalBackgrounds(file, `${target}-background`);
      const background = { type, ...imageAsset };
      updateBackground(target, background);
    } catch (error) {
      alert(error.message || "背景文件读取失败，请重新选择。");
    }
  }

  async function handleSelectMusic(files, onProgress) {
    const selectedFiles = Array.from(files || []);
    if (selectedFiles.length === 0) return null;

    const result = await appendImportedTracks({
      existingTracks: musicState.tracks,
      files: selectedFiles,
      importFile: importMusicFileToLocalLibrary,
      onProgress
    });
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      tracks: result.tracks,
      currentTrackId: oldMusicState.currentTrackId || result.tracks[0]?.id || "",
      isPlaying: oldMusicState.isPlaying,
      status: oldMusicState.currentTrackId ? oldMusicState.status : "paused",
      errorMessage: ""
    }));
    return result.report;
  }

  function handleSelectMusicTrack(trackId) {
    setMusicState((oldMusicState) => normalizeMusicState(selectTrackById(oldMusicState, trackId)));
  }

  function handleReorderMusicTracks(draggedTrackId, targetTrackId, placement) {
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      tracks: reorderTracksById(oldMusicState.tracks, draggedTrackId, targetTrackId, placement)
    }));
  }

  function handleMoveMusicTrack(trackId, offset) {
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      tracks: moveTrackByOffset(oldMusicState.tracks, trackId, offset)
    }));
  }

  async function handleDeleteMusicTrack(trackId) {
    const track = musicState.tracks.find((item) => item.id === trackId);
    if (!track || !window.confirm(`确定从播放列表删除《${track.name}》吗？`)) return;
    if (window.electronAPI?.deleteMusicFiles && (track.managedOriginalPath || track.playbackPath)) {
      const deletion = await window.electronAPI.deleteMusicFiles({
        managedOriginalPath: track.managedOriginalPath,
        playbackPath: track.playbackPath || track.filePath,
        retainedPlaybackPaths: musicState.tracks
          .filter((item) => item.id !== trackId)
          .map((item) => item.playbackPath || item.filePath)
          .filter(Boolean)
      });
      if (!deletion?.ok) {
        updateMusicState({ status: "error", errorMessage: deletion?.message || "删除音乐文件失败" });
        return;
      }
    }
    setMusicState((oldMusicState) => normalizeMusicState(removeTrackById(oldMusicState, trackId)));
  }

  function handleMusicEnded() {
    setMusicState((oldMusicState) => {
      const decision = getPlaybackEndDecision(
        oldMusicState.tracks,
        oldMusicState.currentTrackId,
        oldMusicState.playMode
      );
      return normalizeMusicState({
        ...oldMusicState,
        currentTrackId: decision.currentTrackId,
        isPlaying: decision.shouldPlay,
        status: decision.shouldPlay ? "loading" : "paused"
      });
    });
  }

  function updateMusicState(patch) {
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      ...(typeof patch === "function" ? patch(oldMusicState) : patch)
    }));
  }

  function handleMusicDurationKnown(duration) {
    const normalizedDuration = normalizeMusicTime(duration);
    if (!musicState.currentTrackId || normalizedDuration <= 0) return;
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      tracks: oldMusicState.tracks.map((track) => track.id === oldMusicState.currentTrackId
        ? { ...track, duration: normalizedDuration }
        : track)
    }));
  }

  async function handlePlayMusic() {
    if (
      !musicState.fileUrl
      || (musicState.outputTarget === "projector" && !isProjectorWindowOpen)
    ) {
      updateMusicState({
        isPlaying: false,
        status: "error",
        errorMessage: !musicState.fileUrl ? "请先上传音乐文件" : "投影窗口未打开，无法在投影窗口播放"
      });
      return;
    }

    updateMusicState({ status: "loading", errorMessage: "" });
    if (musicState.filePath && window.electronAPI?.inspectMusicFile) {
      const inspection = await window.electronAPI.inspectMusicFile({ filePath: musicState.filePath });
      if (!inspection?.ok) {
        setMusicState((oldMusicState) => normalizeMusicState(markMusicSourceMissing(
          oldMusicState,
          inspection?.message || "音乐文件读取失败"
        )));
        return;
      }
    }

    updateMusicState({ isPlaying: true, status: "loading", errorMessage: "" });
  }

  function handlePauseMusic() {
    if (!musicState.fileUrl) {
      return;
    }

    updateMusicState({ isPlaying: false, status: "paused", errorMessage: "" });
  }

  function reportProjectorMusicStatus(patch) {
    if (!isProjectorWindow || !window.electronAPI?.sendProjectorMusicStatus) return;
    window.electronAPI.sendProjectorMusicStatus({
      fileUrl: musicState.fileUrl,
      ...patch
    });
  }

  function handleMusicLoadStart() {
    const patch = { status: "loading", errorMessage: "" };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
    else updateMusicState(patch);
  }

  function handleMusicLoadedMetadata(event) {
    const patch = {
      duration: normalizeMusicTime(event.currentTarget.duration),
      currentTime: normalizeMusicTime(event.currentTarget.currentTime),
      status: event.currentTarget.paused ? "paused" : "playing",
      errorMessage: ""
    };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
  }

  function handleMusicCanPlay(event) {
    const patch = {
      duration: normalizeMusicTime(event.currentTarget.duration),
      currentTime: normalizeMusicTime(event.currentTarget.currentTime),
      status: event.currentTarget.paused ? "paused" : "playing",
      errorMessage: ""
    };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
    else updateMusicState(patch);
  }

  function handleProjectorMusicTimeUpdate(event) {
    if (!isProjectorWindow) return;
    const now = performance.now();
    if (
      now - lastProjectorMusicProgressSentAtRef.current < PROJECTOR_MUSIC_PROGRESS_THROTTLE_MS
      && !event.currentTarget.ended
    ) return;
    lastProjectorMusicProgressSentAtRef.current = now;
    const patch = {
      currentTime: normalizeMusicTime(event.currentTarget.currentTime),
      duration: normalizeMusicTime(event.currentTarget.duration)
    };
    reportProjectorMusicStatus(patch);
  }

  function handleMusicNativePlay() {
    const patch = { isPlaying: true, status: "playing", errorMessage: "" };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
    else updateMusicState(patch);
  }

  function handleMusicNativePause(event) {
    if (event.currentTarget.ended || !event.currentTarget.paused) return;
    const patch = { isPlaying: false, status: "paused" };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
    else updateMusicState(patch);
  }

  function handleMusicError(event) {
    const errorMessage = getMusicPlaybackErrorMessage(null, event.currentTarget);
    const patch = { isPlaying: false, status: "error", errorMessage };
    if (isProjectorWindow) reportProjectorMusicStatus(patch);
    else updateMusicState(patch);
  }

  function handleMusicPlayModeChange(playMode) {
    updateMusicState({ playMode });
  }

  function handleMusicVolumeChange(event) {
    const nextVolume = clampNumber(Number(event.target.value) / 100, 0, 1, defaultMusicState.volume);
    updateMusicState({ volume: nextVolume });
  }

  function handleMusicOutputTargetChange(event) {
    updateMusicState({
      outputTarget: event.target.value,
      isPlaying: false
    });
  }

  function handleProjectorAudioEnded() {
    const nextMusicState = {
      fileUrl: musicState.fileUrl,
      isPlaying: musicState.isPlaying,
      outputTarget: musicState.outputTarget,
      playMode: musicState.playMode,
      volume: musicState.volume
    };
    if (nextMusicState.playMode === "single" && projectorAudioRef.current) {
      projectorAudioRef.current.currentTime = 0;
      projectorAudioRef.current.play().catch((error) => handleMusicError({ currentTarget: projectorAudioRef.current, error }));
      return;
    }

    if (nextMusicState.playMode === "stop" && projectorAudioRef.current) {
      projectorAudioRef.current.currentTime = 0;
    }

    if (window.electronAPI?.sendProjectorMusicEnded) {
      window.electronAPI.sendProjectorMusicEnded({
        fileUrl: nextMusicState.fileUrl,
        playMode: nextMusicState.playMode
      });
    }
  }

  function updateBackground(target, background) {
    const nextBackground = normalizeBackground(background);

    if (target === "song") {
      setSongForm((oldForm) => ({
        ...oldForm,
        background: nextBackground
      }));
      return;
    }

    if (target === "slide") {
      setSlideForm((oldForm) => ({
        ...oldForm,
        background: nextBackground
      }));
      return;
    }

    if (target === "countdown") {
      setCountdownSettings((oldSettings) => ({
        ...oldSettings,
        background: nextBackground
      }));
    }
  }

  function renderProjectionBackground(background) {
    const normalizedBackground = normalizeBackground(background);
    if (!normalizedBackground.url || normalizedBackground.type === "none") return null;

    if (normalizedBackground.type === "video") {
      return (
        <video
          className="projection-background"
          src={normalizedBackground.url}
          autoPlay
          muted
          loop
          playsInline
        />
      );
    }

    return (
      <img
        className="projection-background"
        src={normalizedBackground.url}
        alt=""
      />
    );
  }

  function updateCountdownSetting(field, value) {
    setCountdownSettings((oldSettings) => {
      const nextSettings = {
        ...oldSettings,
        [field]: value
      };

      if (
        field === "mode" ||
        field === "durationPreset" ||
        field === "customMinutes" ||
        field === "targetTime"
      ) {
        return {
          ...nextSettings,
          status: "idle",
          remainingSeconds: getConfiguredCountdownSeconds(nextSettings),
          endsAt: null
        };
      }

      return nextSettings;
    });
  }

  async function prepareCountdownProjection(controlContext) {
    const result = await commitProgramState(
      buildCountdownProgramState({ countdownSettings }),
      { controlSource: "manual", ...controlContext }
    );
    if (result?.success !== true) return result;
    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("disabled");
    setLastProjectedBackground(normalizeBackground(countdownSettings.background));
    return result;
  }

  async function projectCountdown() {
    const remainingSeconds = getConfiguredCountdownSeconds(countdownSettings);

    if (countdownSettings.mode === "target" && remainingSeconds <= 0) {
      alert("目标时间已过，不能开始倒计时。");
      return;
    }

    const controlContext = beginManualProjectionControl("Operator projected countdown", {
      type: WORSHIP_FLOW_EVENTS.MANUAL_SET,
      state: "TRANSITION",
      reason: "Countdown projection"
    });
    const result = await prepareCountdownProjection(controlContext);
    if (result?.success !== true) return;
    setCountdownSettings((oldSettings) => ({
      ...oldSettings,
      remainingSeconds:
        oldSettings.status === "paused"
          ? oldSettings.remainingSeconds
          : remainingSeconds,
      status: oldSettings.status === "ended" ? "idle" : oldSettings.status,
      endsAt: oldSettings.status === "running"
        ? Date.now() + oldSettings.remainingSeconds * 1000
        : oldSettings.endsAt
    }));
  }

  function startCountdown() {
    const remainingSeconds =
      countdownSettings.status === "paused"
        ? countdownSettings.remainingSeconds
        : getConfiguredCountdownSeconds(countdownSettings);

    if (countdownSettings.mode === "target" && remainingSeconds <= 0) {
      alert("目标时间已过，不能开始倒计时。");
      setCountdownSettings((oldSettings) => ({
        ...oldSettings,
        status: "ended",
        remainingSeconds: 0,
        endsAt: null
      }));
      return;
    }

    const controlContext = beginManualProjectionControl("Operator started countdown", {
      type: WORSHIP_FLOW_EVENTS.MANUAL_SET,
      state: "TRANSITION",
      reason: "Countdown projection"
    });
    prepareCountdownProjection(controlContext);
    setCountdownSettings((oldSettings) => ({
      ...oldSettings,
      status: "running",
      remainingSeconds,
      endsAt:
        oldSettings.mode === "duration"
          ? Date.now() + remainingSeconds * 1000
          : null
    }));
  }

  function pauseCountdown() {
    setCountdownSettings((oldSettings) => {
      if (oldSettings.status !== "running") return oldSettings;

      const remainingSeconds =
        oldSettings.mode === "target"
          ? Math.max(0, getTargetTimeRemainingSeconds(oldSettings.targetTime) || 0)
          : oldSettings.endsAt
            ? Math.max(0, Math.ceil((oldSettings.endsAt - Date.now()) / 1000))
            : oldSettings.remainingSeconds;

      return {
        ...oldSettings,
        status: "paused",
        remainingSeconds,
        endsAt: null
      };
    });
  }

  function resetCountdown() {
    const remainingSeconds = getConfiguredCountdownSeconds(countdownSettings);
    setCountdownSettings((oldSettings) => ({
      ...oldSettings,
      status: "idle",
      remainingSeconds,
      endsAt: null
    }));
  }

  useEffect(() => {
    if (!showAddSongMenu) return undefined;

    function closeAddSongMenu(event) {
      if (!addSongMenuRef.current?.contains(event.target)) {
        setShowAddSongMenu(false);
      }
    }

    document.addEventListener("mousedown", closeAddSongMenu);
    return () => document.removeEventListener("mousedown", closeAddSongMenu);
  }, [showAddSongMenu]);

  useEffect(() => () => clearNextLineAdvanceTimer(), []);

  useEffect(() => {
    if (!isProjectorWindow) return;
    const unsubscribeProjectorState = window.electronAPI?.onProjectorState?.((payload) => {
      console.log("[projector latency received]", {
        receivedAt: performance.now(),
        mode: payload?.mode
      });
      if (payload?.__projectionSubmissionId) {
        pendingProjectionSubmissionIdRef.current = payload.__projectionSubmissionId;
      }
      applyProgramProjectionState(payload || {
        mode: "blank",
        snapshot: null,
        lyricLines: [],
        lyricText: "",
        nextLyricText: ""
      });
    });
    const unsubscribeProjectorRhythm = window.electronAPI?.onProjectorRhythmUpdate?.((nextRhythmSettings) => {
      setRhythmSettings(normalizeRhythmSettings(nextRhythmSettings));
    });
    window.electronAPI?.notifyProjectorReady?.();

    return () => {
      unsubscribeProjectorState?.();
      unsubscribeProjectorRhythm?.();
    };
  }, [isProjectorWindow]);

  const latestCompactProjectionPayload = useMemo(() => createProjectorPayload(programState, {
    showCountdownOverlay,
    music: normalizeMusicState(musicState),
    outputSettings,
    rhythmSettings
  }), [programState, showCountdownOverlay, musicState, outputSettings, rhythmSettings]);

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.syncProjectorState) return;
    window.electronAPI.syncProjectorState(latestCompactProjectionPayload);
  }, [isProjectorWindow, latestCompactProjectionPayload]);

  function acknowledgeCommittedProjectionContent() {
    const submissionId = pendingProjectionSubmissionIdRef.current;
    if (!submissionId) return;
    pendingProjectionSubmissionIdRef.current = null;
    window.electronAPI?.acknowledgeProjectionApplied?.(submissionId);
  }

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.onProjectorMusicStatus) {
      return undefined;
    }

    return window.electronAPI.onProjectorMusicStatus((payload) => {
      setMusicState((oldMusicState) => {
        if (oldMusicState.outputTarget !== "projector" || payload?.fileUrl !== oldMusicState.fileUrl) {
          return oldMusicState;
        }
        const lowFrequencyStatus = { ...(payload || {}) };
        delete lowFrequencyStatus.currentTime;
        delete lowFrequencyStatus.duration;
        if (Object.keys(lowFrequencyStatus).every((key) => key === "fileUrl")) {
          return oldMusicState;
        }
        return normalizeMusicState({ ...oldMusicState, ...lowFrequencyStatus });
      });
    });
  }, [isProjectorWindow]);

  useEffect(() => {
    if (!isProjectorWindow || !window.electronAPI?.onProjectorMusicSeek) return undefined;
    return window.electronAPI.onProjectorMusicSeek((payload) => {
      const audio = projectorAudioRef.current;
      if (!audio || payload?.fileUrl !== musicState.fileUrl || !Number.isFinite(audio.duration)) return;
      audio.currentTime = Math.min(normalizeMusicTime(payload.currentTime), audio.duration);
    });
  }, [isProjectorWindow, musicState.fileUrl]);

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.getProjectionDisplayStatus) {
      return undefined;
    }

    let isActive = true;
    window.electronAPI.getProjectionDisplayStatus()
      .then((status) => {
        if (isActive && status) setProjectionDisplayStatus(status);
      })
      .catch((error) => {
        console.error("读取投影显示器状态失败", error);
        if (isActive) {
          setProjectionDisplayStatus({
            ...defaultProjectionDisplayStatus,
            detecting: false,
            detectError: "显示器检测失败，请检查系统权限。",
            status: "error",
            code: "DISPLAY_DETECTION_FAILED",
            label: "显示器检测失败",
            reason: "显示器检测失败，请检查系统权限。"
          });
        }
      });

    const unsubscribe = window.electronAPI.onProjectionDisplayStatusChange?.((status) => {
      if (status) {
        setProjectionDisplayStatus(status);
        if (!status.connected) setHasSuccessfulProjectionOutput(false);
      }
    });

    return () => {
      isActive = false;
      unsubscribe?.();
    };
  }, [isProjectorWindow]);

  useEffect(() => {
    if (!isProjectorWindow) {
      return;
    }

    console.log("[projector latency rendered]", {
      renderedAt: performance.now(),
      mode: projectionMode,
      snapshotId: programSnapshot?.renderedAt || null
    });
  }, [isProjectorWindow, projectionMode, programSnapshot, currentLyricPageIndex, liveSlideIndex]);

  useEffect(() => {
    return () => clearBlankTimer();
  }, []);

  useEffect(() => {
    if (countdownSettings.status !== "running") return undefined;

    const timer = window.setInterval(() => {
      setCountdownSettings((oldSettings) => {
        const remainingSeconds =
          oldSettings.mode === "target"
            ? Math.max(0, getTargetTimeRemainingSeconds(oldSettings.targetTime) || 0)
            : oldSettings.endsAt
              ? Math.max(0, Math.ceil((oldSettings.endsAt - Date.now()) / 1000))
              : Math.max(0, oldSettings.remainingSeconds - 1);

        if (remainingSeconds <= 0) {
          void commitProgramState(createBlankProgramState()).then((result) => {
            if (result?.success === true) setProjectionPausedByBlank(true);
          });
          return {
            ...oldSettings,
            status: "ended",
            remainingSeconds: 0,
            endsAt: null
          };
        }

        return {
          ...oldSettings,
          remainingSeconds
        };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [countdownSettings.status, commitProgramState]);

  const refreshVoiceInputDevicesInEffect = useEffectEvent((options = {}) => {
    refreshVoiceInputDevices(options);
  });

  useEffect(() => {
    if (isProjectorWindow) return undefined;

    if (window.electronAPI?.getVoiceStatus) {
      window.electronAPI.getVoiceStatus()
        .then((status) => {
          const normalizedStatus = normalizeVoiceRuntimeStatus(status);
          setVoiceRuntimeStatus(normalizedStatus);
          setIsVoiceStarting(normalizedStatus.starting);
        })
        .catch(() => {});
    }

    if (!window.electronAPI?.onVoiceMessage) return undefined;

    return window.electronAPI.onVoiceMessage((data) => {
      if (!data) return;

      if (data.type === "status") {
        const normalizedStatus = normalizeVoiceRuntimeStatus(data);
        setVoiceRuntimeStatus(normalizedStatus);
        setIsVoiceStarting(normalizedStatus.starting);
        if (data.inputMode === "mixer" && data.available === false && String(data.reason || "").includes("设备")) {
          setVoiceInputNotice({ tone: "error", message: "当前调音台输入设备不可用，请重新选择设备" });
        }
        if (data.grammarSize !== undefined || data.songTitle !== undefined || data.language !== undefined) {
          setVoiceGrammarStatus((oldStatus) => ({
            ok: data.available !== false,
            songTitle: data.songTitle || oldStatus.songTitle,
            language: data.language || oldStatus.language,
            grammarSize: Number(data.grammarSize) || 0,
            message: data.reason || "语音词库状态已更新"
          }));
        }
        return;
      }

      if (data.type === "partial") {
        const text = data.text || "";
        setRecognizedText(text);
        if (singingToleranceEnabled) {
          processRecognizedVoiceText(text, "offline-partial", { isFinal: false });
        } else {
          setVoiceMatchResult((oldResult) => ({
            ...(oldResult || {}),
            recognizedText: text,
            source: "offline",
            reason: "部分识别中，等待最终结果",
            autoProjected: false,
            autoJumped: false,
            isFinal: false
          }));
        }
        return;
      }

      if (data.type === "result") {
        const text = data.text || "";
        setRecognizedText(text);
        processRecognizedVoiceText(text, "offline", { isFinal: true });
      }
    });
  }, [
    isProjectorWindow,
    selectedSongId,
    songForm,
    projectionMode,
    projectedSongId,
    currentLyricIndex,
    currentLyricPageIndex,
    currentLyricPageLineIndexes,
    previewState,
    voiceFollowAutoMode,
    minimumStayTime,
    voiceCandidate,
    worshipFlowState,
    matchThreshold,
    singingToleranceEnabled,
    singingMatchThreshold,
    partialConfirmCount,
    recognitionBufferSeconds,
    voiceBlockSize,
    nextLineAdvanceMs
  ]);

  useEffect(() => {
    if (!isVoiceStarting) return;

    if (
      isVoiceRunning
      || voiceRuntimeStatus.available === false
      || isVoiceRuntimeTerminalStage(voiceRuntimeStatus.stage, voiceRuntimeStatus.status)
    ) {
      setIsVoiceStarting(false);
    }
  }, [
    isVoiceRunning,
    isVoiceStarting,
    voiceRuntimeStatus.available,
    voiceRuntimeStatus.stage,
    voiceRuntimeStatus.status
  ]);

  useEffect(() => {
    if (isProjectorWindow) return undefined;
    refreshVoiceInputDevicesInEffect({ silent: true });
    return undefined;
  }, [isProjectorWindow]);

  useEffect(() => {
    if (isProjectorWindow || voiceInputMode !== "mixer" || mixerInputDevices.length > 0) {
      return undefined;
    }

    refreshVoiceInputDevicesInEffect({ silent: true });
    return undefined;
  }, [isProjectorWindow, voiceInputMode, mixerInputDevices.length]);

  useEffect(() => {
    if (isProjectorWindow) return;

    try {
      localStorage.setItem("lyricsProjectionVoiceInputMode", voiceInputMode);
      if (selectedMixerInputDeviceIndex === null) {
        localStorage.removeItem("lyricsProjectionSelectedMixerInputDeviceIndex");
      } else {
        localStorage.setItem(
          "lyricsProjectionSelectedMixerInputDeviceIndex",
          String(selectedMixerInputDeviceIndex)
        );
      }
    } catch {
      // Ignore localStorage write failures for auxiliary voice-input settings
    }
  }, [isProjectorWindow, voiceInputMode, selectedMixerInputDeviceIndex]);

  useEffect(() => {
    if (isProjectorWindow) return;
    updateCurrentSongVoiceGrammar(selectedSong, { silent: true });
  }, [isProjectorWindow, selectedSongId, songs, useSongVoiceGrammar, voiceLanguageMode, voiceRecognitionModel]);

  useEffect(() => {
    if (isProjectorWindow) {
      setIsProjectorWindowOpen(true);
      return undefined;
    }

    if (!window.electronAPI?.getProjectorWindowState) {
      return undefined;
    }

    let mounted = true;

    const applyProjectorWindowState = (state) => {
      if (!mounted) return;
      const nextProjectionEnabled = state?.projectionEnabled === true;
      const nextProjectionContentActive = state?.projectionContentActive === true;
      setIsProjectorWindowOpen(state?.isOpen === true);
      setProjectionEnabled(nextProjectionEnabled);
      setProjectionContentActive(nextProjectionContentActive);
      setHasSuccessfulProjectionOutput(nextProjectionContentActive);
    };

    window.electronAPI.getProjectorWindowState()
      .then((state) => {
        applyProjectorWindowState(state);
      })
      .catch((error) => {
        console.error("读取投影窗口状态失败", error);
      });

    if (!window.electronAPI?.onProjectorWindowStateChange) {
      return () => {
        mounted = false;
      };
    }

    const unsubscribe = window.electronAPI.onProjectorWindowStateChange((state) => {
      applyProjectorWindowState(state);
    });

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [isProjectorWindow]);

  useEffect(() => {
    if (
      isProjectorWindow
      || !isProjectorWindowOpen
      || !hasSuccessfulProjectionOutput
      || !window.electronAPI?.updateProjectorRhythm
    ) {
      return;
    }

    void window.electronAPI.updateProjectorRhythm(rhythmSettings);
  }, [hasSuccessfulProjectionOutput, isProjectorWindow, isProjectorWindowOpen, rhythmSettings]);

  useEffect(() => {
    if (isProjectorWindow || isProjectorWindowOpen) {
      return;
    }

    setMusicState((oldMusicState) => (
      oldMusicState.outputTarget === "projector" && oldMusicState.isPlaying
        ? normalizeMusicState({
            ...oldMusicState,
            isPlaying: false
          })
        : oldMusicState
    ));
  }, [isProjectorWindow, isProjectorWindowOpen]);

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.onProjectorMusicEnded) {
      return undefined;
    }

    return window.electronAPI.onProjectorMusicEnded((payload) => {
      setMusicState((oldMusicState) => {
        if (oldMusicState.outputTarget !== "projector" || !oldMusicState.fileUrl) {
          return oldMusicState;
        }

        if (payload?.fileUrl && payload.fileUrl !== oldMusicState.fileUrl) {
          return oldMusicState;
        }

        const decision = getPlaybackEndDecision(
          oldMusicState.tracks,
          oldMusicState.currentTrackId,
          oldMusicState.playMode
        );
        return normalizeMusicState({
          ...oldMusicState,
          currentTrackId: decision.currentTrackId,
          isPlaying: decision.shouldPlay,
          status: decision.shouldPlay ? "loading" : "paused"
        });
      });
    });
  }, [isProjectorWindow]);

  const handleGlobalHotkeys = useEffectEvent((event) => {
    if (event.key === "F4" || event.code === "F4") {
      event.preventDefault();
      toggleProjectorWindow();
      return;
    }

    if (isProjectorWindow) {
      return;
    }

    const isPreviewPositionHistoryShortcut =
      previewPositionEditing
      && (event.metaKey || event.ctrlKey)
      && String(event.key || "").toLowerCase() === "z"
      && !isTypingTarget(event.target);

    if (isPreviewPositionHistoryShortcut) {
      event.preventDefault();
      event.stopPropagation?.();
      if (event.shiftKey) {
        handlePreviewPositionRedo();
      } else {
        handlePreviewPositionUndo();
      }
      return;
    }

    if (editingPreviewNodeId || isTypingTarget(event.target)) {
      return;
    }

    const keyboardAction = getKeyboardNavigationAction({
      key: event.code === "Space" ? "Space" : event.key,
      projectViewMode,
      keyboardControlMode,
      activeResource,
      previewMode: previewState.mode
    });

    if (isArrowNavigationKey(event.key)) {
      console.log("[keyboard] key:", event.key, {
        projectViewMode,
        programMode: projectionMode,
        activeResource,
        keyboardControlMode,
        currentLyricPageIndex,
        currentSlideIndex
      });
    }

    if (!keyboardAction) {
      return;
    }

    if (!keyboardAction.preventDefault) {
      return;
    }

    event.preventDefault();

    if (keyboardAction.type === "preventOnly") {
      return;
    }

    if (keyboardAction.type === "navigateNext") {
      navigateKeyboardContent(1, keyboardAction.navigationMode || keyboardControlMode);
      return;
    }

    if (keyboardAction.type === "navigatePrevious") {
      navigateKeyboardContent(-1, keyboardAction.navigationMode || keyboardControlMode);
    }
  });

  useEffect(() => {
    if (isProjectorWindow) return undefined;
    if (window.electronAPI?.onControlInput) {
      return window.electronAPI.onControlInput((payload = {}) => {
        handleGlobalHotkeys({
          ...payload,
          target: document.activeElement,
          preventDefault() {}
        });
      });
    }

    window.addEventListener("keydown", handleGlobalHotkeys);
    return () => window.removeEventListener("keydown", handleGlobalHotkeys);
  }, [isProjectorWindow]);

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.setControlInputTyping) return undefined;

    const reportTypingTarget = (target) => {
      window.electronAPI.setControlInputTyping(isTypingTarget(target));
    };
    const handleFocusIn = (event) => reportTypingTarget(event.target);
    const handleFocusOut = (event) => reportTypingTarget(event.relatedTarget);

    reportTypingTarget(document.activeElement);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.electronAPI.setControlInputTyping(false);
    };
  }, [isProjectorWindow]);

  useEffect(() => {
    if (isProjectorWindow || hasInitializedStartupRouteRef.current) {
      return;
    }

    hasInitializedStartupRouteRef.current = true;

    async function initializeStartupRoute() {
      const openRuntimeWorkspace = (statusText = "已自动进入临时运行项目") => {
        setCurrentProjectId(null);
        setCurrentProject(createRuntimeProjectMeta());
        setHasProjectUndo(false);
        setAppRoute(APP_ROUTES.CONSOLE);
        setSaveStatusText("已保存");
        setProjectActionText(statusText);
      };

      setProjectActionText("正在启动控制台…");

      try {
        const hasProjectManagementAtStartup = Boolean(window.electronAPI?.listProjects);
        const projectListResult = hasProjectManagementAtStartup
          ? await window.electronAPI.listProjects()
          : { ok: true, projects: [] };
        const projects = Array.isArray(projectListResult?.projects) ? projectListResult.projects : [];
        const startupStrategy = resolveStartupProjectStrategy({
          hasProjectManagement: hasProjectManagementAtStartup,
          isProjectorWindow,
          projects
        });

        if (isProjectGateRoute(startupStrategy.route)) {
          await openProjectGate({ projects });
          return;
        }

        openRuntimeWorkspace();
      } catch (error) {
        console.error("启动项目路由失败，已回退到临时运行项目", error);
        openRuntimeWorkspace(`已进入临时运行项目：${error.message || "启动项目失败"}`);
      }
    }

    initializeStartupRoute().catch((error) => {
      console.error("初始化启动路由失败", error);
      setCurrentProjectId(null);
      setCurrentProject(createRuntimeProjectMeta());
      setHasProjectUndo(false);
      setAppRoute(APP_ROUTES.CONSOLE);
      setSaveStatusText("已保存");
      setProjectActionText(`已进入临时运行项目：${error.message || "启动项目失败"}`);
    });
  }, [isProjectorWindow]);

  useEffect(() => {
    if (!songContextMenu) return undefined;

    function handlePointerDown(event) {
      if (songContextMenuRef.current?.contains(event.target)) {
        return;
      }
      setSongContextMenu(null);
    }

    function handleContextMenuKey(event) {
      if (event.key === "Escape") {
        setSongContextMenu(null);
      }
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleContextMenuKey);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleContextMenuKey);
    };
  }, [songContextMenu]);

  useEffect(() => {
    if (
      isProjectorWindow
      || !hasProjectManagement
      || appRoute !== APP_ROUTES.CONSOLE
      || currentProjectId
      || projectHydrationRef.current
    ) {
      return;
    }

    openProjectGate().catch((error) => {
      console.error("console 路由缺少项目上下文，已回退到项目入口", error);
      setProjectActionText(error.message || "读取项目列表失败。");
    });
  }, [
    appRoute,
    currentProjectId,
    hasProjectManagement,
    isProjectorWindow
  ]);

  useEffect(() => {
    if (isProjectorWindow || !appRoute) {
      return;
    }

    const protocol = String(window.location.protocol || "");
    if (!["http:", "https:"].includes(protocol)) {
      return;
    }

    if (window.location.pathname !== appRoute) {
      window.history.replaceState({}, "", appRoute);
    }
  }, [appRoute, isProjectorWindow]);

  useEffect(() => {
    if (!slideContextMenu) return undefined;

    function handlePointerDown(event) {
      if (slideContextMenuRef.current?.contains(event.target)) {
        return;
      }
      setSlideContextMenu(null);
    }

    function handleContextMenuKey(event) {
      if (event.key === "Escape") {
        setSlideContextMenu(null);
      }
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleContextMenuKey);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleContextMenuKey);
    };
  }, [slideContextMenu]);

  useEffect(() => {
    if (!slideGroupContextMenu) return undefined;

    function handlePointerDown(event) {
      if (slideGroupContextMenuRef.current?.contains(event.target)) {
        return;
      }
      setSlideGroupContextMenu(null);
    }

    function handleContextMenuKey(event) {
      if (event.key === "Escape") {
        setSlideGroupContextMenu(null);
      }
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleContextMenuKey);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleContextMenuKey);
    };
  }, [slideGroupContextMenu]);

  useEffect(() => {
    setSongContextMenu(null);
  }, [activeResource]);

  useEffect(() => {
    setSlideContextMenu(null);
  }, [activeResource]);

  useEffect(() => {
    setSlideGroupContextMenu(null);
  }, [activeResource]);

  useEffect(() => {
    if (isProjectorWindow || !isConsoleRoute || projectHydrationRef.current) return undefined;
    handleProjectContentChange();
    return undefined;
  }, [
    currentProjectSaveSnapshot.signature,
    currentProjectId,
    isConsoleRoute,
    isProjectorWindow
  ]);

  useEffect(() => {
    if (!isProjectorWindow) {
      return undefined;
    }

    const audio = projectorAudioRef.current;
    if (!audio) {
      return undefined;
    }

    const nextMusicState = {
      fileUrl: musicState.fileUrl,
      isPlaying: musicState.isPlaying,
      outputTarget: musicState.outputTarget,
      playMode: musicState.playMode,
      volume: musicState.volume
    };
    const desiredSource = nextMusicState.outputTarget === "projector" ? nextMusicState.fileUrl : "";
    const sourceChanged = projectorAudioSourceRef.current !== desiredSource;

    if (sourceChanged) {
      projectorAudioSourceRef.current = desiredSource;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (!desiredSource) {
        return undefined;
      }
      audio.src = nextMusicState.fileUrl;
      audio.load();
    }

    audio.loop = false;
    audio.volume = nextMusicState.volume ?? defaultMusicState.volume;
    if (!desiredSource) {
      audio.pause();
      return undefined;
    }

    if (nextMusicState.isPlaying) {
      const isTrackEnded = Number.isFinite(audio.duration) && audio.duration > 0
        && audio.currentTime >= audio.duration - 0.25;
      if (isTrackEnded && nextMusicState.playMode !== "loop") {
        audio.currentTime = 0;
      }
      audio.play().catch((error) => {
        console.error("投影屏音乐播放失败", error);
        reportProjectorMusicStatus({
          isPlaying: false,
          status: "error",
          errorMessage: getMusicPlaybackErrorMessage(error, audio)
        });
      });
      return undefined;
    }

    audio.pause();
    return undefined;
  }, [
    isProjectorWindow,
    musicState.fileUrl,
    musicState.isPlaying,
    musicState.outputTarget,
    musicState.playMode,
    musicState.volume
  ]);

  useEffect(() => {
    if (isProjectorWindow || !window.electronAPI?.onAppCloseRequested) return undefined;
    return window.electronAPI.onAppCloseRequested(handleAppCloseRequest);
  }, [isProjectorWindow]);

  async function projectLyricPage(
    song,
    pageIndex,
    fallbackLineIndexes = [],
    explicitLyricLines = [],
    projectionOptions = {}
  ) {
    console.log("[projectLyricPage input]", JSON.stringify({
      pageIndex,
      fallbackLineIndexes,
      fallbackLineCount: Array.isArray(fallbackLineIndexes) ? fallbackLineIndexes.length : null,
      explicitLyricLines,
      explicitLyricLinesCount: Array.isArray(explicitLyricLines) ? explicitLyricLines.length : null
    }));
    clearBlankTimer();
    const editableSong = getEditableSong(song);
    const {
      controlSource = "manual",
      controlRevision,
      projectionIntentId
    } = projectionOptions;
    const controlContext = controlSource === "voice"
      ? { controlRevision, projectionIntentId }
      : beginManualProjectionControl("Operator projected lyric", {
          type: WORSHIP_FLOW_EVENTS.START_SONG,
          songId: editableSong?.id,
          reason: "Operator started song projection"
        });
    const shouldPreferFallback =
      Array.isArray(fallbackLineIndexes) && fallbackLineIndexes.length > 0;
    const pagePayload = getLyricPagePayload(editableSong, pageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: shouldPreferFallback,
      allowUnmatchedPageIndex: Number(pageIndex) < 0
    });
    const pageLines = Array.isArray(explicitLyricLines) && explicitLyricLines.length > 0
      ? explicitLyricLines.filter(Boolean)
      : pagePayload.lyricLines;
    const nextProgramState = buildLyricProgramState({
      song: editableSong,
      pagePayload,
      lyricLines: pageLines,
      displayStyle,
      rhythm: {
        enabled: rhythmSettings.enabled,
        active: isVoiceRhythmActive
      }
    });
    if (isDevEnvironment) {
      console.log("[title style snapshot]", {
        titleStyle: nextProgramState?.snapshot?.displayStyle?.slideTitle,
        fontSize: nextProgramState?.snapshot?.displayStyle?.slideTitle?.fontSize
      });
    }
    const result = await commitProgramState(nextProgramState, {
      controlSource,
      controlRevision: controlContext.controlRevision,
      projectionIntentId: controlContext.projectionIntentId
    });
    if (result?.success !== true) return { ...result, pagePayload };
    setPreviewState(cloneProjectionData(nextProgramState));
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("songs");
    setSelectedSongId(editableSong.id);
    if (songForm.id !== editableSong.id) {
      const nextForm = createSongForm(editableSong, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    setLastProjectedBackground(normalizeBackground(editableSong.background));
    setCurrentSequenceIndex(getLyricSequenceIndex(editableSong, pagePayload.pageIndex));
    return { ...result, success: true, pagePayload };
  }

  async function projectMatchedLyricLine(songId, matchedLineIndex, options = {}) {
    const { skipIfSamePage = true, ...projectionOptions } = options;
    const song = getLiveSongForVoiceProjection(songId);
    if (!song) {
      return {
        success: false,
        code: "VOICE_SONG_NOT_FOUND",
        message: "Voice follow song is unavailable",
        keptCurrentPage: false,
        pagePayload: null
      };
    }

    const pageIndex = findLyricPageIndexByLineIndex(song, matchedLineIndex);
    const lyricPages = getSongLyricPages(song);
    const page = pageIndex >= 0 ? lyricPages[pageIndex] : null;
    const pagePayload = getLyricPagePayloadByLineIndex(song, matchedLineIndex);
    const keptCurrentPage =
      skipIfSamePage &&
      projectionMode === "lyric" &&
      projectedSongId === song.id &&
      pageIndex >= 0 &&
      currentLyricPageIndex === pageIndex;

    if (keptCurrentPage) {
      return {
        success: true,
        keptCurrentPage: true,
        pagePayload
      };
    }

    if (pageIndex >= 0 && page) {
      const pageLines = page.lineIndexes
        .map((lineIndex) => song?.lyrics?.[lineIndex] || "")
        .filter(Boolean);
      console.log("[voice page match]", {
        songId,
        matchedLineIndex,
        pageIndex,
        pageLineIndexes: page.lineIndexes,
        pageLines,
        usingSongForm: songForm?.id === songId
      });
      const result = await projectLyricPage(
        song,
        pageIndex,
        page.lineIndexes,
        pageLines,
        projectionOptions
      );
      return {
        ...result,
        keptCurrentPage: false,
        pagePayload: result?.pagePayload || getLyricPagePayload(song, pageIndex, page.lineIndexes)
      };
    }

    const result = await projectLyricPage(
      song,
      -1,
      pagePayload?.pageLineIndexes || [matchedLineIndex],
      [],
      projectionOptions
    );
    return {
      ...result,
      keptCurrentPage: false,
      pagePayload: result?.pagePayload || pagePayload
    };
  }

  function getVoiceFollowBaseLyricIndex(song) {
    if (projectionMode === "lyric" && projectedSongId === song.id) {
      return currentLyricIndex;
    }

    if (previewState.mode === "lyric" && previewState.songId === song.id) {
      return previewState.lyricIndex;
    }

    return 0;
  }

  function clearNextLineAdvanceTimer() {
    if (nextLineAdvanceTimerRef.current) {
      window.clearTimeout(nextLineAdvanceTimerRef.current);
      nextLineAdvanceTimerRef.current = null;
    }
  }

  // Retained until stage 4 removes the legacy preview-preparation path.
  // eslint-disable-next-line no-unused-vars
  function scheduleNextLinePreparation(song, matchedIndex, baseIndex) {
    clearNextLineAdvanceTimer();
    if (matchedIndex !== baseIndex) return;

    const currentPagePayload = getLyricPagePayloadByLineIndex(song, matchedIndex);
    if (currentPagePayload.pageIndex < 0) return;
    const nextPageIndex = currentPagePayload.pageIndex + 1;
    if (nextPageIndex >= currentPagePayload.lyricPages.length) return;

    nextLineAdvanceTimerRef.current = window.setTimeout(() => {
      const nextPagePayload = getLyricPagePayload(song, nextPageIndex);
      setPreviewState({
        mode: "lyric",
        songId: song.id,
        lyricIndex: nextPagePayload.primaryLineIndex,
        lyricPageIndex: nextPagePayload.pageIndex,
        lineIndexes: nextPagePayload.pageLineIndexes,
        lyricPageLineIndexes: nextPagePayload.pageLineIndexes,
        lyricLines: nextPagePayload.lyricLines,
        lyricText: nextPagePayload.lyricText,
        nextLyricText: nextPagePayload.nextLyricText,
        slideIndex: null
      });
      setVoiceMatchResult((oldResult) =>
        oldResult
          ? {
              ...oldResult,
              reason: `${oldResult.reason}；${nextLineAdvanceMs}ms 后已预备下一页`
            }
          : oldResult
      );
    }, Math.max(0, Number(nextLineAdvanceMs) || 0));
  }

  function setReverbTolerance(value) {
    setReverbToleranceEnabled(value);
    setMatchThreshold((oldThreshold) => {
      if (value && oldThreshold > 0.45) return 0.45;
      if (!value && oldThreshold < 0.6) return 0.6;
      return oldThreshold;
    });
  }

  function appendRecognitionFragment(fragment, source, isFinal) {
    const text = String(fragment || "").trim();
    if (!text) {
      const currentBuffer = recognitionBufferRef.current.map((item) => item.text).join(" ");
      setRecognitionBufferText(currentBuffer);
      return currentBuffer;
    }

    const now = Date.now();
    const keepMs = clampNumber(recognitionBufferSeconds, 0.3, 3, 0.6) * 1000;
    const nextBuffer = recognitionBufferRef.current.filter((item) => now - item.timestamp <= keepMs);
    const lastItem = nextBuffer[nextBuffer.length - 1];
    if (lastItem && text.includes(lastItem.text) && now - lastItem.timestamp <= 3000) {
      nextBuffer[nextBuffer.length - 1] = { text, timestamp: now, source, isFinal };
    } else if (lastItem && lastItem.text.includes(text) && now - lastItem.timestamp <= 1200) {
      nextBuffer[nextBuffer.length - 1] = { ...lastItem, timestamp: now, source, isFinal };
    } else if (!lastItem || lastItem.text !== text || now - lastItem.timestamp > 800) {
      nextBuffer.push({ text, timestamp: now, source, isFinal });
    }
    recognitionBufferRef.current = nextBuffer;
    const bufferText = nextBuffer.map((item) => item.text).join(" ");
    setRecognitionBufferText(bufferText);
    return bufferText;
  }

  function resetVoiceConfirmation(reason = "Voice follow candidate reset") {
    setVoiceCandidate(null);
    setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
      type: VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE,
      at: Date.now(),
      reason
    }));
  }

  function nextProjectionIntentId() {
    projectionIntentSequenceRef.current += 1;
    return projectionIntentSequenceRef.current;
  }

  function beginManualProjectionControl(reason, nextWorshipEvent = null) {
    controlRevisionRef.current += 1;
    projectionIntentSequenceRef.current += 1;
    const projectionIntentId = projectionIntentSequenceRef.current;
    resetVoiceConfirmation(reason);
    if (nextWorshipEvent) {
      setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
        ...nextWorshipEvent,
        at: Date.now()
      }));
    }
    return {
      controlRevision: controlRevisionRef.current,
      projectionIntentId
    };
  }

  function handleVoiceFollowAutoModeChange(enabled) {
    beginManualProjectionControl(
      enabled ? "Operator enabled auto follow" : "Operator disabled auto follow"
    );
    setVoiceFollowAutoMode(enabled);
  }

  function handleManualWorshipFlowChange(event) {
    beginManualProjectionControl(
      event?.reason || "Operator changed worship flow",
      event
    );
  }

  async function executeVoiceFollowAdvance(request) {
    const projectionIntentId = nextProjectionIntentId();
    setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
      type: VOICE_FOLLOW_EVENTS.READY,
      at: request.receivedAt,
      reason: request.reason
    }));

    const result = await executeVoiceProjection({
      decision: VOICE_FOLLOW_DECISIONS.ADVANCE,
      controlRevision: request.controlRevision,
      projectionIntentId,
      songId: request.songId,
      matchedIndex: request.matchedIndex
    }, {
      isControlRevisionCurrent: (revision) => controlRevisionRef.current === revision,
      projectMatchedLyric: (voiceRequest) => projectMatchedLyricLine(
        voiceRequest.songId,
        voiceRequest.matchedIndex,
        {
          controlSource: "voice",
          controlRevision: voiceRequest.controlRevision,
          projectionIntentId: voiceRequest.projectionIntentId
        }
      ),
      syncPreview: () => previewMatchedLyricLine(request.songId, request.matchedIndex)
    });

    if (result.status === "SUCCESS") {
      const completedAt = Date.now();
      lastSuccessfulProjectionAtRef.current = completedAt;
      setVoiceCandidate(null);
      setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
        type: VOICE_FOLLOW_EVENTS.PROJECT_SUCCESS,
        at: completedAt,
        reason: request.reason
      }));
      setVoiceMatchResult((currentResult) => currentResult
        ? {
            ...currentResult,
            autoProjected: true,
            autoJumped: true,
            voiceFollowState: "SUCCESS"
          }
        : currentResult);
      if (request.isFinalLyric) {
        setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
          type: WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED,
          songId: request.songId,
          at: completedAt,
          reason: "Final lyric projected by voice follow"
        }));
      }
      return result;
    }

    setVoiceCandidate(null);
    if (result.status === "SUPERSEDED") {
      setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
        type: VOICE_FOLLOW_EVENTS.MANUAL_OVERRIDE,
        at: Date.now(),
        reason: result.reason
      }));
      return result;
    }

    console.error("[voice follow projection failed]", {
      songId: request.songId,
      matchedIndex: request.matchedIndex,
      reason: result.reason
    });
    setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
      type: VOICE_FOLLOW_EVENTS.PROJECT_FAILURE,
      at: Date.now(),
      reason: result.reason
    }));
    setVoiceMatchResult((currentResult) => currentResult
      ? {
          ...currentResult,
            autoProjected: false,
            autoJumped: false,
            voiceFollowState: "FAILED",
            reason: `Projection failed: ${result.reason}`,
            projectionFailureReason: result.reason
        }
      : currentResult);
    return result;
  }

  function processRecognizedVoiceText(rawText, source = "mock", options = {}) {
    const text = String(rawText || "").trim();
    const isFinal = options.isFinal !== false;
    const isPartial = !isFinal;
    const receivedAt = Date.now();
    setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
      type: VOICE_FOLLOW_EVENTS.LISTEN,
      at: receivedAt,
      reason: `Recognition received from ${source}`
    }));
    const bufferText = singingToleranceEnabled
      ? appendRecognitionFragment(text, source, isFinal)
      : "";
    const textForMatch = singingToleranceEnabled && bufferText ? bufferText : text;
    const song = getLiveSongForVoiceProjection(selectedSong?.id);
    if (!song?.lyrics?.length) {
      setVoiceMatchResult({
        recognizedText: text,
        bufferText,
        matchedIndex: -1,
        matchedLine: "",
        score: 0,
        confidence: 0,
        decision: VOICE_FOLLOW_DECISIONS.IGNORE,
        reason: "当前歌曲没有可匹配歌词",
        autoProjected: false,
        autoJumped: false,
        requiredConfirmations: 0,
        remainingStayTime: 0,
        worshipFlowState: worshipFlowState.state
      });
      setVoiceCandidate(null);
      return;
    }

    const baseIndex = getVoiceFollowBaseLyricIndex(song);
    const baseThreshold = singingToleranceEnabled ? singingMatchThreshold : matchThreshold;
    const normalizedCandidate = normalizeRecognizedText(textForMatch);
    const effectiveThreshold =
      singingToleranceEnabled && normalizedCandidate.length < 4
        ? Math.max(baseThreshold, isPartial ? 0.58 : 0.52)
        : baseThreshold;
    const sourceType =
      singingToleranceEnabled && bufferText && bufferText !== text
        ? "buffer"
        : isPartial
          ? "partial"
          : "final";
    const match = matchRecognizedTextToLyrics(textForMatch, song.lyrics, baseIndex, {
      singingToleranceEnabled,
      sourceType,
      threshold: effectiveThreshold
    });
    const highlighted = voiceHighlightControllerRef.current?.show({
      matchedIndex: match.matchedIndex,
      confidence: match.score
    }) === true;
    if (highlighted) {
      setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
        type: VOICE_FOLLOW_EVENTS.MATCH,
        at: receivedAt,
        reason: match.reason
      }));
    }

    const hasCurrentProgramLyric = projectionMode === "lyric" && projectedSongId === song.id;
    const decisionInput = {
      recognizedText: textForMatch,
      matchedIndex: match.matchedIndex,
      confidence: match.score,
      minimumConfidence: effectiveThreshold,
      currentProjectedIndex: hasCurrentProgramLyric ? currentLyricIndex : null,
      currentProjectedPageLineIndexes: hasCurrentProgramLyric
        ? currentLyricPageLineIndexes
        : [],
      currentSongId: worshipFlowState.songId ?? song.id,
      candidateSongId: song.id,
      lastLyricIndex: song.lyrics.length - 1,
      voiceFollowAutoMode,
      worshipFlowState: worshipFlowState.state,
      previousCandidate: voiceCandidate,
      lastSuccessfulProjectionAt: lastSuccessfulProjectionAtRef.current,
      now: receivedAt,
      minimumStayTime,
      controlRevision: controlRevisionRef.current
    };
    let decision = evaluateVoiceFollowDecision(decisionInput);
    const restoredSong = decision.restoreSong;

    if (restoredSong) {
      setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
        type: WORSHIP_FLOW_EVENTS.CURRENT_SONG_MATCH,
        songId: song.id,
        at: receivedAt,
        reason: decision.reason
      }));
      decision = evaluateVoiceFollowDecision({
        ...decisionInput,
        worshipFlowState: "SONG",
        previousCandidate: decision.nextCandidate
      });
      if (decision.isFinalLyric && decision.decision !== VOICE_FOLLOW_DECISIONS.ADVANCE) {
        setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
          type: WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED,
          songId: song.id,
          at: receivedAt,
          reason: "Restarted end pending after repeated final lyric"
        }));
      }
    }

    const finalLyricAlreadyVisible =
      voiceFollowAutoMode
      && worshipFlowState.state === "SONG"
      && decision.isFinalLyric
      && decision.decision === VOICE_FOLLOW_DECISIONS.HIGHLIGHT
      && decision.reason === "Already projected";
    if (finalLyricAlreadyVisible) {
      setWorshipFlowState((flow) => transitionWorshipFlowState(flow, {
        type: WORSHIP_FLOW_EVENTS.FINAL_LYRIC_PROJECTED,
        songId: song.id,
        at: receivedAt,
        reason: "Final lyric was already visible in Program"
      }));
    }

    setVoiceCandidate(decision.nextCandidate);
    if (decision.decision === VOICE_FOLLOW_DECISIONS.CONFIRM) {
      setVoiceFollowMachine((machine) => transitionVoiceFollowMachine(machine, {
        type: VOICE_FOLLOW_EVENTS.CONFIRM,
        at: receivedAt,
        reason: decision.reason
      }));
    }
    setVoiceMatchResult({
      recognizedText: text,
      bufferText,
      source,
      matchedIndex: match.matchedIndex,
      matchedLine: match.matchedLine,
      score: match.score,
      confidence: match.score,
      threshold: effectiveThreshold,
      matchReason: match.reason,
      decision: decision.decision,
      reason: decision.reason,
      autoAdvanceReady: decision.decision === VOICE_FOLLOW_DECISIONS.ADVANCE,
      autoProjected: false,
      autoJumped: false,
      confirmationCount: decision.confirmationCount,
      requiredConfirmations: decision.requiredConfirmations,
      partialConfirmationCount: isPartial ? decision.confirmationCount : 0,
      remainingStayTime: decision.remainingStayTime,
      restoreSong: restoredSong,
      isFinalLyric: decision.isFinalLyric,
      voiceFollowState: decision.decision === VOICE_FOLLOW_DECISIONS.CONFIRM
        ? "CONFIRMING"
        : highlighted
          ? "MATCHED"
          : "LISTENING",
      worshipFlowState: decisionInput.worshipFlowState === "SONG_END_PENDING"
        && restoredSong
        ? "SONG"
        : worshipFlowState.state,
      isFinal
    });

    if (decision.decision === VOICE_FOLLOW_DECISIONS.ADVANCE) {
      void executeVoiceFollowAdvance({
        songId: song.id,
        matchedIndex: match.matchedIndex,
        controlRevision: controlRevisionRef.current,
        receivedAt,
        reason: decision.reason,
        isFinalLyric: decision.isFinalLyric
      });
    }
  }

  function simulateVoiceRecognition() {
    processRecognizedVoiceText(recognizedText, "mock", { isFinal: true });
  }

  async function updateCurrentSongVoiceGrammar(song = selectedSong, options = {}) {
    const enabled = options.enabled ?? useSongVoiceGrammar;
    const songForGrammar = getEditableSong(song || selectedSong);
    const grammarTargetModel = voiceRuntimeStatus.running
      ? activeVoiceRecognitionModel
      : voiceRecognitionModel;
    const language = grammarTargetModel === "sensevoice"
      ? "zh"
      : (
        options.language || (voiceLanguageMode === "auto"
          ? detectSongLanguage(songForGrammar)
          : voiceLanguageMode)
      );
    const grammar = enabled ? buildVoiceGrammarForSong(songForGrammar, language) : ["[unk]"];
    const songTitle = enabled ? songForGrammar?.title || "未命名歌曲" : "普通识别模式";

    if (!window.electronAPI?.updateVoiceGrammar) {
      const message = "Electron 语音词库接口不可用";
      setVoiceGrammarStatus({
        ok: false,
        songTitle,
        language,
        grammarSize: grammar.length,
        message
      });
      return { ok: false, grammarSize: grammar.length, message };
    }

    try {
      const result = await window.electronAPI.updateVoiceGrammar({
        language,
        grammar,
        songTitle,
        voiceRecognitionModel: grammarTargetModel
      });
      const message = enabled
        ? result.message || (result.workerRunning ? "已使用当前歌曲歌词限定识别" : "未启动识别，词库将在启动后应用")
        : "普通识别模式";
      setVoiceGrammarStatus({
        ok: result.ok !== false,
        songTitle,
        language,
        grammarSize: result.grammarSize ?? grammar.length,
        message
      });
      return result;
    } catch (error) {
      const message = `词库更新失败：${error.message}`;
      setVoiceGrammarStatus({
        ok: false,
        songTitle,
        language,
        grammarSize: grammar.length,
        message
      });
      if (!options.silent) {
        console.error(message);
      }
      return { ok: false, grammarSize: grammar.length, message };
    }
  }

  async function refreshVoiceInputDevices(options = {}) {
    if (!window.electronAPI?.getVoiceInputDevices) {
      const message = "Electron 音频输入设备接口不可用";
      setMixerInputDevices([]);
      setVoiceInputNotice({ tone: "error", message });
      return { ok: false, devices: [], message };
    }

    if (!options.silent) {
      setIsRefreshingVoiceInputDevices(true);
    }

    try {
      const result = await window.electronAPI.getVoiceInputDevices();
      const devices = Array.isArray(result?.devices)
        ? result.devices
            .filter((device) => Number(device?.maxInputChannels) > 0)
            .map((device) => ({
              ...device,
              index: normalizeVoiceInputDeviceIndex(device?.index)
            }))
            .filter((device) => device.index !== null)
        : [];
      setMixerInputDevices(devices);

      const hasSelectedDevice = selectedMixerInputDeviceIndex !== null
        && devices.some((device) => device.index === selectedMixerInputDeviceIndex);

      if (voiceInputMode === "mixer" && selectedMixerInputDeviceIndex !== null && !hasSelectedDevice) {
        setVoiceInputNotice({ tone: "error", message: "当前调音台输入设备不可用，请重新选择设备" });
      } else if (!result?.ok) {
        setVoiceInputNotice({
          tone: "error",
          message: result?.message || "读取音频输入设备失败"
        });
      } else if (!options.silent) {
        setVoiceInputNotice({
          tone: "info",
          message: devices.length ? `已刷新 ${devices.length} 个输入设备` : "未找到可用输入设备"
        });
      } else if (voiceInputNotice.message && voiceInputNotice.tone !== "warning") {
        setVoiceInputNotice({ tone: "", message: "" });
      }

      return {
        ok: result?.ok !== false,
        devices,
        message: result?.message || ""
      };
    } catch (error) {
      const message = `读取音频输入设备失败：${error.message}`;
      setMixerInputDevices([]);
      setVoiceInputNotice({ tone: "error", message });
      return { ok: false, devices: [], message };
    } finally {
      if (!options.silent) {
        setIsRefreshingVoiceInputDevices(false);
      }
    }
  }

  function handleVoiceInputModeChange(nextMode) {
    if (nextMode === voiceInputMode) return;
    setVoiceInputMode(nextMode);

    if (nextMode === "mixer" && mixerInputDevices.length === 0) {
      refreshVoiceInputDevices({ silent: true });
    }

    if (voiceRuntimeStatus.running) {
      setVoiceInputNotice({ tone: "warning", message: "识别来源已更改，请重启语音识别后生效" });
      return;
    }

    if (nextMode === "mixer" && selectedMixerInputDeviceIndex === null) {
      setVoiceInputNotice({ tone: "info", message: "请选择调音台输入设备后再启动识别" });
      return;
    }

    setVoiceInputNotice({ tone: "", message: "" });
  }

  function handleVoiceRecognitionModelChange(nextModel) {
    if (nextModel === voiceRecognitionModel) return;
    setVoiceRecognitionModel(nextModel);

    if (voiceRuntimeStatus.running) {
      setVoiceRecognitionModelNotice(
        nextModel === activeVoiceRecognitionModel ? "" : "请重启语音识别后生效"
      );
      return;
    }

    setVoiceRecognitionModelNotice("");
  }

  function handleMixerInputDeviceChange(value) {
    const nextDeviceIndex = normalizeVoiceInputDeviceIndex(value);
    setSelectedMixerInputDeviceIndex(nextDeviceIndex);

    if (voiceRuntimeStatus.running) {
      setVoiceInputNotice({ tone: "warning", message: "调音台设备已更改，请重启语音识别后生效" });
      return;
    }

    if (nextDeviceIndex === null) {
      setVoiceInputNotice({ tone: "info", message: "请选择调音台输入设备后再启动识别" });
      return;
    }

    setVoiceInputNotice({ tone: "", message: "" });
  }

  async function startOfflineVoiceRecognition() {
    if (!window.electronAPI?.startVoiceRecognition) {
      setIsVoiceStarting(false);
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
        available: false,
        running: false,
        mode: "disabled",
        reason: "Electron 语音识别接口不可用"
      }));
      return;
    }

    if (isVoiceBusy) {
      return;
    }

    const startRequestId = voiceStartRequestIdRef.current + 1;
    voiceStartRequestIdRef.current = startRequestId;
    const startingMessage = voiceRecognitionModel === "sensevoice"
      ? "SenseVoice 模型加载中..."
      : "Vosk 启动中...";

    try {
      setVoiceRecognitionModelNotice("");
      setIsVoiceStarting(true);
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
        available: true,
        running: false,
        starting: true,
        stage: "starting",
        status: "starting",
        mode: "offline",
        reason: startingMessage,
        modelStatus: startingMessage,
        recognitionModel: voiceRecognitionModel,
        language: voiceRecognitionModel === "sensevoice" ? "zh" : effectiveVoiceLanguage,
        inputMode: voiceInputMode,
        inputDeviceIndex: voiceInputMode === "mixer" ? selectedMixerInputDeviceIndex : null,
        inputDeviceName: voiceInputMode === "mixer" ? selectedMixerInputDevice?.name || "" : ""
      }));
      if (voiceInputMode === "mixer") {
        if (selectedMixerInputDeviceIndex === null) {
          const reason = "请选择调音台输入设备后再启动识别";
          setIsVoiceStarting(false);
          setVoiceInputNotice({ tone: "error", message: reason });
          setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
            available: false,
            running: false,
            mode: "offline",
            reason,
            modelStatus: reason,
            inputMode: voiceInputMode
          }));
          return;
        }

        if (!selectedMixerInputDevice) {
          const reason = "当前调音台输入设备不可用，请重新选择设备";
          setIsVoiceStarting(false);
          setVoiceInputNotice({ tone: "error", message: reason });
          setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
            available: false,
            running: false,
            mode: "offline",
            reason,
            modelStatus: reason,
            inputMode: voiceInputMode,
            inputDeviceIndex: selectedMixerInputDeviceIndex
          }));
          return;
        }
      }

      await updateCurrentSongVoiceGrammar(selectedSong, { silent: true });
      if (voiceStartRequestIdRef.current !== startRequestId) {
        return;
      }
      const status = await window.electronAPI.startVoiceRecognition({
        voiceRecognitionModel,
        blockSize: voiceBlockSize,
        language: voiceRecognitionModel === "sensevoice" ? "zh" : effectiveVoiceLanguage,
        inputMode: voiceInputMode,
        inputDeviceIndex: voiceInputMode === "mixer" ? selectedMixerInputDeviceIndex : null,
        inputDeviceName: voiceInputMode === "mixer" ? selectedMixerInputDevice?.name || "" : ""
      });
      if (voiceStartRequestIdRef.current !== startRequestId) {
        return;
      }
      if (status?.available === false || status?.running === true) {
        setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus(status));
      }
      setIsVoiceStarting(normalizeVoiceRuntimeStatus(status).starting);
      if (status?.available !== false) {
        setVoiceInputNotice({ tone: "", message: "" });
      }
    } catch (error) {
      setIsVoiceStarting(false);
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
        available: false,
        running: false,
        mode: "offline",
        reason: `启动离线识别失败：${error.message}`
      }));
    }
  }

  async function stopOfflineVoiceRecognition() {
    if (!window.electronAPI?.stopVoiceRecognition) {
      setIsVoiceStarting(false);
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
        available: false,
        running: false,
        mode: "disabled",
        reason: "Electron 语音识别接口不可用"
      }));
      return;
    }

    try {
      voiceStartRequestIdRef.current += 1;
      setIsVoiceStarting(false);
      setVoiceRuntimeStatus((currentStatus) => normalizeVoiceRuntimeStatus({
        ...currentStatus,
        running: false,
        starting: false,
        stage: "stopped",
        status: "stopped",
        reason: "语音识别已停止",
        modelStatus: "语音识别已停止"
      }));
      const status = await window.electronAPI.stopVoiceRecognition();
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus(status));
    } catch (error) {
      setIsVoiceStarting(false);
      setVoiceRuntimeStatus(normalizeVoiceRuntimeStatus({
        available: false,
        running: false,
        mode: "offline",
        reason: `停止离线识别失败：${error.message}`
      }));
    }
  }

  function clearVoiceRecognition() {
    setRecognizedText("");
    setVoiceMatchResult(null);
    setRecognitionBufferText("");
    recognitionBufferRef.current = [];
    beginManualProjectionControl("Voice recognition cleared");
    voiceHighlightControllerRef.current?.clear();
    clearNextLineAdvanceTimer();
  }

  function commitCurrentSongDraftBeforeSelection(nextSongId) {
    if (!songForm.id || songForm.id === nextSongId) return;
    const nextSongs = commitDraftSongToSongs(songs, { allowOutsideModal: true });
    setSongs(nextSongs);
  }

  function selectSongForEditing(songId) {
    const song = getSongById(songId);
    if (!song) return;

    commitCurrentSongDraftBeforeSelection(song.id);
    setActiveResource("songs");
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    const nextForm = createSongForm(song, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setSelectedLyricPageIndex(0);
    setCurrentSequenceIndex(
      showSongTitlePage
        ? getSongTitleSequenceIndex(song)
        : getLyricSequenceIndex(song, 0)
    );
  }

  function selectSongTitleForPreview(songId) {
    const song = getSongById(songId);
    if (!song) return;

    selectSongForEditing(song.id);
    setCurrentSequenceIndex(getSongTitleSequenceIndex(song));
    setPreviewState(buildSongTitlePreviewState(song));
  }

  function selectSongForPreview(songId) {
    const song = getSongById(songId);
    if (!song) return;

    if (showSongTitlePage) {
      selectSongTitleForPreview(song.id);
      return;
    }

    selectLyricForPreview(song.id, 0);
  }

  function selectLyricPageForPreview(songId, pageIndex, fallbackLineIndexes = [], explicitLyricLines = []) {
    const song = getEditableSong(getSongById(songId));
    if (!song) return;

    const shouldPreferFallback =
      Array.isArray(fallbackLineIndexes) && fallbackLineIndexes.length > 0;
    const pagePayload = getLyricPagePayload(song, pageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: shouldPreferFallback,
      allowUnmatchedPageIndex: Number(pageIndex) < 0
    });
    const pageLines = Array.isArray(explicitLyricLines) && explicitLyricLines.length > 0
      ? explicitLyricLines.filter(Boolean)
      : pagePayload.lyricLines;
    setActiveResource("songs");
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    if (songForm.id !== song.id) {
      commitCurrentSongDraftBeforeSelection(song.id);
      const nextForm = createSongForm(song, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    setSelectedLyricPageIndex(pagePayload.pageIndex);
    setCurrentSequenceIndex(getLyricSequenceIndex(song, pagePayload.pageIndex));
    setPreviewState(buildSongLyricPreviewState(
      song,
      pagePayload.pageIndex,
      pagePayload.pageLineIndexes,
      pageLines
    ));
  }

  function selectLyricForPreview(songId, lyricIndex) {
    return previewMatchedLyricLine(songId, lyricIndex);
  }

  function previewMatchedLyricLine(songId, matchedLineIndex) {
    const song = getLiveSongForVoiceProjection(songId);
    if (!song) return null;

    const pageIndex = findLyricPageIndexByLineIndex(song, matchedLineIndex);
    const lyricPages = getSongLyricPages(song);
    const page = pageIndex >= 0 ? lyricPages[pageIndex] : null;
    const pagePayload = getLyricPagePayloadByLineIndex(song, matchedLineIndex);

    if (pageIndex >= 0 && page) {
      const pageLines = page.lineIndexes
        .map((lineIndex) => song?.lyrics?.[lineIndex] || "")
        .filter(Boolean);
      selectLyricPageForPreview(song.id, pageIndex, page.lineIndexes, pageLines);
      return getLyricPagePayload(song, pageIndex, page.lineIndexes);
    }

    setActiveResource("songs");
    clearBlankTimer();
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    if (songForm.id !== song.id) {
      commitCurrentSongDraftBeforeSelection(song.id);
      const nextForm = createSongForm(song, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    setCurrentSequenceIndex(getLyricSequenceIndex(song, pagePayload.pageIndex));
    setPreviewState(buildSongLyricPreviewState(
      song,
      pagePayload.pageIndex,
      pagePayload.pageLineIndexes,
      pagePayload.lyricLines
    ));
    return pagePayload;
  }

  function selectSlideForPreview(index) {
    const selection = selectSlideForEditing(index, "selected", { openEditor: false });
    if (!selection) return;
    const safeIndex = selection.selectedSlideIndex;
    setPreviewState(buildSlidePreviewState(safeIndex, {
      slideList: selection.slideList,
      previewEditingSlideIndex: safeIndex,
      previewSlideForm: selection.slideForm
    }));
  }

  function previewCountdown() {
    setActiveResource("countdown");
    setKeyboardControlMode("disabled");
    setPreviewState({
      mode: "countdown",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    });
  }

  function selectCountdownPanel() {
    setActiveResource("countdown");
    setKeyboardControlMode("disabled");
  }

  function clearPreview() {
    setPreviewState({
      mode: "blank",
      explicitlyCleared: true,
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    });
  }

  function getPreviewSongSequenceIndex() {
    if (previewState.mode === "songTitle") {
      const song = getSongById(previewState.songId);
      return getSongTitleSequenceIndex(song);
    }

    if (previewState.mode === "lyric") {
      const song = getSongById(previewState.songId);
      return getLyricSequenceIndex(song, previewState.lyricPageIndex ?? 0);
    }

    return Math.min(Math.max(currentSequenceIndex, 0), Math.max(songProjectionSequence.length - 1, 0));
  }

  function previewAdjacent(direction) {
    if (previewTextTransactionRef.current) {
      void commitPendingPreviewTextEdit({ flush: true });
    }
    if (previewState.mode === "slide" || activeResource === "slides") {
      const baseIndex = previewState.mode === "slide" ? previewState.slideIndex : currentSlideIndex;
      const safeIndex = getAdjacentSlideIndexWithinGroup(baseIndex, direction);
      selectSlideForPreview(safeIndex);
      return;
    }

    const safeIndex = Math.min(
      Math.max(getPreviewSongSequenceIndex() + direction, 0),
      songProjectionSequence.length - 1
    );
    const item = songProjectionSequence[safeIndex];
    if (!item) return;
    if (item.kind === "songTitle") {
      selectSongTitleForPreview(item.songId);
    } else {
      selectLyricPageForPreview(item.songId, item.lyricPageIndex, item.lineIndexes);
    }
  }

  function sendCurrentSelectionToPreview() {
    if (previewTextTransactionRef.current) {
      void commitPendingPreviewTextEdit({ flush: true });
    }
    if (activeResource === "slides") {
      selectSlideForPreview(currentSlideIndex);
      return;
    }

    if (activeResource === "countdown") {
      previewCountdown();
      return;
    }

    if (songForm?.id && songFormLyricPages.length > 0) {
      const previewPageIndex =
        Number.isInteger(selectedLyricPageIndex) &&
        selectedLyricPageIndex >= 0 &&
        selectedLyricPageIndex < songFormLyricPages.length
          ? selectedLyricPageIndex
          : Number.isInteger(currentSongFormLyricPageIndex) &&
              currentSongFormLyricPageIndex >= 0 &&
              currentSongFormLyricPageIndex < songFormLyricPages.length
            ? currentSongFormLyricPageIndex
            : 0;
      const previewPage = songFormLyricPages[previewPageIndex];
      const previewLineIndexes = Array.isArray(previewPage?.lineIndexes)
        ? previewPage.lineIndexes
        : [];
      const previewLines = previewLineIndexes
        .map((lineIndex) => songFormLyrics[lineIndex] || "")
        .filter(Boolean);

      selectLyricPageForPreview(songForm.id, previewPageIndex, previewLineIndexes, previewLines);
      return;
    }

    if (selectedSong?.id) {
      selectSongForPreview(selectedSong.id);
      return;
    }

    setPreviewState(cloneProjectionData(previewState));
  }

  function sendPreviewToProjection() {
    if (previewState.externalSong) {
      const song = addJiyanSongToLibrary(previewState.externalSong, { quiet: true });
      if (previewState.mode === "songTitle") {
        projectSongTitle(song);
        return;
      }

      if (previewState.mode === "lyric") {
        projectLyricPage(
          song,
          previewState.lyricPageIndex ?? 0,
          previewState.lyricPageLineIndexes,
          previewState.lyricLines
        );
        return;
      }
    }

    if (previewState.mode === "songTitle") {
      const song = getSongById(previewState.songId);
      projectSongTitle(song);
      return;
    }

    if (previewState.mode === "lyric") {
      const song = getSongById(previewState.songId);
      projectLyricPage(
        song,
        previewState.lyricPageIndex ?? 0,
        previewState.lyricPageLineIndexes,
        previewState.lyricLines
      );
      return;
    }

    if (previewState.mode === "slide") {
      projectSlide(previewState.slideIndex || 0);
      return;
    }

    if (previewState.mode === "countdown") {
      projectCountdown();
      return;
    }

    clearProjection();
  }

  function projectPreviousLyric() {
    if (projectionPausedByBlank) {
      movePreviewPrevious();
    } else {
      projectPreviousProgram();
    }
  }

  function projectNextLyric() {
    if (projectionPausedByBlank) {
      movePreviewNext();
    } else {
      projectNextProgram();
    }
  }

  function selectSong(song) {
    selectSongForEditing(song.id);
  }

  function startAddingOfferingTemplateSong() {
    openSongsPanel();
    setShowAddSongMenu(false);
    const title = getUniqueSongTitle(songs, defaultOfferingTemplateSong.title);
    const lyrics = [...defaultOfferingTemplateSong.lyrics];
    const newSong = withNormalizedSong({
      ...defaultOfferingTemplateSong,
      id: getNextSongId(songs),
      duration: "",
      background: emptyBackground,
      source: undefined,
      externalId: undefined,
      title,
      defaultLinesPerPage: lyricsLinesPerScreen,
      lyrics,
      lyricPages: buildDefaultLyricPages(lyrics, lyricsLinesPerScreen)
    }, lyricsLinesPerScreen);
    const nextSongs = [...songs, newSong];
    setSongs(nextSongs);
    setSelectedSongId(newSong.id);
    const nextForm = createSongForm(newSong, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setSelectedLyricPageIndex(0);
    setShowSongEditModal(true);
  }

  function openSongsPanel() {
    setActiveResource("songs");
    setKeyboardControlMode("songs");
  }

  function openSlidesPanel() {
    setActiveResource("slides");
    setSlideEditMode("selected");
    setKeyboardControlMode("slides");
  }

  function startAddingSong() {
    openSongsPanel();
    setShowAddSongMenu(false);
    const nextForm = createSongForm(null, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setShowSongEditModal(true);
  }

  function openJiyanPanel() {
    openSongsPanel();
    setShowAddSongMenu(false);
    setShowJiyanPanel(true);
  }

  function applyLyricsToSongForm(lyrics) {
    const safeLyrics = Array.isArray(lyrics)
      ? lyrics.map((line) => String(line || "").trim()).filter(Boolean)
      : parseLyricsText(String(lyrics || ""));
    const text = safeLyrics.join("\n");
    const nextLyricPages = buildDefaultLyricPages(safeLyrics, songFormDefaultLinesPerPage);

    setSongForm((oldForm) => ({
      ...oldForm,
      lyricsText: text,
      lyricPages: nextLyricPages
    }));
    setSongFormNeedsPaginationRegeneration(false);

    if (songForm.id) {
      setPreviewState((oldPreviewState) => {
        if (oldPreviewState.songId !== songForm.id) {
          return oldPreviewState;
        }

        if (safeLyrics.length === 0) {
          return {
            ...oldPreviewState,
            lyricIndex: -1,
            lyricPageIndex: -1,
            lyricPageLineIndexes: [],
            lyricText: "",
            nextLyricText: ""
          };
        }

        return {
          ...oldPreviewState,
          mode: showSongTitlePage ? "songTitle" : "lyric",
          lyricIndex: 0,
          lyricPageIndex: nextLyricPages[0] ? 0 : -1,
          lyricPageLineIndexes: nextLyricPages[0]?.lineIndexes || [],
          lyricText: safeLyrics[0] || "",
          nextLyricText: safeLyrics[1] || ""
        };
      });
    }
  }

  function applySongLyricsToOfferingTemplate(sourceSong) {
    if (!sourceSong) return;
    applyLyricsToSongForm(sourceSong.lyrics || []);
  }

  async function extractJiyanDb() {
    if (!window.electronAPI?.extractJiyanDb) {
      setJiyanStatus("当前环境未提供 Electron 数据库接口。");
      return;
    }

    setJiyanLoading(true);
    setJiyanStatus("正在准备诗歌数据库...");
    try {
      const result = await window.electronAPI.extractJiyanDb();
      setJiyanStatus(
        result.message?.replaceAll("极演数据库", "诗歌数据库").replaceAll("极演诗歌库", "诗歌库")
          || (result.ok ? "已准备诗歌数据库，可以检查结构" : "准备诗歌数据库失败。")
      );
      if (!result.ok) {
        setJiyanInspectResult(null);
      }
    } catch (error) {
      setJiyanStatus(`准备诗歌数据库失败：${error.message}`);
    } finally {
      setJiyanLoading(false);
    }
  }

  async function inspectJiyanDb() {
    if (!window.electronAPI?.inspectJiyanDb) {
      setJiyanStatus("当前环境未提供 Electron 数据库接口。");
      return;
    }

    setJiyanLoading(true);
    setJiyanStatus("正在检查数据库结构...");
    try {
      const result = await window.electronAPI.inspectJiyanDb();
      setJiyanInspectResult(result);
      setJiyanStatus(result.ok ? "数据库结构检查完成。" : result.message || "检查数据库结构失败。");
    } catch (error) {
      setJiyanInspectResult(null);
      setJiyanStatus(`检查数据库结构失败：${error.message}`);
    } finally {
      setJiyanLoading(false);
    }
  }

  async function searchJiyanSongs() {
    const keyword = jiyanKeyword.trim();
    if (!keyword) {
      setJiyanStatus("请输入关键词");
      setJiyanSearchResults([]);
      return;
    }

    if (!window.electronAPI?.searchJiyanSongs) {
      setJiyanStatus("当前环境未提供诗歌库搜索接口。");
      return;
    }

    setJiyanLoading(true);
    setJiyanStatus("正在搜索诗歌库...");
    try {
      const result = await window.electronAPI.searchJiyanSongs(keyword);
      setJiyanSearchResults(result.songs || []);
      setJiyanStatus(result.ok ? `找到 ${result.songs?.length || 0} 首诗歌。` : result.message || "搜索失败。");
    } catch (error) {
      setJiyanSearchResults([]);
      setJiyanStatus(`搜索诗歌库失败：${error.message}`);
    } finally {
      setJiyanLoading(false);
    }
  }

  function createSongFromJiyanResult(externalSong, id) {
    const lyrics = externalSong.lyrics?.length ? externalSong.lyrics : [externalSong.title || "未命名诗歌"];
    return withNormalizedSong({
      id,
      title: externalSong.title || "未命名诗歌",
      tag: externalSong.tag || externalSong.author || "诗歌库",
      templateType: "default",
      duration: externalSong.duration || "",
      defaultLinesPerPage: lyricsLinesPerScreen,
      lyrics,
      lyricPages: buildDefaultLyricPages(lyrics, lyricsLinesPerScreen),
      background: emptyBackground,
      lyricSideImage: normalizeLyricSideImage(),
      source: "jiyan",
      externalId: externalSong.externalId
    }, lyricsLinesPerScreen);
  }

  function findExistingExternalSong(externalSong, songList = songs) {
    return songList.find((song) =>
      (song.source === "jiyan" && song.externalId === externalSong.externalId) ||
      song.title === externalSong.title
    );
  }

  function previewImportedSong(song) {
    setActiveResource("songs");
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    const nextForm = createSongForm(song, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    if (showSongTitlePage) {
      setPreviewState({
        mode: "songTitle",
        songId: song.id,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null
      });
      setCurrentSequenceIndex(getSongTitleSequenceIndex(song));
    } else {
      const firstPagePayload = getLyricPagePayload(song, 0);
      setPreviewState({
        mode: "lyric",
        songId: song.id,
        lyricIndex: firstPagePayload.primaryLineIndex,
        lyricPageIndex: firstPagePayload.pageIndex,
        lyricPageLineIndexes: firstPagePayload.pageLineIndexes,
        lyricText: firstPagePayload.lyricText,
        nextLyricText: firstPagePayload.nextLyricText,
        slideIndex: null
      });
      setCurrentSequenceIndex(getLyricSequenceIndex(song, firstPagePayload.pageIndex));
    }
  }

  function addJiyanSongToLibrary(externalSong, options = {}) {
    const existingSong = findExistingExternalSong(externalSong);
    if (existingSong) {
      setJiyanStatus(options.quiet ? "歌曲已存在。" : "歌曲已存在。");
      if (options.select) {
        previewImportedSong(existingSong);
      }
      return existingSong;
    }

    const song = createSongFromJiyanResult(externalSong, getNextSongId(songs));
    const nextSongs = [...songs, song];
    setSongs(nextSongs);
    setJiyanStatus(options.quiet ? "已添加到歌曲库。" : `已添加到歌曲库：《${song.title}》。`);
    if (options.select) {
      previewImportedSong(song);
    }
    return song;
  }

  function addAndSelectJiyanSong(externalSong) {
    addJiyanSongToLibrary(externalSong, { select: true });
    setShowJiyanPanel(false);
  }

  function previewJiyanSong(externalSong) {
    const existingSong = findExistingExternalSong(externalSong);
    if (existingSong) {
      previewImportedSong(existingSong);
      setJiyanStatus(`正在预览：《${existingSong.title}》。`);
      return;
    }

    const previewSong = createSongFromJiyanResult(externalSong, `jiyan-preview-${externalSong.externalId}`);
    setActiveResource("songs");
    setKeyboardControlMode("songs");
    if (showSongTitlePage) {
      setPreviewState({
        mode: "songTitle",
        songId: null,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null,
        externalSong: previewSong
      });
    } else {
      const firstPagePayload = getLyricPagePayload(previewSong, 0);
      setPreviewState({
        mode: "lyric",
        songId: null,
        lyricIndex: firstPagePayload.primaryLineIndex,
        lyricPageIndex: firstPagePayload.pageIndex,
        lyricPageLineIndexes: firstPagePayload.pageLineIndexes,
        lyricText: firstPagePayload.lyricText,
        nextLyricText: firstPagePayload.nextLyricText,
        slideIndex: null,
        externalSong: previewSong
      });
    }
    setJiyanStatus(`正在预览：《${previewSong.title}》。`);
  }

  function updateSongForm(field, value) {
    if (field === "defaultLinesPerPage") {
      const nextDefaultLinesPerPage = normalizeLyricsLinesPerScreen(value);
      setSongForm((oldForm) => ({
        ...oldForm,
        defaultLinesPerPage: nextDefaultLinesPerPage
      }));
      setSongFormNeedsPaginationRegeneration(
        nextDefaultLinesPerPage !== songFormSavedDefaultLinesPerPage
      );
      return;
    }

    if (field === "lyricsText") {
      const nextLyrics = parseLyricsText(value);
      const nextLyricPages = normalizeLyricPages(
        nextLyrics,
        songForm.lyricPages,
        songFormDefaultLinesPerPage
      );

      if (songForm.id) {
        setPreviewState((oldPreviewState) => {
          if (oldPreviewState.mode !== "lyric" || oldPreviewState.songId !== songForm.id) {
            return oldPreviewState;
          }

          const safeIndex = Math.min(
            Math.max(oldPreviewState.lyricIndex, 0),
            Math.max(nextLyrics.length - 1, 0)
          );
          const pageIndex = nextLyricPages.findIndex((page) =>
            Array.isArray(page?.lineIndexes) && page.lineIndexes.some((lineIndex) => Number(lineIndex) === safeIndex)
          );
          const pageLineIndexes =
            pageIndex >= 0
              ? nextLyricPages[pageIndex].lineIndexes
              : nextLyrics[safeIndex]
                ? [safeIndex]
                : [];
          const lyricLines = pageLineIndexes
            .map((lineIndex) => nextLyrics[lineIndex] || "")
            .filter(Boolean);

          return {
            ...oldPreviewState,
            lyricIndex: safeIndex,
            lyricPageIndex: pageIndex,
            lyricPageLineIndexes: pageLineIndexes,
            lyricText: lyricLines[0] || "",
            nextLyricText: lyricLines[1] || nextLyrics[safeIndex + 1] || ""
          };
        });
      }

      setSongForm((oldForm) => ({
        ...oldForm,
        lyricsText: value,
        lyricPages: nextLyricPages
      }));
      return;
    }

    setSongForm((oldForm) => ({
      ...oldForm,
      [field]: value
    }));
  }

  function replaceSongFormLyricPages(nextLyricPages, options = {}) {
    const { syncProgram = false } = options;
    const normalizedPages = normalizeLyricPages(
      songFormLyrics,
      nextLyricPages,
      songFormDefaultLinesPerPage
    );
    const virtualSong = {
      id: songForm.id,
      defaultLinesPerPage: songFormDefaultLinesPerPage,
      lyrics: songFormLyrics,
      lyricPages: normalizedPages,
      lyricStyle: songFormLyricStyle,
      followFollowingLyricPosition,
      title: songForm.title,
      tag: songForm.tag,
      templateType: normalizeSongTemplateType(songForm.templateType),
      duration: songForm.duration,
      background: songForm.background,
      lyricSideImage: songFormLyricSideImage
    };

    setSongForm((oldForm) => ({
      ...oldForm,
      lyricPages: normalizedPages
    }));

    if (previewState.mode === "lyric" && previewState.songId === songForm.id) {
      const previewPayload = getLyricPagePayloadByLineIndex(virtualSong, previewState.lyricIndex);
      setPreviewState((oldPreviewState) => ({
        ...oldPreviewState,
        lyricIndex: previewPayload.primaryLineIndex,
        lyricPageIndex: previewPayload.pageIndex,
        lyricPageLineIndexes: previewPayload.pageLineIndexes,
        lyricText: previewPayload.lyricText,
        nextLyricText: previewPayload.nextLyricText
      }));
    }

    if (syncProgram && projectionMode === "lyric" && projectedSongId === songForm.id) {
      const programPayload = getLyricPagePayloadByLineIndex(virtualSong, currentLyricIndex);
      setCurrentLyricIndex(programPayload.primaryLineIndex);
      setCurrentLyricPageIndex(programPayload.pageIndex);
      setCurrentLyricPageLineIndexes(programPayload.pageLineIndexes);
      setCurrentLyric(programPayload.lyricText);
      setNextLyric(programPayload.nextLyricText);
    }
  }

  function buildSongFormDraftWithLyricPages(normalizedPages, songList = songs) {
    if (!songForm.id) return null;

    const existingSong = songList.find((candidate) => candidate.id === songForm.id);
    if (!existingSong) return null;

    return {
      ...existingSong,
      title: songForm.title.trim() || existingSong.title,
      tag: songForm.tag.trim() || "未分类",
      templateType: normalizeSongTemplateType(songForm.templateType),
      duration: songForm.duration.trim() || "--:--",
      defaultLinesPerPage: songFormDefaultLinesPerPage,
      lyrics: songFormLyrics,
      lyricPages: normalizedPages,
      lyricStyle: songFormLyricStyle,
      followFollowingLyricPosition,
      background: normalizeBackground(songForm.background),
      lyricSideImage: songFormLyricSideImage,
      source: songForm.source || existingSong.source || undefined,
      externalId: songForm.externalId ?? existingSong.externalId ?? undefined
    };
  }

  function updateSongFormLyricPagesAndPersist(nextLyricPages, options = {}) {
    const { syncProgram = false } = options;
    const normalizedPages = normalizeLyricPages(
      songFormLyrics,
      nextLyricPages,
      songFormDefaultLinesPerPage
    );

    replaceSongFormLyricPages(normalizedPages, { syncProgram });

    if (!songForm.id) return normalizedPages;

    setSongs((oldSongs) => {
      const nextSong = buildSongFormDraftWithLyricPages(normalizedPages, oldSongs);
      if (!nextSong) return oldSongs;
      return oldSongs.map((song) => (
        song.id === nextSong.id ? nextSong : song
      ));
    });

    return normalizedPages;
  }

  function handleToggleFollowingLyricPosition() {
    const nextValue = !followFollowingLyricPosition;
    const nextPages = nextValue && songForm.id && currentSongFormLyricPage
      ? syncCurrentLyricPageStyleToAllSongPages(
          songForm.id,
          currentSongFormLyricPage,
          songFormLyricPages
        )
      : songFormLyricPages;

    setSongForm((oldForm) => ({
      ...oldForm,
      followFollowingLyricPosition: nextValue,
      ...(nextValue ? { lyricPages: nextPages } : {})
    }));

    if (!songForm.id) return;

    setSongs((oldSongs) => oldSongs.map((song) => (
      song.id === songForm.id
        ? {
            ...song,
            followFollowingLyricPosition: nextValue,
            ...(nextValue ? { lyricPages: nextPages } : {})
          }
        : song
    )));
  }

  function isLyricStyleSyncField(section, field) {
    return ["lyricMain", "lyricNext"].includes(section) && Object.prototype.hasOwnProperty.call(
      pickLyricStyleSyncFields({ [field]: true }),
      field
    );
  }

  function syncCurrentLyricPageStyleToAllSongPages(songId, sourcePage, pageList = songFormLyricPages) {
    if (!songId || !sourcePage) {
      return Array.isArray(pageList) ? pageList : [];
    }
    return synchronizePrimaryLyricTextElementLayout(pageList, sourcePage);
  }

  function updateCurrentLyricPageStyle(section, field, value) {
    if (!songForm.id || !currentSongFormLyricPage || currentSongFormLyricPageIndex < 0) {
      return;
    }

    const primaryTextElement = getPrimaryLyricTextElement(currentSongFormLyricPage.elements);
    const updatedCurrentPage = section === "lyricMain" && primaryTextElement
      ? {
          ...currentSongFormLyricPage,
          elements: replaceProjectionElement(
            currentSongFormLyricPage.elements,
            primaryTextElement.id,
            { style: { [field]: value } }
          )
        }
      : (() => {
          const sourceStyle = extractLyricStyleFromPage(currentSongFormLyricPage, songFormLyricStyle);
          return {
            ...currentSongFormLyricPage,
            lyricStyle: cloneLyricStyle({
              ...sourceStyle,
              [section]: {
                ...sourceStyle[section],
                [field]: value
              }
            })
          };
        })();
    const shouldSyncSongWide =
      followFollowingLyricPosition && isLyricStyleSyncField(section, field);
    const nextPages = shouldSyncSongWide
      ? syncCurrentLyricPageStyleToAllSongPages(
          songForm.id,
          updatedCurrentPage,
          songFormLyricPages.map((page, index) => (
            index === currentSongFormLyricPageIndex ? updatedCurrentPage : page
          ))
        )
      : songFormLyricPages.map((page, index) => (
          index === currentSongFormLyricPageIndex
            ? updatedCurrentPage
            : page
        ));

    updateSongFormLyricPagesAndPersist(
      nextPages,
      {
        pendingText: shouldSyncSongWide ? "正在自动保存整首歌样式…": "正在自动保存当前页样式…",
        completionText: shouldSyncSongWide
          ? `整首歌样式已保存到${currentProjectId ? "项目" : "本机"}。`
          : `当前页样式已保存到${currentProjectId ? "项目" : "本机"}。`
      }
    );
  }

  function regenerateSongFormLyricPages() {
    replaceSongFormLyricPages(
      buildDefaultLyricPages(songFormLyrics, songFormDefaultLinesPerPage),
      { syncProgram: false }
    );
    setSongFormNeedsPaginationRegeneration(false);
  }

  function addLyricPage() {
    const unusedIndexes = collectUnusedLyricIndexes(songFormLyrics, songFormLyricPages);
    if (unusedIndexes.length === 0) {
      setEditingLyricPage({ pageIndex: songFormLyricPages.length, isNew: true });
      setLyricPageDraftLineIndexes([]);
      setLyricPageDraftSideImage(normalizeLyricSideImage());
      return;
    }

    replaceSongFormLyricPages([
      ...songFormLyricPages,
      {
        id: createLyricPageId("page"),
        startIndex: unusedIndexes[0],
        lineIndexes: [unusedIndexes[0]],
        sideImage: normalizeLyricSideImage()
      }
    ]);
  }

  function deleteLyricPage(pageIndex) {
    if (songFormLyricPages.length <= 1) {
      alert("至少保留一页歌词投影页。");
      return;
    }

    if (!window.confirm("确定要删除这一页歌词投影吗？")) {
      return;
    }

    replaceSongFormLyricPages(songFormLyricPages.filter((_, index) => index !== pageIndex));
  }

  function moveLyricPage(pageIndex, direction) {
    const nextIndex = pageIndex + direction;
    if (nextIndex < 0 || nextIndex >= songFormLyricPages.length) return;

    const nextPages = [...songFormLyricPages];
    [nextPages[pageIndex], nextPages[nextIndex]] = [nextPages[nextIndex], nextPages[pageIndex]];
    replaceSongFormLyricPages(nextPages);
  }

  function syncEditingLyricPagePreview(nextLineIndexes, nextTextDraft, pageIndex = editingLyricPage?.pageIndex) {
    if (!Number.isInteger(pageIndex) || pageIndex < 0) return;

    setPreviewState((oldPreviewState) => {
      if (
        oldPreviewState.mode !== "lyric"
        || oldPreviewState.songId !== songForm.id
        || oldPreviewState.lyricPageIndex !== pageIndex
      ) {
        return oldPreviewState;
      }

      const safeLineIndexes = sanitizeLyricPageLineIndexes(nextLineIndexes, songFormLyrics.length);
      const lyricLines = safeLineIndexes.map((lineIndex) => getLyricPageDraftText(
        nextTextDraft,
        songFormLyrics,
        lineIndex
      ));
      const primaryLineIndex = safeLineIndexes[0] ?? oldPreviewState.lyricIndex ?? 0;
      const lyricText = lyricLines[0] || "";
      const nextLyricText = lyricLines[1] || getLyricPageDraftText(
        nextTextDraft,
        songFormLyrics,
        primaryLineIndex + 1
      );
      const currentPreviewLineIndexes = Array.isArray(oldPreviewState.lyricPageLineIndexes)
        ? oldPreviewState.lyricPageLineIndexes
        : [];
      const currentPreviewLines = Array.isArray(oldPreviewState.lyricLines)
        ? oldPreviewState.lyricLines
        : [];

      if (
        oldPreviewState.lyricIndex === primaryLineIndex
        && oldPreviewState.lyricText === lyricText
        && oldPreviewState.nextLyricText === nextLyricText
        && areNumberArraysEqual(currentPreviewLineIndexes, safeLineIndexes)
        && areStringArraysEqual(currentPreviewLines, lyricLines)
      ) {
        return oldPreviewState;
      }

      return {
        ...oldPreviewState,
        lyricIndex: primaryLineIndex,
        lineIndexes: safeLineIndexes,
        lyricPageLineIndexes: safeLineIndexes,
        lyricLines,
        lyricText,
        nextLyricText
      };
    });
  }

  function openLyricPageEditor(pageIndex) {
    const page = songFormLyricPages[pageIndex];
    setEditingLyricPage({ pageIndex, isNew: false });
    setLyricPageDraftLineIndexes(sanitizeLyricPageLineIndexes(page?.lineIndexes, songFormLyrics.length));
    setLyricPageTextDraft(createLyricPageTextDraft(songFormLyrics));
    setLyricPageDraftSideImage(normalizeLyricSideImage(page?.sideImage));
  }

  function toggleLyricPageDraftLine(lineIndex) {
    setLyricPageDraftLineIndexes((oldIndexes) => {
      if (oldIndexes.includes(lineIndex)) {
        const nextIndexes = oldIndexes.filter((item) => item !== lineIndex);
        syncEditingLyricPagePreview(nextIndexes, lyricPageTextDraft);
        return nextIndexes;
      }

      const nextIndexes = [...oldIndexes, lineIndex].sort((left, right) => left - right);
      syncEditingLyricPagePreview(nextIndexes, lyricPageTextDraft);
      return nextIndexes;
    });
  }

  function updateLyricPageTextDraft(lineIndex, value) {
    setLyricPageTextDraft((oldDraft) => {
      const nextDraft = {
        ...oldDraft,
        [lineIndex]: value
      };
      syncEditingLyricPagePreview(lyricPageDraftLineIndexes, nextDraft);
      return nextDraft;
    });
  }

  function closeLyricPageEditor(options = {}) {
    const { preservePreview = false } = options;

    if (!preservePreview && editingLyricPage) {
      const previewSong = {
        id: songForm.id,
        lyrics: songFormLyrics,
        lyricPages: songFormLyricPages,
        lyricSideImage: songFormLyricSideImage
      };

      setPreviewState((oldPreviewState) => {
        if (
          oldPreviewState.mode !== "lyric"
          || oldPreviewState.songId !== previewSong.id
          || oldPreviewState.lyricPageIndex !== editingLyricPage.pageIndex
        ) {
          return oldPreviewState;
        }

        const pagePayload = getLyricPagePayload(previewSong, editingLyricPage.pageIndex);
        return {
          ...oldPreviewState,
          lyricIndex: pagePayload.primaryLineIndex,
          lineIndexes: pagePayload.pageLineIndexes,
          lyricPageIndex: pagePayload.pageIndex,
          lyricPageLineIndexes: pagePayload.pageLineIndexes,
          lyricLines: pagePayload.lyricLines,
          lyricText: pagePayload.lyricText,
          nextLyricText: pagePayload.nextLyricText
        };
      });
    }

    setEditingLyricPage(null);
    setLyricPageDraftLineIndexes([]);
    setLyricPageTextDraft({});
    setLyricPageDraftSideImage(normalizeLyricSideImage());
  }

  function saveLyricPageEditor() {
    const safeLineIndexes = sanitizeLyricPageLineIndexes(lyricPageDraftLineIndexes, songFormLyrics.length);

    if (safeLineIndexes.length === 0) {
      alert("至少选择一句歌词。");
      return;
    }

    if (safeLineIndexes.length > 4) {
      alert("一页歌词过多，可能投影过挤。");
    }

    const nextLyrics = buildLyricsFromLyricPageTextDraft(songFormLyrics, lyricPageTextDraft);
    const nextPages = editingLyricPage?.isNew
      ? [
          ...songFormLyricPages,
          {
            id: createLyricPageId("page"),
            startIndex: safeLineIndexes[0],
            lineIndexes: safeLineIndexes,
            sideImage: lyricPageDraftSideImage
          }
        ]
      : songFormLyricPages.map((page, index) =>
          index === editingLyricPage?.pageIndex
            ? {
                ...page,
                startIndex: safeLineIndexes[0],
                lineIndexes: safeLineIndexes,
                sideImage: lyricPageDraftSideImage
              }
            : page
        );
    const normalizedLyricPages = normalizeLyricPages(nextLyrics, nextPages, songFormDefaultLinesPerPage);

    setSongForm((oldForm) => ({
      ...oldForm,
      lyricsText: nextLyrics.join("\n"),
      lyricPages: normalizedLyricPages
    }));

    if (songForm.id) {
      setSongs((oldSongs) => {
        const existingSong = oldSongs.find((candidate) => candidate.id === songForm.id);
        if (!existingSong) return oldSongs;

        const nextSong = {
          ...existingSong,
          title: songForm.title.trim() || existingSong.title,
          tag: songForm.tag.trim() || "未分类",
          templateType: normalizeSongTemplateType(songForm.templateType),
          duration: songForm.duration.trim() || "--:--",
          defaultLinesPerPage: songFormDefaultLinesPerPage,
          lyrics: nextLyrics,
          lyricPages: normalizedLyricPages,
          lyricStyle: songFormLyricStyle,
          followFollowingLyricPosition,
          background: normalizeBackground(songForm.background),
          lyricSideImage: songFormLyricSideImage,
          source: songForm.source || existingSong.source || undefined,
          externalId: songForm.externalId ?? existingSong.externalId ?? undefined
        };

        return oldSongs.map((song) => (
          song.id === nextSong.id ? nextSong : song
        ));
      });
    }

    if (songForm.id) {
      const draftSong = {
        id: songForm.id,
        lyrics: nextLyrics,
        lyricPages: normalizedLyricPages,
        lyricSideImage: songFormLyricSideImage
      };

      setPreviewState((oldPreviewState) => {
        if (oldPreviewState.mode !== "lyric" || oldPreviewState.songId !== draftSong.id) {
          return oldPreviewState;
        }

        if (oldPreviewState.lyricPageIndex === editingLyricPage?.pageIndex) {
          const lyricLines = safeLineIndexes.map((lineIndex) => nextLyrics[lineIndex] || "");
          return {
            ...oldPreviewState,
            lyricIndex: safeLineIndexes[0] ?? 0,
            lineIndexes: safeLineIndexes,
            lyricPageIndex: editingLyricPage.pageIndex,
            lyricPageLineIndexes: safeLineIndexes,
            lyricLines,
            lyricText: lyricLines[0] || "",
            nextLyricText: lyricLines[1] || nextLyrics[(safeLineIndexes[0] ?? 0) + 1] || ""
          };
        }

        const previewPagePayload = getLyricPagePayloadByLineIndex(draftSong, oldPreviewState.lyricIndex);
        return {
          ...oldPreviewState,
          lyricIndex: previewPagePayload.primaryLineIndex,
          lineIndexes: previewPagePayload.pageLineIndexes,
          lyricPageIndex: previewPagePayload.pageIndex,
          lyricPageLineIndexes: previewPagePayload.pageLineIndexes,
          lyricLines: previewPagePayload.lyricLines,
          lyricText: previewPagePayload.lyricText,
          nextLyricText: previewPagePayload.nextLyricText
        };
      });
    } else {
      setPreviewState((oldPreviewState) => {
        if (oldPreviewState.mode !== "lyric" || oldPreviewState.songId !== songForm.id) {
          return oldPreviewState;
        }

        if (oldPreviewState.lyricPageIndex !== editingLyricPage?.pageIndex) {
          return oldPreviewState;
        }

        const lyricLines = safeLineIndexes.map((lineIndex) => nextLyrics[lineIndex] || "");
        return {
          ...oldPreviewState,
          lyricIndex: safeLineIndexes[0] ?? 0,
          lineIndexes: safeLineIndexes,
          lyricPageLineIndexes: safeLineIndexes,
          lyricLines,
          lyricText: lyricLines[0] || "",
          nextLyricText: lyricLines[1] || nextLyrics[(safeLineIndexes[0] ?? 0) + 1] || ""
        };
      });
    }

    closeLyricPageEditor({ preservePreview: true });
  }

  function saveSong() {
    const title = songForm.title.trim();
    const lyrics = parseLyricsText(songForm.lyricsText);
    const defaultLinesPerPage = songFormDefaultLinesPerPage;
    let lyricPages = normalizeLyricPages(lyrics, songForm.lyricPages, defaultLinesPerPage);
    const templateType = normalizeSongTemplateType(songForm.templateType);

    if (!title) {
      alert("请填写歌名。");
      return;
    }

    if (lyrics.length === 0 && templateType !== "offering") {
      alert("请至少填写一句歌词。");
      return;
    }

    if (songFormNeedsPaginationRegeneration) {
      const shouldRegenerate = window.confirm(
        "是否按新的默认每页行数重新生成歌词投影页？这会覆盖当前自定义分页。"
      );
      if (shouldRegenerate) {
        lyricPages = buildDefaultLyricPages(lyrics, defaultLinesPerPage);
      }
    }

    const songToSave = {
      id: songForm.id || getNextSongId(songs),
      title,
      tag: songForm.tag.trim() || "未分类",
      templateType,
      duration: songForm.duration.trim() || "--:--",
      defaultLinesPerPage,
      lyrics,
      lyricPages,
      lyricStyle: songFormLyricStyle,
      followFollowingLyricPosition,
      background: normalizeBackground(songForm.background),
      lyricSideImage: songFormLyricSideImage,
      source: songForm.source || undefined,
      externalId: songForm.externalId ?? undefined
    };

    const exists = songs.some((song) => song.id === songToSave.id);
    const nextSongs = exists
      ? songs.map((song) => (song.id === songToSave.id ? songToSave : song))
      : [...songs, songToSave];

    clearBlankTimer();
    setSongs(nextSongs);
    setSelectedSongId(songToSave.id);
    const nextForm = createSongForm(songToSave, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setPreviewState((oldPreviewState) => {
      if (!exists) {
        const firstPagePayload = getLyricPagePayload(songToSave, 0);
        return showSongTitlePage
          ? {
              mode: "songTitle",
              songId: songToSave.id,
              lyricIndex: -1,
              lyricPageIndex: -1,
              lyricPageLineIndexes: [],
              slideIndex: null
            }
          : {
              mode: "lyric",
              songId: songToSave.id,
              lyricIndex: firstPagePayload.primaryLineIndex,
              lyricPageIndex: firstPagePayload.pageIndex,
              lyricPageLineIndexes: firstPagePayload.pageLineIndexes,
              lyricText: firstPagePayload.lyricText,
              nextLyricText: firstPagePayload.nextLyricText,
              slideIndex: null
            };
      }

      if (oldPreviewState.mode !== "lyric" || oldPreviewState.songId !== songToSave.id) {
        return oldPreviewState;
      }

      const previewPagePayload = getLyricPagePayloadByLineIndex(songToSave, oldPreviewState.lyricIndex);
      return {
        ...oldPreviewState,
        lyricIndex: previewPagePayload.primaryLineIndex,
        lyricPageIndex: previewPagePayload.pageIndex,
        lyricPageLineIndexes: previewPagePayload.pageLineIndexes,
        lyricText: previewPagePayload.lyricText,
        nextLyricText: previewPagePayload.nextLyricText
      };
    });
    updateCurrentSongVoiceGrammar(songToSave, { silent: true });
  }

  function deleteSong() {
    if (!songForm.id) {
      const nextForm = createSongForm(selectedSong, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
      return;
    }
    deleteSongById(songForm.id, { requireConfirm: true });
  }

  function createDefaultSlide() {
    const id = createSlideId();
    const style = normalizeSlideTextStyle({}, defaultDisplayStyle);
    return withNormalizedSlide(createBlankSlidePage({
      pageId: id,
      background: emptyBackground,
      style
    }));
  }

  function closeSongContextMenu() {
    setSongContextMenu(null);
  }

  function suppressSongClick() {
    songClickSuppressedUntilRef.current = Date.now() + 200;
  }

  function openSongContextMenu(event, songId) {
    event.preventDefault();
    event.stopPropagation();

    const menuWidth = 160;
    const menuHeight = 52;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 12);
    setSongContextMenu({
      songId,
      x: Math.max(12, x),
      y: Math.max(12, y)
    });
  }

  function reorderSongToTarget(sourceSongId, targetSongId) {
    if (
      sourceSongId === null ||
      sourceSongId === undefined ||
      targetSongId === null ||
      targetSongId === undefined ||
      sourceSongId === targetSongId
    ) {
      return;
    }

    const fromIndex = songs.findIndex((song) => song.id === sourceSongId);
    const toIndex = songs.findIndex((song) => song.id === targetSongId);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;

    const nextSongs = [...songs];
    const [movedSong] = nextSongs.splice(fromIndex, 1);
    nextSongs.splice(toIndex, 0, movedSong);

    setActiveResource("songs");
    setKeyboardControlMode("songs");
    setSongs(nextSongs);
    setSelectedSongId(movedSong.id);
    setPreviewState(buildPreviewStateForSong(getEditableSong(movedSong) || movedSong));
  }

  function handleSongDragStart(event, songId) {
    setDraggingSongId(songId);
    setDropTargetSongId(songId);
    closeSongContextMenu();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", JSON.stringify(songId));
  }

  function handleSongDragOver(event, songId) {
    event.preventDefault();
    if (draggingSongId !== null && draggingSongId !== songId) {
      setDropTargetSongId(songId);
    }
  }

  function handleSongDrop(event, targetSongId) {
    event.preventDefault();
    event.stopPropagation();

    let sourceSongId = draggingSongId;
    if (sourceSongId === null || sourceSongId === undefined) {
      try {
        sourceSongId = JSON.parse(event.dataTransfer.getData("text/plain"));
      } catch {
        sourceSongId = null;
      }
    }

    reorderSongToTarget(sourceSongId, targetSongId);
    suppressSongClick();
    setDraggingSongId(null);
    setDropTargetSongId(null);
  }

  function handleSongDragEnd() {
    suppressSongClick();
    setDraggingSongId(null);
    setDropTargetSongId(null);
  }

  function handleSongCardClick(song) {
    if (Date.now() < songClickSuppressedUntilRef.current) {
      return;
    }

    closeSongContextMenu();
    if (previewTextTransactionRef.current) {
      void commitPendingPreviewTextEdit({ flush: true });
    }
    selectSong(song);
  }

  function buildNextSongSelectionAfterDelete(nextSongs, deletedSongId, deleteIndex) {
    const fallbackIndex = Math.min(deleteIndex, nextSongs.length - 1);
    const fallbackSong = nextSongs[getSafeSongIndexFromList(nextSongs, fallbackIndex)] || nextSongs[0];
    const deletedSelectedSong = selectedSongId === deletedSongId;
    const nextSelectedSong = deletedSelectedSong
      ? fallbackSong
      : nextSongs[getSongIndexById(nextSongs, selectedSongId, fallbackIndex)] || fallbackSong;
    const deletedPreviewSong =
      (previewState.mode === "songTitle" || previewState.mode === "lyric") &&
      previewState.songId === deletedSongId;
    const nextPreviewSong = deletedPreviewSong
      ? fallbackSong
      : nextSongs.find((song) => song.id === previewState.songId) || null;

    return {
      fallbackSong,
      nextSelectedSong,
      deletedSelectedSong,
      deletedPreviewSong,
      nextPreviewSong
    };
  }

  function deleteSongById(songId, { requireConfirm = true } = {}) {
    if (songs.length <= 1) {
      alert("至少需要保留一首歌曲。");
      return;
    }

    const deleteIndex = songs.findIndex((song) => song.id === songId);
    if (deleteIndex < 0) return;

    const songToDelete = songs[deleteIndex];
    if (requireConfirm && !window.confirm(`确定要删除《${songToDelete.title}》吗？`)) {
      return;
    }

    const nextSongs = songs.filter((song) => song.id !== songToDelete.id);
    const {
      fallbackSong,
      nextSelectedSong,
      deletedSelectedSong,
      deletedPreviewSong,
      nextPreviewSong
    } = buildNextSongSelectionAfterDelete(nextSongs, songToDelete.id, deleteIndex);
    const deletedProjectedSong =
      ["songTitle", "lyric"].includes(projectionMode) &&
      projectedSongId === songToDelete.id;
    const shouldFollowSelectionWithPreview =
      deletedSelectedSong &&
      !["songTitle", "lyric"].includes(previewState.mode);
    const nextPreviewState = deletedPreviewSong
      ? buildPreviewStateForSong(
          fallbackSong,
          previewState.mode === "songTitle" ? "songTitle" : "lyric"
        )
      : shouldFollowSelectionWithPreview
        ? buildPreviewStateForSong(nextSelectedSong)
        : nextPreviewSong
          ? buildPreviewStateForSong(nextPreviewSong)
          : previewState;

    clearBlankTimer();
    closeSongContextMenu();
    setSongs(nextSongs);
    setSelectedSongId(nextSelectedSong.id);
    setPreviewState(nextPreviewState);

    if (deletedProjectedSong) {
      clearProjection();
    }

    if (songForm.id === songToDelete.id || deletedSelectedSong || deletedPreviewSong) {
      const nextForm = createSongForm(nextSelectedSong, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }

    if (showSongEditModal && songForm.id === songToDelete.id) {
      setShowSongEditModal(false);
    }

  }

  function handleSongContextDelete(songId) {
    deleteSongById(songId, { requireConfirm: false });
  }

  function closeSlideContextMenu() {
    setSlideContextMenu(null);
  }

  function closeSlideGroupContextMenu() {
    setSlideGroupContextMenu(null);
  }

  function suppressSlideClick() {
    slideClickSuppressedUntilRef.current = Date.now() + 200;
  }

  function openSlideGroupContextMenu(event, groupId, groupIndex) {
    event.preventDefault();
    event.stopPropagation();

    const menuWidth = 160;
    const menuHeight = 220;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 8);
    setSlideGroupContextMenu({
      groupId,
      groupIndex,
      x: Math.max(8, x),
      y: Math.max(8, y)
    });
  }

  function createDefaultSlideGroup(title = `幻灯片组 ${slideGroups.length + 1}`) {
    return {
      id: createSlideGroupId(),
      title,
      pages: [createDefaultSlide()]
    };
  }

  async function reorderSlideToTarget(sourceSlideId, targetSlideId) {
    if (!sourceSlideId || !targetSlideId || sourceSlideId === targetSlideId) return;
    if (!(await settlePreviewTextBeforeSlideStructure())) return;

    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const committedSlides = flattenSlideGroups(committedSlideGroups);
    const fromIndex = committedSlides.findIndex((slide) => slide.id === sourceSlideId);
    const toIndex = committedSlides.findIndex((slide) => slide.id === targetSlideId);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
    const fromLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, fromIndex);
    const toLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, toIndex);
    if (fromLocation.groupIndex !== toLocation.groupIndex) return;

    const liveSlideId = committedSlides[getSafeSlideIndexFromList(committedSlides, liveSlideIndex)]?.id || null;
    const nextSlideGroups = committedSlideGroups.map((group, groupIndex) => {
      if (groupIndex !== fromLocation.groupIndex) return group;
      const nextPages = [...group.pages];
      const [movedSlide] = nextPages.splice(fromLocation.pageIndex, 1);
      nextPages.splice(toLocation.pageIndex, 0, movedSlide);
      return {
        ...group,
        pages: nextPages
      };
    });
    const nextSlides = flattenSlideGroups(nextSlideGroups);

    const nextDraggedIndex = getSlideIndexById(nextSlides, sourceSlideId, toIndex);

    setActiveResource("slides");
    setKeyboardControlMode("slides");
    setSlideGroups(nextSlideGroups);
    loadSlideIntoEditor(nextSlides, nextDraggedIndex, "selected", nextSlideGroups);
    setLiveSlideIndex(getSlideIndexById(nextSlides, liveSlideId, liveSlideIndex));
    setPreviewState(buildSlidePreviewState(nextDraggedIndex));
  }

  function openSlideContextMenu(event, slideId) {
    event.preventDefault();
    event.stopPropagation();

    const menuWidth = 160;
    const menuHeight = 52;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 12);
    setSlideContextMenu({
      slideId,
      x: Math.max(12, x),
      y: Math.max(12, y)
    });
  }

  function handleSlideDragStart(event, slideId) {
    setDraggingSlideId(slideId);
    setDropTargetSlideId(slideId);
    closeSlideContextMenu();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", slideId);
  }

  function handleSlideDragOver(event, slideId) {
    event.preventDefault();
    if (draggingSlideId && draggingSlideId !== slideId) {
      setDropTargetSlideId(slideId);
    }
  }

  async function handleSlideDrop(event, targetSlideId) {
    event.preventDefault();
    event.stopPropagation();
    const sourceSlideId = event.dataTransfer.getData("text/plain") || draggingSlideId;
    await reorderSlideToTarget(sourceSlideId, targetSlideId);
    suppressSlideClick();
    setDraggingSlideId(null);
    setDropTargetSlideId(null);
  }

  function handleSlideDragEnd() {
    suppressSlideClick();
    setDraggingSlideId(null);
    setDropTargetSlideId(null);
  }

  async function handleSlidePreviewClick(index) {
    if (Date.now() < slideClickSuppressedUntilRef.current) {
      return;
    }

    closeSlideContextMenu();
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    selectSlideForEditing(index, "selected", { openEditor: false });
  }

  function handleSlideContextDelete(slideId) {
    const deleteIndex = slides.findIndex((slide) => slide.id === slideId);
    closeSlideContextMenu();
    if (deleteIndex >= 0) {
      deleteSlideAt(deleteIndex);
    }
  }

  async function handleSlideGroupSelect(groupId, fallbackGroupIndex = 0) {
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const targetGroupIndex = getSlideGroupIndexById(
      committedSlideGroups,
      groupId,
      fallbackGroupIndex
    );
    const nextIndex = getFlatSlideIndexFromGroupPage(
      committedSlideGroups,
      targetGroupIndex,
      0
    );
    const nextSlides = flattenSlideGroups(committedSlideGroups);

    setActiveResource("slides");
    setKeyboardControlMode("slides");
    if (committedSlideGroups !== slideGroups) {
      setSlideGroups(committedSlideGroups);
    }
    setSelectedSlideGroupId(committedSlideGroups[targetGroupIndex]?.id || null);
    loadSlideIntoEditor(nextSlides, nextIndex, "selected", committedSlideGroups);
  }

  async function addSlideGroup() {
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    setActiveResource("slides");
    setKeyboardControlMode("slides");
    closeSlideContextMenu();

    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const nextGroup = createDefaultSlideGroup();
    const nextSlideGroups = [...committedSlideGroups, nextGroup];
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    const nextIndex = getFlatSlideIndexFromGroupPage(nextSlideGroups, nextSlideGroups.length - 1, 0);

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextGroup.id);
    loadSlideIntoEditor(nextSlides, nextIndex, "selected", nextSlideGroups);
    setPreviewState(buildSlidePreviewState(nextIndex));
  }

  function renameSlideGroup(groupId = selectedSlideGroup?.id) {
    const targetGroup = slideGroups.find((group) => group.id === groupId);
    if (!targetGroup) return;
    const nextName = window.prompt("请输入幻灯片组名称", targetGroup.title || "");
    if (nextName === null) return;
    const normalizedName = nextName.trim();
    if (!normalizedName) return;

    setSelectedSlideGroupId(groupId);
    setSlideGroups((currentGroups) => currentGroups.map((group) => (
      group.id === groupId
        ? { ...group, title: normalizedName }
        : group
    )));
  }

  async function deleteSelectedSlideGroup(groupId = selectedSlideGroup?.id) {
    const targetGroup = slideGroups.find((group) => group.id === groupId);
    const targetGroupIndex = slideGroups.findIndex((group) => group.id === groupId);
    if (!targetGroup || targetGroupIndex < 0) return;
    if (slideGroups.length <= 1) {
      alert("至少需要保留一个幻灯片组。");
      return;
    }
    if (!window.confirm(`确定要删除幻灯片组「${targetGroup.title || "未命名组"}」吗？`)) {
      return;
    }
    if (!(await settlePreviewTextBeforeSlideStructure())) return;

    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const nextSlideGroups = committedSlideGroups.filter((group) => group.id !== groupId);
    const nextGroupIndex = getSafeSlideGroupIndex(nextSlideGroups, targetGroupIndex > 0 ? targetGroupIndex - 1 : 0);
    const nextGroup = nextSlideGroups[nextGroupIndex];
    const nextIndex = getFlatSlideIndexFromGroupPage(nextSlideGroups, nextGroupIndex, 0);
    const nextSlides = flattenSlideGroups(nextSlideGroups);

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextGroup?.id || null);
    loadSlideIntoEditor(nextSlides, nextIndex, "selected", nextSlideGroups);
    setLiveSlideIndex(getSafeSlideIndexFromList(nextSlides, liveSlideIndex));
    if (previewState.mode === "slide") {
      setPreviewState(buildSlidePreviewState(nextIndex));
    }
  }

  async function moveCurrentSlideGroup(direction, groupId = selectedSlideGroup?.id) {
    const targetGroup = slideGroups.find((group) => group.id === groupId);
    const targetGroupIndex = slideGroups.findIndex((group) => group.id === groupId);
    if (!targetGroup || targetGroupIndex < 0) return;
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const nextSlideGroups = moveSlideGroup(committedSlideGroups, {
      groupIndex: targetGroupIndex,
      direction
    });
    if (nextSlideGroups === committedSlideGroups) return;
    const nextGroupIndex = getSlideGroupIndexById(nextSlideGroups, targetGroup.id, targetGroupIndex + direction);
    const nextIndex = getFlatSlideIndexFromGroupPage(
      nextSlideGroups,
      nextGroupIndex,
      editingSlideLocation.groupIndex === targetGroupIndex ? editingSlideLocation.pageIndex : 0
    );
    const nextSlides = flattenSlideGroups(nextSlideGroups);

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSlideGroups[nextGroupIndex]?.id || null);
    loadSlideIntoEditor(nextSlides, nextIndex, slideEditMode, nextSlideGroups);
    setLiveSlideIndex(getSlideIndexById(nextSlides, slides[liveSlideIndex]?.id, liveSlideIndex));
    if (previewState.mode === "slide") {
      setPreviewState(buildSlidePreviewState(nextIndex));
    }
  }

  async function addSlide() {
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    setActiveResource("slides");
    setSelectedPreviewNodeId(null);
    setEditingPreviewNodeId(null);
    setKeyboardControlMode("slides");
    closeSlideContextMenu();

    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const targetGroupIndex = getSafeSlideGroupIndex(committedSlideGroups, selectedSlideGroupIndex);
    const targetPageIndex = getSafeSlidePageIndex(
      committedSlideGroups,
      targetGroupIndex,
      currentSlideLocation.groupIndex === targetGroupIndex ? currentSlideLocation.pageIndex : Number.MAX_SAFE_INTEGER
    );
    const liveSlideId = slides[getSafeSlideIndexFromList(slides, liveSlideIndex)]?.id || null;
    const nextSlideGroups = insertSlidePage(
      committedSlideGroups,
      {
        groupIndex: targetGroupIndex,
        pageIndex: targetPageIndex,
        slide: createDefaultSlide()
      },
      withNormalizedSlide
    );
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    const insertIndex = getFlatSlideIndexFromGroupPage(nextSlideGroups, targetGroupIndex, targetPageIndex + 1);

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSlideGroups[targetGroupIndex]?.id || null);
    loadSlideIntoEditor(nextSlides, insertIndex, "selected", nextSlideGroups);
    setLiveSlideIndex(getSlideIndexById(nextSlides, liveSlideId, liveSlideIndex));
    setPreviewState(buildSlidePreviewState(insertIndex));
  }

  async function duplicateSlide(targetIndex = editSlideIndex) {
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const committedSlides = flattenSlideGroups(committedSlideGroups);
    const safeIndex = getSafeSlideIndexFromList(committedSlides, targetIndex);
    const sourceSlide = committedSlides[safeIndex];
    if (!sourceSlide) return;
    const liveSlideId = committedSlides[
      getSafeSlideIndexFromList(committedSlides, liveSlideIndex)
    ]?.id || null;
    const sourceLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, safeIndex);
    const duplicatedSlide = withNormalizedSlide(duplicateSlidePage(sourceSlide, {
      pageId: createSlideId()
    }));
    const nextSlideGroups = insertSlidePage(
      committedSlideGroups,
      {
        groupIndex: sourceLocation.groupIndex,
        pageIndex: sourceLocation.pageIndex,
        slide: duplicatedSlide
      },
      withNormalizedSlide
    );
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    const nextIndex = getFlatSlideIndexFromGroupPage(
      nextSlideGroups,
      sourceLocation.groupIndex,
      sourceLocation.pageIndex + 1
    );

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSlideGroups[sourceLocation.groupIndex]?.id || null);
    loadSlideIntoEditor(nextSlides, nextIndex, "selected", nextSlideGroups);
    setLiveSlideIndex(getSlideIndexById(nextSlides, liveSlideId, liveSlideIndex));
    setPreviewState(buildSlidePreviewState(nextIndex));
  }

  async function deleteSlideAt(index) {
    closeSlideContextMenu();
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    if (!selectedSlideGroup || selectedSlidePages.length <= 1) {
      alert("至少需要保留一张幻灯片。");
      return;
    }

    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const committedSlides = flattenSlideGroups(committedSlideGroups);
    const deleteIndex = getSafeSlideIndexFromList(committedSlides, index);
    const deletedSlideId = committedSlides[deleteIndex]?.id || null;
    const selectedSlideId = committedSlides[getSafeSlideIndexFromList(committedSlides, currentSlideIndex)]?.id || null;
    const liveSlideId = committedSlides[getSafeSlideIndexFromList(committedSlides, liveSlideIndex)]?.id || null;
    const deleteLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, deleteIndex);
    const previewSlideId =
      previewState.mode === "slide"
        ? committedSlides[getSafeSlideIndexFromList(committedSlides, previewState.slideIndex)]?.id || null
        : null;
    const nextSlideGroups = removeSlidePage(committedSlideGroups, deleteLocation);
    const nextSlides = flattenSlideGroups(nextSlideGroups);
    const fallbackIndex = Math.min(deleteIndex, nextSlides.length - 1);
    const deletedSelectedSlide = selectedSlideId === deletedSlideId;
    const deletedPreviewSlide = previewSlideId === deletedSlideId;
    const deletedProjectedSlide = projectionMode === "slide" && liveSlideId === deletedSlideId;
    const nextSelectedIndex = deletedSelectedSlide
      ? getSafeSlideIndexFromList(nextSlides, fallbackIndex)
      : getSlideIndexById(
          nextSlides,
          selectedSlideId,
          currentSlideIndex > deleteIndex ? currentSlideIndex - 1 : currentSlideIndex
        );
    const nextLiveIndex = liveSlideId === deletedSlideId
      ? getSafeSlideIndexFromList(nextSlides, fallbackIndex)
      : getSlideIndexById(
          nextSlides,
          liveSlideId,
          liveSlideIndex > deleteIndex ? liveSlideIndex - 1 : liveSlideIndex
        );

    setActiveResource("slides");
    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSlideGroups[deleteLocation.groupIndex]?.id || null);
    loadSlideIntoEditor(nextSlides, nextSelectedIndex, "selected", nextSlideGroups);
    setLiveSlideIndex(nextLiveIndex);

    if (deletedSelectedSlide || deletedPreviewSlide) {
      setPreviewState(buildSlidePreviewState(nextSelectedIndex));
    } else if (previewState.mode === "slide") {
      setPreviewState((oldPreviewState) => ({
        ...oldPreviewState,
        slideIndex: getSlideIndexById(
          nextSlides,
          previewSlideId,
          oldPreviewState.slideIndex > deleteIndex
            ? oldPreviewState.slideIndex - 1
            : oldPreviewState.slideIndex
        )
      }));
    }

    if (deletedProjectedSlide) {
      clearProjection();
    }
  }

  function deleteSlide() {
    deleteSlideAt(editSlideIndex);
  }

  function projectCurrentSlide() {
    projectSlide(editSlideIndex);
  }

  async function moveCurrentSlidePage(direction, targetIndex = editSlideIndex) {
    if (!(await settlePreviewTextBeforeSlideStructure())) return;
    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const targetLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, targetIndex);
    const targetGroup = committedSlideGroups[targetLocation.groupIndex];
    if (!targetGroup) return;
    const nextSlideGroups = moveSlidePage(committedSlideGroups, {
      groupIndex: targetLocation.groupIndex,
      pageIndex: targetLocation.pageIndex,
      direction
    });
    const targetPageIndex = getSafeSlidePageIndex(
      nextSlideGroups,
      targetLocation.groupIndex,
      targetLocation.pageIndex + direction
    );
    const nextIndex = getFlatSlideIndexFromGroupPage(
      nextSlideGroups,
      targetLocation.groupIndex,
      targetPageIndex
    );
    const nextSlides = flattenSlideGroups(nextSlideGroups);

    setSlideGroups(nextSlideGroups);
    setSelectedSlideGroupId(nextSlideGroups[targetLocation.groupIndex]?.id || targetGroup.id || null);
    loadSlideIntoEditor(nextSlides, nextIndex, "selected", nextSlideGroups);
    setPreviewState(buildSlidePreviewState(nextIndex));
  }

  async function projectSlide(index) {
    if (slides.length === 0) return;
    const previousIndex = editingSlideIndexRef.current;
    const previousSlideForm = slideFormRef.current;
    const safeIndex = getSafeSlideIndex(index);
    const nextSlides = saveSlideDraftToList(slides, previousIndex, previousSlideForm, withNormalizedSlide);
    const nextSlideGroups = nextSlides === slides
      ? slideGroups
      : replaceSlideAtFlatIndex(slideGroups, previousIndex, nextSlides[previousIndex], withNormalizedSlide);
    const slide = nextSlides[safeIndex];
    const nextLocation = getGroupPageForFlatSlideIndex(nextSlideGroups, safeIndex);
    const nextGroup = nextSlideGroups[nextLocation.groupIndex] || null;
    const nextSlideForm = createSlideDraft(slide);
    if (!slide) return;

    if (nextSlides !== slides) {
      setSlideGroups(nextSlideGroups);
    }

    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setActiveResource("slides");
    setKeyboardControlMode("slides");
    setCurrentSlideIndex(safeIndex);
    setEditingSlideIndex(safeIndex);
    setSlideEditMode("selected");
    setSlideForm(nextSlideForm);
    setSelectedSlideGroupId(nextGroup?.id || null);
    const controlContext = beginManualProjectionControl("Operator projected slide", {
      type: WORSHIP_FLOW_EVENTS.MANUAL_SET,
      state: "TRANSITION",
      reason: "Slide projection"
    });
    const nextProgramState = buildSlideProgramState({
      slide,
      slideIndex: safeIndex,
      group: nextGroup,
      groupIndex: nextLocation.groupIndex,
      background: cloneProjectionData(slide.background || emptyBackground),
      style: cloneProjectionData(slide.style || {}),
      displayStyle: cloneProjectionData(slide.style || {})
    });
    const result = await commitProgramState(
      nextProgramState,
      { controlSource: "manual", ...controlContext }
    );
    if (result?.success !== true) return;
    setPreviewState(cloneProjectionData(nextProgramState));
    setLastProjectedBackground(normalizeBackground(slide.background));
  }

  async function clearProjection() {
    beginManualProjectionControl("Operator cleared projection", {
      type: WORSHIP_FLOW_EVENTS.MANUAL_SET,
      state: "TRANSITION",
      reason: "Blank projection"
    });
    clearPreview();
    const standbyState = createProjectionStandbyState();
    const result = await window.electronAPI?.showProjectionStandby?.(
      createProjectionStandbyPayload()
    );
    if (result?.success !== true) {
      if (window.electronAPI?.showProjectionStatusDialog) {
        await window.electronAPI.showProjectionStatusDialog();
      }
      return;
    }
    applyProgramProjectionState(standbyState);
    setProjectionContentActive(false);
    setHasSuccessfulProjectionOutput(false);
    clearBlankTimer();
    setProjectionPausedByBlank(true);
  }

  async function saveNow() {
    const didCommitText = await commitPendingPreviewTextEdit({ flush: false });
    if (!didCommitText) return false;
    const shouldCommitSongDraft =
      Boolean(songForm.id) && (showSongEditModal || activeResource === "songs");
    const updatedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const updatedSongs = shouldCommitSongDraft
      ? commitDraftSongToSongs(songs, { allowOutsideModal: activeResource === "songs" })
      : songs;

    if (updatedSlideGroups !== slideGroups) {
      setSlideGroups(updatedSlideGroups);
    }
    if (updatedSongs !== songs) setSongs(updatedSongs);

    const workspaceState = buildPersistedState(updatedSongs, updatedSlideGroups, editingSlideIndex);
    try {
      if (markProjectDirty(workspaceState)) {
        await flushProjectSave();
      } else {
        setSaveStatusText("已保存");
      }
      return true;
    } catch (error) {
      console.error("手动保存项目失败", error);
      setSaveStatusText("保存失败");
      return false;
    }
  }

  async function saveSlideAndCloseEditor() {
    const didSave = await saveNow();
    if (!didSave) return;
    setShowSlideEditor(false);
  }

  async function closeProjection() {
    if (
      projectionEnabled
      && outputSettings.projectionCloseProtection === "confirm"
    ) {
      const confirmation = await window.electronAPI?.confirmCloseProjection?.();
      if (confirmation?.confirmed !== true) {
        return false;
      }
    }
    const state = await window.electronAPI?.closeProjectorWindow?.();
    setIsProjectorWindowOpen(state?.isOpen === true);
    setProjectionEnabled(false);
    setProjectionContentActive(false);
    setHasSuccessfulProjectionOutput(false);
    return true;
  }

  async function toggleProjectorWindow() {
    if (isProjectorWindowPending) {
      return;
    }

    setIsProjectorWindowPending(true);

    try {
      if (projectionEnabled) {
        await closeProjection();
      } else {
        const state = await window.electronAPI?.openProjectorWindow?.(
          createProjectionStandbyPayload()
        );
        const didOpen = state?.success === true && state?.projectionEnabled === true;
        setIsProjectorWindowOpen(didOpen && state?.isOpen === true);
        setProjectionEnabled(didOpen);
        setProjectionContentActive(false);
        setHasSuccessfulProjectionOutput(false);
        if (!didOpen && state?.code === "NO_SECOND_DISPLAY") {
          await window.electronAPI?.showProjectionUnavailableDialog?.();
        } else if (!didOpen && window.electronAPI?.showProjectionStatusDialog) {
          await window.electronAPI.showProjectionStatusDialog();
        }
      }
    } catch (error) {
      console.error("切换投影窗口失败", error);
    } finally {
      setIsProjectorWindowPending(false);
    }
  }

  async function enterProjectManager() {
    if (!currentProjectId || appRoute !== APP_ROUTES.CONSOLE) return;
    const didCommitText = await commitPendingPreviewTextEdit({ flush: false });
    if (!didCommitText) return;
    return runProjectManagerTransition({
      transitionRef: projectManagerTransitionRef,
      onStart: () => setProjectActionText("正在离开当前项目…"),
      prepare: () => {
        const updatedSongs = commitDraftSongToSongs(songs, { allowOutsideModal: true });
        const updatedSlideGroups = commitSlideDraftToGroups(slideGroups);
        const workspaceState = createPersistableWorkspaceState(
          buildPersistedState(updatedSongs, updatedSlideGroups, editingSlideIndex)
        );

        if (updatedSongs !== songs) setSongs(updatedSongs);
        if (updatedSlideGroups !== slideGroups) setSlideGroups(updatedSlideGroups);
        markProjectDirty(workspaceState);
      },
      saveIfDirty,
      closeProjection,
      clearEditorContext: () => {
        setShowSongEditModal(false);
        setShowSlideEditor(false);
        setShowOutputSettingsModal(false);
        setShowJiyanPanel(false);
        setEditingLyricPage(null);
        setCurrentProjectId(null);
        setCurrentProject(null);
        setHasProjectUndo(false);
        persistenceProjectIdRef.current = null;
        projectContentBaselineRef.current = null;
        projectSaveSnapshotRef.current = null;
        ensureDirtySaveCoordinator().reset();
        setProjectActionText("");
      },
      navigate: () => setAppRoute(APP_ROUTES.PROJECT_MANAGER),
      onCancel: () => setProjectActionText(""),
      onError: (error) => {
        console.error("进入项目管理前保存失败", error);
        setSaveStatusText("保存失败");
        setProjectActionText(error?.message || "保存项目失败，仍停留在当前项目");
      }
    });
  }

  async function openProject(projectId, projectDocument = null, options = {}) {
    if (!projectId) return;
    if (currentProjectId && currentProjectId !== projectId) {
      const didCommitText = await commitPendingPreviewTextEdit({ flush: false });
      if (!didCommitText) return;
      await flushProjectSave();
    }
    if (!window.electronAPI?.readProject && !projectDocument) {
      setCurrentProjectId(null);
      setCurrentProject(createRuntimeProjectMeta());
      setHasProjectUndo(false);
      setAppRoute(APP_ROUTES.CONSOLE);
      setSaveStatusText("已保存");
      setProjectActionText(getProjectFallbackMessage("打开项目"));
      return;
    }

    const {
      hasUndo: fallbackHasUndo = false,
      forceBlankProjection = false
    } = options;
    setProjectActionText("正在打开项目…");
    const result = projectDocument
      ? { ok: true, project: projectDocument, hasUndo: fallbackHasUndo }
      : await window.electronAPI.readProject(projectId);
    if (!result?.ok || !result.project) {
      throw new Error(result?.message || "打开项目失败。");
    }

    const project = result.project;
    const workspaceState = getWorkspaceStateFromProjectData(project.data || createEmptyProjectData());
    const nextWorkspaceState = forceBlankProjection
      ? createUndoSafeWorkspaceState(workspaceState)
      : workspaceState;
    projectHydrationRef.current = true;
    setCurrentProjectId(project.id);
    setCurrentProject(project);
    setHasProjectUndo(result?.hasUndo === true);
    applyPersistedWorkspaceState(nextWorkspaceState);
    resetProjectPersistenceBaseline(nextWorkspaceState, project.id);
    setAppRoute(APP_ROUTES.CONSOLE);
    setSaveStatusText("已保存");
    setProjectActionText("");
    window.setTimeout(() => {
      projectHydrationRef.current = false;
    }, 0);
  }

  async function openProjectGate(options = {}) {
    if (!window.electronAPI?.listProjects) {
      setCurrentProjectId(null);
      setCurrentProject(createRuntimeProjectMeta());
      setHasProjectUndo(false);
      setAppRoute(APP_ROUTES.CONSOLE);
      if (options.fallbackStatusText) {
        setProjectActionText(options.fallbackStatusText);
      }
      return {
        route: APP_ROUTES.CONSOLE,
        projects: []
      };
    }

    let projects = options.projects;
    if (!Array.isArray(projects)) {
      const result = await window.electronAPI.listProjects();
      projects = Array.isArray(result?.projects) ? result.projects : [];
    }
    const nextRoute = getProjectGateRoute(projects);
    setCurrentProjectId(null);
    setCurrentProject(null);
    setHasProjectUndo(false);
    setAppRoute(nextRoute);
    setProjectActionText("");
    return {
      route: nextRoute,
      projects
    };
  }

  async function handleCreateProject(name) {
    if (!window.electronAPI?.createProject) {
      throw new Error("当前运行环境不支持创建项目。");
    }

    const result = await window.electronAPI.createProject({
      name,
      data: createEmptyProjectData()
    });
    if (!result?.ok || !result.project) {
      throw new Error(result?.message || "创建项目失败。");
    }
    return result.project;
  }

  async function handleOpenProject(projectId) {
    await openProject(projectId);
  }

  async function handleRenameProject(projectId, name) {
    if (!window.electronAPI?.updateProjectMeta) {
      throw new Error("当前运行环境不支持更新项目。");
    }

    const result = await window.electronAPI.updateProjectMeta({ projectId, name });
    if (!result?.ok || !result.project) {
      throw new Error(result?.message || "更新项目名称失败。");
    }
    if (projectId === currentProjectId) {
      setCurrentProject((oldProject) => ({
        ...(oldProject || {}),
        ...result.project
      }));
    }
    return result.project;
  }

  async function handleExportProject(projectId) {
    if (!window.electronAPI?.exportProject) {
      throw new Error("当前运行环境不支持导出项目。");
    }

    const result = await window.electronAPI.exportProject(projectId);
    if (!result?.ok) {
      throw new Error(result?.message || "导出失败：导出项目失败。");
    }
    return result;
  }

  async function handleImportProject() {
    if (!window.electronAPI?.importProject) {
      throw new Error("当前运行环境不支持导入项目。");
    }

    const result = await window.electronAPI.importProject();
    if (!result?.ok) {
      throw new Error(result?.message || "导入失败：导入项目失败。");
    }
    return result;
  }

  async function handleDeleteProject(projectId) {
    if (!window.electronAPI?.deleteProject) {
      throw new Error("当前运行环境不支持删除项目。");
    }

    if (projectId === currentProjectId) {
      throw new Error("请先退出项目后再删除");
    }

    const result = await window.electronAPI.deleteProject(projectId);
    if (!result?.ok) {
      throw new Error(result?.message || "删除失败：删除项目失败。");
    }
    return result;
  }

  async function handleSelectProjectBackgroundImage(projectId) {
    if (!window.electronAPI?.selectProjectBackgroundImage) {
      throw new Error("当前运行环境不支持设置项目缩略图。");
    }

    const result = await window.electronAPI.selectProjectBackgroundImage(projectId);
    if (!result?.ok) {
      throw new Error(result?.message || "设置项目缩略图失败。");
    }
    return result;
  }

  async function handleRemoveProjectBackgroundImage(projectId) {
    if (!window.electronAPI?.removeProjectBackgroundImage) {
      throw new Error("当前运行环境不支持移除项目缩略图。");
    }

    const result = await window.electronAPI.removeProjectBackgroundImage(projectId);
    if (!result?.ok || !result.project) {
      throw new Error(result?.message || "移除项目缩略图失败。");
    }
    return result.project;
  }

  async function undoCurrentProject() {
    if (!currentProjectId || !window.electronAPI?.undoProject || isUndoingProject) {
      return;
    }

    if (!hasProjectUndo) {
      setProjectActionText("撤回失败：暂无可撤回修改");
      return;
    }

    const confirmed = window.confirm("确定要撤回当前项目最近一次修改吗？");
    if (!confirmed) {
      return;
    }

    setIsUndoingProject(true);
    setProjectActionText("正在撤回最近一次修改…");

    try {
      await flushProjectSave();
      await stopOfflineVoiceRecognition();
      clearVoiceRecognition();
      const result = await window.electronAPI.undoProject(currentProjectId);
      if (!result?.ok || !result.project) {
        throw new Error(result?.message || "暂无可撤回修改");
      }

      await openProject(result.project.id, result.project, {
        hasUndo: result.hasUndo === true,
        forceBlankProjection: true
      });
      setProjectActionText("已撤回最近一次修改");
    } catch (error) {
      console.error("撤回项目失败", error);
      setProjectActionText(`撤回失败：${error.message || "暂无可撤回修改"}`);
    } finally {
      setIsUndoingProject(false);
    }
  }

  function handleConsoleDockDividerMouseDown(event, divider) {
    event.preventDefault();
    consoleDockUserResizedRef.current = true;
    const startLayout = clampConsoleDockWidths({
      availableWidth: consoleDockAvailableWidth,
      leftWidth: consoleDockUserResizedRef.current
        ? consoleDockWidths.leftWidth
        : resolveConsoleLeftSidebarWidth(activeResource),
      centerWidth: consoleDockWidths.centerWidth
    });
    consoleDockDragRef.current = {
      divider,
      startX: event.clientX,
      availableWidth: consoleDockAvailableWidth,
      leftWidth: startLayout.leftWidth,
      centerWidth: startLayout.centerWidth
    };
    setDraggingConsoleDivider(divider);
  }

  const requestedLeftSidebarWidth = consoleDockUserResizedRef.current
    ? consoleDockWidths.leftWidth
    : resolveConsoleLeftSidebarWidth(activeResource);
  const consoleDockLayout = clampConsoleDockWidths({
    availableWidth: consoleDockAvailableWidth,
    leftWidth: requestedLeftSidebarWidth,
    centerWidth: consoleDockWidths.centerWidth
  });
  const leftSidebarWidth = consoleDockLayout.leftWidth;
  const centerControlWidth = consoleDockLayout.centerWidth;
  const fixedOutputWorkspaceViewport = resolveFixedOutputWorkspaceViewport({
    viewportWidth: consoleViewport.viewport.width,
    viewportHeight: consoleViewport.viewport.height,
    leftSidebarWidth,
    centerControlWidth
  });
  const consoleOverlayStyle = buildConsoleOverlayStyle({
    leftSidebarWidth,
    centerControlWidth
  });
  const selectedPreviewProjectionElementTarget = getPreviewProjectionElementTarget({
    elementId: selectedPreviewNodeId
  });

  const songLibraryDockProps = {
    activeResource,
    addSlide,
    addSlideGroup,
    addSongMenuRef,
    buildSlidePreviewState,
    closeSlideContextMenu,
    closeSlideGroupContextMenu,
    countdownRemainingText,
    countdownSettings,
    countdownStatusLabel,
    currentSlideIndex,
    DEFAULT_LEGACY_SLIDE_GROUP_TITLE,
    deleteSelectedSlideGroup,
    deleteSlideAt,
    draggingSlideId,
    draggingSongId,
    dropTargetSlideId,
    dropTargetSongId,
    duplicateSlide,
    getFlatSlideIndexFromGroupPage,
    handleSlideContextDelete,
    handleSlideDragEnd,
    handleSlideDragOver,
    handleSlideDragStart,
    handleSlideDrop,
    handleSlidePreviewClick,
    handleSongCardClick,
    handleSongContextDelete,
    handleSongDragEnd,
    handleSongDragOver,
    handleSongDragStart,
    handleSongDrop,
    jiyanStatus,
    moveCurrentSlideGroup,
    moveCurrentSlidePage,
    onSelectSlideGroup: handleSlideGroupSelect,
    openJiyanPanel,
    openSlideContextMenu,
    openSlideGroupContextMenu,
    openSlidesPanel,
    openSongContextMenu,
    openSongsPanel,
    previewCountdown,
    projectSlide,
    renameSlideGroup,
    selectCountdownPanel: () => {
      if (previewTextTransactionRef.current) {
        void commitPendingPreviewTextEdit({ flush: true });
      }
      selectCountdownPanel();
    },
    selectedSlideGroup,
    selectedSlideGroupIndex,
    selectedSlidePages,
    selectedSongId,
    selectSlideForEditing,
    setJiyanStatus,
    setPreviewState,
    setSelectedSlideGroupId,
    setShowAddSongMenu,
    showAddSongMenu,
    showJiyanPanel,
    slideContextMenu,
    slideContextMenuRef,
    slideGroupContextMenu,
    slideGroupContextMenuRef,
    slideGroups,
    songContextMenu,
    songContextMenuRef,
    songs,
    startAddingOfferingTemplateSong,
    startAddingSong,
    updateCountdownSetting
  };
  const lyricsControlDockProps = {
    activeResource,
    activeVoiceRecognitionModel,
    addLyricPage,
    addSlide,
    addSlideGroup,
    voiceFollowAutoMode,
    BackgroundPicker,
    buildSlidePreviewState,
    buildVoiceGrammarForSong,
    clampNumber,
    closeSlideContextMenu,
    clearPreview,
    clearVoiceRecognition,
    countdownRemainingText,
    countdownSettings,
    countdownStatusLabel,
    currentLyricIndex,
    currentLyricPageIndex,
    currentSlideIndex,
    currentSongFormLyricPage,
    currentSongFormLyricPageIndex,
    currentSongFormPageLyricStyle,
    defaultMusicState,
    deleteLyricPage,
    deleteSlideAt,
    deleteSlide,
    duplicateSlide,
    detectSongLanguage,
    editingSlideLocation,
    editSlide,
    draggingSlideId,
    dropTargetSlideId,
    effectiveVoiceLanguage,
    emptyBackground,
    estimatedRemainingTime,
    followFollowingLyricPosition,
    getAdjacentSlideIndexWithinGroup,
    getFlatSlideIndexFromGroupPage,
    getEditableSong,
    getSavedSlideDisplayMode,
    getSongById,
    getVoiceInputModeLabel,
    getVoiceLanguageLabel,
    handleBackgroundFile,
    handleSlideContextDelete,
    handleSlideDragEnd,
    handleSlideDragOver,
    handleSlideDragStart,
    handleSlideDrop,
    handleSlidePreviewClick,
    handleMixerInputDeviceChange,
    handleMusicPlayModeChange,
    handleMusicEnded,
    handleMusicDurationKnown,
    handleDeleteMusicTrack,
    handleMoveMusicTrack,
    handleMusicOutputTargetChange,
    handleReorderMusicTracks,
    handleSelectMusicTrack,
    handleMusicVolumeChange,
    handlePauseMusic,
    handlePlayMusic,
    handleSelectMusic,
    handleToggleFollowingLyricPosition,
    handleVoiceInputModeChange,
    handleVoiceRecognitionModelChange,
    isLyricStyleEditorOpen,
    isProjectorWindowOpen,
    isRefreshingVoiceInputDevices,
    isSelectedMixerInputDeviceMissing,
    isVoiceBusy,
    isVoiceRunning,
    isVoiceStartPending,
    liveSlideIndex,
    rhythmSettings,
    matchThreshold,
    minimumStayTime,
    mixerInputDevices,
    moveLyricPage,
    musicState,
    getMusicPlaybackErrorMessage,
    nextLineAdvanceMs,
    openLyricPageEditor,
    openSlideContextMenu,
    outputSettings,
    partialConfirmCount,
    pauseCountdown,
    previewAdjacent,
    previewProjectionStatus,
    previewState,
    projectCountdown,
    projectCurrentSlide,
    projectSlide,
    projectedSongId,
    projectionMode,
    projectionPausedByBlank,
    projectionStatus,
    projectLyricPage,
    recognitionBufferRef,
    recognitionBufferSeconds,
    recognitionBufferText,
    recognizedText,
    refreshVoiceInputDevices,
    regenerateSongFormLyricPages,
    resetCountdown,
    resetVoiceConfirmation,
    reverbToleranceEnabled,
    saveSlideAndCloseEditor,
    selectedMixerInputDeviceIndex,
    selectedSlideGroup,
    selectedSlideGroupIndex,
    selectedSlidePages,
    selectedSong,
    selectLyricPageForPreview: (...args) => {
      if (previewTextTransactionRef.current) {
        void commitPendingPreviewTextEdit({ flush: true });
      }
      selectLyricPageForPreview(...args);
    },
    selectSlideForEditing,
    sendPreviewToProjection: sendCurrentSelectionToPreview,
    setVoiceFollowAutoMode: handleVoiceFollowAutoModeChange,
    showVoiceFollowDebugInfo,
    setShowVoiceFollowDebugInfo,
    setIsLyricStyleEditorOpen,
    setRhythmSettings,
    setMatchThreshold,
    setMinimumStayTime,
    setNextLineAdvanceMs,
    setPartialConfirmCount,
    setRecognitionBufferSeconds,
    setRecognitionBufferText,
    setRecognizedText,
    setReverbTolerance,
    setShowSongEditModal,
    showSlideEditor,
    onCloseSlideEditor: () => setShowSlideEditor(false),
    setSingingMatchThreshold,
    setSingingToleranceEnabled,
    setUseSongVoiceGrammar,
    setVoiceBlockSize,
    setVoiceLanguageMode,
    clearProjection,
    simulateVoiceRecognition,
    singingMatchThreshold,
    singingToleranceEnabled,
    slideContextMenu,
    slideContextMenuRef,
    slideGroups,
    slideThumbnailResources: v5ShadowResources,
    songForm,
    songFormDefaultLinesPerPage,
    songFormLyricPages,
    songFormLyrics,
    songFormNeedsPaginationRegeneration,
    startCountdown,
    startOfflineVoiceRecognition,
    stopOfflineVoiceRecognition,
    StyleFieldset,
    unusedSongFormLyricIndexes,
    updateBackground,
    updateMusicState,
    updateCountdownSetting,
    updateCurrentLyricPageStyle,
    updateCurrentSongVoiceGrammar,
    updateSlideTextElementStyle,
    updateSongForm,
    useSongVoiceGrammar,
    voiceBlockSize,
    voiceDebugGrammarSize,
    voiceDebugLanguage,
    voiceDebugModelPath,
    voiceFollowMachine,
    voiceHighlightTimeout,
    voiceHighlightedIndex,
    voiceGrammarStatus,
    voiceHeaderStatusLabel,
    voiceInputMode,
    voiceInputNotice,
    voiceInputStatusMessage,
    voiceLanguageMode,
    voiceMatchResult,
    voiceRecognitionModel,
    voiceRecognitionModelNotice,
    voiceRuntimeInputDeviceName,
    voiceRuntimeInputMode,
    voiceRuntimeModelLabel,
    voiceSelectedModelLabel,
    voiceStartButtonLabel,
    voiceStatus,
    voiceStatusText,
    worshipFlowState,
    onManualWorshipFlowChange: handleManualWorshipFlowChange
  };

  if (isProjectorWindow) {
    return (
      <div className="projector-only-page">
        <OutputWorkspace
          output="projection"
          viewport={projectorViewport.viewport}
          stageSnapshot={programOutputRenderState.snapshot}
          rhythmSettings={programOutputRhythmSettings}
          programRhythmSettings={programOutputRhythmSettings}
          onProjectionContentCommitted={acknowledgeCommittedProjectionContent}
          outputSettings={outputSettings}
        />
        <audio
          ref={projectorAudioRef}
          className="projector-audio-hidden"
          preload="auto"
          onLoadStart={handleMusicLoadStart}
          onLoadedMetadata={handleMusicLoadedMetadata}
          onCanPlay={handleMusicCanPlay}
          onTimeUpdate={handleProjectorMusicTimeUpdate}
          onPlay={handleMusicNativePlay}
          onPause={handleMusicNativePause}
          onEnded={handleProjectorAudioEnded}
          onError={handleMusicError}
        />
      </div>
    );
  }

  if (!isProjectorWindow && projectViewMode === "booting") {
    return (
      <div className="app project-home-page project-home-screen">
        <main className="project-home-shell project-home-content">
          <section className="project-home-header">
            <div className="project-home-heading">
              <h1 className="project-home-title">歌词投影控制台</h1>
              <p className="project-home-subtitle">{projectActionText || "正在检测项目..."}</p>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (shouldShowProjectGate) {
    return (
      <ProjectHomePanel
        route={appRoute}
        currentProjectId={currentProjectId}
        onCreateProject={handleCreateProject}
        onOpenProject={handleOpenProject}
        onRenameProject={handleRenameProject}
        onImportProject={handleImportProject}
        onExportProject={handleExportProject}
        onDeleteProject={handleDeleteProject}
        onSelectProjectBackgroundImage={handleSelectProjectBackgroundImage}
        onRemoveProjectBackgroundImage={handleRemoveProjectBackgroundImage}
      />
    );
  }

  return (
    <div className="app console-shell">
      <div
        className="console-ui-overlay"
        ref={consoleViewport.viewportRef}
        style={consoleOverlayStyle}
      >
        <header className="console-header">
          <div>
            <h1>歌词投影控制台</h1>
            <p>
              {currentProject?.name ? `当前项目：${currentProject.name}` : "双窗口投影 · 手动幻灯片 · 聚会倒计时"}
            </p>
          </div>
          <div className="header-status">
            {projectActionText && <span>{projectActionText}</span>}
            <StatusIndicator
              label={voiceStatus.label}
              status={voiceIndicatorStatus}
              title={`${voiceStatus.label}。${voiceStatusText}`}
            />
            <button
              className={`projection-switch-control projection-switch-control--${projectionIndicator.status}`}
              type="button"
              onClick={toggleProjectorWindow}
              disabled={isProjectorWindowPending}
              title={projectionIndicator.detail}
            >
              {isProjectorWindowPending ? "处理中…" : projectionIndicator.label}
              <span className="button-hotkey">F4</span>
            </button>
            {projectionEnabled && !projectionContentActive && (
              <span className="projection-content-waiting">⚪ 等待内容发送</span>
            )}
            <StatusIndicator
              label={`保存状态：${saveStatusText}`}
              status={saveIndicatorStatus}
              title={`保存状态：${saveStatusText}`}
            />
            <button
              className="project-undo-button"
              type="button"
              disabled={!hasProjectUndo || isUndoingProject}
              title={!hasProjectUndo ? "暂无可撤回修改" : "撤回当前项目最近一次修改"}
              onClick={undoCurrentProject}
            >
              {isUndoingProject ? "撤回中…" : "撤回最近修改"}
            </button>
            <button
              className="secondary small-button"
              type="button"
              onClick={() => setShowOutputSettingsModal(true)}
            >
              设置
            </button>
            <button
              className="secondary small-button"
              type="button"
              onClick={enterProjectManager}
            >
              项目管理
            </button>
          </div>
        </header>

        <div
          className="console-three-column-layout"
          data-resizing={draggingConsoleDivider || undefined}
        >
          <SongLibraryDock {...songLibraryDockProps} />
          <button
            className={[
              "console-dock-divider",
              draggingConsoleDivider === "left" ? "is-active" : ""
            ].filter(Boolean).join(" ")}
            type="button"
            data-divider="left"
            aria-label="拖动调整歌曲库与控制区宽度"
            onMouseDown={(event) => handleConsoleDockDividerMouseDown(event, "left")}
          />
          <LyricsControlDock {...lyricsControlDockProps} />
          <button
            className={[
              "console-dock-divider",
              draggingConsoleDivider === "center" ? "is-active" : ""
            ].filter(Boolean).join(" ")}
            type="button"
            data-divider="center"
            aria-label="拖动调整控制区与预览投影区宽度"
            onMouseDown={(event) => handleConsoleDockDividerMouseDown(event, "center")}
          />
          <OutputWorkspace
            output="console"
            className="fixed-output-stage"
            viewport={fixedOutputWorkspaceViewport}
            stageSnapshot={programOutputRenderState.snapshot}
            previewStageSnapshot={effectivePreviewOutputRenderState.snapshot}
            programStageSnapshot={programOutputRenderState.snapshot}
            rhythmSettings={rhythmSettings}
            previewRhythmSettings={previewOutputRhythmSettings}
            programRhythmSettings={programOutputRhythmSettings}
            outputSettings={outputSettings}
            projectionDisplayStatus={projectionDisplayStatus}
            hasSuccessfulProjectionOutput={hasSuccessfulProjectionOutput}
            previewPositionEditing={previewPositionEditing}
            selectedPreviewNodeId={selectedPreviewNodeId}
            editingPreviewNodeId={editingPreviewNodeId}
            previewTextMeasureRevision={previewTextMeasureRevision}
            onPreviewPositionEditToggle={handlePreviewPositionEditToggle}
            onPreviewPositionSelectionChange={handlePreviewPositionSelectionChange}
            onPreviewPositionDragStart={handlePreviewPositionDragStart}
            onPreviewPositionChange={handlePreviewPositionChange}
            onPreviewPositionDragEnd={handlePreviewPositionDragEnd}
            onPreviewTextEditStart={handlePreviewTextEditStart}
            onPreviewTextInput={handlePreviewTextInput}
            onPreviewTextEditEnd={handlePreviewTextEditEnd}
            onPreviewTextEditCancel={handlePreviewTextEditCancel}
            onPreviewElementGeometryChange={handlePreviewElementGeometryChange}
            onPreviewElementGeometryEnd={handlePreviewElementGeometryEnd}
            onAddProjectionImages={handleAddProjectionImages}
            projectionImageScope={
              effectivePreviewState.mode === "lyric" ? projectionImageScope : "page"
            }
            onProjectionImageScopeChange={setProjectionImageScope}
            canUseSongGlobalImageScope={effectivePreviewState.mode === "lyric"}
            onSyncSelectedImageToSong={handleSyncSelectedProjectionImageToSong}
            canSyncSelectedImageToSong={
              selectedPreviewProjectionElementTarget?.scope === "lyric"
              && selectedPreviewProjectionElementTarget?.elementType === "image"
              && selectedPreviewProjectionElementTarget?.elementLayer === "page"
            }
            onDeleteSelectedImage={handleDeleteSelectedProjectionImage}
            canDeleteSelectedImage={
              selectedPreviewProjectionElementTarget?.elementType === "image"
            }
          />
        </div>
      </div>

      {showOutputSettingsModal && (
        <FloatingWindow
          windowId="settings"
          open={showOutputSettingsModal}
          onClose={() => setShowOutputSettingsModal(false)}
          defaultWidth={520}
          defaultHeight={430}
          minWidth={400}
          minHeight={320}
          resizable={true}
          className="output-settings-modal"
          headerContent={(
              <div className="editor-title-stack">
                <span className="editor-kicker">设置</span>
                <strong className="editor-title">输出设置</strong>
                <span className="editor-subtitle">统一控制所有预览与实际投影窗口。</span>
              </div>
          )}
        >
            <div className="output-settings-body">
              <section className="drawer-section output-settings-section">
                <strong>投影</strong>
                <fieldset className="projection-close-protection">
                  <legend>关闭投影保护</legend>
                  <label className="projection-close-option">
                    <input
                      type="radio"
                      name="projection-close-protection"
                      value="confirm"
                      checked={outputSettings.projectionCloseProtection === "confirm"}
                      onChange={() => setOutputSettings((current) => normalizeOutputSettings({
                        ...current,
                        projectionCloseProtection: "confirm"
                      }))}
                    />
                    <span>
                      <b>点击确认关闭</b>
                      <small>关闭前显示确认窗口（默认）。</small>
                    </span>
                  </label>
                  <label className="projection-close-option">
                    <input
                      type="radio"
                      name="projection-close-protection"
                      value="immediate"
                      checked={outputSettings.projectionCloseProtection === "immediate"}
                      onChange={() => setOutputSettings((current) => normalizeOutputSettings({
                        ...current,
                        projectionCloseProtection: "immediate"
                      }))}
                    />
                    <span>
                      <b>立即关闭投影</b>
                      <small>点击后立即停止第二屏输出。</small>
                    </span>
                  </label>
                </fieldset>
              </section>
              <section className="drawer-section output-settings-section">
                <strong>输出分辨率</strong>
                <label>
                  <span>逻辑渲染舞台</span>
                  <select
                    value={`${outputSettings.outputResolution.width}x${outputSettings.outputResolution.height}`}
                    onChange={(event) => {
                      const preset = OUTPUT_RESOLUTION_PRESETS.find(
                        (item) => `${item.width}x${item.height}` === event.target.value
                      );
                      setOutputSettings((current) => normalizeOutputSettings({
                        ...current,
                        outputResolution: preset
                      }));
                    }}
                  >
                    {OUTPUT_RESOLUTION_PRESETS.map((preset) => (
                      <option key={`${preset.width}x${preset.height}`} value={`${preset.width}x${preset.height}`}>
                        {preset.width} × {preset.height} — {preset.label}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
              <section className="drawer-section output-settings-section">
                <strong>开发工具</strong>
                <label className="setting-switch-row">
                  <input
                    type="checkbox"
                    checked={outputSettings.showRenderDebugInfo}
                    onChange={(event) => setOutputSettings((current) => ({
                      ...current,
                      showRenderDebugInfo: event.target.checked
                    }))}
                  />
                  <span className="setting-switch" aria-hidden="true" />
                  <span>
                    <b>显示渲染调试信息</b>
                    <small>在预览和输出画面中显示 Stage、Viewport 和 Scale 数据。</small>
                  </span>
                </label>
              </section>
            </div>
        </FloatingWindow>
      )}

      {editingLyricPage && (
        <FloatingWindow
          windowId="lyric-page-editor"
          open={Boolean(editingLyricPage)}
          onClose={closeLyricPageEditor}
          defaultWidth={720}
          defaultHeight={680}
          minWidth={480}
          minHeight={420}
          resizable={true}
          className="lyric-page-editor-modal"
          headerContent={(
              <div className="editor-title-stack">
                <span className="editor-kicker">歌词投影页</span>
                <strong className="editor-title">
                  {editingLyricPage.isNew ? "新增歌词页" : `编辑第 ${editingLyricPage.pageIndex + 1} 页`}
                </strong>
                <span className="editor-subtitle">勾选这一页需要显示的歌词行，建议 1-4 句。</span>
              </div>
          )}
          footer={(
            <>
              <button className="secondary" type="button" onClick={closeLyricPageEditor}>取消</button>
              <button className="success" type="button" onClick={saveLyricPageEditor}>保存</button>
            </>
          )}
        >
            <div>
              {lyricPageDraftLineIndexes.length > 4 && (
                <p className="status-note">一页歌词过多，可能投影过挤。</p>
              )}
              <div className="lyric-page-editor">
                <section className="lyric-page-line-selector">
                  <h4>选择本页歌词</h4>
                  <div className="lyric-page-editor-lines">
                    {songFormLyrics.map((line, index) => (
                      <label key={`${line}-${index}`} className="lyric-page-line-choice">
                        <input
                          type="checkbox"
                          checked={lyricPageDraftLineIndexes.includes(index)}
                          onChange={() => toggleLyricPageDraftLine(index)}
                        />
                        <span>{index + 1}</span>
                        <p>{line}</p>
                      </label>
                    ))}
                  </div>
                </section>

                <section className="lyric-page-text-editor">
                  <h4>修改已选歌词文字</h4>
                  {lyricPageDraftLineIndexes.length > 0 ? (
                    lyricPageDraftLineIndexes.map((lineIndex) => (
                      <label key={`editor-${lineIndex}`} className="lyric-page-line-textarea-row">
                        <span>{lineIndex + 1}</span>
                        <textarea
                          className="lyric-page-line-textarea"
                          value={getLyricPageDraftText(lyricPageTextDraft, songFormLyrics, lineIndex)}
                          onChange={(event) => updateLyricPageTextDraft(lineIndex, event.target.value)}
                        />
                      </label>
                    ))
                  ) : (
                    <p className="storage-note">先勾选歌词行，右侧才会出现可编辑文字。</p>
                  )}
                </section>
              </div>

            </div>

        </FloatingWindow>
      )}

      {showSongEditModal && (
        <FloatingWindow
          windowId="song-editor"
          open={showSongEditModal}
          onClose={() => setShowSongEditModal(false)}
          defaultWidth={520}
          defaultHeight={720}
          minWidth={420}
          minHeight={460}
          resizable={true}
          className="song-edit-drawer"
          headerContent={(
            <div className="editor-title-stack">
              <span className="editor-kicker">{songForm.id ? "正在编辑歌曲" : "添加歌曲"}</span>
              <strong className="editor-title">{songForm.title || "未命名"}</strong>
              <span className="editor-subtitle">{songForm.tag || "未分类"} · {songForm.duration || "--:--"}</span>
              {isOfferingTemplateSong && <span className="template-badge">奉献诗歌模板</span>}
            </div>
          )}
          footer={(
            <>
              <button className="success" type="button" onClick={saveSong}>保存歌曲</button>
              <button className="danger" type="button" onClick={deleteSong} disabled={!songForm.id}>删除歌曲</button>
              <button className="secondary" type="button" onClick={() => setShowSongEditModal(false)}>关闭</button>
            </>
          )}
        >
          <div className="song-edit-drawer-body">
              <section className="drawer-section editor-card song-edit-card">
                <div className="editor-card-header">
                  <div className="editor-title-stack">
                    <span className="editor-kicker">{songForm.id ? "正在编辑歌曲" : "添加歌曲"}</span>
                    <strong className="editor-title">{songForm.title || "未命名"}</strong>
                    <span className="editor-subtitle">{songForm.tag || "未分类"} · {songForm.duration || "--:--"}</span>
                    {isOfferingTemplateSong && <span className="template-badge">奉献诗歌模板</span>}
                  </div>
                </div>

                <div className="song-edit-form-grid">
                  <label>
                    歌名
                    <input value={songForm.title} onChange={(e) => updateSongForm("title", e.target.value)} />
                  </label>

                  <label>
                    标签
                    <input value={songForm.tag} onChange={(e) => updateSongForm("tag", e.target.value)} />
                  </label>

                  <label>
                    时长
                    <input value={songForm.duration} onChange={(e) => updateSongForm("duration", e.target.value)} />
                  </label>

                  <label className="song-lyrics-edit-field">
                    歌词内容
                    <textarea
                      className="lyrics-editor"
                      value={songForm.lyricsText}
                      onChange={(e) => updateSongForm("lyricsText", e.target.value)}
                    />
                  </label>
                </div>

                <div className="form-actions">
                  <button className="success" onClick={saveSong}>保存歌曲</button>
                  <button className="danger" onClick={deleteSong} disabled={!songForm.id}>删除歌曲</button>
                </div>
              </section>

              <section className="drawer-section background-picker-section">
                <BackgroundPicker
                  title="歌曲背景设置"
                  background={songForm.background}
                  onImageSelect={(file) => handleBackgroundFile("song", "image", file)}
                  onVideoSelect={(file) => handleBackgroundFile("song", "video", file)}
                  onClear={() => updateBackground("song", emptyBackground)}
                />
              </section>

              {isOfferingTemplateSong && (
                <section className="drawer-section offering-lyrics-source-card">
                  <div className="lyric-side-image-header">
                    <div>
                      <strong>歌词来源</strong>
                      <p>可以从现有歌曲库复制歌词，也可以直接在上方歌词框里手动输入。</p>
                    </div>
                  </div>

                  <label>
                    搜索现有歌曲
                    <input
                      value={offeringSongSearchKeyword}
                      placeholder="搜索歌曲名或标签"
                      onChange={(event) => setOfferingSongSearchKeyword(event.target.value)}
                    />
                  </label>

                  <div className="offering-source-list">
                    {filteredOfferingSourceSongs.length > 0 ? (
                      filteredOfferingSourceSongs.slice(0, 8).map((song) => (
                        <div key={`offering-source-${song.id}`} className="offering-source-item">
                          <div className="offering-source-meta">
                            <strong>{song.title}</strong>
                            <span>{song.tag || "未分类"} · {song.lyrics?.length || 0} 行歌词</span>
                          </div>
                          <button
                            className="secondary"
                            type="button"
                            onClick={() => applySongLyricsToOfferingTemplate(song)}
                          >
                            使用此歌曲歌词
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="empty-note">没有匹配的歌曲。</p>
                    )}
                  </div>
                </section>
              )}

              <section className="drawer-section nested-editor-card lyric-style-section">
                <div className="editor-actions compact">
                  <strong>歌曲投影与歌词样式</strong>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={showSongTitlePage}
                    onChange={(event) => setShowSongTitlePage(event.target.checked)}
                  />
                  切换歌曲时显示歌名页
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={showSongTagOnTitlePage}
                    onChange={(event) => setShowSongTagOnTitlePage(event.target.checked)}
                  />
                  歌名页显示标签
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={showNextLyric}
                    onChange={(event) => setShowNextLyric(event.target.checked)}
                  />
                  显示下一句歌词
                </label>
                <p className="inline-hint">只用于自动生成分页，不强制所有歌词页统一。</p>
                <StyleFieldset
                  title="歌词主文字"
                  settings={songFormLyricStyle.lyricMain}
                  onChange={(field, value) => updateSongLyricStyle("lyricMain", field, value)}
                  showPositionSliders
                  showVerticalPosition={false}
                />
                <StyleFieldset
                  title="歌词下一句"
                  settings={songFormLyricStyle.lyricNext}
                  onChange={(field, value) => updateSongLyricStyle("lyricNext", field, value)}
                />
                <StyleFieldset
                  title="歌名页标题"
                  settings={displayStyle.slideTitle}
                  onChange={(field, value) => updateDisplayStyle("slideTitle", field, value)}
                />
                <StyleFieldset
                  title="歌名页副标题"
                  settings={displayStyle.slideContent}
                  onChange={(field, value) => updateDisplayStyle("slideContent", field, value)}
                />
              </section>
          </div>

        </FloatingWindow>
      )}

      {showJiyanPanel && (
        <FloatingWindow
          windowId="song-library-search"
          open={showJiyanPanel}
          onClose={() => setShowJiyanPanel(false)}
          defaultWidth={760}
          defaultHeight={660}
          minWidth={480}
          minHeight={400}
          resizable={true}
          headerContent={(
              <div className="editor-title-stack">
                <span className="editor-kicker">外部诗歌库</span>
                <strong className="editor-title">从诗歌库搜索添加</strong>
                <span className="editor-subtitle">搜索歌名、作者或歌词片段，添加到现有歌曲库</span>
              </div>
          )}
          footer={(
            <button className="secondary" type="button" onClick={() => setShowJiyanPanel(false)}>
              关闭
            </button>
          )}
        >
            <div>
              <div className="two-buttons">
                <button className="secondary" onClick={extractJiyanDb} disabled={jiyanLoading}>
                  准备诗歌数据库
                </button>
                <button onClick={inspectJiyanDb} disabled={jiyanLoading}>
                  检查数据库结构
                </button>
              </div>

              <div className="external-search-row">
                <input
                  value={jiyanKeyword}
                  placeholder="搜索歌名、作者或歌词片段"
                  onChange={(event) => setJiyanKeyword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      searchJiyanSongs();
                    }
                  }}
                />
                <button onClick={searchJiyanSongs} disabled={jiyanLoading}>搜索</button>
              </div>

              {jiyanStatus && <p className="status-note">{jiyanStatus}</p>}

              {jiyanSearchResults.length > 0 && (
                <div className="external-song-results search-result-list">
                  {jiyanSearchResults.map((result) => (
                    <div
                      className="external-song-card"
                      key={`${result.source}-${result.externalId}`}
                      onClick={() => previewJiyanSong(result)}
                    >
                      <div className="external-song-main">
                        <strong>{result.title}</strong>
                        <span>{result.author || "未知作者"} · 诗歌库</span>
                        {result.matchedLine && <p>{result.matchedLine}</p>}
                      </div>
                      <div className="external-song-actions">
                        <button
                          className="secondary"
                          onClick={(event) => {
                            event.stopPropagation();
                            previewJiyanSong(result);
                          }}
                        >
                          预览
                        </button>
                        <button
                          className="secondary"
                          onClick={(event) => {
                            event.stopPropagation();
                            addJiyanSongToLibrary(result);
                          }}
                        >
                          添加到歌曲库
                        </button>
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            addAndSelectJiyanSong(result);
                          }}
                        >
                          添加并选中
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {jiyanInspectResult?.ok && (
                <div className="db-inspect-result">
                  <div className="status-box">
                    <strong>数据库路径</strong>
                    <p>{jiyanInspectResult.dbPath}</p>
                  </div>

                  {jiyanInspectResult.tables?.map((table) => (
                    <section className="db-table-card" key={table.name}>
                      <div className="db-table-header">
                        <strong>{table.name}</strong>
                        <span>{table.columns.length} 个字段</span>
                      </div>
                      <div className="db-columns">
                        {table.columns.map((column) => (
                          <span key={`${table.name}-${column.cid}-${column.name}`}>
                            {column.name}
                            {column.type ? ` (${column.type})` : ""}
                          </span>
                        ))}
                      </div>
                      <pre>{JSON.stringify(table.sampleRows, null, 2)}</pre>
                    </section>
                  ))}
                </div>
              )}

              {jiyanInspectResult && !jiyanInspectResult.ok && (
                <p className="empty-note">{jiyanInspectResult.message || "检查失败。"}</p>
              )}
            </div>

        </FloatingWindow>
      )}

      <footer className="control-bar">
        <div className="dock-row dock-row-top">
          <span className={`projection-status ${projectionMode}`}>当前投影：{projectionStatus}</span>
          {projectionPausedByBlank && (
            <span className="dock-warning">空白页暂停中：方向键只预览，不投影</span>
          )}
          <span className="dock-muted">剩余：{estimatedRemainingTime}</span>
          <div className="dock-segment">
            <span>方向键：</span>
            <button
              className={keyboardControlMode === "songs" ? "active-control" : "secondary"}
              onClick={() => setKeyboardControlMode("songs")}
            >
              歌曲
            </button>
            <button
              className={keyboardControlMode === "slides" ? "active-control" : "secondary"}
              onClick={() => setKeyboardControlMode("slides")}
            >
              幻灯片
            </button>
          </div>
          <div className="dock-segment">
            <span>模式：</span>
            <button
              className={mode === "auto" ? "active-control" : "secondary"}
              onClick={() => setMode("auto")}
            >
              自动
            </button>
            <button
              className={mode === "manual" ? "active-control" : "secondary"}
              onClick={() => setMode("manual")}
            >
              手动
            </button>
          </div>
          <span className="dock-muted">保存状态：{saveStatusText}</span>
        </div>

        <div className="dock-row dock-row-bottom">
          <button className="secondary" onClick={projectPreviousLyric}>上一项</button>
          <button className="secondary" onClick={projectNextLyric}>下一项</button>
          <button className="secondary" onClick={clearProjection}>空白页</button>
          <button
            className={projectionPausedByBlank ? "success" : "secondary"}
            onClick={projectionPausedByBlank ? sendPreviewToProjection : sendCurrentSelectionToPreview}
          >
            {projectionPausedByBlank ? "恢复投影" : "发送预览"}
          </button>
          <button
            className={showSongTitlePage ? "active-control" : "secondary"}
            onClick={() => setShowSongTitlePage((value) => !value)}
          >
            歌名页：{showSongTitlePage ? "开" : "关"}
          </button>
          <button
            className={showSongTagOnTitlePage ? "active-control" : "secondary"}
            onClick={() => setShowSongTagOnTitlePage((value) => !value)}
          >
            标签：{showSongTagOnTitlePage ? "开" : "关"}
          </button>
          <button
            className={showNextLyric ? "active-control" : "secondary"}
            onClick={() => setShowNextLyric((value) => !value)}
          >
            下一句：{showNextLyric ? "开" : "关"}
          </button>
          <button className="success" onClick={saveNow}>保存方案</button>
        </div>
      </footer>
    </div>
  );
}
