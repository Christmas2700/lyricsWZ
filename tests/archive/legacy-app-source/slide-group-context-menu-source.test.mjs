import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection";
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("slide group cards use a dedicated context menu instead of inline action buttons", () => {
  assert.match(appSource, /const \[slideGroupContextMenu, setSlideGroupContextMenu\] = useState\(null\);/);
  assert.match(appSource, /function openSlideGroupContextMenu\(event,/);
  assert.match(appSource, /onContextMenu=\{\(event\) => openSlideGroupContextMenu\(event,/);
  assert.match(appSource, /右键标题可投影标题页、重命名、排序或删除/);
  assert.match(appSource, /className="slide-group-context-menu"/);
  assert.match(appSource, />\s*投影标题页\s*<\/button>/);
  assert.match(appSource, /projectSlideGroupTitle\(slideGroupContextMenu\.groupIndex\)/);
  assert.match(appSource, />\s*重命名\s*<\/button>/);
  assert.match(appSource, />\s*上移\s*<\/button>/);
  assert.match(appSource, />\s*下移\s*<\/button>/);
  assert.match(appSource, />\s*删除\s*<\/button>/);
  assert.doesNotMatch(appSource, /className="slide-group-card-actions"/);
});

test("slide group card and context menu styles stay compact", () => {
  assert.match(cssSource, /\.slide-group-card\s*\{[\s\S]*min-width:\s*150px;[\s\S]*min-height:\s*86px;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-group-card-title\s*\{[\s\S]*font-size:\s*18px;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-group-context-menu\s*\{[\s\S]*position:\s*fixed;[\s\S]*z-index:\s*9999;[\s\S]*\}/);
  assert.match(cssSource, /\.slide-group-context-menu button:disabled\s*\{[\s\S]*cursor:\s*not-allowed;[\s\S]*\}/);
});
