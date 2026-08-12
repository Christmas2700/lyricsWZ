import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadProjectPackageModule() {
  return require("../electron/projectPackage.cjs");
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content = "") {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function writeBinaryFile(filePath, content = "binary") {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, Buffer.from(content));
}

test("makeUniqueImportedProjectName appends 导入 suffix without overwriting existing names", () => {
  const { makeUniqueImportedProjectName } = loadProjectPackageModule();

  assert.equal(
    makeUniqueImportedProjectName("主日敬拜", new Set()),
    "主日敬拜"
  );
  assert.equal(
    makeUniqueImportedProjectName("主日敬拜", new Set(["主日敬拜"])),
    "主日敬拜 - 导入"
  );
  assert.equal(
    makeUniqueImportedProjectName("主日敬拜", new Set(["主日敬拜", "主日敬拜 - 导入"])),
    "主日敬拜 - 导入 2"
  );
});

test("isSafeArchiveEntryName rejects zip-slip and absolute archive paths", () => {
  const { isSafeArchiveEntryName } = loadProjectPackageModule();

  assert.equal(isSafeArchiveEntryName("project.json"), true);
  assert.equal(isSafeArchiveEntryName("assets/music/song.mp3"), true);
  assert.equal(isSafeArchiveEntryName("../project.json"), false);
  assert.equal(isSafeArchiveEntryName("..\\project.json"), false);
  assert.equal(isSafeArchiveEntryName("/tmp/evil.txt"), false);
  assert.equal(isSafeArchiveEntryName("C:\\\\tmp\\\\evil.txt"), false);
});

