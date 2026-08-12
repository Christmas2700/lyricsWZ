import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("console preview and program use a dedicated projection area wrapper", () => {
  assert.match(
    appSource,
    /<div className="console-projection-area">\s*<ConsoleProjectionFrame>\s*\{renderProjectionCanvas\(previewState, "console"\)\}\s*<\/ConsoleProjectionFrame>\s*<\/div>/
  );
  assert.match(
    appSource,
    /<div className="console-projection-area">\s*<ConsoleProjectionFrame>\s*\{renderProjectionCanvas\(programState, "console"\)\}\s*<\/ConsoleProjectionFrame>\s*<\/div>/
  );
});

test("console projection layout stretches cards and frame shells across the middle column", () => {
  assert.match(
    cssSource,
    /\.center-preview-program-panel\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\);[\s\S]*?grid-template-rows:\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1fr\);[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /\.center-preview-program-panel \.projection-section,\s*\.center-preview-program-panel \.projection-monitor-card,\s*\.center-preview-program-panel \.console-monitor-card\s*\{[\s\S]*?width:\s*100%;[\s\S]*?max-width:\s*none;[\s\S]*?align-self:\s*stretch;[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /\.center-preview-program-panel \.console-projection-area,\s*\.center-preview-program-panel \.projection-frame-wrap,\s*\.center-preview-program-panel \.console-projection-frame-shell\s*\{[\s\S]*?width:\s*100%;[\s\S]*?min-width:\s*0;[\s\S]*?align-self:\s*stretch;[\s\S]*?\}/
  );
});

test("console projection frame source no longer includes temporary debug labels or measurement logs", () => {
  assert.doesNotMatch(appSource, /debugLabel/);
  assert.doesNotMatch(appSource, /\[console frame measured\]/);
  assert.doesNotMatch(appSource, /lastDebugSummaryRef/);
});

test("console fullscreen layout removes preview height caps and compacts chrome to free monitor space", () => {
  assert.match(
    cssSource,
    /\.center-preview-program-panel \.console-projection-frame \.preview-projector,\s*\.center-preview-program-panel \.console-projection-frame \.projection-viewport\s*\{[\s\S]*?width:\s*100%;[\s\S]*?height:\s*100%;[\s\S]*?max-width:\s*none;[\s\S]*?max-height:\s*none\s*!important;[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /\.console-header\s*\{[\s\S]*?min-height:\s*56px;[\s\S]*?padding:\s*8px 16px;[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /\.console-main\s*\{[\s\S]*?padding:\s*12px;[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /\.control-bar\s*\{[\s\S]*?min-height:\s*92px;[\s\S]*?padding:\s*4px 10px;[\s\S]*?\}/
  );
});

test("tall console windows further compact header and dock to enlarge preview shells", () => {
  assert.match(
    cssSource,
    /@media \(min-height:\s*880px\)\s*\{[\s\S]*?\.console-header\s*\{[\s\S]*?min-height:\s*50px;[\s\S]*?padding:\s*6px 14px;[\s\S]*?\}[\s\S]*?\.console-main\s*\{[\s\S]*?gap:\s*10px;[\s\S]*?padding:\s*10px;[\s\S]*?\}[\s\S]*?\.control-bar\s*\{[\s\S]*?min-height:\s*78px;[\s\S]*?padding:\s*3px 8px;[\s\S]*?\}/
  );
});

test("console projection frame fills the dock while the background layer covers behind content-safe scaling", () => {
  assert.match(appSource, /const isConsoleMonitor = variant === "console";/);
  assert.match(appSource, /const backgroundScaleMode = isConsoleMonitor \? "cover" : "contain";/);
  assert.match(appSource, /const contentScaleMode = "contain";/);
  assert.match(appSource, /isConsoleMonitor \? "console-projection-screen" : ""/);
  assert.match(
    cssSource,
    /\.center-preview-program-panel \.console-projection-frame\s*\{[\s\S]*?flex:\s*1 1 auto;[\s\S]*?width:\s*100%;[\s\S]*?height:\s*100%;[\s\S]*?\}/
  );
  assert.match(cssSource, /\.projection-background-layer\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?inset:\s*0;/);
  assert.match(cssSource, /\.projection-content-layer\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?inset:\s*0;/);
});
