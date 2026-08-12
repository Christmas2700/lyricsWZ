const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const SUPPORTED_MUSIC_EXTENSIONS = new Set([".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg"]);
const MUSIC_FORMAT_SUPPORT_MESSAGE = "支持格式：MP3 / M4A / AAC / WAV / FLAC / OGG";

function getSupportedMusicExtension(filePathOrName) {
  const extension = path.extname(String(filePathOrName || "")).toLowerCase();
  return SUPPORTED_MUSIC_EXTENSIONS.has(extension) ? extension : "";
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const digest = crypto.createHash("sha256");
    const input = fs.createReadStream(filePath);
    input.on("error", reject);
    input.on("data", (chunk) => digest.update(chunk));
    input.on("end", () => resolve(digest.digest("hex")));
  });
}

function buildMusicCachePath(musicDir, digest) {
  if (!/^[a-f0-9]{64}$/.test(String(digest || ""))) {
    throw new Error("音乐缓存指纹无效");
  }
  return path.join(musicDir, `.cache-${digest}.mp3`);
}

function ensureMusicStorageDirs(musicRoot) {
  const originalDir = path.join(musicRoot, "original");
  const cacheDir = path.join(musicRoot, "cache");
  fs.mkdirSync(originalDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });
  return { musicRoot, originalDir, cacheDir };
}

function runProcess(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stderr }));
  });
}

async function isNonEmptyFile(filePath) {
  try {
    const stats = await fs.promises.stat(filePath);
    return stats.isFile() && stats.size > 0;
  } catch {
    return false;
  }
}

async function convertToMp3Cache({
  originalPath,
  musicDir,
  cacheDir = musicDir,
  ffmpegPath,
  spawnProcess = runProcess
}) {
  const digest = await hashFile(originalPath);
  const playbackPath = buildMusicCachePath(cacheDir, digest);
  if (await isNonEmptyFile(playbackPath)) {
    return { playbackPath, contentHash: digest, cacheReused: true, conversionStatus: "ready" };
  }

  if (!ffmpegPath || !(await isNonEmptyFile(ffmpegPath))) {
    throw new Error("未找到当前平台的离线音频转换模块");
  }

  const temporaryPath = `${playbackPath}.tmp`;
  await fs.promises.rm(temporaryPath, { force: true });
  try {
    const args = [
      "-nostdin",
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", originalPath,
      "-map", "0:a:0",
      "-vn",
      "-codec:a", "libmp3lame",
      "-q:a", "2",
      "-map_metadata", "-1",
      "-f", "mp3",
      temporaryPath
    ];
    const result = await spawnProcess(ffmpegPath, args);
    if (result?.code !== 0 || !(await isNonEmptyFile(temporaryPath))) {
      const detail = String(result?.stderr || "").trim().split("\n").slice(-3).join(" ");
      throw new Error(detail || "FFmpeg 未生成有效 MP3 文件");
    }
    await fs.promises.rename(temporaryPath, playbackPath);
    return { playbackPath, contentHash: digest, cacheReused: false, conversionStatus: "ready" };
  } catch (error) {
    await fs.promises.rm(temporaryPath, { force: true });
    await fs.promises.rm(playbackPath, { force: true });
    throw new Error(`音频转换失败：${error.message}`);
  }
}

function isWithinDirectory(parentDir, candidatePath) {
  const parent = path.resolve(parentDir);
  const candidate = path.resolve(candidatePath);
  return candidate === parent || candidate.startsWith(`${parent}${path.sep}`);
}

async function deleteManagedMusicFiles({ musicDir, originalPath, playbackPath, retainedPlaybackPaths = [] }) {
  const retainedPaths = new Set(
    (Array.isArray(retainedPlaybackPaths) ? retainedPlaybackPaths : [])
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .map((value) => path.resolve(value))
  );
  const requestedPaths = [...new Set([originalPath, playbackPath]
    .map((value) => String(value || "").trim())
    .filter((value) => value && !retainedPaths.has(path.resolve(value))))];
  for (const filePath of requestedPaths) {
    if (!isWithinDirectory(musicDir, filePath)) {
      throw new Error("拒绝删除：文件不属于受管音乐目录");
    }
  }
  for (const filePath of requestedPaths) {
    await fs.promises.rm(filePath, { force: true });
  }
  return { deletedPaths: requestedPaths };
}

module.exports = {
  MUSIC_FORMAT_SUPPORT_MESSAGE,
  SUPPORTED_MUSIC_EXTENSIONS,
  buildMusicCachePath,
  convertToMp3Cache,
  deleteManagedMusicFiles,
  ensureMusicStorageDirs,
  getSupportedMusicExtension,
  hashFile,
  isWithinDirectory,
  runProcess
};
