import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import "./App.css";
import {
  createEmptyProjectData,
  createProjectDataFromWorkspace,
  getWorkspaceStateFromProjectData
} from "./utils/projectStore.js";
import { resolveLyricPageNavigationTarget } from "./utils/lyricPageNavigation.js";
import {
  buildBlankProgramState,
  buildCountdownProgramState,
  buildLyricProgramState,
  buildSlideGroupTitleProgramState,
  buildSlideProgramState,
  buildSongTitleProgramState,
  cloneProjectionData,
  hydrateProgramSnapshotFromSavedState
} from "./utils/projectionSnapshot.js";
import {
  commitProjectorProgramState,
  createProjectorPayload
} from "./utils/projectorSync.js";
import {
  getKeyboardNavigationAction,
  isArrowNavigationKey,
  isTypingTarget
} from "./utils/keyboardNavigation.js";
import {
  buildSlideDraft,
  getPreviewSlideSource,
  saveSlideDraftToList
} from "./utils/slideEditorState.js";
import {
  buildSlideTextStyles,
  normalizeSlideTextStyle
} from "./utils/slideTextStyle.js";
import {
  DEFAULT_LEGACY_SLIDE_GROUP_TITLE,
  flattenSlideGroups,
  getFlatSlideIndexFromGroupPage,
  getGroupPageForFlatSlideIndex,
  getSafeSlideGroupIndex,
  getSafeSlidePageIndex,
  getSlideGroupIndexById,
  insertSlidePage,
  moveSlideGroup,
  moveSlidePage,
  normalizeSlideGroupsData,
  removeSlidePage,
  replaceSlideAtFlatIndex
} from "./utils/slideGroups.js";

const PROJECTION_BASE_WIDTH = 1920;
const PROJECTION_BASE_HEIGHT = 1080;
const DEFAULT_PROJECTION_VIEWPORT = {
  width: PROJECTION_BASE_WIDTH,
  height: PROJECTION_BASE_HEIGHT
};

function getProjectionStageScale(width, height, scaleMode = "contain") {
  const safeWidth = Number(width);
  const safeHeight = Number(height);

  if (!Number.isFinite(safeWidth) || safeWidth <= 0 || !Number.isFinite(safeHeight) || safeHeight <= 0) {
    return 1;
  }

  const widthRatio = safeWidth / PROJECTION_BASE_WIDTH;
  const heightRatio = safeHeight / PROJECTION_BASE_HEIGHT;

  return scaleMode === "cover" ? Math.max(widthRatio, heightRatio) : Math.min(widthRatio, heightRatio);
}

