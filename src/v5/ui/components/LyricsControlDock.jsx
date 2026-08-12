import { useEffect, useRef, useState } from "react";
import { RhythmSettingsPanel } from "./RhythmSettingsPanel.jsx";
import { MusicPlaylist } from "./MusicPlaylist.jsx";
import FloatingWindow from "./FloatingWindow.jsx";
import { SlidePageThumbnailDock } from "./SlidePageThumbnailDock.jsx";
import { WorshipFlowControls } from "./WorshipFlowControls.jsx";

function formatMusicTime(value) {
  const totalSeconds = Math.max(0, Math.floor(Number(value) || 0));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const musicStatusLabels = {
  loading: "加载中",
  playing: "正在播放",
  paused: "已暂停",
  error: "播放失败"
};

const operatorVoiceFollowStateLabels = {
  SONG: "正在跟随歌曲",
  SONG_END_PENDING: "歌曲结束等待",
  SONG_END: "等待下一首歌曲",
  PRAYER: "等待下一首歌曲",
  TRANSITION: "等待下一首歌曲"
};

export function LyricsControlDock({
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
  clearProjection,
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
  getFlatSlideIndexFromGroupPage,
  getEditableSong,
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
  selectLyricPageForPreview,
  selectSlideForEditing,
  sendPreviewToProjection,
  setVoiceFollowAutoMode,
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
  onCloseSlideEditor,
  setSingingMatchThreshold,
  setSingingToleranceEnabled,
  setUseSongVoiceGrammar,
  setVoiceBlockSize,
  setVoiceLanguageMode,
  simulateVoiceRecognition,
  singingMatchThreshold,
  singingToleranceEnabled,
  slideContextMenu,
  slideContextMenuRef,
  slideGroups,
  slideThumbnailResources,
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
  onManualWorshipFlowChange
}) {
  const hostAudioRef = useRef(null);
  const hostAudioSourceRef = useRef("");
  const [playbackProgress, setPlaybackProgress] = useState({
    fileUrl: "",
    currentTime: 0,
    duration: 0
  });
  const [musicImportStatus, setMusicImportStatus] = useState({
    isImporting: false,
    message: "",
    details: []
  });
  const [showVoiceFollowAdvancedSettings, setShowVoiceFollowAdvancedSettings] = useState(false);
  const activePlaybackProgress = playbackProgress.fileUrl === musicState.fileUrl
    ? playbackProgress
    : { currentTime: 0, duration: 0 };

  const operatorMicrophoneStatus = isVoiceRunning
    ? { icon: "🟢", label: "正常", tone: "is-normal" }
    : isVoiceStartPending
      ? { icon: "🟡", label: "正在启动", tone: "is-starting" }
      : voiceStatus.available === false || voiceStatus.className === "error"
        ? { icon: "🔴", label: "异常", tone: "is-error" }
        : { icon: "⚪", label: "未启动", tone: "is-paused" };
  const operatorFollowStatus = voiceFollowAutoMode
    ? operatorVoiceFollowStateLabels[worshipFlowState?.state] || "等待下一首歌曲"
    : "自动跟随暂停";

  function handleRestoreVoiceFollowDefaults() {
    const confirmed = window.confirm("确定恢复语音跟随的推荐默认设置吗？");
    if (!confirmed) return;

    setMatchThreshold(0.6);
    setSingingMatchThreshold(0.4);
    setNextLineAdvanceMs(300);
    setMinimumStayTime(1000);
    setPartialConfirmCount(2);
    setRecognitionBufferSeconds(0.6);
    recognitionBufferRef.current = [];
    setRecognitionBufferText("");
    resetVoiceConfirmation();
  }

  function handlePrimaryVoiceFollowAction() {
    if (!isVoiceRunning) {
      if (!voiceFollowAutoMode) {
        setVoiceFollowAutoMode(true);
        resetVoiceConfirmation();
      }
      startOfflineVoiceRecognition();
      return;
    }

    setVoiceFollowAutoMode(!voiceFollowAutoMode);
    resetVoiceConfirmation();
  }

  useEffect(() => {
    if (!window.electronAPI?.onProjectorMusicStatus) return undefined;
    return window.electronAPI.onProjectorMusicStatus((payload) => {
      if (musicState.outputTarget !== "projector" || payload?.fileUrl !== musicState.fileUrl) return;
      setPlaybackProgress((oldProgress) => ({
        fileUrl: musicState.fileUrl,
        currentTime: Number.isFinite(Number(payload.currentTime))
          ? Math.max(0, Number(payload.currentTime))
          : oldProgress.currentTime,
        duration: Number.isFinite(Number(payload.duration))
          ? Math.max(0, Number(payload.duration))
          : oldProgress.duration
      }));
    });
  }, [musicState.fileUrl, musicState.outputTarget]);

  useEffect(() => {
    const audio = hostAudioRef.current;
    if (!audio) return;

    const desiredSource = musicState.outputTarget === "host" ? musicState.fileUrl : "";
    const sourceChanged = hostAudioSourceRef.current !== desiredSource;
    if (sourceChanged) {
      hostAudioSourceRef.current = desiredSource;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      setPlaybackProgress({ fileUrl: desiredSource, currentTime: 0, duration: 0 });
      if (desiredSource) {
        audio.src = musicState.fileUrl;
        audio.load();
      }
    }

    if (!desiredSource) {
      return;
    }
    audio.loop = false;
    audio.volume = musicState.volume ?? defaultMusicState.volume;
    if (musicState.isPlaying) {
      audio.play().catch((error) => {
        updateMusicState({
          isPlaying: false,
          status: "error",
          errorMessage: getMusicPlaybackErrorMessage(error, audio)
        });
      });
    } else {
      audio.pause();
    }
  }, [
    defaultMusicState.volume,
    getMusicPlaybackErrorMessage,
    musicState.fileUrl,
    musicState.isPlaying,
    musicState.outputTarget,
    musicState.playMode,
    musicState.volume,
    updateMusicState
  ]);

  useEffect(() => {
    if (musicState.currentTrackId || musicState.fileUrl) return;
    const audio = hostAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    const resetFrame = window.requestAnimationFrame(() => {
      setPlaybackProgress({ fileUrl: "", currentTime: 0, duration: 0 });
    });
    return () => window.cancelAnimationFrame(resetFrame);
  }, [musicState.currentTrackId, musicState.fileUrl]);

  async function handleMusicFilesSelected(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;
    setMusicImportStatus({
      isImporting: true,
      message: `正在导入 ${files.length} 首…`,
      details: []
    });
    try {
      const report = await handleSelectMusic(files, ({ name, status }) => {
        if (status !== "processing") return;
        const isMp3 = name.toLowerCase().endsWith(".mp3");
        setMusicImportStatus({
          isImporting: true,
          message: "正在处理音乐...",
          details: [name, isMp3 ? "正在保存原始文件" : "正在生成播放版本"]
        });
      });
      const details = [
        ...(report?.duplicates || []).map((item) => `${item.name}：${item.reason}`),
        ...(report?.failures || []).map((item) => `${item.name}：${item.reason}`)
      ];
      setMusicImportStatus({
        isImporting: false,
        message: report?.failureCount
          ? `音乐处理完成：成功 ${report?.successCount || 0} 首，失败 ${report.failureCount} 首。`
          : "✓ 音乐处理完成",
        details: [
          `成功 ${report?.successCount || 0} 首，跳过重复 ${report?.duplicateCount || 0} 首。`,
          ...details
        ]
      });
    } catch (error) {
      setMusicImportStatus({
        isImporting: false,
        message: "音乐转换失败，请检查文件格式。",
        details: [error?.message || "未知错误"]
      });
    }
  }

  function handleHostTimeUpdate(event) {
    setPlaybackProgress({
      fileUrl: musicState.fileUrl,
      currentTime: Math.max(0, Number(event.currentTarget.currentTime) || 0),
      duration: Math.max(0, Number(event.currentTarget.duration) || 0)
    });
  }

  function handleHostLoadedMetadata(event) {
    handleHostTimeUpdate(event);
    handleMusicDurationKnown(event.currentTarget.duration);
    updateMusicState({
      status: event.currentTarget.paused ? "paused" : "playing",
      errorMessage: ""
    });
  }

  function handleHostCanPlay(event) {
    updateMusicState({
      status: event.currentTarget.paused ? "paused" : "playing",
      errorMessage: ""
    });
  }

  function handleLocalMusicSeek(event) {
    const nextTime = Math.max(0, Number(event.target.value) || 0);
    if (musicState.outputTarget === "host") {
      const audio = hostAudioRef.current;
      if (audio && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(nextTime, audio.duration);
      }
    } else {
      window.electronAPI?.seekProjectorMusic?.({
        fileUrl: musicState.fileUrl,
        currentTime: nextTime
      });
    }
    setPlaybackProgress((oldProgress) => ({
      ...oldProgress,
      fileUrl: musicState.fileUrl,
      currentTime: nextTime
    }));
  }

  return (
      <aside className="editor-panel center-control-panel console-center-control-dock">
      <audio
        ref={hostAudioRef}
        className="host-audio-hidden"
        preload="auto"
        onLoadStart={() => updateMusicState({ status: "loading", errorMessage: "" })}
        onLoadedMetadata={handleHostLoadedMetadata}
        onCanPlay={handleHostCanPlay}
        onTimeUpdate={handleHostTimeUpdate}
        onPlay={() => updateMusicState({ isPlaying: true, status: "playing", errorMessage: "" })}
        onPause={(event) => {
          if (!event.currentTarget.ended && event.currentTarget.paused) {
            updateMusicState({ isPlaying: false, status: "paused" });
          }
        }}
        onEnded={() => {
          if (musicState.playMode === "single" && hostAudioRef.current) {
            hostAudioRef.current.currentTime = 0;
            setPlaybackProgress((oldProgress) => ({ ...oldProgress, currentTime: 0 }));
            hostAudioRef.current.play().catch((error) => updateMusicState({
              isPlaying: false,
              status: "error",
              errorMessage: `《${musicState.fileName || "未命名音乐"}》加载失败：${getMusicPlaybackErrorMessage(error, hostAudioRef.current)}`
            }));
            return;
          }
          if (musicState.playMode === "stop" && hostAudioRef.current) hostAudioRef.current.currentTime = 0;
          setPlaybackProgress((oldProgress) => ({
            ...oldProgress,
            currentTime: musicState.playMode === "stop" ? 0 : oldProgress.duration
          }));
          handleMusicEnded();
        }}
        onError={(event) => updateMusicState({
          isPlaying: false,
          status: "error",
          errorMessage: `《${musicState.fileName || "未命名音乐"}》加载失败：${getMusicPlaybackErrorMessage(null, event.currentTarget)}`
        })}
      />
      <div className="center-control-toolbar">
        <div className="center-control-toolbar-row">
          <div className="projection-title-group projection-status-group">
            <strong className="projection-heading">Lyrics Control</strong>
            <span className="projection-section-status">{previewProjectionStatus}</span>
          </div>
          <button onClick={sendPreviewToProjection}>发送预览</button>
        </div>
        <div className="center-control-toolbar-row">
          <span className={`projection-status ${projectionMode}`}>{projectionStatus}</span>
          {projectionPausedByBlank && (
            <strong className="projection-pause-hint">空白页暂停中</strong>
          )}
          <button className="secondary" onClick={() => previewAdjacent(-1)}>上一项</button>
          <button className="secondary" onClick={() => previewAdjacent(1)}>下一项</button>
          <button className="secondary" onClick={clearPreview}>清空</button>
          <button className="secondary blank-page-button compact" onClick={clearProjection}>
            <span>空白页</span>
            <span className="button-hotkey space">Space</span>
          </button>
        </div>
      </div>
      <div className={[
        "editor-scroll",
        activeResource === "songs" ? "songs-editor-scroll" : "",
        activeResource === "slides" ? "slides-editor-scroll" : ""
      ].filter(Boolean).join(" ")}>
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
                        const hasPageImage = (page.elements || []).some((element) =>
                          element?.type === "image"
                          && element.visible !== false
                          && Boolean(element.source?.src)
                        );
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
                                {page.lineIndexes.map((lineIndex, lineOffset) => {
                                  const line = songFormLyrics[lineIndex] || "";
                                  if (!line) return null;
                                  const hasFollowingLine = page.lineIndexes
                                    .slice(lineOffset + 1)
                                    .some((nextLineIndex) => Boolean(songFormLyrics[nextLineIndex]));
                                  return (
                                    <span
                                      key={`${page.id || pageIndex}-${lineIndex ?? lineOffset}`}
                                      className={[
                                        "lyric-page-line",
                                        "compact-line-text",
                                        lineIndex === voiceHighlightedIndex ? "is-voice-match" : ""
                                      ].filter(Boolean).join(" ")}
                                    >
                                      {line}
                                      {hasFollowingLine ? (
                                        <span className="lyric-page-separator"> / </span>
                                      ) : null}
                                    </span>
                                  );
                                })}
                                {hasPageImage && <span className="lyric-page-inline-tag">图</span>}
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
                  <p>现场模式 · 软件自动判断敬拜流程</p>
                </div>
                <span className={`voice-operator-mode ${voiceFollowAutoMode ? "is-active" : "is-paused"}`}>
                  {voiceFollowAutoMode ? "🟢 自动跟随已开启" : "⚪ 自动跟随暂停"}
                </span>
              </div>

              <div className="voice-operator-summary">
                <div className={`voice-operator-summary__item ${operatorMicrophoneStatus.tone}`}>
                  <span>麦克风</span>
                  <strong>{operatorMicrophoneStatus.icon} {operatorMicrophoneStatus.label}</strong>
                </div>
                <div className="voice-operator-summary__item">
                  <span>当前歌曲</span>
                  <strong title={selectedSong?.title || "未选择歌曲"}>
                    {selectedSong?.title || "未选择歌曲"}
                  </strong>
                </div>
                <div className="voice-operator-summary__item">
                  <span>当前跟随状态</span>
                  <strong>{operatorFollowStatus}</strong>
                </div>
              </div>

              <button
                className={`voice-follow-primary-action ${voiceFollowAutoMode && isVoiceRunning ? "is-pause" : ""}`}
                type="button"
                onClick={handlePrimaryVoiceFollowAction}
                disabled={isVoiceStartPending && !isVoiceRunning}
              >
                {!isVoiceRunning
                  ? "开始语音跟随"
                  : voiceFollowAutoMode
                    ? "暂停自动跟随"
                    : "恢复自动跟随"}
              </button>

              <button
                className="voice-follow-advanced-toggle"
                type="button"
                aria-expanded={showVoiceFollowAdvancedSettings}
                onClick={() => setShowVoiceFollowAdvancedSettings((visible) => !visible)}
              >
                <span>⚙ 高级设置</span>
                <span aria-hidden="true">{showVoiceFollowAdvancedSettings ? "收起" : "展开"}</span>
              </button>

              {showVoiceFollowAdvancedSettings && (
                <div className="voice-follow-advanced-panel">
                  <div className="voice-follow-advanced-heading">
                    <div>
                      <strong>语音跟随高级设置</strong>
                      <span>常用跟随参数与状态</span>
                    </div>
                  </div>

                  <div className="voice-follow-user-status">
                    <label className="switch-small voice-follow-auto-switch">
                      自动跟随
                      <input
                        type="checkbox"
                        checked={voiceFollowAutoMode}
                        onChange={(event) => {
                          setVoiceFollowAutoMode(event.target.checked);
                          resetVoiceConfirmation();
                        }}
                      />
                    </label>
                    <div>
                      <span>Confidence</span>
                      <strong>{Number(voiceMatchResult?.confidence || 0).toFixed(2)}</strong>
                    </div>
                    <div>
                      <span>识别状态</span>
                      <strong className={`voice-status-pill ${voiceStatus.className}`}>
                        {voiceHeaderStatusLabel}
                      </strong>
                    </div>
                  </div>

                  <div className="voice-follow-user-settings">
                    <div className="voice-follow-section-heading">
                      <strong>跟随设置</strong>
                      <span>仅保留影响实际使用体验的调整项</span>
                    </div>

                    <div className="voice-follow-mode-actions" role="group" aria-label="跟随模式">
                      <button
                        className="small-action secondary"
                        type="button"
                        onClick={() => {
                          setRecognitionBufferSeconds(0.5);
                          setPartialConfirmCount(1);
                          setSingingMatchThreshold(0.38);
                          setMinimumStayTime(800);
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
                          setMinimumStayTime(1200);
                          setVoiceBlockSize(4000);
                          recognitionBufferRef.current = [];
                          setRecognitionBufferText("");
                          resetVoiceConfirmation();
                        }}
                      >
                        稳定跟随
                      </button>
                    </div>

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

                    <div className="voice-follow-timing-grid">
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
                        最小停留时间
                        <select
                          className="compact-select"
                          value={minimumStayTime}
                          onChange={(event) => setMinimumStayTime(Number(event.target.value))}
                        >
                          <option value={800}>800ms</option>
                          <option value={1000}>1000ms</option>
                          <option value={1200}>1200ms</option>
                        </select>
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
                    </div>

                    <div className="voice-follow-user-footer">
                      <p className="voice-threshold-hint">
                        快速跟随响应更快；稳定跟随更适合混响或复杂环境。
                      </p>
                      <button
                        className="small-action secondary voice-follow-restore-defaults"
                        type="button"
                        onClick={handleRestoreVoiceFollowDefaults}
                      >
                        恢复默认设置
                      </button>
                    </div>
                  </div>

                  <button
                    className="voice-follow-developer-toggle"
                    type="button"
                    aria-expanded={showVoiceFollowDebugInfo}
                    onClick={() => setShowVoiceFollowDebugInfo((visible) => !visible)}
                  >
                    <span>
                      <strong>开发调试</strong>
                      <small>识别底层、内部状态与调试日志</small>
                    </span>
                    <span aria-hidden="true">{showVoiceFollowDebugInfo ? "收起" : "展开"}</span>
                  </button>

                  {showVoiceFollowDebugInfo && (
                    <div className="voice-follow-developer-panel">

                  <WorshipFlowControls
                    worshipFlowState={worshipFlowState}
                    onManualStateChange={onManualWorshipFlowChange}
                  />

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

              <div className="voice-follow-developer-audio">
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
                <p className="voice-threshold-hint">音频块调整需重启识别后生效。</p>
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
                    <span>匹配高亮超时：{voiceHighlightTimeout} ms</span>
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
                    <p>
                      确认：{voiceMatchResult.confirmationCount}/
                      {voiceMatchResult.requiredConfirmations || 1}
                    </p>
                  )}
                  <p>判断结果：{voiceMatchResult?.decision || "等待识别"}</p>
                  <p>事务状态：{voiceFollowMachine?.state || "IDLE"}</p>
                  <p>
                    自动切换：
                    {voiceMatchResult?.autoProjected
                      ? "已完成"
                      : voiceMatchResult?.autoAdvanceReady
                        ? "已准备"
                        : "否"}
                  </p>
                  <p>原因：{voiceMatchResult?.reason || "等待模拟识别"}</p>
                </div>
                <div className="voice-match-summary voice-follow-debug">
                  <strong>Voice Follow Debug</strong>
                  <p>识别文本：{voiceMatchResult?.recognizedText || recognizedText || "等待识别"}</p>
                  <p>
                    匹配歌词：
                    {voiceMatchResult?.matchedIndex >= 0
                      ? `第 ${voiceMatchResult.matchedIndex + 1} 行`
                      : "未匹配"}
                  </p>
                  <p>
                    Confidence：
                    {Number(voiceMatchResult?.confidence || 0).toFixed(2)}
                  </p>
                  <p>
                    当前投影：
                    {projectionMode === "lyric" && projectedSongId === selectedSong?.id
                      ? `第 ${currentLyricIndex + 1} 行`
                      : "非当前歌曲歌词"}
                  </p>
                  <p>判断结果：{voiceMatchResult?.decision || "IDLE"}</p>
                  <p>状态机：{voiceFollowMachine?.state || "IDLE"}</p>
                  <p>原因：{voiceMatchResult?.reason || voiceFollowMachine?.reason || "等待识别"}</p>
                </div>

                <div className="voice-follow-debug-log">
                  <strong>调试日志</strong>
                  {[...(voiceFollowMachine?.history || []), ...(worshipFlowState?.history || [])].length ? (
                    <div className="voice-follow-debug-log__entries">
                      {[...(voiceFollowMachine?.history || []), ...(worshipFlowState?.history || [])]
                        .sort((left, right) => Number(right.at || 0) - Number(left.at || 0))
                        .slice(0, 20)
                        .map((entry, index) => (
                          <p key={`${entry.at || 0}-${entry.event || "event"}-${index}`}>
                            {entry.from || "-"} → {entry.to || "-"} · {entry.event || "UNKNOWN"}
                            {entry.reason ? ` · ${entry.reason}` : ""}
                          </p>
                        ))}
                    </div>
                  ) : (
                    <p>暂无状态转换记录</p>
                  )}
                </div>
                  </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <RhythmSettingsPanel
              settings={rhythmSettings}
              onChange={setRhythmSettings}
            />

            <section className="editor-card music-sidebar-card">
              <div className="sidebar-card-header">
                <h3>背景音乐</h3>
                <div className="music-header-output" title={musicState.outputTarget === "host"
                  ? "由主机播放，不依赖投影窗口"
                  : isProjectorWindowOpen ? "跟随投影窗口播放" : "投影窗口关闭时不发声"}>
                  <span>输出</span>
                  <label>
                    <input
                      type="radio"
                      name="music-output-target"
                      value="host"
                      checked={musicState.outputTarget === "host"}
                      onChange={handleMusicOutputTargetChange}
                    />
                    主机
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="music-output-target"
                      value="projector"
                      checked={musicState.outputTarget === "projector"}
                      onChange={handleMusicOutputTargetChange}
                    />
                    投影窗口
                  </label>
                </div>
              </div>

              <div className="music-current-row">
                <label className="file-button music-upload-button">
                  上传音乐
                  <input
                    type="file"
                    accept=".mp3,.m4a,.aac,.wav,.flac,.ogg"
                    multiple
                    onChange={handleMusicFilesSelected}
                    disabled={musicImportStatus.isImporting}
                  />
                </label>
                <div className="music-file-name" title={musicState.fileName || "未选择音乐"}>
                  当前：{musicState.fileName || "未选择"}
                </div>
                <div className={`music-playback-status ${musicState.status}`} role="status">
                  <span>{musicStatusLabels[musicState.status] || "已暂停"}</span>
                  {musicState.errorMessage ? <strong>{musicState.errorMessage}</strong> : null}
                </div>
              </div>

              {musicImportStatus.message ? (
                <div className="music-import-status" role="status">
                  <strong>{musicImportStatus.message}</strong>
                  {musicImportStatus.details.length ? (
                    <ul>
                      {musicImportStatus.details.map((detail) => <li key={detail}>{detail}</li>)}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <div className="music-progress-row">
                <div className="music-progress-times">
                  <span>{formatMusicTime(activePlaybackProgress.currentTime)}</span>
                  <span>{formatMusicTime(activePlaybackProgress.duration)}</span>
                </div>
                <input
                  className="music-progress-range"
                  type="range"
                  min="0"
                  max={Math.max(0, activePlaybackProgress.duration || 0)}
                  step="0.1"
                  value={Math.min(activePlaybackProgress.currentTime || 0, activePlaybackProgress.duration || 0)}
                  onChange={handleLocalMusicSeek}
                  disabled={!musicState.fileUrl || !(activePlaybackProgress.duration > 0)}
                  aria-label="音乐播放进度"
                />
              </div>

              <div className="music-transport-row">
                <button
                  className={musicState.isPlaying ? "active-control" : "secondary"}
                  type="button"
                  onClick={handlePlayMusic}
                  disabled={
                    !musicState.fileUrl
                    || (musicState.outputTarget === "projector" && !isProjectorWindowOpen)
                  }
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

              <div className="music-playlist-section">
                <strong className="music-playlist-heading">播放列表</strong>
                <MusicPlaylist
                  tracks={musicState.tracks}
                  currentTrackId={musicState.currentTrackId}
                  isPlaying={musicState.isPlaying}
                  onSelect={handleSelectMusicTrack}
                  onReorder={handleReorderMusicTracks}
                  onMove={handleMoveMusicTrack}
                  onDelete={handleDeleteMusicTrack}
                />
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

        {activeResource === "slides" && (
          <SlidePageThumbnailDock
            addSlide={addSlide}
            buildSlidePreviewState={buildSlidePreviewState}
            closeSlideContextMenu={closeSlideContextMenu}
            currentSlideIndex={currentSlideIndex}
            deleteSlideAt={deleteSlideAt}
            duplicateSlide={duplicateSlide}
            draggingSlideId={draggingSlideId}
            dropTargetSlideId={dropTargetSlideId}
            getFlatSlideIndexFromGroupPage={getFlatSlideIndexFromGroupPage}
            handleSlideContextDelete={handleSlideContextDelete}
            handleSlideDragEnd={handleSlideDragEnd}
            handleSlideDragOver={handleSlideDragOver}
            handleSlideDragStart={handleSlideDragStart}
            handleSlideDrop={handleSlideDrop}
            handleSlidePreviewClick={handleSlidePreviewClick}
            openSlideContextMenu={openSlideContextMenu}
            outputSettings={outputSettings}
            projectSlide={projectSlide}
            selectSlideForEditing={selectSlideForEditing}
            selectedSlideGroup={selectedSlideGroup}
            selectedSlideGroupIndex={selectedSlideGroupIndex}
            selectedSlidePages={selectedSlidePages}
            slideContextMenu={slideContextMenu}
            slideContextMenuRef={slideContextMenuRef}
            slideGroups={slideGroups}
            slideThumbnailResources={slideThumbnailResources}
          />
        )}

        {activeResource === "slides" && !selectedSlideGroup && (
          <section className="editor-card">
            <div className="editor-actions">
              <div className="editor-title-stack">
                <span className="editor-kicker">幻灯片</span>
                <strong className="editor-title">当前项目还没有幻灯片组</strong>
                <span className="editor-subtitle">创建分类组后即可添加幻灯片</span>
              </div>
              <button className="success" onClick={addSlideGroup}>+ 新建幻灯片组</button>
            </div>
          </section>
        )}

        {showSlideEditor && editSlide && (
          <FloatingWindow
            windowId="slide-editor"
            open={showSlideEditor}
            title="幻灯片编辑"
            subtitle={`${selectedSlideGroup?.title || "默认幻灯片组"} · 第 ${editingSlideLocation.pageIndex + 1} 页`}
            onClose={onCloseSlideEditor}
            defaultWidth={560}
            defaultHeight={720}
            minWidth={440}
            minHeight={460}
            resizable={true}
            className="slide-editor-floating-window"
          >
          <section className="editor-card slide-editor-floating-content">
            <div className="editor-actions">
              <div className="editor-title-stack">
                <span className="editor-kicker">正在编辑幻灯片</span>
                <strong className="editor-title">{`幻灯片 ${editingSlideLocation.pageIndex + 1}`}</strong>
                <span className="editor-subtitle">在 Preview 中单击移动，双击编辑文字</span>
              </div>
              <div className="two-buttons">
                <button onClick={projectCurrentSlide}>投影此页</button>
                <button className="success" onClick={saveSlideAndCloseEditor}>保存幻灯片</button>
              </div>
            </div>

            <BackgroundPicker
              title="幻灯片背景设置"
              background={editSlide.background}
              onImageSelect={(file) => handleBackgroundFile("slide", "image", file)}
              onVideoSelect={(file) => handleBackgroundFile("slide", "video", file)}
              onClear={() => updateBackground("slide", emptyBackground)}
            />

            <div className="two-buttons">
              <button className="secondary" onClick={addSlide}>+ 新增幻灯片</button>
              <button className="danger" onClick={deleteSlide}>删除幻灯片</button>
            </div>

            <section className="nested-editor-card">
              <div className="editor-actions compact">
                <strong>普通文本</strong>
              </div>
              <p className="storage-note">文字内容请在 Preview 中双击编辑。</p>
              {(editSlide.elements || [])
                .filter((element) => element?.type === "text")
                .map((element, index) => (
                  <StyleFieldset
                    key={element.id}
                    title={`普通文本 ${index + 1}`}
                    settings={element.style || {}}
                    onChange={(field, value) => updateSlideTextElementStyle(element.id, field, value)}
                    showPositionSliders
                    showVerticalPosition={false}
                  />
                ))}
            </section>
          </section>
          </FloatingWindow>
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
              <button className="secondary" onClick={clearProjection}>空白页</button>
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
  );
}
