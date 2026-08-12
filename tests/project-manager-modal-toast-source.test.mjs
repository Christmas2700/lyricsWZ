import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relativePath) {
  const absolutePath = path.join(root, relativePath);
  return fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, "utf8") : "";
}

test("project manager uses one create entry, a React dialog, and a low-priority import menu", () => {
  const shell = read("src/v5/ui/V5AppShell.jsx");

  assert.match(shell, /import CreateProjectDialog from "\.\/components\/CreateProjectDialog\.jsx"/);
  assert.match(shell, /import Toast from "\.\/components\/Toast\.jsx"/);
  assert.doesNotMatch(shell, /className="project-create-form"/);
  assert.match(shell, /onClick=\{openCreateProjectDialog\}[\s\S]*?>[\s\S]*?新建项目/);
  assert.match(shell, /aria-label="更多项目操作"/);
  assert.match(shell, /className="project-page-menu"[\s\S]*?导入项目/);
  const pageMenu = shell.match(/className="project-page-menu"[\s\S]*?<\/div>/)?.[0] || "";
  assert.doesNotMatch(pageMenu, /新建项目/);
  assert.match(shell, /<CreateProjectDialog/);
  assert.match(shell, /<Toast/);
});

test("create dialog rejects an empty trimmed name", () => {
  const dialog = read("src/v5/ui/components/CreateProjectDialog.jsx");

  assert.match(dialog, /const trimmedName = projectName\.trim\(\)/);
  assert.match(dialog, /disabled=\{isCreating \|\| !trimmedName\}/);
  assert.match(dialog, /请输入项目名称/);
  assert.match(dialog, /role="dialog"/);
});

test("toast is transient, floating, and supports success and errors", () => {
  const toast = read("src/v5/ui/components/Toast.jsx");
  const css = read("src/App.css");
  const shell = read("src/v5/ui/V5AppShell.jsx");

  assert.match(toast, /window\.setTimeout/);
  assert.match(toast, /duration = 2500/);
  assert.match(shell, /showToast\("项目已删除", "success"\)/);
  assert.match(shell, /showToast\([^\n]+, "error"\)/);
  assert.match(css, /\.app-toast-container\s*\{[\s\S]*?position:\s*fixed;/);
  assert.doesNotMatch(shell, /className="project-status-note"/);
});

test("the project manager interaction stays in React instead of creating an Electron window", () => {
  const shell = read("src/v5/ui/V5AppShell.jsx");
  const main = read("electron/main.cjs");

  assert.doesNotMatch(shell, /windowId="project-manager"/);
  assert.doesNotMatch(shell, /project-manager-floating-window/);
  assert.doesNotMatch(main, /new BrowserWindow\([^)]*project-manager/i);
});
