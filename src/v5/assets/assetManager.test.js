import test from "node:test";
import assert from "node:assert/strict";
import { createAssetManager } from "./assetManager.js";
import { renderMediaScene } from "../render/renderers/mediaRenderer.js";

test("asset manager supports create, load, cache, and release lifecycle", async () => {
  const manager = createAssetManager();

  manager.registerAsset({
    assetId: "bg-1",
    kind: "image",
    loader: async () => ({ src: "/assets/bg-1.jpg" })
  });
  assert.equal(manager.getStatus("bg-1"), "loading");

  await manager.load("bg-1");
  assert.equal(manager.getStatus("bg-1"), "ready");
  assert.equal(manager.resolve("bg-1").src, "/assets/bg-1.jpg");

  manager.release("bg-1");
  assert.equal(manager.getStatus("bg-1"), "missing");
});

test("asset manager degrades missing assets without crashing render callers", async () => {
  const manager = createAssetManager();

  assert.equal(manager.getStatus("unknown"), "missing");
  await assert.rejects(() => manager.load("unknown"), /missing asset/);
  assert.equal(manager.resolve("unknown"), null);
});

test("load returns cached result without re-running loader after ready", async () => {
  const manager = createAssetManager();
  let loadCount = 0;

  manager.registerAsset({
    assetId: "logo",
    kind: "image",
    loader: async () => {
      loadCount += 1;
      return { src: "/assets/logo.png" };
    }
  });

  const firstResult = await manager.load("logo");
  const secondResult = await manager.load("logo");

  assert.equal(loadCount, 1);
  assert.equal(firstResult, secondResult);
  assert.deepEqual(manager.resolve("logo"), { src: "/assets/logo.png" });
});

test("concurrent loads share one pending loader attempt", async () => {
  const manager = createAssetManager();
  let loadCount = 0;
  let resolveLoader;
  const pendingResult = new Promise((resolve) => {
    resolveLoader = resolve;
  });

  manager.registerAsset({
    assetId: "shared-video",
    kind: "video",
    loader: async () => {
      loadCount += 1;
      return pendingResult;
    }
  });

  const firstLoad = manager.load("shared-video");
  const secondLoad = manager.load("shared-video");

  assert.equal(loadCount, 0);
  resolveLoader({ src: "/assets/shared-video.mp4" });

  const [firstResult, secondResult] = await Promise.all([firstLoad, secondLoad]);

  assert.equal(loadCount, 1);
  assert.equal(firstResult, secondResult);
  assert.equal(manager.getStatus("shared-video"), "ready");
  assert.deepEqual(manager.resolve("shared-video"), { src: "/assets/shared-video.mp4" });
});

test("asset manager methods can be safely destructured by callers", async () => {
  const manager = createAssetManager();
  const { getStatus, load, registerAsset, resolve } = manager;

  registerAsset({
    assetId: "detached-logo",
    kind: "image",
    loader: async () => ({ src: "/assets/detached-logo.png" })
  });

  await load("detached-logo");

  assert.equal(getStatus("detached-logo"), "ready");
  assert.deepEqual(resolve("detached-logo"), { src: "/assets/detached-logo.png" });
});

test("failed loader sets status to failed and keeps resolve null", async () => {
  const manager = createAssetManager();

  manager.registerAsset({
    assetId: "bad-video",
    kind: "video",
    loader: async () => {
      throw new Error("codec unavailable");
    }
  });

  await assert.rejects(() => manager.load("bad-video"), /codec unavailable/);

  assert.equal(manager.getStatus("bad-video"), "failed");
  assert.equal(manager.resolve("bad-video"), null);
});

test("invalid or absolute filesystem asset definitions are rejected before render callers receive paths", () => {
  const manager = createAssetManager();

  assert.throws(
    () =>
      manager.registerAsset({
        assetId: "/Users/crystal/assets/private-bg.jpg",
        kind: "image",
        loader: async () => ({ src: "/assets/private-bg.jpg" })
      }),
    /assetId/
  );
  assert.throws(
    () =>
      manager.registerAsset({
        assetId: "private-bg",
        kind: "image",
        sourcePath: "/Users/crystal/assets/private-bg.jpg",
        loader: async () => ({ src: "/assets/private-bg.jpg" })
      }),
    /absolute filesystem path/
  );

  manager.registerAsset({
    assetId: "safe-bg",
    kind: "background",
    loader: async () => ({ src: "/assets/safe-bg.jpg" })
  });

  assert.deepEqual(manager.toRenderReference("safe-bg"), {
    assetId: "safe-bg",
    kind: "background",
    status: "loading"
  });
});

test("media renderer consumes assetId and status without throwing for missing and failed assets", () => {
  const manager = createAssetManager();

  manager.registerAsset({
    assetId: "failed-image",
    kind: "image",
    loader: async () => {
      throw new Error("network unavailable");
    }
  });
  manager.markFailed("failed-image", new Error("network unavailable"));

  let missingNodes;

  assert.doesNotThrow(() => {
    missingNodes = renderMediaScene({
      scene: {
        request: {
          kind: "media",
          assetId: "missing-image"
        }
      },
      assetManager: manager
    });
  });
  const failedNodes = renderMediaScene({
    scene: {
      request: {
        kind: "media",
        assetId: "failed-image"
      }
    },
    assetManager: manager
  });

  assert.deepEqual(missingNodes, [
    {
      id: "media-missing-image",
      kind: "media-fallback",
      assetId: "missing-image",
      status: "missing",
      reason: "asset unavailable"
    }
  ]);
  assert.deepEqual(failedNodes, [
    {
      id: "media-failed-image",
      kind: "media-fallback",
      assetId: "failed-image",
      status: "failed",
      reason: "asset unavailable"
    }
  ]);
  assert.doesNotThrow(() => JSON.stringify([...missingNodes, ...failedNodes]));
});

test("media renderer isolates asset manager runtime errors as fallback nodes", () => {
  let nodes;

  assert.doesNotThrow(() => {
    nodes = renderMediaScene({
      scene: {
        request: {
          kind: "media",
          assetId: "runtime-error-image"
        }
      },
      assetManager: {
        toRenderReference() {
          throw new Error("asset store unavailable");
        }
      }
    });
  });

  assert.deepEqual(nodes, [
    {
      id: "media-runtime-error-image",
      kind: "media-fallback",
      assetId: "runtime-error-image",
      status: "failed",
      reason: "asset unavailable"
    }
  ]);
});

test("media renderer normalizes malformed asset references into fallback nodes", () => {
  const malformedNodes = renderMediaScene({
    scene: {
      request: {
        kind: "media",
        assetId: "malformed-image"
      }
    },
    assetManager: {
      toRenderReference() {
        return null;
      }
    }
  });

  assert.deepEqual(malformedNodes, [
    {
      id: "media-malformed-image",
      kind: "media-fallback",
      assetId: "malformed-image",
      status: "missing",
      reason: "asset unavailable"
    }
  ]);
});
