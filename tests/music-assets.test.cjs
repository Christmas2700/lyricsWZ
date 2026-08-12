const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  MUSIC_FORMAT_SUPPORT_MESSAGE,
  buildMusicCachePath,
  convertToMp3Cache,
  deleteManagedMusicFiles,
  ensureMusicStorageDirs,
  getSupportedMusicExtension,
  hashFile
} = require("../electron/musicAssets.cjs");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-music-assets-"));
}

test("accepts exactly the six supported music extensions case-insensitively", () => {
  for (const extension of [".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg"]) {
    assert.equal(getSupportedMusicExtension(`track${extension}`), extension);
    assert.equal(getSupportedMusicExtension(`TRACK${extension.toUpperCase()}`), extension);
  }
  for (const fileName of ["track.mp4", "track.webm", "track.txt", "track"]) {
    assert.equal(getSupportedMusicExtension(fileName), "");
  }
  assert.equal(MUSIC_FORMAT_SUPPORT_MESSAGE, "支持格式：MP3 / M4A / AAC / WAV / FLAC / OGG");
});

test("content hash produces a deterministic mp3 cache path", async () => {
  const dir = makeTempDir();
  const originalPath = path.join(dir, "song.m4a");
  fs.writeFileSync(originalPath, "same audio bytes");
  const digest = await hashFile(originalPath);

  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(buildMusicCachePath(dir, digest), path.join(dir, `.cache-${digest}.mp3`));
});

test("music storage separates preserved originals from generated playback cache", () => {
  const dir = makeTempDir();
  const storage = ensureMusicStorageDirs(dir);

  assert.equal(storage.originalDir, path.join(dir, "original"));
  assert.equal(storage.cacheDir, path.join(dir, "cache"));
  assert.equal(fs.statSync(storage.originalDir).isDirectory(), true);
  assert.equal(fs.statSync(storage.cacheDir).isDirectory(), true);
});

test("existing non-empty mp3 cache is reused without conversion", async () => {
  const dir = makeTempDir();
  const originalPath = path.join(dir, "song.flac");
  fs.writeFileSync(originalPath, "flac bytes");
  const digest = await hashFile(originalPath);
  const cachePath = buildMusicCachePath(dir, digest);
  fs.writeFileSync(cachePath, "cached mp3");
  let spawnCount = 0;

  const result = await convertToMp3Cache({
    originalPath,
    musicDir: dir,
    ffmpegPath: "/unused/ffmpeg",
    spawnProcess: () => {
      spawnCount += 1;
      throw new Error("must not spawn");
    }
  });

  assert.equal(result.playbackPath, cachePath);
  assert.equal(result.cacheReused, true);
  assert.equal(spawnCount, 0);
});

test("restart cache reuse depends only on original content and cache directory", async () => {
  const musicRoot = makeTempDir();
  const { originalDir, cacheDir } = ensureMusicStorageDirs(musicRoot);
  const originalPath = path.join(originalDir, "restart.m4a");
  fs.writeFileSync(originalPath, "restart-safe audio bytes");
  const digest = await hashFile(originalPath);
  const cachePath = buildMusicCachePath(cacheDir, digest);
  fs.writeFileSync(cachePath, "persisted mp3 cache");
  let spawnCount = 0;

  const result = await convertToMp3Cache({
    originalPath,
    cacheDir,
    ffmpegPath: "/unused/ffmpeg",
    spawnProcess: () => {
      spawnCount += 1;
    }
  });

  assert.equal(result.playbackPath, cachePath);
  assert.equal(result.cacheReused, true);
  assert.equal(result.conversionStatus, "ready");
  assert.equal(spawnCount, 0);
});

test("conversion writes a temporary file and atomically promotes it", async () => {
  const dir = makeTempDir();
  const originalPath = path.join(dir, "song.wav");
  const ffmpegPath = path.join(dir, "ffmpeg");
  fs.writeFileSync(originalPath, "wav bytes");
  fs.writeFileSync(ffmpegPath, "audio-only ffmpeg fixture");
  let receivedArgs = [];

  const result = await convertToMp3Cache({
    originalPath,
    musicDir: dir,
    ffmpegPath,
    spawnProcess: async (_command, args) => {
      receivedArgs = args;
      fs.writeFileSync(args.at(-1), "valid mp3 output");
      return { code: 0, stderr: "" };
    }
  });

  assert.equal(fs.readFileSync(result.playbackPath, "utf8"), "valid mp3 output");
  assert.equal(result.cacheReused, false);
  assert.equal(receivedArgs.includes("-vn"), true);
  assert.equal(receivedArgs.includes("libmp3lame"), true);
  assert.equal(fs.existsSync(`${result.playbackPath}.tmp`), false);
});

test("failed conversion removes partial output and reports stderr", async () => {
  const dir = makeTempDir();
  const originalPath = path.join(dir, "broken.ogg");
  const ffmpegPath = path.join(dir, "ffmpeg");
  fs.writeFileSync(originalPath, "broken ogg");
  fs.writeFileSync(ffmpegPath, "audio-only ffmpeg fixture");

  await assert.rejects(
    convertToMp3Cache({
      originalPath,
      musicDir: dir,
      ffmpegPath,
      spawnProcess: async (_command, args) => {
        fs.writeFileSync(args.at(-1), "partial");
        return { code: 1, stderr: "invalid audio stream" };
      }
    }),
    /invalid audio stream/
  );

  const digest = await hashFile(originalPath);
  const cachePath = buildMusicCachePath(dir, digest);
  assert.equal(fs.existsSync(cachePath), false);
  assert.equal(fs.existsSync(`${cachePath}.tmp`), false);
});

test("deletion removes distinct managed original and cache but rejects outside paths", async () => {
  const dir = makeTempDir();
  const outsideDir = makeTempDir();
  const originalPath = path.join(dir, "song.m4a");
  const playbackPath = path.join(dir, ".cache-song.mp3");
  const outsidePath = path.join(outsideDir, "keep.mp3");
  fs.writeFileSync(originalPath, "original");
  fs.writeFileSync(playbackPath, "cache");
  fs.writeFileSync(outsidePath, "outside");

  await deleteManagedMusicFiles({ musicDir: dir, originalPath, playbackPath });
  assert.equal(fs.existsSync(originalPath), false);
  assert.equal(fs.existsSync(playbackPath), false);

  await assert.rejects(
    deleteManagedMusicFiles({ musicDir: dir, originalPath: outsidePath, playbackPath: "" }),
    /不属于受管音乐目录/
  );
  assert.equal(fs.existsSync(outsidePath), true);
});

test("deletion keeps an mp3 cache still referenced by another track", async () => {
  const dir = makeTempDir();
  const originalPath = path.join(dir, "duplicate.m4a");
  const playbackPath = path.join(dir, ".cache-shared.mp3");
  fs.writeFileSync(originalPath, "original");
  fs.writeFileSync(playbackPath, "shared cache");

  await deleteManagedMusicFiles({
    musicDir: dir,
    originalPath,
    playbackPath,
    retainedPlaybackPaths: [playbackPath]
  });

  assert.equal(fs.existsSync(originalPath), false);
  assert.equal(fs.existsSync(playbackPath), true);
});
