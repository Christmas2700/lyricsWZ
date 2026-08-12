import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const mainSource = fs.readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
const preloadSource = fs.readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8");
const shellSource = fs.readFileSync(new URL("../src/v5/ui/V5AppShell.jsx", import.meta.url), "utf8");

function sourceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0, `missing source marker: ${startMarker}`);
  assert.ok(end > start, `missing source marker: ${endMarker}`);
  return source.slice(start, end);
}

test("projector BrowserWindow is explicitly display-only", () => {
  const createProjectorSource = sourceBetween(
    mainSource,
    "function createProjectorWindow(targetDisplay)",
    "function waitForProjectorWindowReady"
  );
  assert.match(createProjectorSource, /focusable:\s*DEFAULT_PROJECTOR_CONTROL_POLICY\.focusable/);
  assert.match(createProjectorSource, /setIgnoreMouseEvents\(DEFAULT_PROJECTOR_CONTROL_POLICY\.ignoreMouseEvents\)/);
});

test("macOS projector uses a borderless full-display window without creating a fullscreen Space", () => {
  const createProjectorSource = sourceBetween(
    mainSource,
    "function createProjectorWindow(targetDisplay)",
    "function waitForProjectorWindowReady"
  );

  assert.match(createProjectorSource, /fullscreen:\s*process\.platform !== "darwin"/);
  assert.match(createProjectorSource, /frame:\s*false/);
  assert.match(createProjectorSource, /alwaysOnTop:\s*process\.platform === "darwin"/);
  assert.match(createProjectorSource, /enableLargerThanScreen:\s*process\.platform === "darwin"/);
  assert.match(createProjectorSource, /hasShadow:\s*false/);
  assert.match(createProjectorSource, /roundedCorners:\s*false/);
  assert.match(createProjectorSource, /setAlwaysOnTop\(true, "screen-saver"\)/);
  assert.match(createProjectorSource, /setBounds\(targetDisplay\.bounds, false\)/);
  assert.doesNotMatch(createProjectorSource, /simpleFullscreen/);
  assert.doesNotMatch(createProjectorSource, /fullscreen:\s*true/);
});

test("projector is shown inactive and never focused during projection submission", () => {
  const ensureProjectorSource = sourceBetween(
    mainSource,
    "async function ensureProjectorWindow(targetDisplay",
    "function closeProjectorWindow"
  );
  assert.match(ensureProjectorSource, /windowRef\.showInactive\(\)/);
  assert.doesNotMatch(ensureProjectorSource, /windowRef\.(?:show|focus)\(\)/);
});

test("projection submission never reapplies display bounds to an existing fullscreen window", () => {
  const ensureProjectorSource = sourceBetween(
    mainSource,
    "async function ensureProjectorWindow(targetDisplay",
    "function closeProjectorWindow"
  );

  assert.doesNotMatch(ensureProjectorSource, /\.setBounds\(/);
});

test("focus recovery is conditional on the projector being Electron's focused window", () => {
  assert.match(mainSource, /restoreMainFocusIfProjectorFocused/);
  assert.match(mainSource, /BrowserWindow\.getFocusedWindow/);
  assert.match(mainSource, /windowRef\.on\("focus"/);
  assert.match(mainSource, /mainWindow\.on\("blur"/);
  assert.doesNotMatch(mainSource, /mainWindow\.on\("blur",\s*\(\)\s*=>\s*mainWindow\.focus\(\)/);
});

test("Electron keyboard bridge is main-window owned and renderer avoids duplicate DOM handling", () => {
  assert.match(mainSource, /createMainWindowControlInputBridge/);
  assert.match(preloadSource, /onControlInput/);
  assert.match(preloadSource, /setControlInputTyping/);
  assert.match(shellSource, /window\.electronAPI\?\.onControlInput/);
  assert.match(shellSource, /window\.electronAPI\?\.setControlInputTyping/);
  assert.match(shellSource, /if \(window\.electronAPI\?\.onControlInput\)/);
});