function ProjectionCanvas({
  className,
  isBlank,
  background,
  showLyricRhythmBackground,
  lyricRhythmClassName,
  showCountdownBadge,
  estimatedRemainingTime,
  children
}) {
  const viewportRef = useRef(null);
  const [viewportSize, setViewportSize] = useState(DEFAULT_PROJECTION_VIEWPORT);
  const stageScaleMode = className.includes("projector-only-screen") ? "contain" : "cover";

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const updateViewportSize = (width, height) => {
      const safeWidth = Number.isFinite(width) && width > 0 ? width : PROJECTION_BASE_WIDTH;
      const safeHeight = Number.isFinite(height) && height > 0 ? height : PROJECTION_BASE_HEIGHT;

      setViewportSize((current) => (
        current.width === safeWidth && current.height === safeHeight
          ? current
          : { width: safeWidth, height: safeHeight }
      ));
    };

    const measureViewport = () => {
      const rect = viewport.getBoundingClientRect();
      updateViewportSize(rect.width, rect.height);
    };

    measureViewport();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measureViewport);
      return () => {
        window.removeEventListener("resize", measureViewport);
      };
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateViewportSize(entry.contentRect.width, entry.contentRect.height);
    });

    observer.observe(viewport);
    return () => {
      observer.disconnect();
    };
  }, []);

  const stageScale = getProjectionStageScale(viewportSize.width, viewportSize.height, stageScaleMode);
  const stageStyle = {
    width: `${PROJECTION_BASE_WIDTH}px`,
    height: `${PROJECTION_BASE_HEIGHT}px`,
    transform: `translate(-50%, -50%) scale(${stageScale})`
  };

  return (
    <div ref={viewportRef} className={className}>
      <div className="projection-canvas-frame">
        <div className={`projection-stage${isBlank ? " is-blank" : ""}`} style={stageStyle}>
          {background}
          {showLyricRhythmBackground && (
            <div className={lyricRhythmClassName} aria-hidden="true">
              <span className="rhythm-orb orb-a" />
              <span className="rhythm-orb orb-b" />
              <span className="rhythm-orb orb-c" />
              <span className="rhythm-orb orb-d" />
            </div>
          )}
          {showCountdownBadge && (
            <div className="projector-only-countdown">
              倒计时 {estimatedRemainingTime}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function ConsoleProjectionFrame({ children, debugLabel }) {
  const shellRef = useRef(null);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = shellRef.current;
    if (!element) return undefined;

    const update = () => {
      const rect = element.getBoundingClientRect();
      const padding = 8;
      const availableWidth = Math.max(0, rect.width - padding * 2);
      const availableHeight = Math.max(0, rect.height - padding * 2);

      if (!availableWidth || !availableHeight) return;

      const targetRatio = 16 / 9;
      let width = availableWidth;
      let height = width / targetRatio;

      if (height > availableHeight) {
        height = availableHeight;
        width = height * targetRatio;
      }

      const nextFrameSize = {
        width: Math.floor(width),
        height: Math.floor(height)
      };

      if (import.meta.env.DEV) {
        const metrics = {
          label: debugLabel,
          shellClassName: element.className,
          shellRect: {
            width: Math.floor(rect.width),
            height: Math.floor(rect.height)
          },
          availableWidth,
          availableHeight,
          frameWidth: nextFrameSize.width,
          frameHeight: nextFrameSize.height,
          ratio: nextFrameSize.height ? nextFrameSize.width / nextFrameSize.height : 0
        };
        window.__consoleFrameMetrics = {
          ...(window.__consoleFrameMetrics || {}),
          [debugLabel]: metrics
        };
        const previewMetrics = window.__consoleFrameMetrics?.Preview;
        const programMetrics = window.__consoleFrameMetrics?.Program;
        if (previewMetrics || programMetrics) {
          const titleParts = ["lyrics-projection"];
          if (previewMetrics) {
            titleParts.push(
              `P ${previewMetrics.availableWidth}x${previewMetrics.availableHeight} -> ${previewMetrics.frameWidth}x${previewMetrics.frameHeight} (${previewMetrics.ratio.toFixed(3)})`
            );
          }
          if (programMetrics) {
            titleParts.push(
              `G ${programMetrics.availableWidth}x${programMetrics.availableHeight} -> ${programMetrics.frameWidth}x${programMetrics.frameHeight} (${programMetrics.ratio.toFixed(3)})`
            );
          }
          document.title = titleParts.join(" | ");
          let debugOverlay = document.getElementById("console-frame-debug-overlay");
          if (!debugOverlay) {
            debugOverlay = document.createElement("div");
            debugOverlay.id = "console-frame-debug-overlay";
            Object.assign(debugOverlay.style, {
              position: "fixed",
              top: "76px",
              left: "380px",
              zIndex: "9999",
              padding: "8px 10px",
              borderRadius: "10px",
              background: "rgba(2, 6, 23, 0.92)",
              color: "#e2e8f0",
              font: "12px/1.4 monospace",
              whiteSpace: "pre",
              pointerEvents: "none",
              border: "1px solid rgba(148, 163, 184, 0.35)",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.35)"
            });
            document.body.appendChild(debugOverlay);
          }
          debugOverlay.textContent = titleParts.join("\n");
        }
        console.log(`[console frame measured] ${JSON.stringify(metrics)}`);
      }

      setFrameSize((current) => (
        current.width === nextFrameSize.width && current.height === nextFrameSize.height
          ? current
          : nextFrameSize
      ));
    };

    update();
    window.addEventListener("resize", update);

    if (typeof ResizeObserver === "undefined") {
      return () => {
        window.removeEventListener("resize", update);
      };
    }

    const observer = new ResizeObserver(() => {
      update();
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className="console-projection-frame-shell" ref={shellRef}>
      <div
        className="console-projection-frame"
        style={{
          width: frameSize.width ? `${frameSize.width}px` : "100%",
          height: frameSize.height ? `${frameSize.height}px` : "100%"
        }}
      >
        {children}
      </div>
    </div>
  );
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
  const [projectName, setProjectName] = useState("新项目");
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [statusText, setStatusText] = useState("");
  const [projectContextMenu, setProjectContextMenu] = useState(null);
  const hasLoadedProjectsRef = useRef(false);

  function closeProjectContextMenu() {
    setProjectContextMenu(null);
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
      setStatusText("当前运行环境不支持项目管理。");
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
      setStatusText(result?.ok === false ? result.message || "读取项目列表失败。" : "");
      console.log("[projects] loadProjects done", (result?.projects || []).length);
    } catch (error) {
      setStatusText(error.message || "读取项目列表失败。");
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
    if (!projectContextMenu) return undefined;

    function handleEscape(event) {
      if (event.key === "Escape") {
        closeProjectContextMenu();
      }
    }

    window.addEventListener("click", closeProjectContextMenu);
    window.addEventListener("scroll", closeProjectContextMenu, true);
    window.addEventListener("resize", closeProjectContextMenu);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("click", closeProjectContextMenu);
      window.removeEventListener("scroll", closeProjectContextMenu, true);
      window.removeEventListener("resize", closeProjectContextMenu);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [projectContextMenu]);

  async function handleCreateProject(event) {
    event.preventDefault();
    const name = projectName.trim() || "新项目";
    setIsCreating(true);
    setStatusText("正在创建项目...");
    try {
      await onCreateProject(name);
    } catch (error) {
      setStatusText(error.message || "创建项目失败。");
      setIsCreating(false);
    }
  }

  async function handleOpenProject(projectId) {
    setStatusText("正在打开项目...");
    try {
      await onOpenProject(projectId);
    } catch (error) {
      setStatusText(error.message || "打开项目失败。");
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

    setStatusText("正在更新项目名称...");
    try {
      const updatedProject = await onRenameProject(project.id, nextName);
      updateProjectInList(updatedProject);
      setEditingProjectId(null);
      setStatusText("");
    } catch (error) {
      setStatusText(error.message || "更新项目名称失败。");
    }
  }

  async function handleImportClick() {
    setIsImporting(true);
    setStatusText("正在导入...");
    try {
      const result = await onImportProject();
      if (result?.canceled) {
        setStatusText("");
        return;
      }
      await refreshProjects({ silent: true });
      setStatusText(`导入成功：${result?.project?.name || "项目已导入"}`);
    } catch (error) {
      setStatusText(error.message || "导入失败：导入项目失败。");
    } finally {
      setIsImporting(false);
    }
  }

  async function handleExportClick(project) {
    setExportingProjectId(project.id);
    setStatusText("正在导出...");
    try {
      const result = await onExportProject(project.id);
      if (result?.canceled) {
        setStatusText("");
        return;
      }
      const warningText = Array.isArray(result?.warnings) && result.warnings.length > 0
        ? `\n${result.warnings.join("\n")}`
        : "";
      setStatusText(`项目已导出：${result?.filePath || ""}${warningText}`);
    } catch (error) {
      setStatusText(error.message || "导出失败：导出项目失败。");
    } finally {
      setExportingProjectId("");
    }
  }

  async function handleDeleteClick(project) {
    const projectId = String(project?.id || "").trim();
    if (!projectId) {
      setStatusText("删除失败：项目ID无效");
      return;
    }

    if (currentProjectId === projectId) {
      setStatusText("请先退出项目后再删除");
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
    setStatusText("正在删除项目...");

    try {
      await onDeleteProject(projectId);
      setProjects((prev) => prev.filter((project) => project.id !== projectId));
      if (editingProjectId === projectId) {
        setEditingProjectId(null);
        setEditingName("");
      }
      setStatusText("项目已删除");
    } catch (error) {
      const message = String(error?.message || "删除项目失败。");
      setStatusText(message.startsWith("删除失败：") ? message : `删除失败：${message}`);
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
      setStatusText("设置项目缩略图失败：项目ID无效");
      return;
    }

    setBackgroundUpdatingProjectId(projectId);
    closeProjectContextMenu();
    setStatusText("正在设置项目缩略图...");

    try {
      const result = await onSelectProjectBackgroundImage(projectId);
      if (result?.canceled) {
        setStatusText("");
        return;
      }
      updateProjectInList(result?.project);
      setStatusText("项目缩略图已更新");
    } catch (error) {
      setStatusText(error.message || "设置项目缩略图失败。");
    } finally {
      setBackgroundUpdatingProjectId("");
    }
  }

  async function handleRemoveProjectBackgroundImage(project) {
    const projectId = String(project?.id || "").trim();
    if (!projectId) {
      setStatusText("移除项目缩略图失败：项目ID无效");
      return;
    }

    setBackgroundUpdatingProjectId(projectId);
    closeProjectContextMenu();
    setStatusText("正在移除项目缩略图...");

    try {
      const updatedProject = await onRemoveProjectBackgroundImage(projectId);
      updateProjectInList(updatedProject);
      setStatusText("项目缩略图已移除");
    } catch (error) {
      setStatusText(error.message || "移除项目缩略图失败。");
    } finally {
      setBackgroundUpdatingProjectId("");
    }
  }

  return (
    <div className="app project-home-page project-home-screen">
      <main className="project-home-shell project-home-content">
        <section className="project-home-header">
          <div className="project-home-heading">
            <h1 className="project-home-title">歌词投影控制台</h1>
            <p className="project-home-subtitle">请选择一个项目，或新建项目</p>
          </div>
          <form className="project-create-form" onSubmit={handleCreateProject}>
            <input
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="项目名称"
              aria-label="项目名称"
            />
            <div className="project-home-actions">
              <button className="success" type="submit" disabled={isCreating}>
                {isCreating ? "创建中..." : "新建项目"}
              </button>
              <button
                className="secondary"
                type="button"
                disabled={isImporting}
                onClick={handleImportClick}
              >
                {isImporting ? "导入中..." : "导入项目"}
              </button>
            </div>
          </form>
        </section>

        {statusText && <p className="project-status-note">{statusText}</p>}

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
    </div>
  );
}

const emptyBackground = { type: "none", url: "", name: "", filePath: "" };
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
    fontSize: 64,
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
  fileName: "",
  fileUrl: "",
  filePath: "",
  isPlaying: false,
  playMode: "stop",
  volume: 0.8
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
    fontSize: 64,
    color: "#fef3c7",
    fontFamily: "Microsoft YaHei",
    verticalPosition: 40,
    textAlign: "center"
  },
  slideContent: {
    fontSize: 34,
    color: "#e5e7eb",
    fontFamily: "Microsoft YaHei",
    verticalPosition: 58,
    textAlign: "center"
  }
};

const defaultSlideGroupTitleStyle = {
  fontSize: 64,
  color: "#ffffff",
  fontFamily: "Microsoft YaHei",
  x: 50,
  y: 50,
  align: "center",
  fontWeight: 800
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

function buildDefaultLyricPages(lyrics, linesPerScreen = 1) {
  const normalizedLyrics = Array.isArray(lyrics) ? lyrics : [];
  const safeLinesPerScreen = Math.min(Math.max(Number(linesPerScreen) || 1, 1), 4);
  if (normalizedLyrics.length === 0) return [];

  const pages = [];
  for (let index = 0; index < normalizedLyrics.length; index += safeLinesPerScreen) {
    const lineIndexes = normalizedLyrics
      .slice(index, index + safeLinesPerScreen)
      .map((_, offset) => index + offset);
    pages.push({
      id: createLyricPageId("page"),
      startIndex: lineIndexes[0] ?? 0,
      lineIndexes,
      sideImage: normalizeLyricSideImage()
    });
  }

  return pages;
}

function normalizeLyricPages(lyrics, lyricPages, linesPerScreen = 1) {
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

          if (lineIndexes.length === 0) return null;

          return {
            id: page?.id || createLyricPageId(`page-${index + 1}`),
            startIndex: lineIndexes[0],
            lineIndexes,
            sideImage: normalizeLyricSideImage(page?.sideImage),
            lyricStyle: page?.lyricStyle ? cloneLyricStyle(normalizeLyricStyle(page.lyricStyle)) : undefined
          };
        })
        .filter(Boolean)
    : [];

  if (normalizedLyrics.length > 0 && normalizedPages.length === 0) {
    return buildDefaultLyricPages(normalizedLyrics, linesPerScreen);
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
    filePath: background.filePath || ""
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
      xPercent: clampNumber(
        lyricStyle?.lyricMain?.xPercent ?? fallbackStyle?.lyricMain?.xPercent,
        0,
        100,
        fallbackMainXPercent
      ),
      yPercent: clampNumber(
        lyricStyle?.lyricMain?.yPercent ??
          lyricStyle?.lyricMain?.verticalPosition ??
          fallbackStyle?.lyricMain?.yPercent ??
          fallbackStyle?.lyricMain?.verticalPosition,
        0,
        100,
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

function extractLyricStyleFromPage(page, fallbackStyle = defaultLyricStyle) {
  return cloneLyricStyle(normalizeLyricStyle(page?.lyricStyle, fallbackStyle));
}

function extractLyricPageSyncStyle(page, fallbackStyle = defaultLyricStyle) {
  const resolvedStyle = extractLyricStyleFromPage(page, fallbackStyle);
  const lyricMainSyncStyle = pickLyricStyleSyncFields(resolvedStyle?.lyricMain || {});
  const lyricNextSyncStyle = pickLyricStyleSyncFields(resolvedStyle?.lyricNext || {});
  const lyricStyleSync = {};

  if (Object.keys(lyricMainSyncStyle).length > 0) {
    lyricStyleSync.lyricMain = lyricMainSyncStyle;
  }

  if (Object.keys(lyricNextSyncStyle).length > 0) {
    lyricStyleSync.lyricNext = lyricNextSyncStyle;
  }

  return {
    lyricStyle: Object.keys(lyricStyleSync).length > 0
      ? lyricStyleSync
      : undefined
  };
}

function withNormalizedSong(song, linesPerScreen = 1, fallbackLyricStyle = defaultLyricStyle) {
  const lyrics = Array.isArray(song?.lyrics) ? song.lyrics : [];
  const defaultLinesPerPage = normalizeLyricsLinesPerScreen(
    song?.defaultLinesPerPage ?? linesPerScreen
  );
  return {
    ...song,
    templateType: normalizeSongTemplateType(song?.templateType),
    defaultLinesPerPage,
    lyrics,
    background: normalizeBackground(song.background),
    lyricSideImage: getSongLevelLyricSideImage(song),
    lyricPages: normalizeLyricPages(lyrics, song?.lyricPages, defaultLinesPerPage),
    lyricStyle: normalizeLyricStyle(song?.lyricStyle, fallbackLyricStyle),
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
  return {
    ...slide,
    id: slide.id || createSlideId(),
    background: normalizeBackground(slide.background),
    style: normalizeSlideTextStyle(slide.style, normalizeDisplayStyle(fallbackDisplayStyle)),
    image: normalizeSlideImage(slide.image)
  };
}

function normalizeDisplayStyle(displayStyle) {
  const normalizedLyricMain = {
    ...defaultDisplayStyle.lyricMain,
    ...(displayStyle?.lyricMain || {})
  };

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
    slideTitle: {
      ...defaultDisplayStyle.slideTitle,
      ...(displayStyle?.slideTitle || {})
    },
    slideContent: {
      ...defaultDisplayStyle.slideContent,
      ...(displayStyle?.slideContent || {})
    }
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

  return {
    fileName: typeof music?.fileName === "string" ? music.fileName : "",
    fileUrl: typeof music?.fileUrl === "string" ? music.fileUrl : "",
    filePath: typeof music?.filePath === "string" ? music.filePath : "",
    isPlaying: music?.isPlaying === true && typeof music?.fileUrl === "string" && music.fileUrl.length > 0,
    playMode,
    volume: clampNumber(music?.volume, 0, 1, defaultMusicState.volume)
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

function getProjectionStatus(projectionMode) {
  if (projectionMode === "songTitle") return "正在投影歌名页";
  if (projectionMode === "countdown") return "正在投影倒计时";
  if (projectionMode === "slideGroupTitle") return "正在投影标题页";
  if (projectionMode === "slide") return "正在投影幻灯片";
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

function getSavedLyricRhythmSpeed(speed) {
  return ["off", "slow", "medium", "fast"].includes(speed) ? speed : "medium";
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

  return Math.max(
    editSimilarity,
    lcsShortRatio * 0.96,
    lcsLongRatio * 0.86,
    overlapRatio * 0.8,
    bigramRatio * 0.92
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
          <label>横向位置：{settings.xPercent ?? defaultDisplayStyle.lyricMain.xPercent}</label>
          <input
            type="range"
            min="0"
            max="100"
            value={settings.xPercent ?? defaultDisplayStyle.lyricMain.xPercent}
            disabled={disabled}
            onChange={(event) => onChange("xPercent", Number(event.target.value))}
          />

          <label>纵向位置：{settings.yPercent ?? defaultDisplayStyle.lyricMain.yPercent}</label>
          <input
            type="range"
            min="0"
            max="100"
            value={settings.yPercent ?? defaultDisplayStyle.lyricMain.yPercent}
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

export default function App() {
  const isProjectorWindow = window.location.search.includes("screen=projector");
  const isDevEnvironment = import.meta.env.DEV;
  const saved = loadSavedState();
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
  const [projectionMode, setProjectionMode] = useState(saved?.projectionMode || "lyric");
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
  const [lyricRhythmSpeed, setLyricRhythmSpeed] = useState(() =>
    getSavedLyricRhythmSpeed(saved?.lyricRhythmSpeed)
  );
  const [autoFollowEnabled, setAutoFollowEnabled] = useState(saved?.autoFollowEnabled === true);
  const [voiceFollowMode, setVoiceFollowMode] = useState(saved?.voiceFollowMode || "manual");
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
  const [minAutoProjectIntervalMs, setMinAutoProjectIntervalMs] = useState(() =>
    Math.round(clampNumber(saved?.minAutoProjectIntervalMs, 300, 1000, 500))
  );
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
  const [saveStatusText, setSaveStatusText] = useState("已自动保存到本机");
  const [projectViewMode, setProjectViewMode] = useState(isProjectorWindow ? "workspace" : "projectHome");
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [currentProject, setCurrentProject] = useState(null);
  const [hasProjectUndo, setHasProjectUndo] = useState(false);
  const [isUndoingProject, setIsUndoingProject] = useState(false);
  const [projectActionText, setProjectActionText] = useState("");
  const [lyricStyleApplyMessage, setLyricStyleApplyMessage] = useState("");
  const [isLyricStyleEditorOpen, setIsLyricStyleEditorOpen] = useState(false);
  const [isProjectorWindowOpen, setIsProjectorWindowOpen] = useState(isProjectorWindow);
  const [isProjectorWindowPending, setIsProjectorWindowPending] = useState(false);
  const [musicState, setMusicState] = useState(() => normalizeMusicState(saved?.music));
  const [currentSequenceIndex, setCurrentSequenceIndex] = useState(saved?.currentSequenceIndex || 1);
  const [previewState, setPreviewState] = useState(() => {
    if (saved?.previewState) {
      return {
        ...saved.previewState,
        lyricPageIndex: saved.previewState.lyricPageIndex ?? saved?.currentLyricPageIndex ?? 0,
        lyricPageLineIndexes: Array.isArray(saved.previewState.lyricPageLineIndexes)
          ? saved.previewState.lyricPageLineIndexes
          : [],
        lyricLines: Array.isArray(saved.previewState.lyricLines)
          ? saved.previewState.lyricLines
          : []
      };
    }

    return {
      mode: saved?.projectionMode || "lyric",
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
  const [programSnapshot, setProgramSnapshot] = useState(() => hydrateProgramSnapshotFromSavedState(saved));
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
  const [showAddSongMenu, setShowAddSongMenu] = useState(false);
  const [showJiyanPanel, setShowJiyanPanel] = useState(false);
  const [showSongEditModal, setShowSongEditModal] = useState(false);
  const [jiyanStatus, setJiyanStatus] = useState("");
  const [jiyanInspectResult, setJiyanInspectResult] = useState(null);
  const [jiyanKeyword, setJiyanKeyword] = useState("");
  const [jiyanSearchResults, setJiyanSearchResults] = useState([]);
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
  const songFormLyricSideImage = normalizeLyricSideImage(songForm.lyricSideImage);
  const songFormHasLyricSideImage = Boolean(songFormLyricSideImage.url);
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
  const currentSongFormPageLyricStyle = currentSongFormLyricPage
    ? extractLyricStyleFromPage(currentSongFormLyricPage, songFormLyricStyle)
    : songFormLyricStyle;
  const followFollowingLyricPosition = songForm.followFollowingLyricPosition === true;
  const slides = flattenSlideGroups(slideGroups);
  const currentSlideLocation = getGroupPageForFlatSlideIndex(slideGroups, currentSlideIndex);
  const editingSlideLocation = getGroupPageForFlatSlideIndex(slideGroups, editingSlideIndex);
  const selectedSlideGroupIndex = slideGroups.length > 0
    ? getSlideGroupIndexById(slideGroups, selectedSlideGroupId, currentSlideLocation.groupIndex)
    : 0;
  const selectedSlideGroup = slideGroups[selectedSlideGroupIndex] || null;
  const selectedSlidePages = Array.isArray(selectedSlideGroup?.pages) ? selectedSlideGroup.pages : [];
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
          lyricStyle: songFormLyricStyle,
          followFollowingLyricPosition,
          background: normalizeBackground(songForm.background),
          lyricSideImage: songFormLyricSideImage
        }
      : song
  );
  const editSlideIndex = editingSlideIndex;
  const editSlide = slideForm;
  const editingSlideIndexRef = useRef(editingSlideIndex);
  const slideFormRef = useRef(slideForm);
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
  const projectionStatus = getProjectionStatus(projectionMode);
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

    if (autoFollowEnabled) {
      return {
        ...voiceRuntimeStatus,
        className: "standby",
        label: "语音跟随：模拟模式"
      };
    }

    return {
      ...voiceRuntimeStatus,
      className: "off",
      label: "语音跟随已关闭"
    };
  })();
  const voiceStatusText = voiceRuntimeStatus.modelStatus || voiceStatus.reason;
  const isVoiceRhythmActive =
    voiceRuntimeStatus?.running ||
    (
      autoFollowEnabled &&
      (
        voiceRuntimeStatus?.mode === "mock" ||
        voiceStatus?.label?.includes("模拟")
      )
    );
  const getLyricRhythmClassName = (rhythmSpeed = lyricRhythmSpeed) => [
    "lyric-rhythm-bg",
    isVoiceRhythmActive ? "rhythm-active" : "rhythm-idle",
    `rhythm-speed-${getSavedLyricRhythmSpeed(rhythmSpeed)}`
  ].join(" ");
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
  const voiceDebugGrammarSize = activeVoiceRecognitionModel === "sensevoice"
    ? 0
    : (voiceGrammarStatus.grammarSize ?? 0);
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
      : autoFollowEnabled
        ? "模拟模式"
        : "已关闭";
  const voiceInputStatusMessage = isSelectedMixerInputDeviceMissing
    ? "当前调音台输入设备不可用，请重新选择设备"
    : voiceInputNotice.message;
  const programState = {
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
  };
  const blankTimerRef = useRef(null);
  const addSongMenuRef = useRef(null);
  const voiceConfirmRef = useRef({ matchedIndex: -1, count: 0 });
  const partialVoiceConfirmRef = useRef({ matchedIndex: -1, count: 0 });
  const recognitionBufferRef = useRef([]);
  const lastAutoProjectAtRef = useRef(0);
  const nextLineAdvanceTimerRef = useRef(null);
  const persistTimeoutRef = useRef(null);
  const persistIdleRef = useRef(null);
  const persistIntentRef = useRef(null);
  const projectHydrationRef = useRef(false);
  const lyricStyleApplyMessageTimerRef = useRef(null);
  const songContextMenuRef = useRef(null);
  const songClickSuppressedUntilRef = useRef(0);
  const slideContextMenuRef = useRef(null);
  const slideGroupContextMenuRef = useRef(null);
  const slideClickSuppressedUntilRef = useRef(0);
  const projectorAudioRef = useRef(null);
  const projectorAudioSourceRef = useRef("");
  const projectorWindowWasOpenRef = useRef(false);
  const voiceStartRequestIdRef = useRef(0);

  useEffect(() => {
    editingSlideIndexRef.current = editingSlideIndex;
  }, [editingSlideIndex]);

  useEffect(() => {
    slideFormRef.current = slideForm;
  }, [slideForm]);

  const isWorkspaceOpen = isProjectorWindow || projectViewMode === "workspace";
  const getCanvasFontSize = (fontSize) => `${Number(fontSize) || 16}px`;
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
    const lyricMainYPercent = clampNumber(
      lyricStyle.lyricMain.yPercent,
      0,
      100,
      defaultLyricStyle.lyricMain.yPercent
    );
    const lyricSideLayoutOffsetPercent = ((lyricMainXPercent - 50) / 50) * 10;

    return {
      lyricStyle,
      lyricBlockStyle: {
        left: `${lyricMainXPercent}%`,
        top: `${lyricMainYPercent}%`,
        right: "auto",
        bottom: "auto",
        width: "88%",
        maxWidth: "88%",
        transform: "translate(-50%, -50%)",
        textAlign: lyricStyle.lyricMain.textAlign
      },
      lyricSideLayoutBlockStyle: {
        top: `${lyricMainYPercent}%`,
        left: "6%",
        right: "auto",
        width: "58%",
        maxWidth: "62%",
        bottom: "auto",
        transform: "translateY(-50%)",
        textAlign: lyricStyle.lyricMain.textAlign
      },
      lyricSideLayoutInnerStyle: {
        width: "100%",
        maxWidth: "100%",
        transform: `translateX(${lyricSideLayoutOffsetPercent}%)`
      },
      lyricMainStyle: {
        fontSize: getCanvasFontSize(lyricStyle.lyricMain.fontSize),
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
      lyricRhythmSpeed,
      autoFollowEnabled,
      voiceFollowMode,
      matchThreshold,
      reverbToleranceEnabled,
      voiceLanguageMode,
      useSongVoiceGrammar,
      singingToleranceEnabled,
      singingMatchThreshold,
      partialConfirmCount,
      recognitionBufferSeconds,
      minAutoProjectIntervalMs,
      voiceBlockSize,
      voiceRecognitionModel,
      voiceInputMode,
      selectedMixerInputDeviceIndex,
      nextLineAdvanceMs,
      consecutiveConfirmCount,
      previewState,
      programSnapshot,
      currentSequenceIndex,
      music: musicState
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
    const nextProjectionMode = ["songTitle", "lyric", "slide", "slideGroupTitle", "blank", "countdown"].includes(data.projectionMode)
      ? data.projectionMode
      : "blank";
    const nextPreviewState = data.previewState?.mode
      ? {
          ...data.previewState,
          lyricPageIndex: data.previewState.lyricPageIndex ?? data.currentLyricPageIndex ?? 0,
          lyricPageLineIndexes: Array.isArray(data.previewState.lyricPageLineIndexes)
            ? data.previewState.lyricPageLineIndexes
            : [],
          lyricLines: Array.isArray(data.previewState.lyricLines) ? data.previewState.lyricLines : []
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
    setLyricRhythmSpeed(getSavedLyricRhythmSpeed(data.lyricRhythmSpeed));
    setAutoFollowEnabled(data.autoFollowEnabled === true);
    setVoiceFollowMode(data.voiceFollowMode || "manual");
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
    setMinAutoProjectIntervalMs(Math.round(clampNumber(data.minAutoProjectIntervalMs, 300, 1000, 500)));
    setVoiceBlockSize(Math.round(clampNumber(data.voiceBlockSize, 1600, 4000, 2000)));
    setVoiceRecognitionModel(getSavedVoiceRecognitionModel(data.voiceRecognitionModel));
    setVoiceInputMode(loadSavedVoiceInputMode(data));
    setSelectedMixerInputDeviceIndex(loadSavedMixerInputDeviceIndex(data));
    setNextLineAdvanceMs(Number(data.nextLineAdvanceMs) || 300);
    setConsecutiveConfirmCount([1, 2, 3].includes(Number(data.consecutiveConfirmCount)) ? Number(data.consecutiveConfirmCount) : 1);
    setPreviewState(nextPreviewState);
    setProgramSnapshot(hydrateProgramSnapshotFromSavedState(data));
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

  function clearScheduledPersist() {
    if (persistTimeoutRef.current) {
      window.clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
    }

    if (persistIdleRef.current && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(persistIdleRef.current);
      persistIdleRef.current = null;
    }
  }

  function schedulePersist(
    data,
    {
      pendingText = "正在自动保存…",
      completionText = currentProjectId ? "已自动保存到项目" : "已自动保存到本机"
    } = {}
  ) {
    setSaveStatusText(pendingText);
    clearScheduledPersist();

    const writePersistedState = async () => {
      persistTimeoutRef.current = null;
      persistIdleRef.current = null;
      try {
        localStorage.setItem("lyricsProjectionState", JSON.stringify(data));
        if (currentProjectId && window.electronAPI?.saveProject) {
          const result = await window.electronAPI.saveProject({
            projectId: currentProjectId,
            projectData: createProjectDataFromWorkspace(data)
          });
          if (!result?.ok) {
            throw new Error(result?.message || "保存项目失败");
          }
          if (result.project) {
            setCurrentProject(result.project);
          }
          if (typeof result.hasUndo === "boolean") {
            setHasProjectUndo(result.hasUndo);
          }
        }
        setSaveStatusText(completionText);
      } catch (error) {
        console.error("保存状态失败", error);
        setSaveStatusText("保存失败，请重试");
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      persistIdleRef.current = window.requestIdleCallback(writePersistedState, { timeout: 300 });
      return;
    }

    persistTimeoutRef.current = window.setTimeout(writePersistedState, 0);
  }

  function renderSlideProjection(slide, displayMode, textStyles) {
    const title = slide?.title?.trim() || "";
    const content = slide?.content?.trim() || "";
    const image = normalizeSlideImage(slide?.image);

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
          {displayMode !== "contentOnly" && title && (
            <h1 className="projected-slide-title" style={textStyles.title}>{title}</h1>
          )}
          {displayMode !== "titleOnly" && content && (
            <p className="projected-slide-content" style={textStyles.content}>{content}</p>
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

    if (state.mode === "slideGroupTitle") {
      const fallbackGroupIndex = Number.isInteger(state?.snapshot?.groupIndex)
        ? state.snapshot.groupIndex
        : currentSlideLocation.groupIndex;
      const safeGroupIndex = getSlideGroupIndexById(
        slideGroups,
        state?.snapshot?.groupId || state?.slideGroupId,
        fallbackGroupIndex
      );
      const group = slideGroups[safeGroupIndex] || null;
      return normalizeBackground(group?.background || group?.pages?.[0]?.background);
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
    const resolvedSpeed = getSavedLyricRhythmSpeed(snapshotRhythm?.speed || lyricRhythmSpeed);

    if (typeof snapshotRhythm?.enabled === "boolean") {
      return {
        enabled: snapshotRhythm.enabled && resolvedSpeed !== "off",
        speed: resolvedSpeed
      };
    }

    return {
      enabled: ["lyric", "blank"].includes(state?.mode) && resolvedSpeed !== "off",
      speed: resolvedSpeed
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
        enabled: lyricRhythmSpeed !== "off",
        speed: getSavedLyricRhythmSpeed(lyricRhythmSpeed)
      }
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
    const resolvedTitleStyle = {
      top: `${resolvedDisplayStyle.slideTitle.verticalPosition}%`,
      textAlign: resolvedDisplayStyle.slideTitle.textAlign,
      fontSize: getCanvasFontSize(resolvedDisplayStyle.slideTitle.fontSize),
      color: resolvedDisplayStyle.slideTitle.color,
      fontFamily: resolvedDisplayStyle.slideTitle.fontFamily
    };
    const resolvedContentStyle = {
      top: `${resolvedDisplayStyle.slideContent.verticalPosition}%`,
      textAlign: resolvedDisplayStyle.slideContent.textAlign,
      fontSize: getCanvasFontSize(resolvedDisplayStyle.slideContent.fontSize),
      color: resolvedDisplayStyle.slideContent.color,
      fontFamily: resolvedDisplayStyle.slideContent.fontFamily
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
              <div className={linesClassName} style={lyricSideLayoutInnerStyle}>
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
          <div className={linesClassName}>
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
      const slide = snapshotSlide || getPreviewSlideSource({
        slideList: slides,
        previewSlideIndex: state.slideIndex,
        editingSlideIndex,
        slideForm,
        normalizeSlide: withNormalizedSlide
      });
      if (!slide) return null;
      const slideTextStyles = buildSlideTextStyles(
        slide?.style || state.snapshot?.displayStyle || {},
        defaultDisplayStyle,
        getCanvasFontSize
      );

      return renderSlideProjection(
        slide,
        slideDisplayMode,
        slideTextStyles
      );
    }

    if (state.mode === "slideGroupTitle") {
      const titleSnapshot = state.snapshot || {};
      const resolvedTitlePageStyle = {
        ...defaultSlideGroupTitleStyle,
        ...(titleSnapshot.style || {})
      };

      return (
        <div className="projected-slide-group-title">
          <div
            className="slide-group-title-projection"
            style={{
              left: `${resolvedTitlePageStyle.x ?? defaultSlideGroupTitleStyle.x}%`,
              top: `${resolvedTitlePageStyle.y ?? defaultSlideGroupTitleStyle.y}%`,
              transform: "translate(-50%, -50%)",
              fontSize: `${Number(resolvedTitlePageStyle.fontSize) || defaultSlideGroupTitleStyle.fontSize}px`,
              color: resolvedTitlePageStyle.color || defaultSlideGroupTitleStyle.color,
              textAlign: resolvedTitlePageStyle.align || defaultSlideGroupTitleStyle.align,
              fontWeight: resolvedTitlePageStyle.fontWeight || defaultSlideGroupTitleStyle.fontWeight,
              fontFamily: resolvedTitlePageStyle.fontFamily || defaultSlideGroupTitleStyle.fontFamily
            }}
          >
            {titleSnapshot.groupTitle || "未命名标题"}
          </div>
        </div>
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
          <h2 style={resolvedTitleStyle}>{song?.title || ""}</h2>
          {showSongTagOnTitlePage && song?.tag && (
            <p style={resolvedContentStyle}>{song.tag}</p>
          )}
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
    setProjectionMode(nextProgramState.mode || "blank");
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
    setProgramSnapshot(nextProgramState.snapshot || null);
  }

  const sendProgramToProjectorNow = useEffectEvent((nextProgramState, payloadOverrides = {}) => {
    if (isProjectorWindow || !window.electronAPI?.sendProjectorState) {
      return;
    }

    const payload = createProjectorPayload(nextProgramState, {
      showCountdownOverlay,
      music: normalizeMusicState(musicState),
      ...payloadOverrides
    });

    console.log("[projector latency send ipc]", {
      sentAt: performance.now(),
      mode: payload?.mode
    });
    window.electronAPI.sendProjectorState(payload);
  });

  function commitProgramState(nextProgramState, payloadOverrides = {}) {
    return (
    commitProjectorProgramState(nextProgramState, {
      applyProgramState: applyProgramProjectionState,
      sendProjectorState: window.electronAPI?.sendProjectorState
        ? (payload) => window.electronAPI.sendProjectorState(payload)
        : null,
      extras: {
        showCountdownOverlay,
        music: normalizeMusicState(musicState),
        ...payloadOverrides
      },
      performanceNow: () => performance.now(),
      dateNow: () => Date.now(),
      logger: console
    })
    );
  }

  function renderProjectionCanvas(state, variant = "preview", className = "", showCountdownBadge = false) {
    const isProjector = variant === "projector";
    const projectionRhythm = getProjectionStateRhythm(state);
    const showLyricRhythmBackground = projectionRhythm.enabled;
    const stageScaleMode = isProjector ? "contain" : "cover";
    const canvasClassName = [
      "projection-viewport",
      isProjector ? "projector-only-screen" : "preview-projector",
      `projection-scale-${stageScaleMode}`,
      state.mode === "blank" ? "is-blank" : "",
      className
    ].filter(Boolean).join(" ");

    return (
      <ProjectionCanvas
        className={canvasClassName}
        isBlank={state.mode === "blank"}
        background={renderProjectionBackground(getProjectionStateBackground(state))}
        showLyricRhythmBackground={showLyricRhythmBackground}
        lyricRhythmClassName={getLyricRhythmClassName(projectionRhythm.speed)}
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

  function buildSlidePreviewState(index) {
    return {
      mode: "slide",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: index
    };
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

  function selectSlideForEditing(index, nextMode = "selected") {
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
    setKeyboardControlMode("slides");
    setCurrentSlideIndex(safeIndex);
    setEditingSlideIndex(safeIndex);
    setSlideEditMode(nextMode);
    setSlideForm(nextSlideForm);
    setSelectedSlideGroupId(
      nextSlideGroups[getGroupPageForFlatSlideIndex(nextSlideGroups, safeIndex).groupIndex]?.id || null
    );
    setPreviewState(buildSlidePreviewState(safeIndex));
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

  function buildSongTitlePreviewState(songId) {
    return {
      mode: "songTitle",
      songId,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    };
  }

  function buildSongLyricPreviewState(song, pageIndex = 0, fallbackLineIndexes = [], explicitLyricLines = []) {
    const pagePayload = getLyricPagePayload(song, pageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: Array.isArray(fallbackLineIndexes) && fallbackLineIndexes.length > 0,
      allowUnmatchedPageIndex: Number(pageIndex) < 0
    });
    const lyricLines = Array.isArray(explicitLyricLines) && explicitLyricLines.length > 0
      ? explicitLyricLines.filter(Boolean)
      : pagePayload.lyricLines;

    return {
      mode: "lyric",
      songId: song.id,
      lyricIndex: pagePayload.primaryLineIndex,
      lineIndexes: pagePayload.pageLineIndexes,
      lyricPageIndex: pagePayload.pageIndex,
      lyricPageLineIndexes: pagePayload.pageLineIndexes,
      lyricLines,
      lyricText: lyricLines[0] || pagePayload.lyricText,
      nextLyricText: pagePayload.nextLyricText,
      slideIndex: null
    };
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

  function updateSlideTextStyle(section, field, value) {
    setSlideForm((oldForm) => {
      const resolvedStyle = normalizeSlideTextStyle(oldForm.style, defaultDisplayStyle);
      return {
        ...oldForm,
        style: {
          ...resolvedStyle,
          [section]: {
            ...resolvedStyle[section],
            [field]: value
          }
        }
      };
    });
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

  function projectSongTitle(song = selectedSong) {
    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    const nextForm = createSongForm(song, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    commitProgramState(buildSongTitleProgramState({
      song,
      displayStyle
    }));
    setLastProjectedBackground(normalizeBackground(song.background));
    setCurrentSequenceIndex(getSongTitleSequenceIndex(song));
    setPreviewState({
      mode: "songTitle",
      songId: song.id,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    });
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

  function getSlideGroupTitleProjectionData(groupIndex, groupList = slideGroups) {
    if (!Array.isArray(groupList) || groupList.length === 0) {
      return null;
    }

    const safeGroupIndex = getSafeSlideGroupIndex(groupList, groupIndex);
    const group = groupList[safeGroupIndex] || null;
    if (!group) return null;

    return {
      group,
      groupIndex: safeGroupIndex,
      firstPage: group.pages?.[0] || null,
      firstFlatIndex: getFlatSlideIndexFromGroupPage(groupList, safeGroupIndex, 0)
    };
  }

  function projectAdjacentSlide(direction) {
    if (projectionMode === "slideGroupTitle") {
      const titleProjection = getSlideGroupTitleProjectionData(
        programSnapshot?.groupIndex,
        slideGroups
      );

      if (!titleProjection) {
        return;
      }

      if (direction < 0) {
        return;
      }

      projectSlide(titleProjection.firstFlatIndex);
      return;
    }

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

  function movePreviewAdjacent(direction) {
    if (keyboardControlMode === "slides") {
      const baseIndex = previewState.mode === "slide" ? previewState.slideIndex : currentSlideIndex;
      selectSlideForPreview(getAdjacentSlideIndexWithinGroup(baseIndex, direction));
      return;
    }

    if (songProjectionSequence.length === 0) return;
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

  function movePreviewNext() {
    movePreviewAdjacent(1);
  }

  function movePreviewPrevious() {
    movePreviewAdjacent(-1);
  }

  function projectNextProgram(navigationMode = keyboardControlMode) {
    if (navigationMode === "slides") {
      if (projectionMode === "slideGroupTitle") {
        projectNextSlideItem();
        return;
      }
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
      if (projectionMode === "slideGroupTitle") {
        projectPreviousSlideItem();
        return;
      }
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
    if (!window.electronAPI?.importMusicFile) {
      throw new Error("当前环境未提供音乐导入接口");
    }

    const sourcePath = typeof file.path === "string" ? file.path : "";
    const payload = sourcePath
      ? {
          sourcePath,
          fileName: file.name
        }
      : {
          dataUrl: await readFileAsDataUrl(file),
          fileName: file.name
        };

    const result = await window.electronAPI.importMusicFile(payload);
    if (!result?.ok || !result.fileUrl) {
      throw new Error(result?.message || "音乐导入失败");
    }

    return {
      fileName: result.fileName || file.name,
      filePath: result.filePath || "",
      fileUrl: result.fileUrl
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

  async function handleSelectMusic(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const importedMusic = await importMusicFileToLocalLibrary(file);
      setMusicState((oldMusicState) => normalizeMusicState({
        ...oldMusicState,
        ...importedMusic,
        isPlaying: false
      }));
    } catch (error) {
      alert(error.message || "音乐导入失败，请重新选择。");
    }
  }

  function updateMusicState(patch) {
    setMusicState((oldMusicState) => normalizeMusicState({
      ...oldMusicState,
      ...(typeof patch === "function" ? patch(oldMusicState) : patch)
    }));
  }

  function handlePlayMusic() {
    if (!musicState.fileUrl || !isProjectorWindowOpen) {
      return;
    }

    updateMusicState({ isPlaying: true });
  }

  function handlePauseMusic() {
    if (!musicState.fileUrl) {
      return;
    }

    updateMusicState({ isPlaying: false });
  }

  function handleMusicPlayModeChange(playMode) {
    updateMusicState({ playMode });
  }

  function handleMusicVolumeChange(event) {
    const nextVolume = clampNumber(Number(event.target.value) / 100, 0, 1, defaultMusicState.volume);
    updateMusicState({ volume: nextVolume });
  }

  function handleProjectorAudioEnded() {
    const nextMusicState = normalizeMusicState(musicState);
    if (nextMusicState.playMode === "loop") {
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

  function updateSongLyricSideImage(patch) {
    setSongForm((oldForm) => ({
      ...oldForm,
      lyricSideImage: normalizeLyricSideImage({
        ...oldForm.lyricSideImage,
        ...patch
      })
    }));
  }

  async function handleSongLyricSideImageFile(file) {
    if (!file) return;

    try {
      const imageAsset = await saveImageFileToLocalBackgrounds(
        file,
        isOfferingTemplateSong ? "offering-template" : "song-lyric-side"
      );
      updateSongLyricSideImage({
        enabled: true,
        ...imageAsset
      });
    } catch (error) {
      alert(error.message || "歌词侧边图片读取失败，请重新选择。");
    }
  }

  function updateLyricPageDraftSideImage(patch) {
    setLyricPageDraftSideImage((oldSideImage) => normalizeLyricSideImage({
      ...oldSideImage,
      ...patch
    }));
  }

  async function handleLyricPageSideImageFile(file) {
    if (!file) return;

    try {
      const imageAsset = await saveImageFileToLocalBackgrounds(file, "lyric-page-side");
      updateLyricPageDraftSideImage({
        enabled: true,
        ...imageAsset
      });
    } catch (error) {
      alert(error.message || "本页图片读取失败，请重新选择。");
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

  function prepareCountdownProjection() {
    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("disabled");
    setPreviewState({
      mode: "countdown",
      songId: null,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    });
    commitProgramState(buildCountdownProgramState({ countdownSettings }));
    setLastProjectedBackground(normalizeBackground(countdownSettings.background));
  }

  function projectCountdown() {
    const remainingSeconds = getConfiguredCountdownSeconds(countdownSettings);

    if (countdownSettings.mode === "target" && remainingSeconds <= 0) {
      alert("目标时间已过，不能开始倒计时。");
      return;
    }

    prepareCountdownProjection();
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

    prepareCountdownProjection();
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

    function syncFromMainWindow() {
      try {
        const saved = localStorage.getItem("lyricsProjectionState");
        if (!saved) return;

        const data = JSON.parse(saved);

        if (typeof data.currentLyric === "string") {
          setCurrentLyric(data.currentLyric);
        }

        if (Array.isArray(data.currentLyricLines)) {
          setCurrentLyricLines(data.currentLyricLines);
        }

        if (typeof data.nextLyric === "string") {
          setNextLyric(data.nextLyric);
        }

        if (Array.isArray(data.songs)) {
          const normalizedLinesPerScreen = normalizeLyricsLinesPerScreen(data.lyricsLinesPerScreen);
          setSongs(normalizeSongList(data.songs, normalizedLinesPerScreen, data.displayStyle));
        }

        if (data.selectedSongId !== undefined) {
          setSelectedSongId(data.selectedSongId);
        }

        if (data.projectedSongId !== undefined) {
          setProjectedSongId(data.projectedSongId);
        }

        if (Number.isInteger(data.currentLyricIndex)) {
          setCurrentLyricIndex(data.currentLyricIndex);
        }

        if (Number.isInteger(data.currentLyricPageIndex)) {
          setCurrentLyricPageIndex(data.currentLyricPageIndex);
        }

        if (Array.isArray(data.currentLyricPageLineIndexes)) {
          setCurrentLyricPageLineIndexes(data.currentLyricPageLineIndexes);
        }

        if (["songTitle", "lyric", "slide", "slideGroupTitle", "blank", "countdown"].includes(data.projectionMode)) {
          setProjectionMode(data.projectionMode);
        }
        setProgramSnapshot(hydrateProgramSnapshotFromSavedState(data));

        if (Array.isArray(data.slideGroups) || Array.isArray(data.slides)) {
          const nextSlideGroups = normalizeSlideGroupsData(data, (slide) => withNormalizedSlide(
            slide,
            normalizeDisplayStyle(data.displayStyle)
          ));
          const nextSlides = flattenSlideGroups(nextSlideGroups);
          const nextCurrentSlideIndex = getSafeSlideIndexFromList(
            nextSlides,
            Number.isInteger(data.currentSlideIndex) ? data.currentSlideIndex : currentSlideIndex
          );
          setSlideGroups(nextSlideGroups);
          setSelectedSlideGroupId(
            data.selectedSlideGroupId
              || nextSlideGroups[getGroupPageForFlatSlideIndex(nextSlideGroups, nextCurrentSlideIndex).groupIndex]?.id
              || nextSlideGroups[0]?.id
              || null
          );
          setCurrentSlideIndex(nextCurrentSlideIndex);
          setEditingSlideIndex(nextCurrentSlideIndex);
          setSlideForm(createSlideDraft(nextSlides[nextCurrentSlideIndex] || createDefaultSlide()));
          setSlideEditMode("selected");
        }

        if (Number.isInteger(data.liveSlideIndex)) {
          setLiveSlideIndex(data.liveSlideIndex);
        }

        setShowCountdownOverlay(Boolean(data.showCountdownOverlay));
        setCountdownSettings(normalizeCountdownSettings(data.countdownSettings));
        setBlankBackgroundMode(data.blankBackgroundMode === "last" ? "last" : "default");
        setLastProjectedBackground(normalizeBackground(data.lastProjectedBackground));
        setDisplayStyle(normalizeDisplayStyle(data.displayStyle));
        setShowSongTitlePage(data.showSongTitlePage ?? data.showSongTitleOnSelect ?? true);
        setShowSongTagOnTitlePage(data.showSongTagOnTitlePage === true);
        setShowNextLyric(data.showNextLyric === true);
        setLyricsLinesPerScreen(normalizeLyricsLinesPerScreen(data.lyricsLinesPerScreen));
        setSlideDisplayMode(getSavedSlideDisplayMode(data.slideDisplayMode));
        setKeyboardControlMode(getSavedKeyboardControlMode(data.keyboardControlMode));
        setLyricRhythmSpeed(getSavedLyricRhythmSpeed(data.lyricRhythmSpeed));
        setProjectionPausedByBlank(data.projectionPausedByBlank === true && data.projectionMode === "blank");
        if (data.previewState?.mode) {
          setPreviewState({
            ...data.previewState,
            lyricPageIndex: data.previewState.lyricPageIndex ?? data.currentLyricPageIndex ?? 0,
            lyricPageLineIndexes: Array.isArray(data.previewState.lyricPageLineIndexes)
              ? data.previewState.lyricPageLineIndexes
              : [],
            lyricLines: Array.isArray(data.previewState.lyricLines)
              ? data.previewState.lyricLines
              : []
          });
        }
        if (Number.isInteger(data.currentSequenceIndex)) {
          setCurrentSequenceIndex(data.currentSequenceIndex);
        }
        if (data.music) {
          setMusicState(normalizeMusicState(data.music));
        }
      } catch {
        // Ignore broken saved state
      }
    }

    syncFromMainWindow();
    const unsubscribeProjectorState = window.electronAPI?.onProjectorState?.((payload) => {
      console.log("[projector latency received]", {
        receivedAt: performance.now(),
        mode: payload?.mode
      });
      applyProgramProjectionState(payload || {
        ...createBlankProgramState(getCurrentProgramProjectionState())
      });
    });
    const timer = unsubscribeProjectorState
      ? null
      : window.setInterval(syncFromMainWindow, 300);

    window.addEventListener("storage", syncFromMainWindow);

    return () => {
      if (timer) {
        window.clearInterval(timer);
      }
      unsubscribeProjectorState?.();
      window.removeEventListener("storage", syncFromMainWindow);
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
          setProjectionPausedByBlank(true);
          commitProgramState(createBlankProgramState());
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
    previewState,
    autoFollowEnabled,
    voiceFollowMode,
    matchThreshold,
    singingToleranceEnabled,
    singingMatchThreshold,
    partialConfirmCount,
    recognitionBufferSeconds,
    minAutoProjectIntervalMs,
    voiceBlockSize,
    consecutiveConfirmCount,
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

    window.electronAPI.getProjectorWindowState()
      .then((state) => {
        if (mounted) {
          setIsProjectorWindowOpen(state?.isOpen === true);
        }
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
      if (mounted) {
        setIsProjectorWindowOpen(state?.isOpen === true);
      }
    });

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [isProjectorWindow]);

  useEffect(() => {
    if (isProjectorWindow) {
      return;
    }

    const wasOpen = projectorWindowWasOpenRef.current;
    projectorWindowWasOpenRef.current = isProjectorWindowOpen;

    if (!wasOpen && isProjectorWindowOpen) {
      sendProgramToProjectorNow(programState);
    }
  }, [isProjectorWindow, isProjectorWindowOpen, programState]);

  useEffect(() => {
    if (isProjectorWindow || isProjectorWindowOpen) {
      return;
    }

    setMusicState((oldMusicState) => (
      oldMusicState.isPlaying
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
        if (!oldMusicState.fileUrl) {
          return oldMusicState;
        }

        if (payload?.fileUrl && payload.fileUrl !== oldMusicState.fileUrl) {
          return oldMusicState;
        }

        return normalizeMusicState({
          ...oldMusicState,
          isPlaying: false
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

    if (event.code === "Space" && !isTypingTarget(event.target)) {
      event.preventDefault();
      showBlankProjection();
      return;
    }

    if (isTypingTarget(event.target)) {
      return;
    }

    const keyboardAction = getKeyboardNavigationAction({
      key: event.key,
      projectViewMode,
      keyboardControlMode,
      activeResource,
      projectionMode,
      projectionPausedByBlank,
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

    if (!keyboardAction.preventDefault) {
      return;
    }

    event.preventDefault();

    if (keyboardAction.type === "preventOnly") {
      return;
    }

    if (keyboardAction.type === "movePreviewNext") {
      movePreviewNext();
      return;
    }

    if (keyboardAction.type === "movePreviewPrevious") {
      movePreviewPrevious();
      return;
    }

    if (keyboardAction.type === "projectNext") {
      projectNextProgram(keyboardAction.navigationMode || keyboardControlMode);
      return;
    }

    if (keyboardAction.type === "projectPrevious") {
      projectPreviousProgram(keyboardAction.navigationMode || keyboardControlMode);
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", handleGlobalHotkeys);
    return () => window.removeEventListener("keydown", handleGlobalHotkeys);
  }, []);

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
    if (isProjectorWindow || !isWorkspaceOpen || projectHydrationRef.current) return undefined;

    const persistIntent = persistIntentRef.current || {
      pendingText: "正在自动保存…",
      completionText: currentProjectId ? "已自动保存到项目" : "已自动保存到本机"
    };
    persistIntentRef.current = null;
    schedulePersist(buildPersistedState(), persistIntent);
  }, [
    songs,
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
    slideGroups,
    selectedSlideGroupId,
    currentSlideIndex,
    liveSlideIndex,
    backgroundType,
    showCountdownOverlay,
    countdownSettings,
    blankBackgroundMode,
    lastProjectedBackground,
    displayStyle,
    showSongTitlePage,
    showSongTagOnTitlePage,
    showNextLyric,
    lyricsLinesPerScreen,
    slideDisplayMode,
    keyboardControlMode,
    projectionPausedByBlank,
    lyricRhythmSpeed,
    autoFollowEnabled,
    voiceFollowMode,
    matchThreshold,
    reverbToleranceEnabled,
    voiceLanguageMode,
    useSongVoiceGrammar,
    singingToleranceEnabled,
    singingMatchThreshold,
    partialConfirmCount,
    recognitionBufferSeconds,
    minAutoProjectIntervalMs,
    voiceBlockSize,
    voiceRecognitionModel,
    voiceInputMode,
    selectedMixerInputDeviceIndex,
    nextLineAdvanceMs,
    consecutiveConfirmCount,
    previewState,
    programSnapshot,
    currentSequenceIndex,
    musicState,
    isProjectorWindow,
    isWorkspaceOpen,
    currentProjectId
  ]);

  useEffect(() => {
    if (!isProjectorWindow) {
      return undefined;
    }

    const audio = projectorAudioRef.current;
    if (!audio) {
      return undefined;
    }

    const nextMusicState = normalizeMusicState(musicState);
    const sourceChanged = projectorAudioSourceRef.current !== nextMusicState.fileUrl;

    if (sourceChanged) {
      projectorAudioSourceRef.current = nextMusicState.fileUrl;
      if (!nextMusicState.fileUrl) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        return undefined;
      }
      audio.load();
    }

    audio.loop = nextMusicState.playMode === "loop";
    audio.volume = nextMusicState.volume ?? defaultMusicState.volume;

    if (!nextMusicState.fileUrl) {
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
      });
      return undefined;
    }

    audio.pause();
    return undefined;
  }, [isProjectorWindow, musicState]);

  useEffect(() => () => {
    clearScheduledPersist();
    if (lyricStyleApplyMessageTimerRef.current) {
      window.clearTimeout(lyricStyleApplyMessageTimerRef.current);
      lyricStyleApplyMessageTimerRef.current = null;
    }
  }, []);

  function projectLyricPage(song, pageIndex, fallbackLineIndexes = [], explicitLyricLines = []) {
    console.log("[projectLyricPage input]", JSON.stringify({
      pageIndex,
      fallbackLineIndexes,
      fallbackLineCount: Array.isArray(fallbackLineIndexes) ? fallbackLineIndexes.length : null,
      explicitLyricLines,
      explicitLyricLinesCount: Array.isArray(explicitLyricLines) ? explicitLyricLines.length : null
    }));
    resetVoiceConfirmation();
    clearBlankTimer();
    const editableSong = getEditableSong(song);
    const shouldPreferFallback =
      Array.isArray(fallbackLineIndexes) && fallbackLineIndexes.length > 0;
    const pagePayload = getLyricPagePayload(editableSong, pageIndex, fallbackLineIndexes, {
      preferFallbackLineIndexes: shouldPreferFallback,
      allowUnmatchedPageIndex: Number(pageIndex) < 0
    });
    const pageLines = Array.isArray(explicitLyricLines) && explicitLyricLines.length > 0
      ? explicitLyricLines.filter(Boolean)
      : pagePayload.lyricLines;
    setProjectionPausedByBlank(false);
    setKeyboardControlMode("songs");
    setSelectedSongId(editableSong.id);
    if (songForm.id !== editableSong.id) {
      const nextForm = createSongForm(editableSong, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    const nextProgramState = buildLyricProgramState({
      song: editableSong,
      pagePayload,
      lyricLines: pageLines,
      displayStyle
    });
    if (isDevEnvironment) {
      console.log("[title style snapshot]", {
        titleStyle: nextProgramState?.snapshot?.displayStyle?.slideTitle,
        fontSize: nextProgramState?.snapshot?.displayStyle?.slideTitle?.fontSize
      });
    }
    commitProgramState(nextProgramState);
    setLastProjectedBackground(normalizeBackground(editableSong.background));
    setCurrentSequenceIndex(getLyricSequenceIndex(editableSong, pagePayload.pageIndex));
    setPreviewState({
      mode: "lyric",
      songId: editableSong.id,
      lyricIndex: pagePayload.primaryLineIndex,
      lyricPageIndex: pagePayload.pageIndex,
      lineIndexes: pagePayload.pageLineIndexes,
      lyricPageLineIndexes: pagePayload.pageLineIndexes,
      lyricLines: pageLines,
      lyricText: pageLines[0] || pagePayload.lyricText,
      nextLyricText: pagePayload.nextLyricText,
      slideIndex: null
    });
  }

  function projectMatchedLyricLine(songId, matchedLineIndex, options = {}) {
    const { skipIfSamePage = true } = options;
    const song = getLiveSongForVoiceProjection(songId);
    if (!song) return { projected: false, keptCurrentPage: false, pagePayload: null };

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
        projected: false,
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
      projectLyricPage(song, pageIndex, page.lineIndexes, pageLines);
      return {
        projected: true,
        keptCurrentPage: false,
        pagePayload: getLyricPagePayload(song, pageIndex, page.lineIndexes)
      };
    }

    projectLyricPage(song, -1, pagePayload?.pageLineIndexes || [matchedLineIndex]);
    return {
      projected: true,
      keptCurrentPage: false,
      pagePayload
    };
  }

  function projectSongLyric(song, index) {
    return projectMatchedLyricLine(song?.id, index);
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

  function resetVoiceConfirmation() {
    voiceConfirmRef.current = { matchedIndex: -1, count: 0 };
    partialVoiceConfirmRef.current = { matchedIndex: -1, count: 0 };
  }

  function processRecognizedVoiceText(rawText, source = "mock", options = {}) {
    const text = String(rawText || "").trim();
    const isFinal = options.isFinal !== false;
    const isPartial = !isFinal;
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
        reason: "当前歌曲没有可匹配歌词",
        autoProjected: false,
        autoJumped: false
      });
      resetVoiceConfirmation();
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
    const isValidMatch = match.matchedIndex >= 0;
    const passedThreshold = isValidMatch && match.score >= effectiveThreshold;
    const matchedPagePayload = passedThreshold
      ? previewMatchedLyricLine(song.id, match.matchedIndex)
      : null;
    const shouldAutoFollow = autoFollowEnabled && voiceFollowMode === "auto";
    let confirmationCount = 0;
    let partialConfirmationCount = 0;
    let canAutoProject = shouldAutoFollow && passedThreshold && (!isPartial || singingToleranceEnabled);
    let reason = passedThreshold ? match.reason : "低置信度，不跳转";

    if (canAutoProject) {
      if (isPartial) {
        const previousPartialConfirmation = partialVoiceConfirmRef.current;
        partialConfirmationCount =
          previousPartialConfirmation.matchedIndex === match.matchedIndex
            ? previousPartialConfirmation.count + 1
            : 1;
        partialVoiceConfirmRef.current = {
          matchedIndex: match.matchedIndex,
          count: partialConfirmationCount
        };

        if (partialConfirmationCount < partialConfirmCount) {
          canAutoProject = false;
          reason = `partial 连续确认 ${partialConfirmationCount}/${partialConfirmCount}，等待再次确认`;
        } else {
          reason = "partial 连续确认";
        }
      } else {
        const previousConfirmation = voiceConfirmRef.current;
        confirmationCount =
          previousConfirmation.matchedIndex === match.matchedIndex
            ? previousConfirmation.count + 1
            : 1;
        voiceConfirmRef.current = { matchedIndex: match.matchedIndex, count: confirmationCount };

        if (confirmationCount < consecutiveConfirmCount) {
          canAutoProject = false;
          reason = `等待连续确认 ${confirmationCount}/${consecutiveConfirmCount}`;
        }
      }
    } else {
      resetVoiceConfirmation();
    }

    const isAlreadyProjectingMatchedPage =
      canAutoProject &&
      matchedPagePayload &&
      projectionMode === "lyric" &&
      projectedSongId === song.id &&
      (
        matchedPagePayload.pageIndex >= 0
          ? currentLyricPageIndex === matchedPagePayload.pageIndex
          : currentLyricPageIndex === -1 && currentLyricIndex === matchedPagePayload.primaryLineIndex
      );

    if (isAlreadyProjectingMatchedPage) {
      canAutoProject = false;
      reason = "已在当前歌词页，保持不变";
    }

    if (canAutoProject) {
      const now = Date.now();
      const intervalMs = clampNumber(minAutoProjectIntervalMs, 300, 1000, 500);
      const elapsedMs = now - lastAutoProjectAtRef.current;
      if (lastAutoProjectAtRef.current > 0 && elapsedMs < intervalMs) {
        canAutoProject = false;
        reason = `最短投影间隔 ${intervalMs}ms 内，等待稳定`;
      }
    }

    if (canAutoProject) {
      const projectionResult = projectMatchedLyricLine(song.id, match.matchedIndex);
      if (projectionResult.keptCurrentPage) {
        canAutoProject = false;
        reason = "已在当前歌词页，保持不变";
      } else if (projectionResult.projected) {
        lastAutoProjectAtRef.current = Date.now();
        scheduleNextLinePreparation(song, match.matchedIndex, baseIndex);
      }
    }

    setVoiceMatchResult({
      recognizedText: text,
      bufferText,
      source,
      matchedIndex: match.matchedIndex,
      matchedLine: match.matchedLine,
      score: match.score,
      threshold: effectiveThreshold,
      reason,
      autoProjected: canAutoProject,
      autoJumped: canAutoProject && match.matchedIndex !== baseIndex,
      confirmationCount,
      partialConfirmationCount,
      isFinal
    });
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
    resetVoiceConfirmation();
    clearNextLineAdvanceTimer();
  }

  function selectSongTitleForPreview(songId) {
    const song = getSongById(songId);
    if (!song) return;

    setActiveResource("songs");
    clearBlankTimer();
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    const nextForm = createSongForm(song, lyricsLinesPerScreen);
    setSongForm(nextForm);
    setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
    setSongFormNeedsPaginationRegeneration(false);
    setCurrentSequenceIndex(getSongTitleSequenceIndex(song));
    setPreviewState({
      mode: "songTitle",
      songId: song.id,
      lyricIndex: -1,
      lyricPageIndex: -1,
      lyricPageLineIndexes: [],
      slideIndex: null
    });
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
    clearBlankTimer();
    setKeyboardControlMode("songs");
    setSelectedSongId(song.id);
    if (songForm.id !== song.id) {
      const nextForm = createSongForm(song, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    setSelectedLyricPageIndex(pagePayload.pageIndex);
    setCurrentSequenceIndex(getLyricSequenceIndex(song, pagePayload.pageIndex));
    setPreviewState({
      mode: "lyric",
      songId: song.id,
      lyricIndex: pagePayload.primaryLineIndex,
      lyricPageIndex: pagePayload.pageIndex,
      lineIndexes: pagePayload.pageLineIndexes,
      lyricPageLineIndexes: pagePayload.pageLineIndexes,
      lyricLines: pageLines,
      lyricText: pageLines[0] || pagePayload.lyricText,
      nextLyricText: pagePayload.nextLyricText,
      slideIndex: null
    });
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
      const nextForm = createSongForm(song, lyricsLinesPerScreen);
      setSongForm(nextForm);
      setSongFormSavedDefaultLinesPerPage(nextForm.defaultLinesPerPage);
      setSongFormNeedsPaginationRegeneration(false);
    }
    setCurrentSequenceIndex(getLyricSequenceIndex(song, pagePayload.pageIndex));
    setPreviewState({
      mode: "lyric",
      songId: song.id,
      lyricIndex: pagePayload.primaryLineIndex,
      lyricPageIndex: pagePayload.pageIndex,
      lineIndexes: pagePayload.pageLineIndexes,
      lyricPageLineIndexes: pagePayload.pageLineIndexes,
      lyricLines: pagePayload.lyricLines,
      lyricText: pagePayload.lyricLines[0] || pagePayload.lyricText,
      nextLyricText: pagePayload.nextLyricText,
      slideIndex: null
    });
    return pagePayload;
  }

  function selectSlideForPreview(index) {
    selectSlideForEditing(index, "selected");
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
    previewCountdown();
  }

  function clearPreview() {
    setPreviewState({
      mode: "blank",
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

    showBlankProjection();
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
    selectSongForPreview(song.id);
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
    if (showSongTitlePage) {
      setPreviewState({
        mode: "songTitle",
        songId: newSong.id,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: null
      });
    } else {
      const firstPagePayload = getLyricPagePayload(newSong, 0);
      setPreviewState({
        mode: "lyric",
        songId: newSong.id,
        lyricIndex: firstPagePayload.primaryLineIndex,
        lyricPageIndex: firstPagePayload.pageIndex,
        lyricPageLineIndexes: firstPagePayload.pageLineIndexes,
        lyricText: firstPagePayload.lyricText,
        nextLyricText: firstPagePayload.nextLyricText,
        slideIndex: null
      });
    }
    setShowSongEditModal(true);
    setSaveStatusText(`已创建奉献诗歌，正在写入${currentProjectId ? "项目" : "本机"}…`);
    persistIntentRef.current = {
      pendingText: `已创建奉献诗歌，正在写入${currentProjectId ? "项目" : "本机"}…`,
      completionText: `已保存到${currentProjectId ? "项目" : "本机"}`
    };
  }

  function openSongsPanel() {
    setActiveResource("songs");
    setKeyboardControlMode("songs");
  }

  function openSlidesPanel() {
    setActiveResource("slides");
    setSlideEditMode("selected");
    setKeyboardControlMode("slides");
    setPreviewState((oldPreviewState) => {
      if (oldPreviewState.mode === "slide") {
        return oldPreviewState;
      }

      return {
        mode: "slide",
        songId: null,
        lyricIndex: -1,
        lyricPageIndex: -1,
        lyricPageLineIndexes: [],
        slideIndex: getSafeSlideIndex(currentSlideIndex)
      };
    });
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

  function showLyricStyleApplyStatus(message) {
    setLyricStyleApplyMessage(message);
    if (lyricStyleApplyMessageTimerRef.current) {
      window.clearTimeout(lyricStyleApplyMessageTimerRef.current);
    }
    lyricStyleApplyMessageTimerRef.current = window.setTimeout(() => {
      setLyricStyleApplyMessage("");
      lyricStyleApplyMessageTimerRef.current = null;
    }, 2000);
  }

  function updateSongFormLyricPagesAndPersist(nextLyricPages, options = {}) {
    const {
      syncProgram = false,
      pendingText = "正在自动保存当前歌曲样式…",
      completionText = `当前歌曲样式已保存到${currentProjectId ? "项目" : "本机"}。`
    } = options;
    const normalizedPages = normalizeLyricPages(
      songFormLyrics,
      nextLyricPages,
      songFormDefaultLinesPerPage
    );

    replaceSongFormLyricPages(normalizedPages, { syncProgram });

    if (!songForm.id) return normalizedPages;

    persistIntentRef.current = {
      pendingText,
      completionText
    };
    setSaveStatusText(pendingText);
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

    setSongForm((oldForm) => ({
      ...oldForm,
      followFollowingLyricPosition: nextValue
    }));

    if (!songForm.id) return;

    persistIntentRef.current = {
      pendingText: "正在保存整首歌样式同步设置…",
      completionText: `整首歌样式同步设置已保存到${currentProjectId ? "项目" : "本机"}。`
    };
    setSaveStatusText("正在保存整首歌样式同步设置…");
    setSongs((oldSongs) => oldSongs.map((song) => (
      song.id === songForm.id
        ? {
            ...song,
            followFollowingLyricPosition: nextValue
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

    const sourceSyncStyle = extractLyricPageSyncStyle(sourcePage, songFormLyricStyle);
    const sourcePageLyricStyle = sourceSyncStyle.lyricStyle;

    if (!sourcePageLyricStyle || Object.keys(sourcePageLyricStyle).length === 0) {
      return Array.isArray(pageList) ? pageList : [];
    }

    return pageList.map((page) => {
      const pageStyle = extractLyricStyleFromPage(page, songFormLyricStyle);
      return {
        ...page,
        lyricStyle: {
          ...pageStyle,
          lyricMain: sourcePageLyricStyle.lyricMain
            ? {
                ...pageStyle.lyricMain,
                ...sourcePageLyricStyle.lyricMain
              }
            : pageStyle.lyricMain,
          lyricNext: sourcePageLyricStyle.lyricNext
            ? {
                ...pageStyle.lyricNext,
                ...sourcePageLyricStyle.lyricNext
              }
            : pageStyle.lyricNext
        }
      };
    });
  }

  function updateCurrentLyricPageStyle(section, field, value) {
    if (!songForm.id || !currentSongFormLyricPage || currentSongFormLyricPageIndex < 0) {
      return;
    }

    const sourceStyle = extractLyricStyleFromPage(currentSongFormLyricPage, songFormLyricStyle);
    const nextPageStyle = {
      ...sourceStyle,
      [section]: {
        ...sourceStyle[section],
        [field]: value
      }
    };
    const updatedCurrentPage = {
      ...currentSongFormLyricPage,
      lyricStyle: cloneLyricStyle(nextPageStyle)
    };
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

  function applyCurrentLyricPageStyleToAllSongPages() {
    if (!songForm.id || !currentSongFormLyricPage || currentSongFormLyricPageIndex < 0) {
      return;
    }

    const nextPages = syncCurrentLyricPageStyleToAllSongPages(
      songForm.id,
      currentSongFormLyricPage,
      songFormLyricPages
    );

    updateSongFormLyricPagesAndPersist(nextPages, {
      pendingText: "正在自动保存整首歌样式…",
      completionText: `整首歌样式已保存到${currentProjectId ? "项目" : "本机"}。`
    });

    const affectedCount = songFormLyricPages.length;
    showLyricStyleApplyStatus(
      affectedCount <= 1
        ? "已应用样式到当前页"
        : `已将当前页样式应用到整首歌 ${affectedCount} 页`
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
      persistIntentRef.current = {
        pendingText: "正在保存当前歌词页…",
        completionText: `当前歌词页已保存到${currentProjectId ? "项目" : "本机"}。`
      };
      setSaveStatusText("正在保存当前歌词页…");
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
    persistIntentRef.current = {
      pendingText: `已保存，正在写入${currentProjectId ? "项目" : "本机"}…`,
      completionText: `已保存到${currentProjectId ? "项目" : "本机"}`
    };
    setSaveStatusText(`已保存，正在写入${currentProjectId ? "项目" : "本机"}…`);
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

  function updateSlide(field, value) {
    console.log("[slide form change index check]", JSON.stringify({
      currentSlideIndex,
      editingSlideIndex,
      editSlideIndex,
      field,
      value
    }));
    setSlideForm((oldForm) => ({
      ...oldForm,
      [field]: value
    }));
  }

  function updateSlideImage(patch) {
    setSlideForm((prev) => ({
      ...prev,
      image: {
        ...prev.image,
        ...patch
      }
    }));
  }

  function clearSlideImage() {
    updateSlideImage({
      src: "",
      name: "",
      visible: false
    });
  }

  async function handleSelectSlideImage() {
    if (!currentProjectId) {
      alert("请先保存项目，再添加幻灯片图片。");
      return;
    }

    const result = await window.electronAPI?.selectSlideImage?.(currentProjectId);
    if (!result?.ok) {
      alert(result?.message || "选择幻灯片图片失败");
      return;
    }
    if (result.canceled || !result.image?.url) {
      return;
    }

    const currentImage = normalizeSlideImage(slideFormRef.current?.image);
    updateSlideImage({
      src: result.image.url,
      name: result.image.name || "",
      x: currentImage.x,
      y: currentImage.y,
      width: currentImage.width,
      opacity: currentImage.opacity,
      visible: true
    });
  }

  function createDefaultSlide() {
    return withNormalizedSlide({
      type: "自定义",
      title: "请编辑标题",
      content: "请在这里输入要投影的内容。",
      background: emptyBackground,
      style: normalizeSlideTextStyle({}, defaultDisplayStyle),
      image: cloneProjectionData(defaultSlideImage)
    });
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
      showBlankProjection();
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

    persistIntentRef.current = {
      pendingText: `已保存，正在写入${currentProjectId ? "项目" : "本机"}…`,
      completionText: `已保存到${currentProjectId ? "项目" : "本机"}`
    };
    setSaveStatusText(`已保存，正在写入${currentProjectId ? "项目" : "本机"}…`);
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

  function createDefaultSlideGroup(title = "新幻灯片标题") {
    return {
      id: createSlideGroupId(),
      title,
      pages: [createDefaultSlide()]
    };
  }

  function reorderSlideToTarget(sourceSlideId, targetSlideId) {
    if (!sourceSlideId || !targetSlideId || sourceSlideId === targetSlideId) return;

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

  function handleSlideDrop(event, targetSlideId) {
    event.preventDefault();
    event.stopPropagation();
    const sourceSlideId = event.dataTransfer.getData("text/plain") || draggingSlideId;
    reorderSlideToTarget(sourceSlideId, targetSlideId);
    suppressSlideClick();
    setDraggingSlideId(null);
    setDropTargetSlideId(null);
  }

  function handleSlideDragEnd() {
    suppressSlideClick();
    setDraggingSlideId(null);
    setDropTargetSlideId(null);
  }

  function handleSlidePreviewClick(index) {
    if (Date.now() < slideClickSuppressedUntilRef.current) {
      return;
    }

    closeSlideContextMenu();
    selectSlideForEditing(index, "selected");
  }

  function handleSlideContextDelete(slideId) {
    const deleteIndex = slides.findIndex((slide) => slide.id === slideId);
    closeSlideContextMenu();
    if (deleteIndex >= 0) {
      deleteSlideAt(deleteIndex);
    }
  }

  function addSlideGroup() {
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
    const nextTitle = window.prompt("请输入新的幻灯片标题", targetGroup.title || "");
    if (nextTitle === null) return;
    const trimmedTitle = nextTitle.trim();
    if (!trimmedTitle) return;

    setSelectedSlideGroupId(groupId);
    setSlideGroups((currentGroups) => currentGroups.map((group) => (
      group.id === groupId
        ? { ...group, title: trimmedTitle }
        : group
    )));
  }

  function updateSelectedSlideGroupTitle(value) {
    if (!selectedSlideGroup) return;
    setSlideGroups((currentGroups) => currentGroups.map((group) => (
      group.id === selectedSlideGroup.id
        ? { ...group, title: value }
        : group
    )));
  }

  function deleteSelectedSlideGroup(groupId = selectedSlideGroup?.id) {
    const targetGroup = slideGroups.find((group) => group.id === groupId);
    const targetGroupIndex = slideGroups.findIndex((group) => group.id === groupId);
    if (!targetGroup || targetGroupIndex < 0) return;
    if (slideGroups.length <= 1) {
      alert("至少需要保留一个幻灯片标题。");
      return;
    }
    if (!window.confirm(`确定要删除标题「${targetGroup.title || "未命名标题"}」吗？`)) {
      return;
    }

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

  function moveCurrentSlideGroup(direction, groupId = selectedSlideGroup?.id) {
    const targetGroup = slideGroups.find((group) => group.id === groupId);
    const targetGroupIndex = slideGroups.findIndex((group) => group.id === groupId);
    if (!targetGroup || targetGroupIndex < 0) return;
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

  function addSlide() {
    setActiveResource("slides");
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

  function duplicateSlide(targetIndex = editSlideIndex) {
    const committedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const committedSlides = flattenSlideGroups(committedSlideGroups);
    const safeIndex = getSafeSlideIndexFromList(committedSlides, targetIndex);
    const sourceSlide = committedSlides[safeIndex];
    if (!sourceSlide) return;
    const sourceLocation = getGroupPageForFlatSlideIndex(committedSlideGroups, safeIndex);
    const duplicatedSlide = withNormalizedSlide({
      ...cloneProjectionData(sourceSlide),
      id: createSlideId(),
      title: `${sourceSlide.title || "未命名"} 副本`
    });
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
    setPreviewState(buildSlidePreviewState(nextIndex));
  }

  function deleteSlideAt(index) {
    closeSlideContextMenu();
    if (!selectedSlideGroup || selectedSlidePages.length <= 1) {
      alert("每个幻灯片标题下至少需要保留一页内容。");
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
      showBlankProjection();
    }
  }

  function deleteSlide() {
    deleteSlideAt(editSlideIndex);
  }

  function projectCurrentSlide() {
    projectSlide(editSlideIndex);
  }

  function moveCurrentSlidePage(direction, targetIndex = editSlideIndex) {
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

  function projectSlide(index) {
    if (slides.length === 0) return;
    const previousIndex = editingSlideIndexRef.current;
    const previousSlideForm = slideFormRef.current;
    const safeIndex = getSafeSlideIndex(index);
    const nextSlides = saveSlideDraftToList(slides, previousIndex, previousSlideForm, withNormalizedSlide);
    const nextSlideGroups = nextSlides === slides
      ? slideGroups
      : replaceSlideAtFlatIndex(slideGroups, previousIndex, nextSlides[previousIndex], withNormalizedSlide);
    const slide = nextSlides[safeIndex];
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
    setSelectedSlideGroupId(
      nextSlideGroups[getGroupPageForFlatSlideIndex(nextSlideGroups, safeIndex).groupIndex]?.id || null
    );
    setPreviewState(buildSlidePreviewState(safeIndex));
    commitProgramState(buildSlideProgramState({
      slide,
      slideIndex: safeIndex,
      displayStyle: cloneProjectionData(slide.style || {})
    }));
    setLastProjectedBackground(normalizeBackground(slide.background));
  }

  function projectSlideGroupTitle(groupIndex) {
    if (slides.length === 0) return;
    const previousIndex = editingSlideIndexRef.current;
    const previousSlideForm = slideFormRef.current;
    const nextSlides = saveSlideDraftToList(slides, previousIndex, previousSlideForm, withNormalizedSlide);
    const nextSlideGroups = nextSlides === slides
      ? slideGroups
      : replaceSlideAtFlatIndex(slideGroups, previousIndex, nextSlides[previousIndex], withNormalizedSlide);
    const titleProjection = getSlideGroupTitleProjectionData(groupIndex, nextSlideGroups);

    if (!titleProjection) return;

    const {
      group,
      groupIndex: safeGroupIndex,
      firstPage,
      firstFlatIndex
    } = titleProjection;
    const nextSlideForm = createSlideDraft(firstPage || createDefaultSlide());

    if (nextSlides !== slides) {
      setSlideGroups(nextSlideGroups);
    }

    clearBlankTimer();
    setProjectionPausedByBlank(false);
    setActiveResource("slides");
    setKeyboardControlMode("slides");
    setCurrentSlideIndex(firstFlatIndex);
    setEditingSlideIndex(firstFlatIndex);
    setSlideEditMode("selected");
    setSlideForm(nextSlideForm);
    setSelectedSlideGroupId(group.id || null);
    setPreviewState(buildSlidePreviewState(firstFlatIndex));
    commitProgramState(buildSlideGroupTitleProgramState({
      group,
      groupIndex: safeGroupIndex,
      slideIndex: firstFlatIndex,
      background: cloneProjectionData(group.background || firstPage?.background || emptyBackground),
      style: cloneProjectionData(group.titleStyle || defaultSlideGroupTitleStyle),
      rhythm: cloneProjectionData(
        firstPage?.rhythm || {
          enabled: lyricRhythmSpeed !== "off",
          speed: getSavedLyricRhythmSpeed(lyricRhythmSpeed)
        }
      )
    }));
    setLastProjectedBackground(normalizeBackground(group.background || firstPage?.background));
  }

  function showBlankProjection() {
    clearBlankTimer();
    setProjectionPausedByBlank(true);
    commitProgramState(createBlankProgramState());
  }

  function saveNow() {
    const shouldCommitSongDraft =
      Boolean(songForm.id) && (showSongEditModal || activeResource === "songs");
    const updatedSlideGroups = commitSlideDraftToGroups(slideGroups);
    const saveTargetText = currentProjectId ? "项目" : "本机";
    const pendingText = shouldCommitSongDraft ? `方案已保存，正在写入${saveTargetText}…` : `已保存，正在写入${saveTargetText}…`;
    const completionText = shouldCommitSongDraft ? "方案已保存，当前歌曲修改也已保存。" : `已保存到${saveTargetText}`;

    if (updatedSlideGroups !== slideGroups) {
      setSlideGroups(updatedSlideGroups);
    }

    if (!shouldCommitSongDraft) {
      schedulePersist(buildPersistedState(songs, updatedSlideGroups, editingSlideIndex), {
        pendingText,
        completionText
      });
      return;
    }

    const updatedSongs = commitDraftSongToSongs(songs, {
      allowOutsideModal: activeResource === "songs"
    });

    if (updatedSongs === songs) {
      schedulePersist(buildPersistedState(updatedSongs, updatedSlideGroups, editingSlideIndex), {
        pendingText,
        completionText
      });
      return;
    }

    persistIntentRef.current = {
      pendingText,
      completionText
    };
    setSaveStatusText(pendingText);
    setSongs(updatedSongs);
  }

  async function toggleProjectorWindow() {
    if (isProjectorWindowPending) {
      return;
    }

    const api = window.electronAPI?.toggleProjectorWindow
      || (
        isProjectorWindowOpen
          ? window.electronAPI?.closeProjectorWindow
          : window.electronAPI?.openProjectorWindow
      );

    if (!api) {
      return;
    }

    setIsProjectorWindowPending(true);

    try {
      const state = await api();
      setIsProjectorWindowOpen(state?.isOpen === true);
    } catch (error) {
      console.error("切换投影窗口失败", error);
    } finally {
      setIsProjectorWindowPending(false);
    }
  }

  async function openProject(projectId, projectDocument = null, options = {}) {
    if (!projectId) return;
    if (!window.electronAPI?.readProject && !projectDocument) {
      throw new Error("当前运行环境不支持读取项目。");
    }

    const {
      hasUndo: fallbackHasUndo = false,
      saveStatusText: nextSaveStatusText = "已自动保存到项目",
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
    try {
      localStorage.setItem("lyricsProjectionState", JSON.stringify(nextWorkspaceState));
    } catch {
      // Project files remain the source of truth when localStorage is unavailable.
    }
    setProjectViewMode("workspace");
    setSaveStatusText(nextSaveStatusText);
    setProjectActionText("");
    window.setTimeout(() => {
      projectHydrationRef.current = false;
    }, 0);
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
    await openProject(result.project.id, result.project, {
      hasUndo: result.hasUndo === true
    });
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

  async function saveCurrentProjectImmediately(nextState) {
    if (!currentProjectId || !window.electronAPI?.saveProject) return null;
    const result = await window.electronAPI.saveProject({
      projectId: currentProjectId,
      projectData: createProjectDataFromWorkspace(nextState)
    });
    if (!result?.ok) {
      throw new Error(result?.message || "保存项目失败。");
    }
    if (result.project) {
      setCurrentProject(result.project);
    }
    if (typeof result.hasUndo === "boolean") {
      setHasProjectUndo(result.hasUndo);
    }
    return result.project || null;
  }

  async function undoCurrentProject() {
    if (!currentProjectId || !window.electronAPI?.undoProject || isUndoingProject) {
      return;
    }

    if (!hasProjectUndo) {
      setSaveStatusText("撤回失败：暂无可撤回修改");
      return;
    }

    const confirmed = window.confirm("确定要撤回当前项目最近一次修改吗？");
    if (!confirmed) {
      return;
    }

    setIsUndoingProject(true);
    setProjectActionText("正在撤回最近一次修改…");
    clearScheduledPersist();

    try {
      await stopOfflineVoiceRecognition();
      clearVoiceRecognition();
      const result = await window.electronAPI.undoProject(currentProjectId);
      if (!result?.ok || !result.project) {
        throw new Error(result?.message || "暂无可撤回修改");
      }

      await openProject(result.project.id, result.project, {
        hasUndo: result.hasUndo === true,
        saveStatusText: "已撤回最近一次修改",
        forceBlankProjection: true
      });
    } catch (error) {
      console.error("撤回项目失败", error);
      setSaveStatusText(`撤回失败：${error.message || "暂无可撤回修改"}`);
      setProjectActionText("");
    } finally {
      setIsUndoingProject(false);
    }
  }

  async function exitCurrentProject() {
    if (!currentProjectId) {
      setProjectViewMode("projectHome");
      return;
    }

    setProjectActionText("正在退出项目…");
    clearScheduledPersist();
    const currentState = buildPersistedState();
    const blankPreviewState = createBlankPreviewState();
    const exitState = {
      ...currentState,
      currentLyric: "",
      currentLyricLines: [],
      nextLyric: "",
      projectionMode: "blank",
      projectedSongId: null,
      currentLyricIndex: -1,
      currentLyricPageIndex: -1,
      currentLyricPageLineIndexes: [],
      projectionPausedByBlank: true,
      previewState: blankPreviewState,
      music: normalizeMusicState({
        ...(currentState.music || {}),
        isPlaying: false
      })
    };

    try {
      await saveCurrentProjectImmediately(exitState);
      localStorage.setItem("lyricsProjectionState", JSON.stringify(exitState));
    } catch (error) {
      console.error("退出项目时保存失败", error);
      setSaveStatusText("退出项目时保存失败，请重试");
      setProjectActionText("");
      return;
    }

    await stopOfflineVoiceRecognition();
    projectHydrationRef.current = true;
    setCurrentProjectId(null);
    setCurrentProject(null);
    setHasProjectUndo(false);
    applyPersistedWorkspaceState(createEmptyProjectData());
    setProjectViewMode("projectHome");
    setProjectActionText("");
    window.setTimeout(() => {
      projectHydrationRef.current = false;
    }, 0);
  }

  if (isProjectorWindow) {
    return (
      <div className="projector-only-page">
        {renderProjectionCanvas(programState, "projector", "", showCountdownOverlay)}
        <audio
          ref={projectorAudioRef}
          className="projector-audio-hidden"
          src={musicState.fileUrl || undefined}
          preload="auto"
          onEnded={handleProjectorAudioEnded}
        />
      </div>
    );
  }

  if (!isWorkspaceOpen) {
    return (
      <ProjectHomePanel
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
      <header className="console-header">
        <div>
          <h1>歌词投影控制台</h1>
          <p>
            {currentProject?.name ? `当前项目：${currentProject.name}` : "双窗口投影 · 手动幻灯片 · 聚会倒计时"}
          </p>
        </div>
        <div className="header-status">
          {projectActionText && <span>{projectActionText}</span>}
          <span
            className={`voice-status-pill ${voiceStatus.className}`}
            title={`${voiceStatus.label}。${voiceStatusText}`}
          >
            <span className="voice-status-dot" />
            {voiceStatus.label}
          </span>
          <span className={`projection-status ${projectionMode}`}>{projectionStatus}</span>
          <span>保存状态：{saveStatusText}</span>
          <button
            className="project-undo-button"
            type="button"
            disabled={!hasProjectUndo || isUndoingProject}
            title={!hasProjectUndo ? "暂无可撤回修改" : "撤回当前项目最近一次修改"}
            onClick={undoCurrentProject}
          >
            {isUndoingProject ? "撤回中…" : "撤回最近修改"}
          </button>
          <button className="secondary small-button" type="button" onClick={exitCurrentProject}>
            退出项目
          </button>
        </div>
      </header>

      <main className={activeResource === "slides" ? "console-main slide-resource-expanded" : "console-main"}>
        <aside className={activeResource === "slides" ? "resource-panel slide-resource-panel left-panel control-panel" : "resource-panel"}>
          <div className="resource-tabs">
            <button
              className={activeResource === "songs" ? "resource-tab active" : "resource-tab"}
              type="button"
              onClick={openSongsPanel}
            >
              歌曲库
            </button>
            <button
              className={activeResource === "slides" ? "resource-tab active" : "resource-tab"}
              type="button"
              onClick={openSlidesPanel}
            >
              幻灯片
            </button>
            <button
              className={activeResource === "countdown" ? "resource-tab active" : "resource-tab"}
              type="button"
              onClick={selectCountdownPanel}
            >
              倒计时
            </button>
          </div>

          <div className={activeResource === "slides" ? "resource-list slide-resource-list slide-tab tab-panel sidebar-content" : "resource-list"}>
            {activeResource === "songs" && (
              <div className="resource-list-section">
                <div className="resource-top-actions">
                  <div className="add-song-menu" ref={addSongMenuRef}>
                    <button
                      className="success full"
                      onClick={() => setShowAddSongMenu((isOpen) => !isOpen)}
                    >
                      + 添加歌曲 ▼
                    </button>
                    {showAddSongMenu && (
                      <div className="add-song-menu-popover">
                        <button onClick={startAddingSong}>手动添加歌曲</button>
                        <button className="secondary" type="button" onClick={startAddingOfferingTemplateSong}>
                          新建奉献诗歌
                        </button>
                        <button
                          className="secondary"
                          type="button"
                          onClick={() => {
                            setShowAddSongMenu(false);
                            setJiyanStatus("本地歌曲文件夹扫描入口保留，当前版本未改动扫描逻辑。");
                          }}
                        >
                          扫描本地歌曲文件夹
                        </button>
                        <button className="secondary" onClick={openJiyanPanel}>
                          从诗歌库搜索添加
                        </button>
                      </div>
                    )}
                  </div>
                  {jiyanStatus && !showJiyanPanel && (
                    <div className="status-box">
                      <p>{jiyanStatus}</p>
                    </div>
                  )}
                </div>
                <div className="resource-item-list">
                  {songs.map((song) => (
                    <button
                      key={song.id}
                      type="button"
                      draggable={true}
                      className={[
                        "song",
                        "song-card",
                        song.id === selectedSongId ? "active" : "",
                        draggingSongId === song.id ? "is-dragging" : "",
                        dropTargetSongId === song.id && draggingSongId !== song.id ? "is-drop-target" : ""
                      ].filter(Boolean).join(" ")}
                      onClick={() => handleSongCardClick(song)}
                      onContextMenu={(event) => openSongContextMenu(event, song.id)}
                      onDragStart={(event) => handleSongDragStart(event, song.id)}
                      onDragOver={(event) => handleSongDragOver(event, song.id)}
                      onDrop={(event) => handleSongDrop(event, song.id)}
                      onDragEnd={handleSongDragEnd}
                    >
                      <strong>{song.title}</strong>
                      <span>{song.tag} · {song.duration}</span>
                    </button>
                  ))}
                </div>
                {songContextMenu && (
                  <div
                    ref={songContextMenuRef}
                    className="song-context-menu"
                    style={{ left: `${songContextMenu.x}px`, top: `${songContextMenu.y}px` }}
                  >
                    <button
                      type="button"
                      className="danger"
                      onClick={() => handleSongContextDelete(songContextMenu.songId)}
                    >
                      删除歌曲
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeResource === "slides" && (
              <div className="slide-workspace">
                <section className="slide-groups-section">
                  <div className="slide-section-header">
                    <div className="slide-section-title">
                      <h3>幻灯片标题</h3>
                      <span>{slideGroups.length} 组</span>
                      <small className="slide-group-hint">右键标题可投影标题页、重命名、排序或删除</small>
                    </div>
                    <button className="success" onClick={addSlideGroup}>新建标题</button>
                  </div>
                  <div className="slide-groups-list">
                    {slideGroups.map((group, groupIndex) => {
                      const groupFlatIndex = getFlatSlideIndexFromGroupPage(slideGroups, groupIndex, 0);
                      const isActiveGroup = group.id === selectedSlideGroup?.id;
                      return (
                        <article
                          key={group.id}
                          className={isActiveGroup ? "slide-group-card active" : "slide-group-card"}
                          onContextMenu={(event) => openSlideGroupContextMenu(event, group.id, groupIndex)}
                        >
                          <button
                            type="button"
                            className="slide-group-card-main"
                            onClick={() => {
                              closeSlideGroupContextMenu();
                              setSelectedSlideGroupId(group.id);
                              selectSlideForEditing(groupFlatIndex, "selected");
                            }}
                          >
                            <strong className="slide-group-card-title">{group.title}</strong>
                            <span className="slide-group-card-count">{group.pages.length} 页</span>
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>

                <section className="slide-pages-section">
                  <div className="slide-section-header">
                    <div className="slide-section-title">
                      <h3>{selectedSlideGroup?.title || DEFAULT_LEGACY_SLIDE_GROUP_TITLE}</h3>
                      <span>{selectedSlidePages.length} 页</span>
                    </div>
                    <button className="secondary" onClick={addSlide} disabled={!selectedSlideGroup}>新增内容页</button>
                  </div>
                  <div className="slide-pages-list">
                    {selectedSlidePages.map((slide, pageIndex) => {
                      const flatIndex = getFlatSlideIndexFromGroupPage(slideGroups, selectedSlideGroupIndex, pageIndex);
                      const isActivePage = flatIndex === currentSlideIndex;
                      return (
                        <article
                          key={slide.id}
                          className={[
                            "slide-page-card",
                            isActivePage ? "active" : "",
                            draggingSlideId === slide.id ? "is-dragging" : "",
                            dropTargetSlideId === slide.id && draggingSlideId !== slide.id ? "is-drop-target" : ""
                          ].filter(Boolean).join(" ")}
                          onClick={() => handleSlidePreviewClick(flatIndex)}
                          onDragOver={(event) => handleSlideDragOver(event, slide.id)}
                          onDrop={(event) => handleSlideDrop(event, slide.id)}
                          onContextMenu={(event) => openSlideContextMenu(event, slide.id)}
                        >
                          <div className="slide-page-main">
                            <button
                              type="button"
                              draggable={true}
                              className="slide-page-select"
                              onDragStart={(event) => handleSlideDragStart(event, slide.id)}
                              onDragEnd={handleSlideDragEnd}
                            >
                              <span className="slide-page-kicker">{`第 ${pageIndex + 1} 页`}</span>
                              <strong className="slide-page-title">{slide.title || "未命名"}</strong>
                              <span className="slide-page-meta">{slide.type || "自定义"}</span>
                              <span className="slide-page-summary">{slide.content || "请在这里输入要投影的内容。"}</span>
                            </button>
                          </div>
                          <div className="slide-page-actions">
                            <button
                              type="button"
                              className="secondary"
                              onClick={(event) => {
                                event.stopPropagation();
                                closeSlideContextMenu();
                                projectSlide(flatIndex);
                              }}
                            >
                              投影
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              onClick={(event) => {
                                event.stopPropagation();
                                duplicateSlide(flatIndex);
                              }}
                            >
                              复制
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              onClick={(event) => {
                                event.stopPropagation();
                                moveCurrentSlidePage(-1, flatIndex);
                              }}
                              disabled={pageIndex === 0}
                            >
                              上移
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              onClick={(event) => {
                                event.stopPropagation();
                                moveCurrentSlidePage(1, flatIndex);
                              }}
                              disabled={pageIndex === selectedSlidePages.length - 1}
                            >
                              下移
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={(event) => {
                                event.stopPropagation();
                                deleteSlideAt(flatIndex);
                              }}
                            >
                              删除
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
                {slideContextMenu && (
                  <div
                    ref={slideContextMenuRef}
                    className="slide-context-menu"
                    style={{ left: `${slideContextMenu.x}px`, top: `${slideContextMenu.y}px` }}
                  >
                    <button
                      type="button"
                      className="danger"
                      onClick={() => handleSlideContextDelete(slideContextMenu.slideId)}
                    >
                      删除
                    </button>
                  </div>
                )}
                {slideGroupContextMenu && (
                  <div
                    ref={slideGroupContextMenuRef}
                    className="slide-group-context-menu"
                    style={{
                      left: `${slideGroupContextMenu.x}px`,
                      top: `${slideGroupContextMenu.y}px`
                    }}
                  >
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        closeSlideGroupContextMenu();
                        projectSlideGroupTitle(slideGroupContextMenu.groupIndex);
                      }}
                    >
                      投影标题页
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeSlideGroupContextMenu();
                        renameSlideGroup(slideGroupContextMenu.groupId);
                      }}
                    >
                      重命名
                    </button>
                    <button
                      type="button"
                      disabled={slideGroupContextMenu.groupIndex === 0}
                      onClick={() => {
                        closeSlideGroupContextMenu();
                        moveCurrentSlideGroup(-1, slideGroupContextMenu.groupId);
                      }}
                    >
                      上移
                    </button>
                    <button
                      type="button"
                      disabled={slideGroupContextMenu.groupIndex === slideGroups.length - 1}
                      onClick={() => {
                        closeSlideGroupContextMenu();
                        moveCurrentSlideGroup(1, slideGroupContextMenu.groupId);
                      }}
                    >
                      下移
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={slideGroups.length <= 1}
                      onClick={() => {
                        closeSlideGroupContextMenu();
                        deleteSelectedSlideGroup(slideGroupContextMenu.groupId);
                      }}
                    >
                      删除
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeResource === "countdown" && (
              <div className="resource-list-section">
                <div className="resource-top-actions">
                  <button
                    className="mode-button"
                    onClick={() => {
                      updateCountdownSetting("mode", "duration");
                      updateCountdownSetting("durationPreset", "5");
                      previewCountdown();
                    }}
                  >
                    <strong>5 分钟</strong>
                    <span>快速预设</span>
                  </button>
                  <button
                    className="mode-button"
                    onClick={() => {
                      updateCountdownSetting("mode", "duration");
                      updateCountdownSetting("durationPreset", "10");
                      previewCountdown();
                    }}
                  >
                    <strong>10 分钟</strong>
                    <span>快速预设</span>
                  </button>
                  <button
                    className="mode-button"
                    onClick={() => {
                      updateCountdownSetting("mode", "target");
                      previewCountdown();
                    }}
                  >
                    <strong>目标时间</strong>
                    <span>{countdownSettings.targetTime}</span>
                  </button>
                </div>
                <div className="resource-item-list">
                  <div className="status-box">
                    <strong>{countdownStatusLabel}</strong>
                    <p>剩余 {countdownRemainingText}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        <section className="workspace-panel">
          <section className="preview-section projection-panel center-preview-program-panel">
            <div className="monitor-card console-monitor-card projection-monitor-card preview-monitor preview-card preview-monitor-card projection-section">
              <div className="projection-section-header console-monitor-top projection-monitor-top preview-header">
                <div className="projection-header-row">
                  <div className="projection-title-group">
                    <h2 className="projection-heading">Preview 预览 · 未投影</h2>
                  </div>
                  <div className="projection-actions">
                    <button onClick={sendPreviewToProjection}>发送预览到投影</button>
                  </div>
                </div>
                <div className="projection-header-row projection-header-row-secondary">
                  <div className="projection-title-group projection-status-group">
                    <span className="projection-section-status">{getProjectionStatus(previewState.mode)}</span>
                  </div>
                  <div className="projection-actions projection-actions-secondary">
                    <button className="secondary" onClick={() => previewAdjacent(-1)}>预览上一项</button>
                    <button className="secondary" onClick={() => previewAdjacent(1)}>预览下一项</button>
                    <button className="secondary" onClick={clearPreview}>清空预览</button>
                  </div>
                </div>
              </div>
              <ConsoleProjectionFrame debugLabel="Preview">
                {renderProjectionCanvas(previewState, "preview")}
              </ConsoleProjectionFrame>
            </div>

            <div className="monitor-card console-monitor-card projection-monitor-card program-monitor program-card program-monitor-card program-section projection-section">
              <div className="projection-section-header console-monitor-top projection-monitor-top program-header">
                <div className="projection-header-row">
                  <div className="projection-title-group">
                    <h2 className="projection-heading">Program 正式投影 · 正在输出</h2>
                  </div>
                  <div className="projection-actions">
                    <button className="secondary blank-page-button compact" onClick={showBlankProjection}>
                      <span>空白页</span>
                      <span className="button-hotkey space">Space</span>
                    </button>
                  </div>
                </div>
                <div className="projection-header-row projection-header-row-secondary">
                  <div className="projection-title-group projection-status-group program-status-row">
                    <span className="projection-section-status">{projectionStatus}</span>
                    {projectionPausedByBlank && (
                      <strong className="projection-pause-hint">空白页暂停中：方向键只预览，不投影</strong>
                    )}
                  </div>
                </div>
              </div>
              <ConsoleProjectionFrame debugLabel="Program">
                {renderProjectionCanvas(programState, "preview")}
              </ConsoleProjectionFrame>
            </div>
          </section>

        </section>

        <aside className="editor-panel right-control-panel">
          <div className={`editor-scroll${activeResource === "songs" ? " songs-editor-scroll" : ""}`}>
            {activeResource === "songs" && (
              <div className="songs-editor-layout">
                <section className="editor-card lyric-pages-card compact">
                  <div className="lyric-pages-header">
                    <div className="lyric-pages-header-copy">
                      <h3>歌词投影页</h3>
                      <p>点卡片只预览，点“投影”立即上屏。</p>
                    </div>
                    <div className="lyric-pages-header-actions">
                      {songForm.id ? (
                        <button className="secondary" type="button" onClick={addLyricPage}>新增歌词页</button>
                      ) : null}
                      <button className="success" type="button" onClick={() => setShowSongEditModal(true)}>
                        修改歌曲
                      </button>
                    </div>
                  </div>
                  <div className="lyric-pages-song-summary">
                    <div className="song-summary-main">
                      <span className="summary-label">当前歌曲</span>
                      <strong>{songForm.title || selectedSong?.title || "未命名"}</strong>
                      <span>{songForm.tag || selectedSong?.tag || "未分类"} · {songForm.duration || selectedSong?.duration || "--:--"}</span>
                    </div>
                    <div className="song-summary-stats">
                      <span>歌词 {songFormLyrics.length} 行</span>
                      <span>投影 {songFormLyricPages.length} 页</span>
                      <span>当前 {projectionMode === "lyric" && projectedSongId === songForm.id ? `第 ${currentLyricPageIndex + 1} 页` : "未投影本歌"}</span>
                      <span>剩余 {estimatedRemainingTime}</span>
                    </div>
                  </div>
                  {songForm.id ? (
                    <>
                      <div className="lyric-pages-meta">
                        <label className="lyric-pages-setting" htmlFor="lyric-pages-default-lines">
                          <span>默认每页行数：</span>
                          <select
                            id="lyric-pages-default-lines"
                            className="compact-select lyric-pages-select"
                            value={songFormDefaultLinesPerPage}
                            onChange={(event) => updateSongForm("defaultLinesPerPage", event.target.value)}
                          >
                            <option value={1}>1句</option>
                            <option value={2}>2句</option>
                            <option value={3}>3句</option>
                            <option value={4}>4句</option>
                          </select>
                        </label>
                        <button className="secondary" type="button" onClick={regenerateSongFormLyricPages}>
                          按当前行数重新生成歌词投影页
                        </button>
                      </div>
                      {songFormNeedsPaginationRegeneration && (
                        <p className="lyric-pages-pending-note">
                          修改后需点击重新生成才会应用到现有分页。
                        </p>
                      )}
                      {unusedSongFormLyricIndexes.length > 0 && (
                        <div className="lyric-pages-warning">
                          <span>有未加入投影页的歌词</span>
                          <button className="secondary" type="button" onClick={regenerateSongFormLyricPages}>
                            重新生成分页
                          </button>
                        </div>
                      )}
                      <div className="lyric-style-compact-entry">
                        <div className="lyric-style-compact-copy">
                          <strong>
                            {currentSongFormLyricPage
                              ? `当前选中第 ${currentSongFormLyricPageIndex + 1} 页`
                              : "请先选择一页歌词"}
                          </strong>
                        </div>
                        <div className="lyric-style-compact-actions">
                          <button
                            className="compact-style-editor-toggle"
                            type="button"
                            onClick={() => setIsLyricStyleEditorOpen((value) => !value)}
                            disabled={!currentSongFormLyricPage}
                            aria-expanded={isLyricStyleEditorOpen}
                            title={
                              !currentSongFormLyricPage
                                ? "请先选择一页歌词"
                                : isLyricStyleEditorOpen
                                  ? "收起当前页位置和样式编辑面板"
                                  : "展开当前页位置和样式编辑面板"
                            }
                          >
                            {isLyricStyleEditorOpen ? "收起位置编辑" : "编辑当前页位置"}
                          </button>
                          <button
                            className={`song-wide-style-sync-toggle follow-position-toggle ${followFollowingLyricPosition ? "active" : ""}`}
                            type="button"
                            onClick={handleToggleFollowingLyricPosition}
                            disabled={!songForm.id || !currentSongFormLyricPage}
                            title={!songForm.id || !currentSongFormLyricPage ? "请先选择一页歌词" : "开启后，调整当前页位置或字号会同步到本歌曲所有歌词页"}
                          >
                            整首歌样式同步：{followFollowingLyricPosition ? "开" : "关"}
                          </button>
                        </div>
                      </div>
                      {isLyricStyleEditorOpen && currentSongFormLyricPage && (
                        <div className="lyric-style-editor-panel compact">
                          <div className="lyric-style-editor-toolbar">
                            <div className="lyric-style-editor-copy">
                              <strong>当前页样式设置</strong>
                              <span>{`当前选中第 ${currentSongFormLyricPageIndex + 1} 页`}</span>
                            </div>
                            <div className="lyric-style-editor-actions" hidden>
                              <button
                                className="apply-following-style-button"
                                type="button"
                                onClick={applyCurrentLyricPageStyleToAllSongPages}
                                disabled={!songForm.id || !currentSongFormLyricPage}
                                title={!songForm.id || !currentSongFormLyricPage ? "请先选择一页歌词" : "将当前页的位置和字号应用到本歌曲所有歌词页"}
                              >
                                应用样式到整首歌
                              </button>
                              {lyricStyleApplyMessage && (
                                <span className="lyric-style-apply-message">{lyricStyleApplyMessage}</span>
                              )}
                            </div>
                          </div>
                          <p className="follow-position-hint">开启后，调整当前页位置或字号会自动同步到本歌曲所有歌词页</p>
                          <div className="lyric-style-compact-grid">
                            <StyleFieldset
                              title="主歌词"
                              titleClassName="lyric-style-subtitle"
                              className="lyric-style-compact-card"
                              settings={currentSongFormPageLyricStyle.lyricMain}
                              onChange={(field, value) => updateCurrentLyricPageStyle("lyricMain", field, value)}
                              showPositionSliders
                              showVerticalPosition={false}
                              disabled={!currentSongFormLyricPage}
                            />
                            <StyleFieldset
                              title="下一句"
                              titleClassName="lyric-style-subtitle"
                              className="lyric-style-compact-card"
                              settings={currentSongFormPageLyricStyle.lyricNext}
                              onChange={(field, value) => updateCurrentLyricPageStyle("lyricNext", field, value)}
                              disabled={!currentSongFormLyricPage}
                            />
                          </div>
                        </div>
                      )}
                      <div className="lyric-pages-list">
                        {songFormLyrics.length > 0 ? (
                          songFormLyricPages.map((page, pageIndex) => {
                            const pageLines = page.lineIndexes
                              .map((lineIndex) => songFormLyrics[lineIndex] || "")
                              .filter(Boolean);
                            const pageSideImage = normalizeLyricSideImage(page.sideImage);
                            const hasPageSideImage = pageSideImage.enabled && Boolean(pageSideImage.url);
                            const pageNumberLabel = String(pageIndex + 1).padStart(2, "0");
                            const isPreviewPage =
                              previewState.mode === "lyric" &&
                              previewState.songId === songForm.id &&
                              previewState.lyricPageIndex === pageIndex;
                            const isProgramPage =
                              projectionMode === "lyric" &&
                              projectedSongId === songForm.id &&
                              currentLyricPageIndex === pageIndex;
                            const cardClassName = [
                              "lyric-page-card",
                              isPreviewPage ? "is-preview" : "",
                              isProgramPage ? "is-program" : ""
                            ].filter(Boolean).join(" ");

                            return (
                              <div
                                key={page.id || `page-${pageIndex}`}
                                className={cardClassName}
                                onClick={() => selectLyricPageForPreview(songForm.id, pageIndex, page.lineIndexes, pageLines)}
                              >
                                <div className="lyric-page-index">{pageNumberLabel}</div>
                                <div className="lyric-page-content">
                                  <div className="lyric-page-lines compact-lines">
                                    {pageLines.map((line, lineOffset) => (
                                      <span
                                        key={`${page.id || pageIndex}-${page.lineIndexes[lineOffset] ?? lineOffset}`}
                                        className="lyric-page-line compact-line-text"
                                      >
                                        {line}
                                        {lineOffset < pageLines.length - 1 ? (
                                          <span className="lyric-page-separator"> / </span>
                                        ) : null}
                                      </span>
                                    ))}
                                    {hasPageSideImage && <span className="lyric-page-inline-tag">图</span>}
                                  </div>
                                </div>
                                <div className="lyric-page-item-actions compact-actions">
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      console.log("[lyric project click]", JSON.stringify({
                                        pageIndex,
                                        lineIndexes: page?.lineIndexes,
                                        lineCount: page?.lineIndexes?.length,
                                        pageLines,
                                        pageLinesCount: Array.isArray(pageLines) ? pageLines.length : null
                                      }));
                                      projectLyricPage(getEditableSong(getSongById(songForm.id)), pageIndex, page.lineIndexes, pageLines);
                                    }}
                                  >
                                    投影
                                  </button>
                                  <button
                                    className="secondary"
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openLyricPageEditor(pageIndex);
                                    }}
                                    aria-label={`编辑第 ${pageIndex + 1} 页`}
                                  >
                                    编
                                  </button>
                                  <button
                                    className="secondary"
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      moveLyricPage(pageIndex, -1);
                                    }}
                                    disabled={pageIndex === 0}
                                    aria-label={`上移第 ${pageIndex + 1} 页`}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    className="secondary"
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      moveLyricPage(pageIndex, 1);
                                    }}
                                    disabled={pageIndex === songFormLyricPages.length - 1}
                                    aria-label={`下移第 ${pageIndex + 1} 页`}
                                  >
                                    ↓
                                  </button>
                                  <button
                                    className="secondary danger"
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      deleteLyricPage(pageIndex);
                                    }}
                                    aria-label={`删除第 ${pageIndex + 1} 页`}
                                  >
                                    删
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <p className="empty-note">请点击“修改歌曲”并输入至少一句歌词。</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="empty-note">保存歌曲后可以按页预览和投影。</p>
                  )}
                </section>

                <section className="editor-card voice-follow-card">
                  <div className="voice-follow-header">
                    <div>
                      <h3>语音跟随</h3>
                      <p>离线识别 / 模拟识别 / 唱歌容错</p>
                    </div>
                    <span className={`voice-status-pill ${voiceStatus.className}`}>
                      {voiceHeaderStatusLabel}
                    </span>
                  </div>

                  <div className="voice-follow-actions">
                    <button
                      className="small-action"
                      onClick={isVoiceRunning ? stopOfflineVoiceRecognition : startOfflineVoiceRecognition}
                      disabled={isVoiceStartPending && !isVoiceRunning}
                    >
                      {voiceStartButtonLabel}
                    </button>
                    {!isVoiceRunning ? (
                      <button
                        className="small-action secondary"
                        onClick={stopOfflineVoiceRecognition}
                        disabled={!isVoiceBusy}
                      >
                        停止识别
                      </button>
                    ) : null}
                    <button
                      className="small-action secondary"
                      type="button"
                      onClick={() => updateCurrentSongVoiceGrammar(selectedSong)}
                    >
                      更新当前歌曲词库
                    </button>
                  </div>

                  <div className="voice-input-source-card voice-model-selector">
                    <div className="voice-input-source-header">
                      <strong>识别模型</strong>
                      <span>{voiceSelectedModelLabel}</span>
                    </div>

                    <div className="voice-input-mode-toggle" role="group" aria-label="识别模型">
                      <button
                        type="button"
                        className={voiceRecognitionModel === "vosk" ? "active" : ""}
                        onClick={() => handleVoiceRecognitionModelChange("vosk")}
                      >
                        Vosk 快速
                      </button>
                      <button
                        type="button"
                        className={voiceRecognitionModel === "sensevoice" ? "active" : ""}
                        onClick={() => handleVoiceRecognitionModelChange("sensevoice")}
                      >
                        SenseVoice 中文增强
                      </button>
                    </div>

                    {voiceRecognitionModelNotice && (
                      <p className="voice-input-feedback is-warning">{voiceRecognitionModelNotice}</p>
                    )}

                    <p className="voice-input-hint">
                      {voiceRecognitionModel === "sensevoice"
                        ? "SenseVoice 第一阶段使用开发环境本地模型，启动较慢属于正常现象。"
                        : "默认继续使用现有 Vosk 快速模式，不会替换原来的识别入口。"}
                    </p>
                  </div>

                  <div className="voice-input-source-card">
                    <div className="voice-input-source-header">
                      <strong>识别来源</strong>
                      <span>
                        {voiceInputMode === "mixer" ? "使用指定输入设备识别" : "保持原电脑默认输入方式"}
                      </span>
                    </div>

                    <div className="voice-input-mode-toggle" role="group" aria-label="识别来源">
                      <button
                        type="button"
                        className={voiceInputMode === "computer" ? "active" : ""}
                        onClick={() => handleVoiceInputModeChange("computer")}
                      >
                        电脑麦克风
                      </button>
                      <button
                        type="button"
                        className={voiceInputMode === "mixer" ? "active" : ""}
                        onClick={() => handleVoiceInputModeChange("mixer")}
                      >
                        调音台输入
                      </button>
                    </div>

                    {voiceInputMode === "mixer" && (
                      <>
                        <label className="voice-device-label" htmlFor="mixer-input-device-select">
                          调音台设备
                        </label>
                        <div className="voice-device-row">
                          <select
                            id="mixer-input-device-select"
                            value={selectedMixerInputDeviceIndex ?? ""}
                            onChange={(event) => handleMixerInputDeviceChange(event.target.value)}
                          >
                            <option value="">选择输入设备</option>
                            {mixerInputDevices.map((device) => (
                              <option key={device.index} value={device.index}>
                                {`${device.name}${device.isDefault ? "（系统默认）" : ""}${device.hostapi ? ` · ${device.hostapi}` : ""}`}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="small-action secondary"
                            onClick={() => refreshVoiceInputDevices()}
                            disabled={isRefreshingVoiceInputDevices}
                          >
                            {isRefreshingVoiceInputDevices ? "刷新中" : "刷新"}
                          </button>
                        </div>
                      </>
                    )}

                    {voiceInputStatusMessage && (
                      <p
                        className={[
                          "voice-input-feedback",
                          voiceInputNotice.tone === "error" || isSelectedMixerInputDeviceMissing
                            ? "is-error"
                            : voiceInputNotice.tone === "warning"
                              ? "is-warning"
                              : "is-info"
                        ].join(" ")}
                      >
                        {voiceInputStatusMessage}
                      </p>
                    )}

                    <p className="voice-input-hint">
                      {voiceInputMode === "mixer"
                        ? "建议从调音台 AUX / GROUP / DIRECT OUT 单独输出一路人声到 USB 声卡，再选择对应输入设备。"
                        : "电脑麦克风模式会继续使用原来的默认输入方式，不会替换现有识别逻辑。"}
                    </p>
                  </div>

                  <div className="rhythm-speed-control" role="group" aria-label="背景律动速度">
                    <span className="rhythm-speed-label">背景律动</span>
                    {[
                      ["off", "关"],
                      ["slow", "慢"],
                      ["medium", "中"],
                      ["fast", "快"]
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={`rhythm-speed-button ${lyricRhythmSpeed === value ? "is-active" : "secondary"}`}
                        onClick={() => setLyricRhythmSpeed(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="voice-follow-controls">
                    <label className="switch-small">
                      识别语言
                      <select
                        className="compact-select"
                        value={voiceLanguageMode}
                        onChange={(event) => {
                          const nextMode = event.target.value;
                          setVoiceLanguageMode(nextMode);
                          const nextLanguage = nextMode === "auto" ? detectSongLanguage(selectedSong) : nextMode;
                          updateCurrentSongVoiceGrammar(selectedSong, { language: nextLanguage });
                        }}
                      >
                        <option value="auto">自动</option>
                        <option value="zh">中文</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <label className="switch-small">
                      使用限定词库
                      <input
                        type="checkbox"
                        checked={useSongVoiceGrammar}
                        onChange={(event) => {
                          const enabled = event.target.checked;
                          setUseSongVoiceGrammar(enabled);
                          updateCurrentSongVoiceGrammar(selectedSong, { enabled });
                        }}
                      />
                    </label>
                    <label className="switch-small">
                      自动跟随
                      <input
                        type="checkbox"
                        checked={autoFollowEnabled}
                        onChange={(event) => {
                          setAutoFollowEnabled(event.target.checked);
                          setVoiceFollowMode(event.target.checked ? "auto" : "manual");
                          resetVoiceConfirmation();
                        }}
                      />
                    </label>

                    <label className="switch-small">
                      混响容错
                      <input
                        type="checkbox"
                        checked={reverbToleranceEnabled}
                        onChange={(event) => setReverbTolerance(event.target.checked)}
                      />
                    </label>

                    <label className="switch-small">
                      唱歌容错
                      <input
                        type="checkbox"
                        checked={singingToleranceEnabled}
                        onChange={(event) => {
                          setSingingToleranceEnabled(event.target.checked);
                          resetVoiceConfirmation();
                        }}
                      />
                    </label>

                    <label className="switch-small">
                      手动预览
                      <input
                        type="checkbox"
                        checked={voiceFollowMode === "manual"}
                        onChange={(event) => {
                          const nextMode = event.target.checked ? "manual" : "auto";
                          setVoiceFollowMode(nextMode);
                          setAutoFollowEnabled(nextMode === "auto");
                          resetVoiceConfirmation();
                        }}
                      />
                    </label>

                    <select
                      className="compact-select"
                      value={voiceFollowMode}
                      onChange={(event) => {
                        const nextMode = event.target.value;
                        setVoiceFollowMode(nextMode);
                        setAutoFollowEnabled(nextMode === "auto");
                        resetVoiceConfirmation();
                      }}
                    >
                      <option value="auto">自动投影</option>
                      <option value="manual">只预览</option>
                    </select>

                    <select
                      className="compact-select"
                      aria-label="连续确认次数"
                      value={consecutiveConfirmCount}
                      onChange={(event) => {
                        setConsecutiveConfirmCount(Number(event.target.value));
                        resetVoiceConfirmation();
                      }}
                    >
                      <option value={1}>确认 1 次</option>
                      <option value={2}>确认 2 次</option>
                      <option value={3}>确认 3 次</option>
                    </select>
                  </div>

                  <div className="voice-follow-input-row">
                    <input
                      className="voice-input"
                      value={recognizedText}
                      placeholder="输入模拟识别歌词..."
                      onChange={(event) => setRecognizedText(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          simulateVoiceRecognition();
                        }
                      }}
                    />
                    <button className="small-action" onClick={simulateVoiceRecognition}>识别</button>
                    <button className="small-action secondary" onClick={clearVoiceRecognition}>清空</button>
                  </div>

                  <div className="voice-follow-settings">
                    <div className="voice-threshold-row">
                      <span>匹配阈值</span>
                      <input
                        type="range"
                        min="0.35"
                        max="0.90"
                        step="0.01"
                        value={matchThreshold}
                        onChange={(event) => {
                          setMatchThreshold(Number(event.target.value));
                          resetVoiceConfirmation();
                        }}
                      />
                      <strong>{matchThreshold.toFixed(2)}</strong>
                    </div>
                    <p className="voice-threshold-hint">
                      普通环境建议 0.60；发音不标准/混响环境建议 0.45-0.50
                    </p>

                    <div className="voice-threshold-row">
                      <span>唱歌阈值</span>
                      <input
                        type="range"
                        min="0.30"
                        max="0.75"
                        step="0.01"
                        value={singingMatchThreshold}
                        onChange={(event) => {
                          setSingingMatchThreshold(Number(event.target.value));
                          resetVoiceConfirmation();
                        }}
                      />
                      <strong>{singingMatchThreshold.toFixed(2)}</strong>
                    </div>

                    <div className="voice-follow-controls">
                    <button
                      className="small-action secondary"
                      type="button"
                      onClick={() => {
                        setRecognitionBufferSeconds(0.5);
                        setPartialConfirmCount(1);
                        setSingingMatchThreshold(0.38);
                        setMinAutoProjectIntervalMs(300);
                        setVoiceBlockSize(1600);
                        recognitionBufferRef.current = [];
                        setRecognitionBufferText("");
                        resetVoiceConfirmation();
                      }}
                    >
                      快速跟随
                    </button>
                    <button
                      className="small-action secondary"
                      type="button"
                      onClick={() => {
                        setRecognitionBufferSeconds(1.0);
                        setPartialConfirmCount(2);
                        setSingingMatchThreshold(0.45);
                        setMinAutoProjectIntervalMs(600);
                        setVoiceBlockSize(4000);
                        recognitionBufferRef.current = [];
                        setRecognitionBufferText("");
                        resetVoiceConfirmation();
                      }}
                    >
                      稳定跟随
                    </button>
                    </div>

                    <div className="voice-follow-settings-row">
                      <label className="switch-small">
                        提前显示
                        <input
                          className="compact-number"
                          type="number"
                          min="0"
                          step="50"
                          value={nextLineAdvanceMs}
                          onChange={(event) => setNextLineAdvanceMs(Math.max(0, Number(event.target.value) || 0))}
                        />
                        ms
                      </label>
                      <label className="switch-small">
                        partial确认
                        <select
                          className="compact-select"
                          value={partialConfirmCount}
                          onChange={(event) => {
                            setPartialConfirmCount(Number(event.target.value));
                            resetVoiceConfirmation();
                          }}
                        >
                          <option value={1}>1 次</option>
                          <option value={2}>2 次</option>
                          <option value={3}>3 次</option>
                          <option value={4}>4 次</option>
                        </select>
                      </label>
                      <label className="switch-small">
                        识别缓冲
                        <input
                          className="compact-number"
                          type="number"
                          min="0.3"
                          max="3"
                          step="0.1"
                          value={recognitionBufferSeconds}
                          onChange={(event) => {
                            setRecognitionBufferSeconds(clampNumber(event.target.value, 0.3, 3, 0.6));
                            recognitionBufferRef.current = [];
                            setRecognitionBufferText("");
                            resetVoiceConfirmation();
                          }}
                        />
                        秒
                      </label>
                      <label className="switch-small">
                        最短间隔
                        <select
                          className="compact-select"
                          value={minAutoProjectIntervalMs}
                          onChange={(event) => setMinAutoProjectIntervalMs(Number(event.target.value))}
                        >
                          <option value={300}>300ms</option>
                          <option value={400}>400ms</option>
                          <option value={500}>500ms</option>
                          <option value={600}>600ms</option>
                          <option value={800}>800ms</option>
                          <option value={1000}>1000ms</option>
                        </select>
                      </label>
                      <label className="switch-small">
                        音频块
                        <select
                          className="compact-select"
                          value={voiceBlockSize}
                          onChange={(event) => setVoiceBlockSize(Number(event.target.value))}
                        >
                          <option value={1600}>1600</option>
                          <option value={2000}>2000</option>
                          <option value={4000}>4000</option>
                        </select>
                      </label>
                    </div>
                    <p className="voice-threshold-hint">
                      识别缓冲：现场快速跟随建议 0.5-0.8 秒。partial 确认越少越快，音频块调整需重启识别后生效。
                    </p>
                  </div>

                  <div className="voice-follow-status">
                    <div className="voice-grammar-panel">
                      <div className="voice-grammar-main">
                        <strong>
                          当前歌曲限定词库：{voiceGrammarStatus.songTitle || selectedSong?.title || "未选择歌曲"}
                        </strong>
                        <span>
                          {useSongVoiceGrammar
                            ? `${voiceGrammarStatus.message} · ${getVoiceLanguageLabel(voiceGrammarStatus.language || effectiveVoiceLanguage)} · ${voiceGrammarStatus.grammarSize || buildVoiceGrammarForSong(selectedSong, effectiveVoiceLanguage).length} 项`
                            : "普通识别模式"}
                        </span>
                        <span>当前选择模型：{voiceSelectedModelLabel}</span>
                        <span>当前运行模型：{voiceRuntimeModelLabel}</span>
                        <span>
                          识别语言：
                          {activeVoiceRecognitionModel === "sensevoice"
                            ? "SenseVoice 当前固定为中文"
                            : voiceLanguageMode === "auto"
                            ? `自动：当前判断为 ${getVoiceLanguageLabel(effectiveVoiceLanguage)}`
                            : getVoiceLanguageLabel(voiceLanguageMode)}
                        </span>
                        <span>当前识别来源：{getVoiceInputModeLabel(voiceRuntimeInputMode)}</span>
                        <span>当前输入设备：{voiceRuntimeInputDeviceName}</span>
                        <span>当前识别语言：{voiceDebugLanguage}</span>
                        <span>当前模型路径：{voiceDebugModelPath}</span>
                        <span>当前是否使用限定词库：{useSongVoiceGrammar ? "是" : "否"} · grammarSize {voiceDebugGrammarSize}</span>
                        <span>当前模型状态：{voiceStatusText}</span>
                      </div>
                    </div>

                    <div
                      className={[
                        "voice-match-summary",
                        voiceMatchResult && voiceMatchResult.score < (voiceMatchResult.threshold ?? matchThreshold) ? "is-warning" : "",
                        voiceStatus.available === false ? "is-error" : ""
                      ].filter(Boolean).join(" ")}
                    >
                      <p>当前片段：{voiceMatchResult?.recognizedText || recognizedText || "未识别"}</p>
                      <p>识别缓冲：{voiceMatchResult?.bufferText || recognitionBufferText || "暂无"}</p>
                      <p>
                        匹配：
                        {voiceMatchResult?.matchedIndex >= 0
                          ? `第 ${voiceMatchResult.matchedIndex + 1} 行 · 相似度 ${voiceMatchResult.score.toFixed(3)} / 阈值 ${(voiceMatchResult.threshold ?? matchThreshold).toFixed(2)}`
                          : "暂无匹配"}
                      </p>
                      {voiceMatchResult?.confirmationCount > 0 && (
                        <p>确认：{voiceMatchResult.confirmationCount}/{consecutiveConfirmCount}</p>
                      )}
                      {voiceMatchResult?.partialConfirmationCount > 0 && (
                        <p>partial 确认：{voiceMatchResult.partialConfirmationCount}/{partialConfirmCount}</p>
                      )}
                      <p>自动投影：{voiceMatchResult?.autoProjected ? "是" : "否"}</p>
                      <p>原因：{voiceMatchResult?.reason || "等待模拟识别"}</p>
                    </div>
                  </div>
                </section>

                <section className="editor-card music-sidebar-card">
                  <div className="sidebar-card-header">
                    <h3>背景音乐</h3>
                    <span>{isProjectorWindowOpen ? "仅投影屏播放" : "投影屏关闭时不发声"}</span>
                  </div>

                  <div className="music-sidebar-row">
                    <label className="file-button music-upload-button">
                      上传音乐
                      <input
                        type="file"
                        accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
                        onChange={handleSelectMusic}
                      />
                    </label>
                  </div>

                  <div className="music-file-name" title={musicState.fileName || "未选择音乐"}>
                    当前：{musicState.fileName || "未选择"}
                  </div>

                  <div className="music-sidebar-row">
                    <button
                      className={musicState.isPlaying ? "active-control" : "secondary"}
                      type="button"
                      onClick={handlePlayMusic}
                      disabled={!musicState.fileUrl || !isProjectorWindowOpen}
                    >
                      播放
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      onClick={handlePauseMusic}
                      disabled={!musicState.fileUrl || !musicState.isPlaying}
                    >
                      暂停
                    </button>
                  </div>

                  <div className="music-mode-grid">
                    <button
                      className={musicState.playMode === "loop" ? "music-mode-button active" : "music-mode-button"}
                      type="button"
                      onClick={() => handleMusicPlayModeChange("loop")}
                    >
                      循环
                    </button>
                    <button
                      className={musicState.playMode === "single" ? "music-mode-button active" : "music-mode-button"}
                      type="button"
                      onClick={() => handleMusicPlayModeChange("single")}
                    >
                      单曲
                    </button>
                    <button
                      className={musicState.playMode === "stop" ? "music-mode-button active" : "music-mode-button"}
                      type="button"
                      onClick={() => handleMusicPlayModeChange("stop")}
                    >
                      停止
                    </button>
                  </div>

                  <label className="music-volume-row">
                    <span>音量</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={Math.round((musicState.volume ?? defaultMusicState.volume) * 100)}
                      onChange={handleMusicVolumeChange}
                    />
                  </label>
                </section>

              </div>
            )}

            {activeResource === "slides" && !editSlide && (
              <section className="editor-card">
                <div className="editor-actions">
                  <div className="editor-title-stack">
                    <span className="editor-kicker">幻灯片</span>
                    <strong className="editor-title">当前项目还没有幻灯片标题</strong>
                    <span className="editor-subtitle">先创建一个标题，再在标题下添加内容页</span>
                  </div>
                  <button className="success" onClick={addSlideGroup}>+ 新建标题</button>
                </div>
              </section>
            )}

            {activeResource === "slides" && editSlide && (
              <section className="editor-card">
                <div className="editor-actions">
                  <div className="editor-title-stack">
                    <span className="editor-kicker">正在编辑幻灯片</span>
                    <strong className="editor-title">{selectedSlideGroup?.title || "未命名标题"}</strong>
                    <span className="editor-subtitle">{`第 ${editingSlideLocation.pageIndex + 1} 页 · ${editSlide.type || "自定义"}`}</span>
                  </div>
                  <div className="two-buttons">
                    <button onClick={projectCurrentSlide}>投影此页</button>
                    <button className="success" onClick={saveNow}>保存幻灯片</button>
                  </div>
                </div>

                <div className="segmented">
                  <button
                    className={slideEditMode === "selected" ? "active-control" : "secondary"}
                    onClick={() => selectSlideForEditing(currentSlideIndex, "selected")}
                  >
                    编辑选中页
                  </button>
                  <button
                    className={slideEditMode === "next" ? "active-control" : "secondary"}
                    onClick={() => selectSlideForEditing(
                      getAdjacentSlideIndexWithinGroup(liveSlideIndex, 1),
                      "next"
                    )}
                  >
                    编辑下一页
                  </button>
                </div>

                <label>幻灯片标题 / 主题</label>
                <input
                  value={selectedSlideGroup?.title || ""}
                  onChange={(e) => updateSelectedSlideGroupTitle(e.target.value)}
                />

                <label>类型</label>
                <select value={editSlide.type} onChange={(e) => updateSlide("type", e.target.value)}>
                  <option>通知公告</option>
                  <option>生日祝福</option>
                  <option>奉献说明</option>
                  <option>活动提醒</option>
                  <option>自定义</option>
                </select>

                <label>标题</label>
                <input value={editSlide.title} onChange={(e) => updateSlide("title", e.target.value)} />

                <label>内容</label>
                <textarea value={editSlide.content} onChange={(e) => updateSlide("content", e.target.value)} />

                <BackgroundPicker
                  title="幻灯片背景设置"
                  background={editSlide.background}
                  onImageSelect={(file) => handleBackgroundFile("slide", "image", file)}
                  onVideoSelect={(file) => handleBackgroundFile("slide", "video", file)}
                  onClear={() => updateBackground("slide", emptyBackground)}
                />

                <section className="slide-image-controls">
                  <div className="editor-actions compact">
                    <strong>图片</strong>
                  </div>
                  <div className="two-buttons">
                    <button className="secondary" onClick={handleSelectSlideImage}>选择图片</button>
                    <button className="secondary" onClick={clearSlideImage} disabled={!editSlide.image?.src}>删除图片</button>
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={editSlide.image?.visible !== false}
                      onChange={(event) => updateSlideImage({ visible: event.target.checked })}
                    />
                    显示图片
                  </label>
                  <div className="slide-image-control-row">
                    <span>X 位置</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={editSlide.image?.x ?? 50}
                      onChange={(event) => updateSlideImage({ x: Number(event.target.value) })}
                    />
                    <strong>{Math.round(editSlide.image?.x ?? 50)}</strong>
                  </div>
                  <div className="slide-image-control-row">
                    <span>Y 位置</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={editSlide.image?.y ?? 50}
                      onChange={(event) => updateSlideImage({ y: Number(event.target.value) })}
                    />
                    <strong>{Math.round(editSlide.image?.y ?? 50)}</strong>
                  </div>
                  <div className="slide-image-control-row">
                    <span>宽度</span>
                    <input
                      type="range"
                      min="5"
                      max="100"
                      value={editSlide.image?.width ?? 35}
                      onChange={(event) => updateSlideImage({ width: Number(event.target.value) })}
                    />
                    <strong>{Math.round(editSlide.image?.width ?? 35)}</strong>
                  </div>
                  <div className="slide-image-control-row">
                    <span>透明度</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={editSlide.image?.opacity ?? 1}
                      onChange={(event) => updateSlideImage({ opacity: Number(event.target.value) })}
                    />
                    <strong>{(editSlide.image?.opacity ?? 1).toFixed(2)}</strong>
                  </div>
                </section>

                <div className="two-buttons">
                  <button className="secondary" onClick={addSlide}>+ 新增页</button>
                  <button className="danger" onClick={deleteSlide}>删除页</button>
                </div>

                <section className="nested-editor-card">
                  <div className="editor-actions compact">
                    <strong>幻灯片显示与文字样式</strong>
                  </div>
                  <label>幻灯片显示方式</label>
                  <select
                    value={slideDisplayMode}
                    onChange={(event) => setSlideDisplayMode(getSavedSlideDisplayMode(event.target.value))}
                  >
                    <option value="titleAndContent">标题 + 内容</option>
                    <option value="titleOnly">只显示标题</option>
                    <option value="contentOnly">只显示内容</option>
                  </select>
                  <StyleFieldset
                    title="幻灯片标题"
                    settings={editSlide.style.slideTitle}
                    onChange={(field, value) => updateSlideTextStyle("slideTitle", field, value)}
                  />
                  <StyleFieldset
                    title="幻灯片内容"
                    settings={editSlide.style.slideContent}
                    onChange={(field, value) => updateSlideTextStyle("slideContent", field, value)}
                  />
                </section>
              </section>
            )}

            {activeResource === "countdown" && (
              <section className="editor-card">
                <div className="editor-actions">
                  <div className="editor-title-stack">
                    <span className="editor-kicker">正在编辑倒计时</span>
                    <strong className="editor-title">{countdownSettings.mode === "target" ? "目标时间倒计时" : "时长倒计时"}</strong>
                    <span className="editor-subtitle">状态：{countdownStatusLabel}</span>
                  </div>
                  <button onClick={projectCountdown}>投影倒计时</button>
                </div>

                <label>模式</label>
                <select
                  value={countdownSettings.mode}
                  onChange={(event) => updateCountdownSetting("mode", event.target.value)}
                >
                  <option value="duration">按时长倒计时</option>
                  <option value="target">按目标时间倒计时</option>
                </select>

                {countdownSettings.mode === "duration" && (
                  <>
                    <label>分钟数</label>
                    <select
                      value={countdownSettings.durationPreset}
                      onChange={(event) => updateCountdownSetting("durationPreset", event.target.value)}
                    >
                      <option value="5">5 分钟</option>
                      <option value="10">10 分钟</option>
                      <option value="custom">自定义分钟数</option>
                    </select>

                    {countdownSettings.durationPreset === "custom" && (
                      <input
                        type="number"
                        min="1"
                        value={countdownSettings.customMinutes}
                        onChange={(event) => updateCountdownSetting("customMinutes", event.target.value)}
                      />
                    )}
                  </>
                )}

                {countdownSettings.mode === "target" && (
                  <>
                    <label>目标时间</label>
                    <input
                      type="time"
                      value={countdownSettings.targetTime}
                      onChange={(event) => updateCountdownSetting("targetTime", event.target.value)}
                    />
                  </>
                )}

                <div className="status-box">
                  <strong>状态：{countdownStatusLabel}</strong>
                  <p>剩余时间：{countdownRemainingText}</p>
                </div>

                <div className="two-buttons">
                  <button className="success" onClick={startCountdown}>开始</button>
                  <button className="secondary" onClick={pauseCountdown}>暂停</button>
                  <button className="secondary" onClick={resetCountdown}>重置</button>
                  <button className="secondary" onClick={showBlankProjection}>空白页</button>
                </div>

                <BackgroundPicker
                  title="倒计时背景设置"
                  background={countdownSettings.background}
                  onImageSelect={(file) => handleBackgroundFile("countdown", "image", file)}
                  onVideoSelect={(file) => handleBackgroundFile("countdown", "video", file)}
                  onClear={() => updateBackground("countdown", emptyBackground)}
                />
              </section>
            )}
          </div>
        </aside>
      </main>

      {editingLyricPage && (
        <div className="modal-backdrop" onClick={closeLyricPageEditor}>
          <section className="modal-panel lyric-page-editor-modal" onClick={(event) => event.stopPropagation()}>
            <header className="modal-header">
              <div className="editor-title-stack">
                <span className="editor-kicker">歌词投影页</span>
                <strong className="editor-title">
                  {editingLyricPage.isNew ? "新增歌词页" : `编辑第 ${editingLyricPage.pageIndex + 1} 页`}
                </strong>
                <span className="editor-subtitle">勾选这一页需要显示的歌词行，建议 1-4 句。</span>
              </div>
              <button className="modal-close" type="button" aria-label="关闭" onClick={closeLyricPageEditor}>
                ×
              </button>
            </header>

            <div className="modal-body">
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

              <section className="lyric-page-side-image-card">
                <div className="lyric-side-image-header">
                  <div>
                    <strong>本页右侧图片</strong>
                    <p>本页图片优先；如果本页未设置，则回退到歌曲级图片。</p>
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={lyricPageDraftSideImage.enabled}
                    onChange={(event) => updateLyricPageDraftSideImage({ enabled: event.target.checked })}
                  />
                  本页显示右侧图片
                </label>

                <div className="side-image-actions">
                  <label className="file-button">
                    选择图片
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        handleLyricPageSideImageFile(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => updateLyricPageDraftSideImage({ enabled: false, url: "", name: "", filePath: "" })}
                  >
                    清除本页图片
                  </button>
                </div>

                <p className="side-image-name">
                  当前图片：{lyricPageDraftSideImage.name || "未设置"}
                </p>

                <div className="side-image-preview">
                  {lyricPageDraftSideImage.url ? (
                    <img
                      src={lyricPageDraftSideImage.url}
                      alt=""
                      style={{ objectFit: lyricPageDraftSideImage.objectFit }}
                    />
                  ) : (
                    <span>未上传图片</span>
                  )}
                </div>

                <div className="side-image-range-grid">
                  <label>
                    图片宽度：{lyricPageDraftSideImage.widthPercent}%
                    <input
                      type="range"
                      min="10"
                      max="60"
                      step="1"
                      value={lyricPageDraftSideImage.widthPercent}
                      onChange={(event) => updateLyricPageDraftSideImage({ widthPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片高度：{lyricPageDraftSideImage.heightPercent}%
                    <input
                      type="range"
                      min="20"
                      max="100"
                      step="1"
                      value={lyricPageDraftSideImage.heightPercent}
                      onChange={(event) => updateLyricPageDraftSideImage({ heightPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片横向位置：{lyricPageDraftSideImage.xPercent}%
                    <input
                      type="range"
                      min="50"
                      max="95"
                      step="1"
                      value={lyricPageDraftSideImage.xPercent}
                      onChange={(event) => updateLyricPageDraftSideImage({ xPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片纵向位置：{lyricPageDraftSideImage.yPercent}%
                    <input
                      type="range"
                      min="10"
                      max="90"
                      step="1"
                      value={lyricPageDraftSideImage.yPercent}
                      onChange={(event) => updateLyricPageDraftSideImage({ yPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片适配
                    <select
                      value={lyricPageDraftSideImage.objectFit}
                      onChange={(event) => updateLyricPageDraftSideImage({ objectFit: event.target.value })}
                    >
                      <option value="contain">contain</option>
                      <option value="cover">cover</option>
                    </select>
                  </label>
                </div>

                <p className="storage-note">
                  图片已保存到 user-data/backgrounds，本地数据只保存文件路径，性能更稳定。
                </p>
                {isLegacyInlineImageUrl(lyricPageDraftSideImage.url) && (
                  <p className="storage-note">
                    当前图片为旧版内嵌图片，重新选择图片后会自动转为本地文件保存。
                  </p>
                )}
              </section>
            </div>

            <footer className="modal-footer">
              <button className="secondary" type="button" onClick={closeLyricPageEditor}>取消</button>
              <button className="success" type="button" onClick={saveLyricPageEditor}>保存</button>
            </footer>
          </section>
        </div>
      )}

      {showSongEditModal && activeResource === "songs" && (
        <aside className="song-edit-drawer">
          <header className="song-edit-drawer-header">
            <div className="editor-title-stack">
              <span className="editor-kicker">{songForm.id ? "正在编辑歌曲" : "添加歌曲"}</span>
              <strong className="editor-title">{songForm.title || "未命名"}</strong>
              <span className="editor-subtitle">{songForm.tag || "未分类"} · {songForm.duration || "--:--"}</span>
              {isOfferingTemplateSong && <span className="template-badge">奉献诗歌模板</span>}
            </div>
            <button
              className="modal-close"
              type="button"
              aria-label="关闭"
              onClick={() => setShowSongEditModal(false)}
            >
              ×
            </button>
          </header>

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

              <section className="drawer-section lyric-side-image-card">
                <div className="lyric-side-image-header">
                  <div>
                    <strong>{isOfferingTemplateSong ? "奉献模板设置" : "歌词页右侧图片"}</strong>
                    <p>
                      {isOfferingTemplateSong
                        ? "奉献模板默认使用左侧歌词 + 右侧图片布局。本页未单独设置图片时，会使用这里的模板图片。"
                        : "开启后，歌词页会使用左侧歌词 + 右侧图片布局。"}
                    </p>
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={songFormLyricSideImage.enabled}
                    onChange={(event) => updateSongLyricSideImage({ enabled: event.target.checked })}
                  />
                  {isOfferingTemplateSong ? "启用奉献模板右侧图片" : "显示右侧图片"}
                </label>

                <div className="side-image-actions">
                  <label className="file-button">
                    选择图片
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        handleSongLyricSideImageFile(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => updateSongLyricSideImage({ enabled: false, url: "", name: "", filePath: "" })}
                  >
                    {isOfferingTemplateSong ? "清除奉献模板图片" : "清除图片"}
                  </button>
                </div>

                <p className="side-image-name">
                  当前图片：{songFormLyricSideImage.name || "未设置"}
                </p>

                <div className="side-image-preview">
                  {songFormHasLyricSideImage ? (
                    <img
                      src={songFormLyricSideImage.url}
                      alt=""
                      style={{ objectFit: songFormLyricSideImage.objectFit }}
                    />
                  ) : (
                    <span>未上传图片</span>
                  )}
                </div>

                <div className="side-image-range-grid">
                  <label>
                    图片宽度：{songFormLyricSideImage.widthPercent}%
                    <input
                      type="range"
                      min="10"
                      max="60"
                      step="1"
                      value={songFormLyricSideImage.widthPercent}
                      onChange={(event) => updateSongLyricSideImage({ widthPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片高度：{songFormLyricSideImage.heightPercent}%
                    <input
                      type="range"
                      min="20"
                      max="100"
                      step="1"
                      value={songFormLyricSideImage.heightPercent}
                      onChange={(event) => updateSongLyricSideImage({ heightPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片横向位置：{songFormLyricSideImage.xPercent}%
                    <input
                      type="range"
                      min="50"
                      max="95"
                      step="1"
                      value={songFormLyricSideImage.xPercent}
                      onChange={(event) => updateSongLyricSideImage({ xPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片纵向位置：{songFormLyricSideImage.yPercent}%
                    <input
                      type="range"
                      min="10"
                      max="90"
                      step="1"
                      value={songFormLyricSideImage.yPercent}
                      onChange={(event) => updateSongLyricSideImage({ yPercent: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    图片适配
                    <select
                      value={songFormLyricSideImage.objectFit}
                      onChange={(event) => updateSongLyricSideImage({ objectFit: event.target.value })}
                    >
                      <option value="contain">contain</option>
                      <option value="cover">cover</option>
                    </select>
                  </label>
                </div>

                <p className="storage-note">
                  图片已保存到 user-data/backgrounds，本地数据只保存文件路径，性能更稳定。
                </p>
                {isLegacyInlineImageUrl(songFormLyricSideImage.url) && (
                  <p className="storage-note">
                    当前图片为旧版内嵌图片，重新选择图片后会自动转为本地文件保存。
                  </p>
                )}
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

          <footer className="song-edit-drawer-footer">
            <button className="success" type="button" onClick={saveSong}>保存歌曲</button>
            <button className="danger" type="button" onClick={deleteSong} disabled={!songForm.id}>删除歌曲</button>
            <button className="secondary" type="button" onClick={() => setShowSongEditModal(false)}>
              关闭
            </button>
          </footer>
        </aside>
      )}

      {showJiyanPanel && (
        <div className="modal-backdrop" onClick={() => setShowJiyanPanel(false)}>
          <section className="modal-panel" onClick={(event) => event.stopPropagation()}>
            <header className="modal-header">
              <div className="editor-title-stack">
                <span className="editor-kicker">外部诗歌库</span>
                <strong className="editor-title">从诗歌库搜索添加</strong>
                <span className="editor-subtitle">搜索歌名、作者或歌词片段，添加到现有歌曲库</span>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="关闭"
                onClick={() => setShowJiyanPanel(false)}
              >
                ×
              </button>
            </header>

            <div className="modal-body">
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

            <footer className="modal-footer">
              <button className="secondary" type="button" onClick={() => setShowJiyanPanel(false)}>
                关闭
              </button>
            </footer>
          </section>
        </div>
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
          <button className="secondary" onClick={showBlankProjection}>空白页</button>
          <button className={projectionPausedByBlank ? "success" : "secondary"} onClick={sendPreviewToProjection}>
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
          <button
            className={isProjectorWindowOpen ? "active-control" : "secondary"}
            onClick={toggleProjectorWindow}
            disabled={isProjectorWindowPending}
          >
            {isProjectorWindowPending ? "处理中…" : isProjectorWindowOpen ? "关闭投影屏" : "打开投影屏"}
            <span className="button-hotkey">F4</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
