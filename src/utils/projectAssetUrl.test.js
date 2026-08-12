import test from "node:test";
import assert from "node:assert/strict";

import { resolveProjectAssetUrl } from "./projectAssetUrl.js";

test("prefers the copied project file path when resolving a project asset url", () => {
  const calls = [];
  const electronAPI = {
    resolveProjectAssetUrl(payload) {
      calls.push(payload);
      return `project-asset://${payload.projectId}/${payload.assetPath}`;
    }
  };

  const assetUrl = resolveProjectAssetUrl({
    assetPath: "assets/backgrounds/fallback.png",
    filePath: "assets/backgrounds/cover.png",
    projectId: "project-123",
    electronAPI
  });

  assert.equal(assetUrl, "project-asset://project-123/assets/backgrounds/cover.png");
  assert.deepEqual(calls, [
    {
      projectId: "project-123",
      assetPath: "assets/backgrounds/cover.png"
    }
  ]);
});

test("falls back to the stored asset path when the electron bridge is unavailable", () => {
  const assetUrl = resolveProjectAssetUrl({
    assetPath: "assets/backgrounds/fallback.png",
    filePath: "assets/backgrounds/cover.png"
  });

  assert.equal(assetUrl, "assets/backgrounds/fallback.png");
});

test("returns an empty string when neither a file path nor an asset path exists", () => {
  assert.equal(resolveProjectAssetUrl(), "");
});
