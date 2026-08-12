import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("project home loading logic avoids repeated reload triggers and preserves loaded cards during refresh", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /const hasLoadedProjectsRef = useRef\(false\);/);
  assert.match(source, /async function refreshProjects\(options = \{\}\)/);
  assert.match(source, /const silent = options\.silent === true;/);
  assert.match(source, /if \(!silent && projects\.length === 0\)\s*\{\s*setIsLoading\(true\);/);
  assert.match(source, /if \(hasLoadedProjectsRef\.current\) return;/);
  assert.match(source, /hasLoadedProjectsRef\.current = true;\s*refreshProjects\(\)/s);
  assert.match(source, /\{isLoading && projects\.length === 0 && <div className="project-empty-state">正在读取项目\.\.\.<\/div>\}/);
  assert.match(source, /\{projects\.length > 0 && projects\.map\(\(project\) =>/);
  assert.match(source, /正在刷新项目\.\.\./);
  assert.doesNotMatch(source, /refreshProjectsInEffect/);
});
