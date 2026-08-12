import { createProjectionStore } from "./store/projectionStore.js";
import { createGlobalStageEngine as createStageEngine } from "./stage/stageEngine.js";
import { createGlobalRenderScheduler as createRenderScheduler } from "./render/renderScheduler.js";
import { createAssetManager as createLifecycleAssetManager } from "./assets/assetManager.js";
export {
  createRuntimeStateFromLegacyResources,
  legacyProjectionStateToSceneRequest,
  recoverProjectionMirrorOutput,
  renderLegacyProjectionOutput,
  renderProjectionStoreOutput
} from "./runtime/projectionRuntimeAdapter.js";

let globalStoreInstance = null;
let globalStageEngineInstance = null;
let globalRenderSchedulerInstance = null;
let globalAssetManagerInstance = null;

export function createGlobalStore(initialState) {
  return createProjectionStore(initialState);
}

export function getGlobalStore() {
  return globalStoreInstance;
}

export function setGlobalStore(instance) {
  globalStoreInstance = instance;
}

export function ensureGlobalStore(initialState) {
  if (!globalStoreInstance) {
    globalStoreInstance = createGlobalStore(initialState);
  }

  return globalStoreInstance;
}

export function getGlobalStageEngine() {
  return globalStageEngineInstance;
}

export function createGlobalStageEngine() {
  return createStageEngine();
}

export function setGlobalStageEngine(instance) {
  globalStageEngineInstance = instance;
}

export function ensureGlobalStageEngine() {
  if (!globalStageEngineInstance) {
    globalStageEngineInstance = createGlobalStageEngine();
  }

  return globalStageEngineInstance;
}

export function getGlobalRenderScheduler() {
  return globalRenderSchedulerInstance;
}

export function createGlobalRenderScheduler(options) {
  return createRenderScheduler(options);
}

export function setGlobalRenderScheduler(instance) {
  globalRenderSchedulerInstance = instance;
}

export function ensureGlobalRenderScheduler(options) {
  if (!globalRenderSchedulerInstance) {
    globalRenderSchedulerInstance = createGlobalRenderScheduler(options);
  }

  return globalRenderSchedulerInstance;
}

export function createAssetManager() {
  return createLifecycleAssetManager();
}

export function ensureAssetManager() {
  if (!globalAssetManagerInstance) {
    globalAssetManagerInstance = createAssetManager();
  }

  return globalAssetManagerInstance;
}

export function getAssetManager() {
  return globalAssetManagerInstance;
}

export function setAssetManager(instance) {
  globalAssetManagerInstance = instance;
}
