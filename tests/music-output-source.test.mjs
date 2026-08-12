import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const dockSource = fs.readFileSync(path.join(root, "src/v5/ui/components/LyricsControlDock.jsx"), "utf8");
const preloadSource = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");
const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
const musicAssetsSource = fs.readFileSync(path.join(root, "electron/musicAssets.cjs"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");
const playlistPath = path.join(root, "src/v5/ui/components/MusicPlaylist.jsx");

test("music state defaults and normalizes output to host", () => {
  assert.match(shellSource, /outputTarget:\s*"host"/);
  assert.match(shellSource, /\["host",\s*"projector"\]\.includes\(music\?\.outputTarget\)/);
});

test("host playback does not require a projector while projector playback does", () => {
  assert.match(shellSource, /musicState\.outputTarget === "projector" && !isProjectorWindowOpen/);
  assert.match(dockSource, /ref=\{hostAudioRef\}/);
  assert.match(dockSource, /musicState\.outputTarget === "host"/);
  assert.match(shellSource, /function handleMusicOutputTargetChange/);
});

test("background music UI exposes host and projector radio choices", () => {
  assert.match(dockSource, /className="music-header-output"/);
  assert.match(dockSource, />输出</);
  assert.match(dockSource, /value="host"/);
  assert.match(dockSource, /value="projector"/);
  assert.match(dockSource, /主机/);
  assert.match(dockSource, /投影窗口/);
  assert.match(dockSource, /handleMusicOutputTargetChange/);
});

test("shell music state keeps low-frequency playback status and errors only", () => {
  assert.match(shellSource, /status:\s*normalizeMusicPlaybackStatus/);
  assert.match(shellSource, /errorMessage:/);
  assert.match(shellSource, /\["loading",\s*"playing",\s*"paused",\s*"error"\]/);
  assert.doesNotMatch(shellSource, /currentTime:\s*normalizeMusicTime\(music\?\.currentTime\)/);
  assert.doesNotMatch(shellSource, /duration:\s*normalizeMusicTime\(music\?\.duration\)/);
});

test("host audio and live progress are owned by the music control component", () => {
  assert.match(dockSource, /const \[playbackProgress, setPlaybackProgress\] = useState/);
  assert.match(dockSource, /ref=\{hostAudioRef\}/);
  assert.match(dockSource, /onTimeUpdate=\{handleHostTimeUpdate\}/);
  assert.doesNotMatch(shellSource, /ref=\{hostAudioRef\}/);
  assert.doesNotMatch(shellSource, /function handleMusicTimeUpdate/);
});

test("projector audio reports native events without writing progress into shell state", () => {
  for (const eventProp of [
    "onLoadStart",
    "onLoadedMetadata",
    "onCanPlay",
    "onTimeUpdate",
    "onPlay",
    "onPause",
    "onEnded",
    "onError"
  ]) {
    assert.match(shellSource, new RegExp(`${eventProp}=\\{`));
  }
  assert.match(dockSource, /onProjectorMusicStatus/);
  assert.match(shellSource, /PROJECTOR_MUSIC_PROGRESS_THROTTLE_MS/);
  assert.doesNotMatch(shellSource, /normalizeMusicState\(\{ \.\.\.oldMusicState, \.\.\.payload \}\)/);
});

test("host and projector audio release the previous source before loading a replacement", () => {
  assert.match(dockSource, /hostAudioSourceRef/);
  assert.match(dockSource, /audio\.pause\(\);[\s\S]{0,180}?audio\.removeAttribute\("src"\);[\s\S]{0,120}?audio\.load\(\);[\s\S]{0,220}?audio\.src = musicState\.fileUrl;[\s\S]{0,120}?audio\.load\(\)/);
  assert.match(shellSource, /projectorAudioSourceRef/);
  assert.match(shellSource, /audio\.pause\(\);[\s\S]{0,180}?audio\.removeAttribute\("src"\);[\s\S]{0,120}?audio\.load\(\);[\s\S]{0,260}?audio\.src = nextMusicState\.fileUrl;[\s\S]{0,120}?audio\.load\(\)/);
  assert.doesNotMatch(dockSource, /<audio[\s\S]{0,220}?src=\{/);
  assert.doesNotMatch(shellSource, /className="projector-audio-hidden"[\s\S]{0,160}?src=\{/);
});

test("metadata and canplay events end loading while play and error remain authoritative", () => {
  assert.match(dockSource, /onLoadedMetadata=\{handleHostLoadedMetadata\}/);
  assert.match(dockSource, /onCanPlay=\{handleHostCanPlay\}/);
  assert.match(dockSource, /function handleHostCanPlay/);
  assert.match(dockSource, /status:\s*event\.currentTarget\.paused \? "paused" : "playing"/);
  assert.match(shellSource, /onCanPlay=\{handleMusicCanPlay\}/);
  assert.match(shellSource, /function handleMusicCanPlay/);
  assert.match(shellSource, /status:\s*event\.currentTarget\.paused \? "paused" : "playing"/);
});

test("play rejection and media errors become visible control-window feedback", () => {
  assert.match(shellSource, /audio\.play\(\)\.catch/);
  assert.match(shellSource, /getMusicPlaybackErrorMessage/);
  assert.match(dockSource, /musicState\.errorMessage/);
  assert.match(dockSource, /music-playback-status/);
});

test("music progress displays time and supports seeking", () => {
  assert.match(dockSource, /formatMusicTime\(activePlaybackProgress\.currentTime\)/);
  assert.match(dockSource, /formatMusicTime\(activePlaybackProgress\.duration\)/);
  assert.match(dockSource, /handleLocalMusicSeek/);
  assert.match(dockSource, /className="music-progress-range"/);
  assert.doesNotMatch(shellSource, /function handleMusicSeek/);
  assert.match(cssSource, /\.music-progress-row/);
});

test("existing Electron bridge validates files and returns projector telemetry", () => {
  assert.match(mainSource, /ipcMain\.handle\("inspect-music-file"/);
  assert.match(mainSource, /projector-music-status/);
  assert.match(preloadSource, /inspectMusicFile:/);
  assert.match(preloadSource, /sendProjectorMusicStatus:/);
  assert.match(preloadSource, /onProjectorMusicStatus:/);
});

test("Electron file imports use webUtils for stable original paths and return duplicate metadata", () => {
  assert.match(preloadSource, /webUtils/);
  assert.match(preloadSource, /getPathForFile:/);
  assert.match(shellSource, /window\.electronAPI\?\.getPathForFile/);
  assert.match(mainSource, /randomUUID/);
  assert.match(mainSource, /originalPath:/);
  assert.match(mainSource, /fileSize:/);
  assert.match(mainSource, /modifiedAt:/);
});

test("music upload accepts multiple files and reports batch outcomes locally", () => {
  assert.match(dockSource, /multiple/);
  assert.match(dockSource, /正在导入/);
  assert.match(dockSource, /successCount/);
  assert.match(dockSource, /duplicateCount/);
  assert.match(dockSource, /failureCount/);
});

test("music import preserves originals and returns an mp3 playback asset", () => {
  assert.match(mainSource, /require\("\.\/musicAssets\.cjs"\)/);
  assert.match(mainSource, /originalExtension/);
  assert.match(mainSource, /playbackPath/);
  assert.match(mainSource, /convertToMp3Cache/);
  assert.match(mainSource, /cacheReused/);
  assert.match(mainSource, /MUSIC_FORMAT_SUPPORT_MESSAGE/);
  assert.match(musicAssetsSource, /支持格式：MP3 \/ M4A \/ AAC \/ WAV \/ FLAC \/ OGG/);
});

test("music deletion is bridged through safe Electron IPC", () => {
  assert.match(mainSource, /ipcMain\.handle\("delete-music-files"/);
  assert.match(mainSource, /deleteManagedMusicFiles/);
  assert.match(preloadSource, /deleteMusicFiles:/);
});

test("runtime resolves only the two approved ffmpeg targets", () => {
  assert.match(mainSource, /darwin-arm64/);
  assert.match(mainSource, /win32-x64/);
  assert.doesNotMatch(mainSource, /darwin-x64/);
  assert.match(mainSource, /process\.resourcesPath/);
});

test("playlist uses stable ids, handle-only drag, and non-playing sort controls", () => {
  assert.equal(fs.existsSync(playlistPath), true);
  const playlistSource = fs.readFileSync(playlistPath, "utf8");
  assert.match(playlistSource, /key=\{track\.id\}/);
  assert.match(playlistSource, /className="music-playlist-drag-handle"/);
  assert.match(playlistSource, /draggable/);
  assert.match(playlistSource, /onMove\(track\.id, -1\)/);
  assert.match(playlistSource, /onMove\(track\.id, 1\)/);
  assert.match(playlistSource, /event\.stopPropagation\(\)/);
  assert.match(playlistSource, /title=\{track\.name\}/);
  assert.doesNotMatch(playlistSource, /key=\{index\}/);
  assert.match(cssSource, /\.music-playlist\s*\{[^}]*max-height:[^}]*overflow-y:\s*auto/s);
});

test("background music controls use the compact sidebar layout", () => {
  assert.match(dockSource, /className="music-header-output"/);
  assert.match(dockSource, /className="music-current-row"/);
  assert.match(dockSource, /className="music-transport-row"/);
  assert.doesNotMatch(dockSource, /<fieldset className="music-output-target">/);
  assert.match(cssSource, /\.music-sidebar-card\s*\{[^}]*gap:\s*4px/s);
  assert.match(cssSource, /\.music-playlist-item\s*\{[^}]*min-height:\s*26px/s);
  assert.match(cssSource, /\.sidebar-card-header\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*center;/s);
  assert.match(cssSource, /\.music-sidebar-card h3\s*\{[^}]*line-height:\s*1\.2;/s);
  assert.match(cssSource, /\.music-header-output\s*\{[^}]*line-height:\s*1\.2;/s);
});

test("live progress remains local to LyricsControlDock while playlist state stays low frequency", () => {
  assert.match(dockSource, /const \[playbackProgress, setPlaybackProgress\] = useState/);
  assert.doesNotMatch(shellSource, /setPlaybackProgress/);
  assert.match(shellSource, /tracks:/);
  assert.match(shellSource, /currentTrackId:/);
  assert.doesNotMatch(shellSource, /handleReorderMusicTracks[\s\S]{0,500}currentTime/);
  assert.doesNotMatch(dockSource, /\[musicState\.tracks[^\]]*\]/);
  assert.doesNotMatch(shellSource, /\[isProjectorWindow, musicState\]/);
});
