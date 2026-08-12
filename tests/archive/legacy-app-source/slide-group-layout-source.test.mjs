import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection";
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("slide tab uses stacked workspace sections with short action labels", () => {
  assert.match(appSource, /className="slide-workspace"/);
  assert.match(appSource, /className="slide-groups-section"/);
  assert.match(appSource, /className="slide-pages-section"/);
  assert.match(appSource, /className="slide-groups-list"/);
  assert.match(appSource, /className="slide-pages-list"/);
  assert.match(appSource, /className="slide-page-main"/);
  assert.match(appSource, /className="slide-page-actions"/);
  assert.match(appSource, />\s*复制\s*<\/button>/);
  assert.match(appSource, />\s*上移\s*<\/button>/);
  assert.match(appSource, />\s*下移\s*<\/button>/);
  assert.match(appSource, />\s*删除\s*<\/button>/);
  assert.doesNotMatch(appSource, />\s*复制当前页\s*<\/button>/);
  assert.doesNotMatch(appSource, />\s*上移页\s*<\/button>/);
  assert.doesNotMatch(appSource, />\s*下移页\s*<\/button>/);
  assert.match(appSource, /className="slide-page-summary"/);
});

test("slide layout styles keep page text visible while actions wrap safely", () => {
  assert.match(cssSource, /\.slide-workspace\s*\{[\s\S]*flex-direction:\s*column;[\s\S]*width:\s*100%;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-groups-list\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-wrap:\s*wrap;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-card\s*\{[\s\S]*box-sizing:\s*border-box;[\s\S]*overflow:\s*visible;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-main\s*\{[\s\S]*min-width:\s*0;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-title\s*\{[\s\S]*white-space:\s*nowrap;[\s\S]*text-overflow:\s*ellipsis;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-summary\s*\{[\s\S]*white-space:\s*nowrap;[\s\S]*text-overflow:\s*ellipsis;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-actions\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-wrap:\s*wrap;[\s\S]*max-width:\s*100%;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-actions button\s*\{[\s\S]*writing-mode:\s*horizontal-tb;[\s\S]*white-space:\s*nowrap;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-page-actions button\s*\{[\s\S]*min-width:\s*64px;[\s\S]*\}/);
  assert.match(cssSource, /@media\s*\(max-width:\s*1319px\)\s*\{[\s\S]*\.slide-page-card\s*\{[\s\S]*grid-template-columns:\s*1fr;[\s\S]*\}[\s\S]*\.slide-page-actions\s*\{[\s\S]*justify-content:\s*flex-start;[\s\S]*\}[\s\S]*\}/);
  assert.match(cssSource, /@media\s*\(min-width:\s*1320px\)\s*\{[\s\S]*\.slide-page-card\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*auto;[\s\S]*\}[\s\S]*\.slide-page-actions\s*\{[\s\S]*justify-content:\s*flex-end;[\s\S]*\}[\s\S]*\}/);
});
