import { PreviewOutput as PreviewOutputFrame } from "../../outputs/PreviewOutput.jsx";
import { getSlideTextSummary } from "../../../utils/slideTextElements.js";
import { V5RenderSurface } from "./V5RenderSurface.jsx";

const THUMBNAIL_VIEWPORT = Object.freeze({ width: 320, height: 180 });

export function SlidePageThumbnailDock({
  addSlide,
  buildSlidePreviewState,
  closeSlideContextMenu,
  currentSlideIndex,
  deleteSlideAt,
  duplicateSlide,
  draggingSlideId,
  dropTargetSlideId,
  getFlatSlideIndexFromGroupPage,
  handleSlideContextDelete,
  handleSlideDragEnd,
  handleSlideDragOver,
  handleSlideDragStart,
  handleSlideDrop,
  handleSlidePreviewClick,
  openSlideContextMenu,
  outputSettings,
  projectSlide,
  selectSlideForEditing,
  selectedSlideGroup,
  selectedSlideGroupIndex,
  selectedSlidePages,
  slideContextMenu,
  slideContextMenuRef,
  slideGroups,
  slideThumbnailResources
}) {
  const thumbnailOutputSettings = {
    ...outputSettings,
    showRenderDebugInfo: false
  };

  return (
    <section className="slide-page-thumbnail-dock" aria-label="组内幻灯片页面">
      <div className="slide-page-thumbnail-header">
        <div className="slide-section-title">
          <span className="editor-kicker">组内幻灯片</span>
          <h3>{selectedSlideGroup?.title || "默认幻灯片组"}</h3>
          <span>{selectedSlidePages.length} 页</span>
        </div>
        <button
          className="success"
          type="button"
          onClick={addSlide}
          disabled={!selectedSlideGroup}
        >
          + 新增幻灯片
        </button>
      </div>

      <div className="slide-page-thumbnail-list">
        {selectedSlidePages.map((slide, pageIndex) => {
          const flatIndex = getFlatSlideIndexFromGroupPage(
            slideGroups,
            selectedSlideGroupIndex,
            pageIndex
          );
          const isActivePage = flatIndex === currentSlideIndex;
          const legacyState = {
            ...buildSlidePreviewState(flatIndex),
            outputSettings: thumbnailOutputSettings
          };

          return (
            <article
              key={slide.id}
              className={[
                "slide-page-thumbnail-card",
                isActivePage ? "active" : "",
                draggingSlideId === slide.id ? "is-dragging" : "",
                dropTargetSlideId === slide.id && draggingSlideId !== slide.id
                  ? "is-drop-target"
                  : ""
              ].filter(Boolean).join(" ")}
              onDragOver={(event) => handleSlideDragOver(event, slide.id)}
              onDrop={(event) => handleSlideDrop(event, slide.id)}
              onContextMenu={(event) => openSlideContextMenu(event, slide.id)}
            >
              <button
                type="button"
                draggable={true}
                className="slide-page-thumbnail-select"
                onClick={() => handleSlidePreviewClick(flatIndex)}
                onDragStart={(event) => handleSlideDragStart(event, slide.id)}
                onDragEnd={handleSlideDragEnd}
              >
                <span className="slide-page-thumbnail-number">第 {pageIndex + 1} 页</span>
                <div className="slide-page-thumbnail-stage" aria-hidden="true">
                  <PreviewOutputFrame
                    className="slide-page-thumbnail-output"
                    viewport={THUMBNAIL_VIEWPORT}
                    outputSettings={thumbnailOutputSettings}
                  >
                    <V5RenderSurface
                      source="preview"
                      legacyState={legacyState}
                      resources={slideThumbnailResources}
                      renderRootClassName="slide-page-thumbnail-render-root"
                      fallback={<span className="slide-page-thumbnail-loading">正在生成缩略图…</span>}
                    />
                  </PreviewOutputFrame>
                </div>
                <span className="slide-page-thumbnail-copy">
                  <strong>{`幻灯片 ${pageIndex + 1}`}</strong>
                  <small>{getSlideTextSummary(slide) || "空白幻灯片"}</small>
                </span>
              </button>

              <div className="slide-page-thumbnail-actions">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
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
                    selectSlideForEditing(flatIndex, "selected");
                  }}
                >
                  编辑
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
                  className="danger"
                  onClick={(event) => {
                    event.stopPropagation();
                    deleteSlideAt(flatIndex);
                  }}
                  aria-disabled={selectedSlidePages.length <= 1}
                >
                  删除
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {slideContextMenu && (
        <div
          ref={slideContextMenuRef}
          className="slide-context-menu"
          style={{ left: `${slideContextMenu.x}px`, top: `${slideContextMenu.y}px` }}
        >
          <button
            type="button"
            className="danger"
            onClick={() => {
              closeSlideContextMenu();
              handleSlideContextDelete(slideContextMenu.slideId);
            }}
          >
            删除
          </button>
        </div>
      )}
    </section>
  );
}
