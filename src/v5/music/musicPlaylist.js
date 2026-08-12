function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeNonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

export const MUSIC_FORMAT_SUPPORT_MESSAGE = "支持格式：MP3 / M4A / AAC / WAV / FLAC / OGG";
const SUPPORTED_MUSIC_EXTENSIONS = new Set([".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg"]);

export function getMusicFileValidationError(fileName) {
  const normalizedName = normalizeText(fileName).toLowerCase();
  const extensionIndex = normalizedName.lastIndexOf(".");
  const extension = extensionIndex >= 0 ? normalizedName.slice(extensionIndex) : "";
  return SUPPORTED_MUSIC_EXTENSIONS.has(extension) ? "" : MUSIC_FORMAT_SUPPORT_MESSAGE;
}

function stableStringHash(value) {
  let hash = 2166136261;
  for (const character of String(value || "")) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function createLegacyTrackId(music = {}) {
  const identity = [music.fileUrl, music.filePath, music.fileName]
    .map(normalizeText)
    .join("\u0000");
  return identity.replaceAll("\u0000", "") ? `legacy-music-${stableStringHash(identity)}` : "";
}

export function normalizeMusicTrack(track) {
  if (!track || typeof track !== "object") return null;
  const id = normalizeText(track.id);
  const source = normalizeText(track.source || track.fileUrl);
  if (!id || !source) return null;

  return {
    id,
    name: normalizeText(track.name || track.fileName) || "未命名音乐",
    source,
    filePath: normalizeText(track.filePath),
    originalPath: normalizeText(track.originalPath),
    managedOriginalPath: normalizeText(track.managedOriginalPath || track.originalFilePath),
    originalExtension: normalizeText(track.originalExtension).toLowerCase(),
    playbackPath: normalizeText(track.playbackPath || track.filePath),
    contentHash: normalizeText(track.contentHash),
    conversionStatus: ["pending", "converting", "ready", "failed"].includes(normalizeText(track.conversionStatus).toLowerCase())
      ? normalizeText(track.conversionStatus).toLowerCase()
      : "ready",
    fileSize: normalizeNonNegativeNumber(track.fileSize),
    modifiedAt: normalizeNonNegativeNumber(track.modifiedAt),
    duration: normalizeNonNegativeNumber(track.duration),
    addedAt: normalizeNonNegativeNumber(track.addedAt)
  };
}

export function normalizeMusicTracks(tracks) {
  const seenIds = new Set();
  return (Array.isArray(tracks) ? tracks : []).flatMap((track) => {
    const normalizedTrack = normalizeMusicTrack(track);
    if (!normalizedTrack || seenIds.has(normalizedTrack.id)) return [];
    seenIds.add(normalizedTrack.id);
    return [normalizedTrack];
  });
}

export function migrateLegacyMusicTracks(music = {}) {
  const existingTracks = normalizeMusicTracks(music.tracks);
  if (existingTracks.length > 0) {
    const requestedTrackId = normalizeText(music.currentTrackId);
    return {
      tracks: existingTracks,
      currentTrackId: existingTracks.some((track) => track.id === requestedTrackId)
        ? requestedTrackId
        : ""
    };
  }

  const id = createLegacyTrackId(music);
  const legacyTrack = normalizeMusicTrack({
    id,
    name: music.fileName,
    source: music.fileUrl,
    filePath: music.filePath,
    addedAt: music.addedAt
  });

  return legacyTrack
    ? { tracks: [legacyTrack], currentTrackId: legacyTrack.id }
    : { tracks: [], currentTrackId: "" };
}

export function deriveCurrentTrackFields(tracks, currentTrackId) {
  const currentTrack = (Array.isArray(tracks) ? tracks : [])
    .find((track) => track.id === currentTrackId);
  return currentTrack
    ? {
        fileName: currentTrack.name,
        fileUrl: currentTrack.source,
        filePath: currentTrack.filePath
      }
    : { fileName: "", fileUrl: "", filePath: "" };
}

export function buildTrackDuplicateKey(track) {
  const originalPath = normalizeText(track?.originalPath || track?.path);
  const fileSize = normalizeNonNegativeNumber(track?.fileSize ?? track?.size);
  const modifiedAt = normalizeNonNegativeNumber(track?.modifiedAt ?? track?.lastModified);
  if (!originalPath) {
    const name = normalizeText(track?.name);
    return name ? `file:${name}\u0000${fileSize}\u0000${modifiedAt}` : "";
  }
  return `path:${originalPath}\u0000${fileSize}\u0000${modifiedAt}`;
}

export async function appendImportedTracks({ existingTracks, files, importFile, onProgress }) {
  const tracks = normalizeMusicTracks(existingTracks);
  const duplicateKeys = new Set(tracks.map(buildTrackDuplicateKey).filter(Boolean));
  const report = {
    successCount: 0,
    duplicateCount: 0,
    failureCount: 0,
    duplicates: [],
    failures: []
  };

  for (const file of Array.isArray(files) ? files : Array.from(files || [])) {
    const fileName = normalizeText(file?.name) || "未命名文件";
    const candidateKey = buildTrackDuplicateKey(file);
    if (candidateKey && duplicateKeys.has(candidateKey)) {
      report.duplicateCount += 1;
      report.duplicates.push({ name: fileName, reason: "与已导入文件的路径、大小和修改时间相同" });
      onProgress?.({ name: fileName, status: "duplicate" });
      continue;
    }

    try {
      onProgress?.({ name: fileName, status: "processing" });
      const importedTrack = normalizeMusicTrack(await importFile(file));
      if (!importedTrack) throw new Error("导入结果缺少有效音频资源");
      const importedKey = buildTrackDuplicateKey(importedTrack);
      if (importedKey && duplicateKeys.has(importedKey)) {
        report.duplicateCount += 1;
        report.duplicates.push({ name: fileName, reason: "该音频已存在" });
        onProgress?.({ name: fileName, status: "duplicate" });
        continue;
      }
      tracks.push(importedTrack);
      if (importedKey) duplicateKeys.add(importedKey);
      report.successCount += 1;
      onProgress?.({ name: fileName, status: "completed", track: importedTrack });
    } catch (error) {
      report.failureCount += 1;
      report.failures.push({ name: fileName, reason: error?.message || "音乐导入失败" });
      onProgress?.({ name: fileName, status: "failed", error });
    }
  }

  return { tracks, report };
}

export function reorderTracksById(tracks, draggedTrackId, targetTrackId, placement = "before") {
  if (!Array.isArray(tracks) || draggedTrackId === targetTrackId) return tracks;
  const draggedIndex = tracks.findIndex((track) => track.id === draggedTrackId);
  const targetIndex = tracks.findIndex((track) => track.id === targetTrackId);
  if (draggedIndex < 0 || targetIndex < 0) return tracks;

  const reordered = [...tracks];
  const [draggedTrack] = reordered.splice(draggedIndex, 1);
  const adjustedTargetIndex = reordered.findIndex((track) => track.id === targetTrackId);
  const insertionIndex = placement === "after" ? adjustedTargetIndex + 1 : adjustedTargetIndex;
  reordered.splice(insertionIndex, 0, draggedTrack);
  return reordered.every((track, index) => track === tracks[index]) ? tracks : reordered;
}

export function moveTrackByOffset(tracks, trackId, offset) {
  if (!Array.isArray(tracks) || ![-1, 1].includes(offset)) return tracks;
  const currentIndex = tracks.findIndex((track) => track.id === trackId);
  const targetIndex = currentIndex + offset;
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= tracks.length) return tracks;
  const reordered = [...tracks];
  [reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]];
  return reordered;
}

