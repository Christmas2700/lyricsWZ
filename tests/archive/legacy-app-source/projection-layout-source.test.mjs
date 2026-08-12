import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("projection canvas uses a shared fixed 1920x1080 stage", () => {
  assert.match(appSource, /const PROJECTION_BASE_WIDTH = 1920;/);
  assert.match(appSource, /const PROJECTION_BASE_HEIGHT = 1080;/);
  assert.match(appSource, /calculateProjectionLayerLayout/);
  assert.match(appSource, /className="projection-canvas-frame"/);
  assert.match(appSource, /className=\{`projection-stage/);
});

test("projection text layout no longer depends on container query font sizing", () => {
  assert.doesNotMatch(appSource, /cqw/);
  assert.match(cssSource, /\.projection-stage\s*\{[\s\S]*?width:\s*1920px;[\s\S]*?height:\s*1080px;/);
  assert.match(cssSource, /\.lyric-page-line[\s\S]*?word-break:\s*keep-all;[\s\S]*?overflow-wrap:\s*normal;/);
});

test("projection canvases split background cover from content-safe scaling", () => {
  assert.match(appSource, /const backgroundLayout = calculateProjectionLayerLayout\(\{[\s\S]*?scaleMode: backgroundScaleMode/);
  assert.match(appSource, /const contentLayout = calculateProjectionLayerLayout\(\{[\s\S]*?scaleMode: contentScaleMode/);
  assert.match(appSource, /className="projection-background-layer"/);
  assert.match(appSource, /className="projection-content-layer"/);
  assert.match(appSource, /const isConsoleMonitor = variant === "console";/);
  assert.match(appSource, /const backgroundScaleMode = isConsoleMonitor \? "cover" : "contain";/);
  assert.match(appSource, /const contentScaleMode = "contain";/);
});

test("fullscreen-friendly monitor layout centers previews and widens monitor cards on large screens", () => {
  assert.match(cssSource, /\.preview-projector\s*\{[\s\S]*?margin-inline:\s*auto;/);
  assert.match(
    cssSource,
    /@media \(min-width:\s*1400px\)\s*\{[\s\S]*?\.projection-monitors,\s*\.monitor-card\s*\{[\s\S]*?width:\s*min\(100%,\s*920px\);[\s\S]*?max-width:\s*920px;[\s\S]*?\}/
  );
  assert.match(
    cssSource,
    /@media \(min-width:\s*1800px\)\s*\{[\s\S]*?\.projection-monitors,\s*\.monitor-card\s*\{[\s\S]*?width:\s*min\(100%,\s*1040px\);[\s\S]*?max-width:\s*1040px;[\s\S]*?\}/
  );
});

test("projection canvas keeps rounded corners through the full inner rendering stack", () => {
  assert.match(cssSource, /\.projection-canvas-frame\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
  assert.match(cssSource, /\.projection-background\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
  assert.match(cssSource, /\.projection-background-layer\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
  assert.match(cssSource, /\.projection-background-surface\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
  assert.match(cssSource, /\.projection-stage\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
  assert.match(cssSource, /\.projection-background-surface::after\s*\{[^}]*border-radius:\s*inherit;[^}]*\}/);
});
