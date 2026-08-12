import { PreviewOutput as PreviewOutputFrame } from "../../outputs/PreviewOutput.jsx";
import { ProgramOutput as ProgramOutputFrame } from "../../outputs/ProgramOutput.jsx";
import { ProjectionOutput as ProjectionOutputFrame } from "../../outputs/ProjectionOutput.jsx";
import { PreviewOutput } from "./PreviewOutput.jsx";
import { ProgramOutput } from "./ProgramOutput.jsx";
import { ProjectionOutput } from "./ProjectionOutput.jsx";
import { PreviewPositionEditor } from "./PreviewPositionEditor.jsx";

export function OutputWorkspace({
  output = "program",
  viewport,
  stageSnapshot,
  previewStageSnapshot,
  programStageSnapshot,
  projectionDisplayStatus,
  hasSuccessfulProjectionOutput = false,
  previewPositionEditing = false,
  selectedPreviewNodeId = null,
  editingPreviewNodeId = null,
  previewTextMeasureRevision = 0,
  onPreviewPositionEditToggle,
  onPreviewPositionSelectionChange,
  onPreviewPositionDragStart,
  onPreviewPositionChange,
  onPreviewPositionDragEnd,
  onPreviewTextEditStart,
  onPreviewTextInput,
  onPreviewTextEditEnd,
  onPreviewTextEditCancel,
  onPreviewElementGeometryChange,
  onPreviewElementGeometryEnd,
  onAddProjectionImages,
  projectionImageScope = "page",
  onProjectionImageScopeChange,
  canUseSongGlobalImageScope = false,
  onSyncSelectedImageToSong,
  canSyncSelectedImageToSong = false,
  onDeleteSelectedImage,
  canDeleteSelectedImage = false,
  rhythmSettings,
  previewRhythmSettings,
  programRhythmSettings,
  onProjectionContentCommitted,
  outputSettings,
  className = ""
}) {
  if (output === "projection") {
    return (
      <ProjectionOutputFrame viewport={viewport} outputSettings={outputSettings}>
        <ProjectionOutput
          stageSnapshot={stageSnapshot}
          rhythmSettings={programRhythmSettings ?? rhythmSettings}
          onContentCommitted={onProjectionContentCommitted}
        />
      </ProjectionOutputFrame>
    );
  }

  if (output === "preview") {
    return (
      <section className="fixed-output-workspace" data-layout-role="fixed-output-workspace">
        <PreviewOutputFrame className={className} viewport={viewport} outputSettings={outputSettings}>
          <PreviewOutput
            stageSnapshot={stageSnapshot}
            rhythmSettings={previewRhythmSettings ?? rhythmSettings}
          />
        </PreviewOutputFrame>
      </section>
    );
  }

  if (output === "console") {
    const projectionIsConnected = projectionDisplayStatus?.connected === true;
    const showProjectionContent = projectionIsConnected && hasSuccessfulProjectionOutput;
    const projectionEmptyState = projectionDisplayStatus?.detecting
      ? {
          title: "正在检测投影屏幕",
          detail: "请稍候"
        }
      : !projectionIsConnected
        ? {
            title: "未连接投影屏幕",
            detail: "连接第二显示器后可发送投影内容"
          }
        : {
            title: "投影屏幕已连接，等待发送内容",
            detail: "选择预览内容后发送到投影"
          };
    return (
      <section
        className="fixed-output-workspace console-output-workspace"
        data-layout-role="fixed-output-workspace"
      >
        <article className="console-output-panel preview-output-panel" data-output-pane="preview">
          <header className="console-output-panel-header">
            <strong>Preview 预览</strong>
            <div className="preview-position-editor-actions">
              <span>发送预览</span>
              <div className="projection-image-scope" role="group" aria-label="图片作用范围">
                <button
                  className={`secondary small-button ${projectionImageScope === "page" ? "is-active" : ""}`}
                  type="button"
                  aria-pressed={projectionImageScope === "page"}
                  onClick={() => onProjectionImageScopeChange?.("page")}
                >当前页面</button>
                <button
                  className={`secondary small-button ${projectionImageScope === "song-global" ? "is-active" : ""}`}
                  type="button"
                  aria-pressed={projectionImageScope === "song-global"}
                  disabled={!canUseSongGlobalImageScope}
                  onClick={() => onProjectionImageScopeChange?.("song-global")}
                >整首歌曲</button>
              </div>
              <button className="secondary small-button" type="button" onClick={onAddProjectionImages}>添加图片</button>
              <button
                className="secondary small-button"
                type="button"
                disabled={!canSyncSelectedImageToSong}
                onClick={onSyncSelectedImageToSong}
              >同步整首歌</button>
              <button className="secondary small-button" type="button" disabled={!canDeleteSelectedImage} onClick={onDeleteSelectedImage}>删除所选图片</button>
              <button
                className={[
                  "secondary",
                  "small-button",
                  "preview-position-edit-toggle",
                  previewPositionEditing ? "is-active" : ""
                ].filter(Boolean).join(" ")}
                type="button"
                aria-pressed={previewPositionEditing}
                onClick={onPreviewPositionEditToggle}
              >
                位置编辑
              </button>
            </div>
          </header>
          <div className="console-output-stage-slot">
            <div className="console-output-stage-frame">
              <PreviewPositionEditor
                enabled={previewPositionEditing}
                stageSnapshot={previewStageSnapshot ?? stageSnapshot}
                selectedNodeId={selectedPreviewNodeId}
                editingNodeId={editingPreviewNodeId}
                measureRevision={previewTextMeasureRevision}
                onSelectionChange={onPreviewPositionSelectionChange}
                onDragStart={onPreviewPositionDragStart}
                onPositionChange={onPreviewPositionChange}
                onDragEnd={onPreviewPositionDragEnd}
                onEditStart={onPreviewTextEditStart}
                onTextInput={onPreviewTextInput}
                onEditEnd={onPreviewTextEditEnd}
                onEditCancel={onPreviewTextEditCancel}
                onElementGeometryChange={onPreviewElementGeometryChange}
                onElementGeometryEnd={onPreviewElementGeometryEnd}
              >
                {({ nodeInteraction, stageOverlay }) => (
                  <PreviewOutputFrame
                    className={className}
                    viewport={viewport}
                    outputSettings={outputSettings}
                    stageOverlay={stageOverlay}
                  >
                    <PreviewOutput
                      stageSnapshot={previewStageSnapshot ?? stageSnapshot}
                      rhythmSettings={previewRhythmSettings ?? rhythmSettings}
                      nodeInteraction={nodeInteraction}
                    />
                  </PreviewOutputFrame>
                )}
              </PreviewPositionEditor>
            </div>
          </div>
        </article>

        <article className="console-output-panel projection-output-panel" data-output-pane="projection">
          <header className="console-output-panel-header">
            <strong>Projection 投影</strong>
            <span>{showProjectionContent ? "正在输出" : projectionEmptyState.title}</span>
          </header>
          <div className="console-output-stage-slot">
            <div className="console-output-stage-frame">
              {showProjectionContent ? (
                <ProgramOutputFrame className={className} viewport={viewport} outputSettings={outputSettings}>
                  <ProgramOutput
                    stageSnapshot={programStageSnapshot ?? stageSnapshot}
                    rhythmSettings={programRhythmSettings ?? rhythmSettings}
                  />
                </ProgramOutputFrame>
              ) : (
                <div className="projection-output-empty-state" role="status">
                  <strong>{projectionEmptyState.title}</strong>
                  <span>{projectionEmptyState.detail}</span>
                </div>
              )}
            </div>
          </div>
        </article>
      </section>
    );
  }

  return (
    <section className="fixed-output-workspace" data-layout-role="fixed-output-workspace">
      <ProgramOutputFrame className={className} viewport={viewport} outputSettings={outputSettings}>
        <ProgramOutput
          stageSnapshot={stageSnapshot}
          rhythmSettings={programRhythmSettings ?? rhythmSettings}
        />
      </ProgramOutputFrame>
    </section>
  );
}
