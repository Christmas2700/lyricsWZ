import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("main process tolerates missing projectAssets and missing preload files", () => {
  const source = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");

  assert.match(
    source,
    /try\s*\{\s*[\s\S]*require\("\.\/projectAssets\.cjs"\)[\s\S]*\}\s*catch\s*\(error\)\s*\{/,
    "main.cjs should guard projectAssets.cjs imports"
  );
  assert.match(
    source,
    /fs\.existsSync\(preloadPath\)/,
    "main.cjs should check that preload exists before using it"
  );
  assert.match(
    source,
    /console\.warn\("\[startup\] preload .*不可用/,
    "main.cjs should warn and continue when preload is unavailable"
  );
});

test("preload tolerates missing project asset helpers", () => {
  const source = fs.readFileSync(path.join(root, "electron/preload.cjs"), "utf8");

  assert.match(
    source,
    /try\s*\{\s*[\s\S]*require\("\.\/projectAssets\.cjs"\)[\s\S]*\}\s*catch\s*\(error\)\s*\{/,
    "preload should guard projectAssets.cjs imports"
  );
});

test("renderer startup no longer blocks console boot on missing project APIs", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /const \[projectViewMode, setProjectViewMode\] = useState\("workspace"\);/);
  assert.doesNotMatch(source, /当前运行环境不支持项目管理。/);
  assert.match(source, /if \(shouldShowProjectManager && !isWorkspaceOpen\)/);
});