test("exportProjectPackage rewrites local asset paths and preserves project-local resources", async () => {
  const { exportProjectPackage } = loadProjectPackageModule();
  const tempRoot = createTempDir("lyrics-projection-export-");
  const projectDir = path.join(tempRoot, "project-a");
  const externalDir = path.join(tempRoot, "external");
  const packagePath = path.join(tempRoot, "主日敬拜.projectpkg");

  const coverPath = path.join(externalDir, "cover.png");
  const thumbnailPath = path.join(externalDir, "project-thumbnail.png");
  const musicPath = path.join(externalDir, "intro.mp3");
  const songBackgroundPath = path.join(externalDir, "song-bg.png");
  const countdownVideoPath = path.join(externalDir, "countdown-bg.mp4");
  const lyricSideImagePath = path.join(externalDir, "lyric-side.png");
  const slideImagePath = path.join(externalDir, "slide-image.png");
  const existingProjectAsset = path.join(projectDir, "assets", "images", "existing-image.png");
  const customResource = path.join(projectDir, "resource-library", "notes.txt");
  const missingLyricPageImage = path.join(externalDir, "missing-lyric-page.png");

  writeBinaryFile(coverPath, "cover");
  writeBinaryFile(thumbnailPath, "thumbnail");
  writeBinaryFile(musicPath, "music");
  writeBinaryFile(songBackgroundPath, "song background");
  writeBinaryFile(countdownVideoPath, "countdown video");
  writeBinaryFile(lyricSideImagePath, "lyric side");
  writeBinaryFile(slideImagePath, "slide image");
  writeBinaryFile(existingProjectAsset, "existing project asset");
  writeFile(customResource, "keep extra resource folders");
  writeFile(path.join(projectDir, "undo.json"), "{\"skip\":true}");
  writeFile(path.join(projectDir, "session.log"), "skip logs");

  const projectDocument = {
    id: "project-a",
    name: "主日敬拜",
    cover: coverPath,
    thumbnailImage: pathToFileURL(thumbnailPath).href,
    createdAt: "2026-05-31T00:00:00.000Z",
    updatedAt: "2026-05-31T00:00:00.000Z",
    data: {
      songs: [
        {
          id: 1,
          title: "诗歌一",
          lyricPages: [
            {
              lineIndexes: [0, 1],
              imagePath: missingLyricPageImage,
              sideImage: {
                enabled: true,
                filePath: lyricSideImagePath,
                url: pathToFileURL(lyricSideImagePath).href
              }
            }
          ],
          background: {
            type: "image",
            name: "song-bg.png",
            filePath: songBackgroundPath,
            url: pathToFileURL(songBackgroundPath).href
          },
          lyricSideImage: {
            enabled: true,
            name: "lyric-side.png",
            filePath: lyricSideImagePath,
            url: pathToFileURL(lyricSideImagePath).href
          }
        }
      ],
      slides: [
        {
          id: "slide-1",
          title: "欢迎",
          image: {
            src: pathToFileURL(slideImagePath).href,
            name: "slide-image.png",
            visible: true
          }
        }
      ],
      musicSettings: {
        music: {
          fileName: "intro.mp3",
          filePath: musicPath,
          fileUrl: pathToFileURL(musicPath).href
        }
      },
      backgroundSettings: {
        countdownSettings: {
          background: {
            type: "video",
            name: "countdown-bg.mp4",
            filePath: countdownVideoPath,
            url: pathToFileURL(countdownVideoPath).href
          }
        }
      }
    }
  };

  writeFile(path.join(projectDir, "project.json"), JSON.stringify(projectDocument, null, 2));

  const result = await exportProjectPackage({
    projectId: "project-a",
    projectDir,
    outputFilePath: packagePath
  });

  assert.equal(fs.existsSync(packagePath), true);
  assert.match(result.outputFilePath, /\.projectpkg$/);
  assert.match(result.project.cover, /^assets\/covers\//);
  assert.match(result.project.thumbnailImage, /^assets\/backgrounds\//);
  assert.match(result.project.data.musicSettings.music.filePath, /^assets\/music\//);
  assert.match(result.project.data.musicSettings.music.fileUrl, /^assets\/music\//);
  assert.match(result.project.data.songs[0].background.filePath, /^assets\/backgrounds\//);
  assert.match(result.project.data.songs[0].background.url, /^assets\/backgrounds\//);
  assert.match(result.project.data.songs[0].lyricSideImage.filePath, /^assets\/qrcodes\//);
  assert.match(result.project.data.songs[0].lyricSideImage.url, /^assets\/qrcodes\//);
  assert.match(result.project.data.songs[0].lyricPages[0].sideImage.filePath, /^assets\/qrcodes\//);
  assert.match(result.project.data.songs[0].lyricPages[0].sideImage.url, /^assets\/qrcodes\//);
  assert.match(result.project.data.slides[0].image.src, /^assets\/slides\//);
  assert.match(result.project.data.backgroundSettings.countdownSettings.background.filePath, /^assets\/videos\//);
  assert.match(result.project.data.backgroundSettings.countdownSettings.background.url, /^assets\/videos\//);
  assert.ok(result.warnings.some((warning) => warning.includes("missing-lyric-page.png")));

  const { AdmZip } = loadProjectPackageModule();
  const archive = new AdmZip(packagePath);
  const entryNames = archive.getEntries().map((entry) => entry.entryName);

  assert.ok(entryNames.includes("project.json"));
  assert.ok(entryNames.includes("resource-library/notes.txt"));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/covers/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/images/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/music/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/backgrounds/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/videos/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/qrcodes/")));
  assert.ok(entryNames.some((entryName) => entryName.startsWith("assets/slides/")));
  assert.ok(entryNames.includes("assets/images/existing-image.png"));
  assert.equal(entryNames.includes("undo.json"), false);
  assert.equal(entryNames.includes("session.log"), false);
});

test("importProjectPackage creates a new project id, keeps assets local, and avoids name collisions", async () => {
  const {
    exportProjectPackage,
    importProjectPackage,
    hydrateProjectDocumentAssetPaths
  } = loadProjectPackageModule();
  const tempRoot = createTempDir("lyrics-projection-import-");
  const sourceProjectDir = path.join(tempRoot, "source-project");
  const sourceExternalDir = path.join(tempRoot, "source-external");
  const packagePath = path.join(tempRoot, "团契项目.projectpkg");
  const projectsDir = path.join(tempRoot, "projects");

  const coverPath = path.join(sourceExternalDir, "cover.png");
  const thumbnailPath = path.join(sourceExternalDir, "project-thumbnail.png");
  const musicPath = path.join(sourceExternalDir, "bgm.mp3");
  writeBinaryFile(coverPath, "cover");
  writeBinaryFile(thumbnailPath, "thumbnail");
  writeBinaryFile(musicPath, "bgm");

  const sourceProject = {
    id: "project-source",
    name: "团契项目",
    createdAt: "2026-05-30T00:00:00.000Z",
    updatedAt: "2026-05-30T00:00:00.000Z",
    cover: coverPath,
    thumbnailImage: pathToFileURL(thumbnailPath).href,
    data: {
      songs: [],
      slides: [],
      musicSettings: {
        music: {
          fileName: "bgm.mp3",
          filePath: musicPath,
          originalPath: musicPath,
          playbackPath: musicPath,
          fileUrl: pathToFileURL(musicPath).href
        }
      }
    }
  };

  writeFile(path.join(sourceProjectDir, "project.json"), JSON.stringify(sourceProject, null, 2));
  await exportProjectPackage({
    projectId: "project-source",
    projectDir: sourceProjectDir,
    outputFilePath: packagePath
  });

  const existingProjectDir = path.join(projectsDir, "project-existing");
  fs.mkdirSync(existingProjectDir, { recursive: true });
  writeFile(
    path.join(existingProjectDir, "project.json"),
    JSON.stringify({
      id: "project-existing",
      name: "团契项目",
      createdAt: "2026-05-29T00:00:00.000Z",
      updatedAt: "2026-05-29T00:00:00.000Z",
      data: { songs: [], slides: [] }
    }, null, 2)
  );

  const importResult = await importProjectPackage({
    packageFilePath: packagePath,
    projectsDir,
    createProjectId: () => "project-imported",
    now: "2026-05-31T08:00:00.000Z"
  });

  assert.equal(importResult.project.id, "project-imported");
  assert.equal(importResult.project.name, "团契项目 - 导入");
  assert.equal(importResult.project.createdAt, "2026-05-31T08:00:00.000Z");
  assert.equal(importResult.project.updatedAt, "2026-05-31T08:00:00.000Z");
  assert.match(importResult.project.cover, /^assets\/covers\//);
  assert.match(importResult.project.thumbnailImage, /^assets\/backgrounds\//);
  assert.match(importResult.project.data.musicSettings.music.filePath, /^assets\/music\//);
  assert.match(importResult.project.data.musicSettings.music.originalPath, /^assets\/music\//);
  assert.match(importResult.project.data.musicSettings.music.playbackPath, /^assets\/music\//);

  const importedProjectDir = path.join(projectsDir, "project-imported");
  assert.equal(fs.existsSync(path.join(importedProjectDir, "project.json")), true);
  assert.equal(fs.existsSync(path.join(importedProjectDir, "assets")), true);

  const hydratedProject = hydrateProjectDocumentAssetPaths(importResult.project, importedProjectDir);
  assert.match(hydratedProject.cover, /^project-asset:\/\//);
  assert.match(hydratedProject.thumbnailImage, /^project-asset:\/\//);
  assert.equal(path.isAbsolute(hydratedProject.data.musicSettings.music.filePath), true);
  assert.equal(path.isAbsolute(hydratedProject.data.musicSettings.music.originalPath), true);
  assert.equal(path.isAbsolute(hydratedProject.data.musicSettings.music.playbackPath), true);
  assert.match(hydratedProject.data.musicSettings.music.fileUrl, /^project-asset:\/\//);
});

test("localizeProjectDocumentAssetPaths migrates absolute assets into project-local relative paths", () => {
  const {
    hydrateProjectDocumentAssetPaths,
    localizeProjectDocumentAssetPaths
  } = loadProjectPackageModule();
  const tempRoot = createTempDir("lyrics-projection-localize-");
  const projectDir = path.join(tempRoot, "project-localize");
  const externalDir = path.join(tempRoot, "external");

  const songQrPath = path.join(externalDir, "song-qr.png");
  const slideImagePath = path.join(externalDir, "slide.png");
  const songBackgroundPath = path.join(externalDir, "song-bg.jpg");
  const backgroundVideoPath = path.join(externalDir, "bg-video.mp4");

  writeBinaryFile(songQrPath, "song qr");
  writeBinaryFile(slideImagePath, "slide image");
  writeBinaryFile(songBackgroundPath, "song background");
  writeBinaryFile(backgroundVideoPath, "background video");

  const projectDocument = {
    id: "project-localize",
    name: "资源迁移",
    data: {
      songs: [
        {
          id: "song-1",
          title: "诗歌一",
          background: {
            type: "image",
            filePath: songBackgroundPath,
            url: pathToFileURL(songBackgroundPath).href
          },
          lyricSideImage: {
            enabled: true,
            filePath: songQrPath,
            url: pathToFileURL(songQrPath).href
          }
        }
      ],
      slides: [
        {
          id: "slide-1",
          image: {
            src: pathToFileURL(slideImagePath).href,
            visible: true
          },
          background: {
            type: "video",
            filePath: backgroundVideoPath,
            url: pathToFileURL(backgroundVideoPath).href
          }
        }
      ]
    }
  };

  const result = localizeProjectDocumentAssetPaths(projectDocument, projectDir);

  assert.equal(result.didChange, true);
  assert.match(result.project.data.songs[0].background.filePath, /^assets\/backgrounds\//);
  assert.match(result.project.data.songs[0].background.url, /^assets\/backgrounds\//);
  assert.match(result.project.data.songs[0].lyricSideImage.filePath, /^assets\/qrcodes\//);
  assert.match(result.project.data.songs[0].lyricSideImage.url, /^assets\/qrcodes\//);
  assert.match(result.project.data.slides[0].image.src, /^assets\/slides\//);
  assert.match(result.project.data.slides[0].background.filePath, /^assets\/videos\//);
  assert.match(result.project.data.slides[0].background.url, /^assets\/videos\//);

  assert.equal(
    fs.existsSync(path.join(projectDir, result.project.data.songs[0].background.filePath)),
    true
  );
  assert.equal(
    fs.existsSync(path.join(projectDir, result.project.data.songs[0].lyricSideImage.filePath)),
    true
  );
  assert.equal(
    fs.existsSync(path.join(projectDir, result.project.data.slides[0].image.src)),
    true
  );

  const hydratedProject = hydrateProjectDocumentAssetPaths(result.project, projectDir);
  assert.match(hydratedProject.data.songs[0].background.url, /^project-asset:\/\//);
  assert.equal(path.isAbsolute(hydratedProject.data.songs[0].background.filePath), true);
  assert.match(hydratedProject.data.songs[0].lyricSideImage.url, /^project-asset:\/\//);
  assert.match(hydratedProject.data.slides[0].image.src, /^project-asset:\/\//);
  assert.match(hydratedProject.data.slides[0].background.url, /^project-asset:\/\//);
  assert.equal(path.isAbsolute(hydratedProject.data.slides[0].background.filePath), true);
});

test("writeDataUrlAssetToProject stores uploaded binary data inside project assets when no source path is available", () => {
  const { writeDataUrlAssetToProject } = loadProjectPackageModule();
  const tempRoot = createTempDir("lyrics-projection-data-url-");
  const projectDir = path.join(tempRoot, "project-data-url");
  const dataUrl = `data:image/png;base64,${Buffer.from("fake png data").toString("base64")}`;

  const asset = writeDataUrlAssetToProject({
    projectDir,
    dataUrl,
    fileName: "offering-template-image.png",
    assetType: "qrcodes"
  });

  assert.match(asset.relativePath, /^assets\/qrcodes\//);
  assert.equal(fs.existsSync(asset.filePath), true);
  assert.match(asset.fileUrl, /^project-asset:\/\//);
  assert.equal(path.basename(asset.name), "offering-template-image.png");
});
