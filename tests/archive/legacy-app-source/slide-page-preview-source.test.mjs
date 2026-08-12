import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection";
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

test("slide page cards keep card-level preview selection", () => {
  assert.match(
    appSource,
    /<article[\s\S]*?className=\{\[[\s\S]*?"slide-page-card"[\s\S]*?\]\.filter\(Boolean\)\.join\(" "\)\}[\s\S]*?onClick=\{\(\) => handleSlidePreviewClick\(flatIndex\)\}/
  );
  assert.doesNotMatch(
    appSource,
    /className="slide-page-select"[\s\S]*?onClick=\{\(\) => handleSlidePreviewClick\(flatIndex\)\}/
  );
});

test("slide page action buttons stop propagation before mutating state", () => {
  assert.match(
    appSource,
    /onClick=\{\(event\) => \{[\s\S]*?event\.stopPropagation\(\);[\s\S]*?projectSlide\(flatIndex\);[\s\S]*?\}\}[\s\S]*?>\s*投影\s*<\/button>/
  );
  assert.match(
    appSource,
    /onClick=\{\(event\) => \{[\s\S]*?event\.stopPropagation\(\);[\s\S]*?duplicateSlide\(flatIndex\);[\s\S]*?\}\}[\s\S]*?>\s*复制\s*<\/button>/
  );
  assert.match(
    appSource,
    /onClick=\{\(event\) => \{[\s\S]*?event\.stopPropagation\(\);[\s\S]*?moveCurrentSlidePage\(-1, flatIndex\);[\s\S]*?\}\}[\s\S]*?>\s*上移\s*<\/button>/
  );
  assert.match(
    appSource,
    /onClick=\{\(event\) => \{[\s\S]*?event\.stopPropagation\(\);[\s\S]*?moveCurrentSlidePage\(1, flatIndex\);[\s\S]*?\}\}[\s\S]*?>\s*下移\s*<\/button>/
  );
  assert.match(
    appSource,
    /onClick=\{\(event\) => \{[\s\S]*?event\.stopPropagation\(\);[\s\S]*?deleteSlideAt\(flatIndex\);[\s\S]*?\}\}[\s\S]*?>\s*删除\s*<\/button>/
  );
});
