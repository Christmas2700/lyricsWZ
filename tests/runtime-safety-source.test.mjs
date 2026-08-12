import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
const preloadSource = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("preload local CommonJS helper is reachable in development and packaged builds", () => {
  assert.match(mainSource, /sandbox:\s*false/);
  assert.match(preloadSource, /require\("\.\/projectAssets\.cjs"\)/);
  assert.match(preloadSource, /console\.error\("\[preload\] projectAssets\.cjs 加载失败"/);
  assert.ok(packageJson.build.files.includes("electron/projectAssets.cjs"));
  assert.ok(packageJson.build.files.includes("electron/windowControlPolicy.cjs"));
  assert.ok(packageJson.build.asarUnpack.includes("electron/*.cjs"));
});

test("main process owns one instance before registering data-writing IPC", () => {
  const lockIndex = mainSource.indexOf("app.requestSingleInstanceLock()");
  const readyIndex = mainSource.indexOf("app.whenReady()");
  assert.ok(lockIndex >= 0);
  assert.ok(readyIndex > lockIndex);
  assert.match(mainSource, /if \(!gotTheLock\)\s*\{\s*app\.quit\(\)/);
  assert.match(mainSource, /app\.on\("second-instance"/);
  assert.match(mainSource, /mainWindow\.isMinimized\(\)/);
  assert.match(mainSource, /mainWindow\.restore\(\)/);
  assert.match(mainSource, /mainWindow\.show\(\)/);
  assert.match(mainSource, /mainWindow\.focus\(\)/);
});

test("development and packaged CSP policies are explicit and production excludes Vite", () => {
  assert.match(mainSource, /function buildContentSecurityPolicy/);
  assert.match(mainSource, /object-src 'none'/);
  assert.match(mainSource, /base-uri 'none'/);
  assert.match(mainSource, /frame-ancestors 'none'/);
  assert.match(mainSource, /http:\/\/localhost:5173/);
  assert.match(mainSource, /ws:\/\/localhost:5173/);
  assert.match(mainSource, /sha256-Z2\/iFzh9VMlVkEOar1f\/oSHWwQk3ve1qk\/C2WdsC4Xk=/);
  assert.match(mainSource, /app\.isPackaged/);
  assert.doesNotMatch(mainSource, /script-src[^\n]*unsafe-eval/);
});

test("package scripts expose only real verification commands", () => {
  assert.equal(typeof packageJson.scripts.test, "string");
  assert.equal(typeof packageJson.scripts.build, "string");
  assert.equal(typeof packageJson.scripts.lint, "string");
  assert.equal(packageJson.scripts.typecheck, undefined);
});
