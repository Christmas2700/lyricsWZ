import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const packageJsonPath = resolve(process.cwd(), "package.json");
const v5IndexPath = resolve(process.cwd(), "src/v5/index.js");
const desktopMainPath = resolve(process.cwd(), "electron/main.cjs");
const preloadPath = resolve(process.cwd(), "electron/preload.cjs");

test("package scripts expose build, test, electron smoke, and electron dev dependency", () => {
  const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8"));

  assert.equal(pkg.scripts.build, "vite build");
  assert.match(pkg.scripts.test, /^node --test /);
  assert.equal(pkg.scripts["electron:dev"], 'concurrently "npm run dev" "wait-on http://localhost:5173 && electron ."');
  assert.equal(pkg.devDependencies.electron, "^42.0.1");
});

test("v5 kernel exposes singleton setters, null defaults, and round-trip storage", async () => {
  assert.equal(existsSync(v5IndexPath), true);
  const kernel = await import(v5IndexPath);

  assert.equal(typeof kernel.createGlobalStore, "function");
  assert.equal(typeof kernel.ensureGlobalStore, "function");
  assert.equal(typeof kernel.getGlobalStore, "function");
  assert.equal(typeof kernel.setGlobalStore, "function");
  assert.equal(typeof kernel.createGlobalStageEngine, "function");
  assert.equal(typeof kernel.ensureGlobalStageEngine, "function");
  assert.equal(typeof kernel.getGlobalStageEngine, "function");
  assert.equal(typeof kernel.setGlobalStageEngine, "function");
  assert.equal(typeof kernel.getGlobalRenderScheduler, "function");
  assert.equal(typeof kernel.setGlobalRenderScheduler, "function");
  assert.equal(typeof kernel.createAssetManager, "function");
  assert.equal(typeof kernel.ensureAssetManager, "function");
  assert.equal(typeof kernel.getAssetManager, "function");
  assert.equal(typeof kernel.setAssetManager, "function");

  kernel.setGlobalStore(null);
  kernel.setGlobalStageEngine(null);
  kernel.setGlobalRenderScheduler(null);
  kernel.setAssetManager(null);

  assert.equal(kernel.getGlobalStore(), null);
  assert.equal(kernel.getGlobalStageEngine(), null);
  assert.equal(kernel.getGlobalRenderScheduler(), null);
  assert.equal(kernel.getAssetManager(), null);

  const store = { id: "store" };
  const stageEngine = { id: "stage-engine" };
  const renderScheduler = { id: "render-scheduler" };
  const assetManager = { id: "asset-manager" };

  kernel.setGlobalStore(store);
  kernel.setGlobalStageEngine(stageEngine);
  kernel.setGlobalRenderScheduler(renderScheduler);
  kernel.setAssetManager(assetManager);

  assert.equal(kernel.getGlobalStore(), store);
  assert.equal(kernel.getGlobalStageEngine(), stageEngine);
  assert.equal(kernel.getGlobalRenderScheduler(), renderScheduler);
  assert.equal(kernel.getAssetManager(), assetManager);
});

test("v5 asset manager helpers create lifecycle managers and memoize the singleton", async () => {
  const kernel = await import(v5IndexPath);

  kernel.setAssetManager(null);

  const createdManager = kernel.createAssetManager();

  assert.equal(typeof createdManager.registerAsset, "function");
  assert.equal(typeof createdManager.load, "function");
  assert.equal(typeof createdManager.resolve, "function");
  assert.equal(typeof createdManager.release, "function");
  assert.equal(kernel.getAssetManager(), null);

  const ensuredManager = kernel.ensureAssetManager();
  const secondEnsure = kernel.ensureAssetManager();

  assert.equal(kernel.getAssetManager(), ensuredManager);
  assert.equal(secondEnsure, ensuredManager);

  kernel.setAssetManager(null);
});

test("v5 global store helpers create normalized stores and memoize the singleton", async () => {
  const kernel = await import(v5IndexPath);

  kernel.setGlobalStore(null);

  const createdStore = kernel.createGlobalStore({
    preview: {},
    runtime: {
      projection: {
        connected: true
      }
    }
  });
  const createdState = createdStore.getState();

  assert.equal(typeof createdStore.dispatch, "function");
  assert.equal(typeof createdStore.subscribe, "function");
  assert.deepEqual(createdState.preview.sceneRequest, { kind: "blank" });
  assert.deepEqual(createdState.program.sceneRequest, { kind: "blank" });
  assert.equal(createdState.runtime.projection.connected, true);
  assert.equal(kernel.getGlobalStore(), null);

  const ensuredStore = kernel.ensureGlobalStore({
    preview: {
      sceneRequest: {
        kind: "lyric",
        songId: "song-1",
        pageIndex: 0
      }
    }
  });
  const secondEnsure = kernel.ensureGlobalStore({
    preview: {
      sceneRequest: {
        kind: "slide",
        slideId: "slide-2"
      }
    }
  });

  assert.equal(kernel.getGlobalStore(), ensuredStore);
  assert.equal(secondEnsure, ensuredStore);
  assert.deepEqual(ensuredStore.getState().preview.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 0
  });

  kernel.setGlobalStore(null);
  kernel.setGlobalStageEngine(null);
});

test("v5 stage engine helpers create snapshots and memoize the singleton", async () => {
  const kernel = await import(v5IndexPath);

  kernel.setGlobalStageEngine(null);

  const createdEngine = kernel.createGlobalStageEngine({
    ignored: true
  });
  const createdSnapshot = createdEngine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(typeof createdEngine.compute, "function");
  assert.equal(createdSnapshot.generation, 1);
  assert.equal(createdSnapshot.version, 1);
  assert.equal(createdSnapshot.timestamp, 1);
  assert.equal(createdSnapshot.source, "program");
  assert.match(createdSnapshot.renderId, /^stage-engine-\d+-program-generation-1-render-1$/);
  assert.equal(kernel.getGlobalStageEngine(), null);

  const ensuredEngine = kernel.ensureGlobalStageEngine();
  const secondEnsure = kernel.ensureGlobalStageEngine({
    ignored: true
  });
  const ensuredSnapshot = ensuredEngine.compute({
    source: "preview",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(kernel.getGlobalStageEngine(), ensuredEngine);
  assert.equal(secondEnsure, ensuredEngine);
  assert.equal(ensuredSnapshot.generation, 1);
  assert.equal(ensuredSnapshot.version, 1);
  assert.equal(ensuredSnapshot.timestamp, 1);
  assert.equal(ensuredSnapshot.source, "preview");
  assert.match(ensuredSnapshot.renderId, /^stage-engine-\d+-preview-generation-1-render-1$/);

  kernel.setGlobalStageEngine(null);
});

test("desktop shell exposes the current isolated preload contract", () => {
  assert.equal(existsSync(desktopMainPath), true);
  assert.equal(existsSync(preloadPath), true);

  const mainSource = readFileSync(desktopMainPath, "utf8");
  const preloadSource = readFileSync(preloadPath, "utf8");
  assert.match(mainSource, /contextIsolation:\s*true/);
  assert.match(mainSource, /nodeIntegration:\s*false/);
  assert.match(mainSource, /sandbox:\s*false/);
  assert.match(preloadSource, /contextBridge\.exposeInMainWorld\("electronAPI"/);
});

test("electron runtime diagnostics and single-instance guard exist", () => {
  const mainSource = readFileSync(desktopMainPath, "utf8");
  assert.match(mainSource, /registerWindowLoadDiagnostics/);
  assert.match(mainSource, /app\.requestSingleInstanceLock\(\)/);
});
