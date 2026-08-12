import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadProjectAssetsModule() {
  return require("../electron/projectAssets.cjs");
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("buildProjectAssetUrl keeps web/data urls and rewrites local file inputs to project-asset urls", () => {
  const { buildProjectAssetUrl } = loadProjectAssetsModule();

  assert.equal(buildProjectAssetUrl({ projectId: "project-1", assetPath: "" }), "");
  assert.equal(buildProjectAssetUrl({ projectId: "project-1", assetPath: "data:image/png;base64,abc" }), "data:image/png;base64,abc");
  assert.equal(buildProjectAssetUrl({ projectId: "project-1", assetPath: "https://example.com/image.png" }), "https://example.com/image.png");

  const relativeAssetUrl = buildProjectAssetUrl({
    projectId: "project-1",
    assetPath: "assets/qrcodes/demo.png"
  });
  assert.match(relativeAssetUrl, /^project-asset:\/\//);
  assert.match(relativeAssetUrl, /projectId=project-1/);
  assert.match(relativeAssetUrl, /assetPath=assets%2Fqrcodes%2Fdemo\.png/);

  const absoluteAssetUrl = buildProjectAssetUrl({
    assetPath: "/Users/crystal/Desktop/demo image.png"
  });
  assert.match(absoluteAssetUrl, /^project-asset:\/\//);
  assert.match(absoluteAssetUrl, /absolutePath=%2FUsers%2Fcrystal%2FDesktop%2Fdemo(?:%20|\+)image\.png/);

  const fileUrlAsset = buildProjectAssetUrl({
    assetPath: "file:///Users/crystal/Desktop/%E6%B5%8B%E8%AF%95.png"
  });
  assert.match(fileUrlAsset, /^project-asset:\/\//);
  assert.match(fileUrlAsset, /absolutePath=%2FUsers%2Fcrystal%2FDesktop%2F%E6%B5%8B%E8%AF%95\.png/);
});

test("resolveProjectAssetUrlToFilePath resolves project-local assets safely and rejects traversal", () => {
  const { buildProjectAssetUrl, resolveProjectAssetUrlToFilePath } = loadProjectAssetsModule();
  const tempRoot = createTempDir("lyrics-projection-asset-url-");
  const projectsDir = path.join(tempRoot, "projects");
  const projectDir = path.join(projectsDir, "project-1");
  const assetFilePath = path.join(projectDir, "assets", "qrcodes", "demo.png");
  fs.mkdirSync(path.dirname(assetFilePath), { recursive: true });
  fs.writeFileSync(assetFilePath, "demo");

  const resolvedProjectFilePath = resolveProjectAssetUrlToFilePath({
    projectsDir,
    url: buildProjectAssetUrl({
      projectId: "project-1",
      assetPath: "assets/qrcodes/demo.png"
    })
  });
  assert.equal(resolvedProjectFilePath, assetFilePath);

  const resolvedAbsoluteFilePath = resolveProjectAssetUrlToFilePath({
    projectsDir,
    url: buildProjectAssetUrl({
      assetPath: assetFilePath
    })
  });
  assert.equal(resolvedAbsoluteFilePath, assetFilePath);

  const rejectedTraversal = resolveProjectAssetUrlToFilePath({
    projectsDir,
    url: buildProjectAssetUrl({
      projectId: "project-1",
      assetPath: "../secret.txt"
    })
  });
  assert.equal(rejectedTraversal, "");
});
