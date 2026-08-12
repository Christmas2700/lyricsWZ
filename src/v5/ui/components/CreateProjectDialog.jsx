import { useEffect, useEffectEvent } from "react";

export default function CreateProjectDialog({
  isOpen,
  projectName,
  isCreating,
  onProjectNameChange,
  onConfirm,
  onCancel
}) {
  const trimmedName = projectName.trim();
  const requestCancel = useEffectEvent(onCancel);

  useEffect(() => {
    if (!isOpen || isCreating) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        requestCancel();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isCreating]);

  if (!isOpen) return null;

  function handleSubmit(event) {
    event.preventDefault();
    if (!trimmedName || isCreating) return;
    onConfirm(trimmedName);
  }

  return (
    <div
      className="project-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isCreating) {
          onCancel();
        }
      }}
    >
      <section
        className="project-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
      >
        <h2 id="create-project-title">新建项目</h2>
        <p>输入项目名称，创建后会显示在项目列表中。</p>
        <form onSubmit={handleSubmit}>
          <label htmlFor="create-project-name">项目名称</label>
          <input
            id="create-project-name"
            autoFocus
            value={projectName}
            onChange={(event) => onProjectNameChange(event.target.value)}
            placeholder="请输入项目名称"
          />
          {!trimmedName && <span className="project-dialog-hint">请输入项目名称</span>}
          <div className="project-dialog-actions">
            <button
              className="secondary"
              type="button"
              disabled={isCreating}
              onClick={onCancel}
            >
              取消
            </button>
            <button
              className="success"
              type="submit"
              disabled={isCreating || !trimmedName}
            >
              {isCreating ? "创建中..." : "确认创建"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
