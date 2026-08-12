import { useEffect, useEffectEvent, useState } from "react";

function formatUpdatedAt(value) {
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

export default function ProjectHome({
  onCreateProject,
  onOpenProject,
  onRenameProject
}) {
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [projectName, setProjectName] = useState("新项目");
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [statusText, setStatusText] = useState("");

  async function refreshProjects() {
    if (!window.electronAPI?.listProjects) {
      setProjects([]);
      setStatusText("当前运行环境不支持项目管理。");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const result = await window.electronAPI.listProjects();
    setProjects(result?.projects || []);
    setStatusText(result?.ok === false ? result.message || "读取项目列表失败。" : "");
    setIsLoading(false);
  }

  const refreshProjectsInEffect = useEffectEvent(() => {
    refreshProjects().catch((error) => {
      setStatusText(error.message || "读取项目列表失败。");
      setIsLoading(false);
    });
  });

  useEffect(() => {
    const timer = window.setTimeout(refreshProjectsInEffect, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleCreateProject(event) {
    event.preventDefault();
    const name = projectName.trim() || "新项目";
    setIsCreating(true);
    setStatusText("正在创建项目…");
    try {
      await onCreateProject(name);
    } catch (error) {
      setStatusText(error.message || "创建项目失败。");
      setIsCreating(false);
    }
  }

  async function handleOpenProject(projectId) {
    setStatusText("正在打开项目…");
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

    setStatusText("正在更新项目名称…");
    try {
      const updatedProject = await onRenameProject(project.id, nextName);
      setProjects((oldProjects) =>
        oldProjects.map((candidate) =>
          candidate.id === project.id ? { ...candidate, ...updatedProject } : candidate
        )
      );
      setEditingProjectId(null);
      setStatusText("");
    } catch (error) {
      setStatusText(error.message || "更新项目名称失败。");
    }
  }

  return (
    <div className="app project-home-page">
      <main className="project-home-shell">
        <section className="project-home-header">
          <div>
            <h1>歌词投影控制台</h1>
            <p>请选择一个项目，或新建项目</p>
          </div>
          <form className="project-create-form" onSubmit={handleCreateProject}>
            <input
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="项目名称"
              aria-label="项目名称"
            />
            <button className="success" type="submit" disabled={isCreating}>
              {isCreating ? "创建中…" : "新建项目"}
            </button>
          </form>
        </section>

        {statusText && <p className="project-status-note">{statusText}</p>}

        <section className="project-grid" aria-label="项目列表">
          {isLoading && <div className="project-empty-state">正在读取项目…</div>}

          {!isLoading && projects.length === 0 && (
            <div className="project-empty-state">还没有项目，创建一个项目后即可进入主控制台。</div>
          )}

          {!isLoading && projects.map((project) => {
            const isEditing = editingProjectId === project.id;

            return (
              <article
                key={project.id}
                className="project-card"
                onClick={() => {
                  if (!isEditing) {
                    handleOpenProject(project.id);
                  }
                }}
              >
                <button className="project-cover" type="button" title="默认项目封面">
                  {getProjectInitial(project.name)}
                </button>
                <div className="project-card-content">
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
                    <div className="project-title-row">
                      <strong className="project-name">{project.name || "未命名项目"}</strong>
                      <button
                        className="secondary small-button"
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          startRename(project);
                        }}
                      >
                        编辑名称
                      </button>
                    </div>
                  )}
                  <span>最后修改：{formatUpdatedAt(project.updatedAt)}</span>
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