export function getPlaybackEndDecision(tracks, currentTrackId, playMode) {
  if (playMode === "single") {
    return { currentTrackId, shouldPlay: true, resetCurrentTime: true };
  }
  if (playMode !== "loop") {
    return { currentTrackId, shouldPlay: false, resetCurrentTime: true };
  }
  const currentIndex = (Array.isArray(tracks) ? tracks : [])
    .findIndex((track) => track.id === currentTrackId);
  if (currentIndex < 0 || tracks.length === 0) {
    return { currentTrackId: "", shouldPlay: false, resetCurrentTime: true };
  }
  return {
    currentTrackId: tracks[(currentIndex + 1) % tracks.length].id,
    shouldPlay: true,
    resetCurrentTime: false
  };
}

export function selectTrackById(musicState, trackId) {
  const tracks = normalizeMusicTracks(musicState?.tracks);
  if (!tracks.some((track) => track.id === trackId)) return musicState;
  return {
    ...musicState,
    tracks,
    currentTrackId: trackId,
    isPlaying: false,
    status: "paused",
    errorMessage: ""
  };
}

export function removeTrackById(musicState, trackId) {
  const tracks = normalizeMusicTracks(musicState?.tracks);
  if (!tracks.some((track) => track.id === trackId)) return musicState;
  const nextTracks = tracks.filter((track) => track.id !== trackId);
  if (musicState.currentTrackId !== trackId) {
    return { ...musicState, tracks: nextTracks };
  }
  return {
    ...musicState,
    tracks: nextTracks,
    currentTrackId: "",
    isPlaying: false,
    status: "paused",
    errorMessage: ""
  };
}

export function markMusicSourceMissing(musicState, reason) {
  const currentTrack = (Array.isArray(musicState?.tracks) ? musicState.tracks : [])
    .find((track) => track.id === musicState?.currentTrackId);
  const trackName = currentTrack?.name || musicState?.fileName || "未命名音乐";
  return {
    ...musicState,
    isPlaying: false,
    status: "error",
    errorMessage: `《${trackName}》加载失败：${normalizeText(reason) || "音乐文件读取失败"}`
  };
}
