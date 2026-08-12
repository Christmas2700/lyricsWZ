import { memo, useState } from "react";

const MusicPlaylistItem = memo(function MusicPlaylistItem({
  track,
  index,
  trackCount,
  isCurrent,
  isPlaying,
  dropPosition,
  onSelect,
  onMove,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}) {
  const stopActionEvent = (event) => event.stopPropagation();
  const statusLabel = isCurrent ? (isPlaying ? "播放中" : "已选中") : "";

  return (
    <li
      className={[
        "music-playlist-item",
        isCurrent ? "is-current" : "",
        dropPosition ? `drop-${dropPosition}` : ""
      ].filter(Boolean).join(" ")}
      onClick={() => onSelect(track.id)}
      onDragOver={(event) => onDragOver(event, track.id)}
      onDrop={(event) => onDrop(event, track.id)}
    >
      <span
        className="music-playlist-drag-handle"
        draggable
        title="拖动排序"
        aria-label={`拖动排序：${track.name}`}
        onClick={stopActionEvent}
        onPointerDown={stopActionEvent}
        onDragStart={(event) => onDragStart(event, track.id)}
        onDragEnd={onDragEnd}
      >≡</span>
      <span className="music-playlist-index">{index + 1}.</span>
      <span className="music-playlist-name" title={track.name}>{track.name}</span>
      {statusLabel ? <span className="music-playlist-status">{statusLabel}</span> : null}
      <span className="music-playlist-actions" onClick={stopActionEvent} onPointerDown={stopActionEvent}>
        <button
          type="button"
          className="music-playlist-action"
          aria-label={`上移 ${track.name}`}
          title="上移"
          disabled={index === 0}
          onClick={() => onMove(track.id, -1)}
        >↑</button>
        <button
          type="button"
          className="music-playlist-action"
          aria-label={`下移 ${track.name}`}
          title="下移"
          disabled={index === trackCount - 1}
          onClick={() => onMove(track.id, 1)}
        >↓</button>
        <button
          type="button"
          className="music-playlist-action danger"
          aria-label={`删除 ${track.name}`}
          title="删除"
          onClick={() => onDelete(track.id)}
        >删除</button>
      </span>
    </li>
  );
});

export const MusicPlaylist = memo(function MusicPlaylist({
  tracks,
  currentTrackId,
  isPlaying,
  onSelect,
  onReorder,
  onMove,
  onDelete
}) {
  const [dragState, setDragState] = useState(null);

  function handleDragStart(event, trackId) {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", trackId);
    setDragState({ trackId, targetTrackId: "", placement: "before" });
  }

  function handleDragOver(event, targetTrackId) {
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    const placement = event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before";
    setDragState((oldState) => oldState
      ? { ...oldState, targetTrackId, placement }
      : oldState);
  }

  function handleDrop(event, targetTrackId) {
    event.preventDefault();
    event.stopPropagation();
    const draggedTrackId = dragState?.trackId || event.dataTransfer.getData("text/plain");
    if (draggedTrackId && draggedTrackId !== targetTrackId) {
      onReorder(draggedTrackId, targetTrackId, dragState?.placement || "before");
    }
    setDragState(null);
  }

  if (!tracks.length) {
    return <div className="music-playlist-empty">暂无音乐，可一次选择多首导入。</div>;
  }

  return (
    <ol className="music-playlist" aria-label="背景音乐播放列表">
      {tracks.map((track, index) => (
        <MusicPlaylistItem
          key={track.id}
          track={track}
          index={index}
          trackCount={tracks.length}
          isCurrent={track.id === currentTrackId}
          isPlaying={track.id === currentTrackId && isPlaying}
          dropPosition={dragState?.targetTrackId === track.id ? dragState.placement : ""}
          onSelect={onSelect}
          onMove={onMove}
          onDelete={onDelete}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onDragEnd={() => setDragState(null)}
        />
      ))}
    </ol>
  );
});
