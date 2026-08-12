import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection";
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("slide tab marks the scrolling layout containers explicitly", () => {
  assert.match(appSource, /className=\{activeResource === "slides" \? "resource-panel slide-resource-panel left-panel control-panel" : "resource-panel"\}/);
  assert.match(appSource, /className=\{activeResource === "slides" \? "resource-list slide-resource-list slide-tab tab-panel sidebar-content" : "resource-list"\}/);
});

test("slide page list keeps height ownership on parents and scroll on the list", () => {
  assert.match(cssSource, /\.slide-resource-panel\.left-panel\.control-panel\s*\{[\s\S]*height:\s*100%;[\s\S]*min-height:\s*0;[\s\S]*overflow:\s*hidden;[\s\S]*\}/);
  assert.match(cssSource, /\.resource-list\.slide-resource-list\.slide-tab\.tab-panel\.sidebar-content\s*\{[\s\S]*height:\s*100%;[\s\S]*min-height:\s*0;[\s\S]*display:\s*flex;[\s\S]*overflow:\s*hidden;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-pages-section\s*\{[\s\S]*flex:\s*1 1 auto;[\s\S]*min-height:\s*0;[\s\S]*display:\s*flex;[\s\S]*overflow:\s*hidden;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-pages-list\s*\{[\s\S]*flex:\s*1 1 auto;[\s\S]*min-height:\s*0;[\s\S]*overflow-y:\s*auto;[\s\S]*padding-right:\s*14px;[\s\S]*padding-bottom:\s*32px;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-card\s*\{[\s\S]*flex:\s*0 0 auto;[\s\S]*\}/);
});
