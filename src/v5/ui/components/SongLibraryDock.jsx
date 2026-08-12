export function SongLibraryDock({
  activeResource,
  addSlideGroup,
  addSongMenuRef,
  closeSlideGroupContextMenu,
  countdownRemainingText,
  countdownSettings,
  countdownStatusLabel,
  deleteSelectedSlideGroup,
  draggingSongId,
  dropTargetSongId,
  handleSongCardClick,
  handleSongContextDelete,
  handleSongDragEnd,
  handleSongDragOver,
  handleSongDragStart,
  handleSongDrop,
  jiyanStatus,
  moveCurrentSlideGroup,
  onSelectSlideGroup,
  openJiyanPanel,
  openSlideGroupContextMenu,
  openSlidesPanel,
  openSongContextMenu,
  openSongsPanel,
  previewCountdown,
  renameSlideGroup,
  selectCountdownPanel,
  selectedSlideGroup,
  selectedSongId,
  setJiyanStatus,
  setShowAddSongMenu,
  showAddSongMenu,
  showJiyanPanel,
  slideGroupContextMenu,
  slideGroupContextMenuRef,
  slideGroups,
  songContextMenu,
  songContextMenuRef,
  songs,
  startAddingOfferingTemplateSong,
  startAddingSong,
  updateCountdownSetting
}) {
  return (
      <aside
        className={[
          "console-left-sidebar",
          activeResource === "slides"
            ? "resource-panel slide-resource-panel left-panel control-panel"
            : "resource-panel"
        ].join(" ")}
      >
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
                  <h3>幻灯片组</h3>
                  <span>{slideGroups.length} 组</span>
                  <small className="slide-group-hint">幻灯片组仅用于分类管理页面</small>
                </div>
                <button className="success" onClick={addSlideGroup}>+ 新建组</button>
              </div>
              <div className="slide-groups-list">
                {slideGroups.map((group, groupIndex) => {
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
                          onSelectSlideGroup(group.id, groupIndex);
                        }}
                      >
                        <strong className="slide-group-card-title">{group.title}</strong>
                        <span className="slide-group-card-count">{group.pages.length} 页</span>
                      </button>
                      <div className="slide-group-card-actions">
                        <button
                          type="button"
                          className="secondary"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeSlideGroupContextMenu();
                            renameSlideGroup(group.id);
                          }}
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeSlideGroupContextMenu();
                            moveCurrentSlideGroup(-1, group.id);
                          }}
                          disabled={groupIndex === 0}
                        >
                          上移
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeSlideGroupContextMenu();
                            moveCurrentSlideGroup(1, group.id);
                          }}
                          disabled={groupIndex === slideGroups.length - 1}
                        >
                          下移
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeSlideGroupContextMenu();
                            deleteSelectedSlideGroup(group.id);
                          }}
                          disabled={slideGroups.length <= 1}
                        >
                          删除
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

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
  );
}
