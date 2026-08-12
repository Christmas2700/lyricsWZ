# Project Manager Modal and Toast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the inline project-name field and persistent status banner with one React create-project dialog, one primary create entry, a low-priority overflow menu, and unified transient Toast notifications.

**Architecture:** Keep project operations and list state in `ProjectHomePanel`. Add two focused presentational React components under `src/v5/ui/components`, then wire them into the mounted V5 shell without changing Electron window or IPC architecture. Creation returns the new project to the panel, which closes the dialog and refreshes the list instead of auto-opening the project.

**Tech Stack:** React 19, JSX, CSS, Node.js built-in test runner, Electron 42.

---

### Task 1: Lock the requested source contract with a failing regression test

**Files:**
- Create: `tests/project-manager-modal-toast-source.test.mjs`
- Inspect: `src/v5/ui/V5AppShell.jsx`
- Inspect: `src/App.css`

- [ ] **Step 1: Write the failing source-contract test**

Create a Node test that reads the mounted shell, new components, and CSS. It must assert: imports for `CreateProjectDialog` and `Toast`; no inline `project-create-form`; one `openCreateProjectDialog` button; an overflow button whose menu contains `导入项目` but not `新建项目`; dialog empty-name guard and disabled confirmation; Toast timer; success/error wiring; fixed Toast positioning; and no project-manager `FloatingWindow` or new Electron `BrowserWindow` behavior.

```js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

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
```

- [ ] **Step 2: Run the new test and verify RED**

Run:

```bash
node --test tests/project-manager-modal-toast-source.test.mjs
```

Expected: FAIL because `CreateProjectDialog.jsx` and `Toast.jsx` do not exist and the inline form still exists.

### Task 2: Add focused React dialog and Toast components

**Files:**
- Create: `src/v5/ui/components/CreateProjectDialog.jsx`
- Create: `src/v5/ui/components/Toast.jsx`
- Test: `tests/project-manager-modal-toast-source.test.mjs`

- [ ] **Step 1: Implement `CreateProjectDialog`**

Implement a controlled dialog with `isOpen`, `projectName`, `isCreating`, `onProjectNameChange`, `onConfirm`, and `onCancel`. Compute `trimmedName`, guard submit, auto-focus the input, close on Escape when idle, and render the empty-name hint plus disabled confirmation.

```jsx
import { useEffect } from "react";

export default function CreateProjectDialog({
  isOpen,
  projectName,
  isCreating,
  onProjectNameChange,
  onConfirm,
  onCancel
}) {
  const trimmedName = projectName.trim();

  useEffect(() => {
    if (!isOpen || isCreating) return undefined;
    function handleKeyDown(event) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isCreating, onCancel]);

  if (!isOpen) return null;

  function handleSubmit(event) {
    event.preventDefault();
    if (!trimmedName || isCreating) return;
    onConfirm(trimmedName);
  }

  return (
    <div className="project-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isCreating) onCancel();
    }}>
      <section className="project-dialog" role="dialog" aria-modal="true" aria-labelledby="create-project-title">
        <h2 id="create-project-title">新建项目</h2>
        <p>输入项目名称，创建后会显示在项目列表中。</p>
        <form onSubmit={handleSubmit}>
          <label htmlFor="create-project-name">项目名称</label>
          <input id="create-project-name" autoFocus value={projectName} onChange={(event) => onProjectNameChange(event.target.value)} />
          {!trimmedName && <span className="project-dialog-hint">请输入项目名称</span>}
          <div className="project-dialog-actions">
            <button className="secondary" type="button" disabled={isCreating} onClick={onCancel}>取消</button>
            <button className="success" type="submit" disabled={isCreating || !trimmedName}>{isCreating ? "创建中..." : "确认创建"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
```

- [ ] **Step 2: Implement `Toast`**

Implement one notification at a time with a 2500 ms default timeout and accessible role.

```jsx
import { useEffect, useEffectEvent } from "react";

export default function Toast({ notification, onDismiss, duration = 2500 }) {
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!notification) return undefined;
    const timer = window.setTimeout(() => dismiss(notification.id), duration);
    return () => window.clearTimeout(timer);
  }, [notification, duration]);
  if (!notification) return null;
  const isError = notification.type === "error";
  return (
    <div className="app-toast-container">
      <div className={`app-toast ${isError ? "is-error" : "is-success"}`} role={isError ? "alert" : "status"}>
        {notification.message}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Run the focused test**

Run `node --test tests/project-manager-modal-toast-source.test.mjs`.

Expected: still FAIL only on shell and CSS wiring, proving component assertions now pass.

### Task 3: Wire dialog, overflow menu, list refresh, and notifications into the mounted shell

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Test: `tests/project-manager-modal-toast-source.test.mjs`

- [ ] **Step 1: Add component imports and panel state**

Import the two components. Replace the default `projectName` of `新项目` with `""`, and add `isCreateDialogOpen`, `isPageMenuOpen`, and `toast` state. Add `showToast`, `openCreateProjectDialog`, and `closeCreateProjectDialog` helpers. The page menu closes after any choice.

- [ ] **Step 2: Convert terminal statuses to Toast**

Use `showToast(message, "success")` for creation, deletion, import, export, rename, and background-management successes. Use `showToast(message, "error")` for corresponding failures and list/open failures. Remove the persistent `project-status-note` render.

- [ ] **Step 3: Make create stay on the project page**

Change the shell-level `handleCreateProject(name)` to return `result.project` after successful IPC creation instead of calling `openProject`. In the panel handler, reject blank trimmed input, await `onCreateProject`, close and reset the dialog, silently refresh the list, then show `项目已创建：<name>`.

- [ ] **Step 4: Replace the inline top form**

Render one primary button with `onClick={openCreateProjectDialog}`. Add a visually secondary `⋯` button with `aria-label="更多项目操作"`; its `project-page-menu` contains only `导入项目`. Keep per-project export, delete, rename, and background actions in the existing project card/context menus so those actions retain an unambiguous target.

- [ ] **Step 5: Mount dialog and Toast**

Render `CreateProjectDialog` and `Toast` inside `ProjectHomePanel`, with Toast dismissal guarded by notification id so a stale timeout cannot dismiss a newer notification.

- [ ] **Step 6: Run focused and existing project-manager tests**

Run:

```bash
node --test tests/project-manager-modal-toast-source.test.mjs tests/project-manager-main-page-source.test.mjs tests/project-delete-source.test.mjs tests/project-import-export-ui-source.test.mjs tests/project-home-loading-source.test.mjs
```

Expected: component/shell tests pass; the old compact inline-form test may fail and must be updated in Task 4 to assert the new action layout instead of deleted markup.

### Task 4: Add scoped styling and update obsolete layout assertions

**Files:**
- Modify: `src/App.css`
- Modify: `tests/project-import-export-ui-source.test.mjs`
- Test: `tests/project-manager-modal-toast-source.test.mjs`

- [ ] **Step 1: Add scoped page action, menu, dialog, and Toast styles**

Add `.project-home-primary-actions`, `.project-page-menu-wrap`, `.project-page-menu`, `.project-dialog-backdrop`, `.project-dialog`, `.project-dialog-hint`, `.project-dialog-actions`, `.app-toast-container`, and success/error Toast rules. The backdrop and Toast use `position: fixed`; the dialog is centered; Toast sits at `top: 78px; right: 24px;` and never enters layout flow.

- [ ] **Step 2: Remove obsolete inline-form rules**

Delete `.project-create-form`, its input rules, and obsolete mobile overrides. Update the header grid to fit heading plus compact actions, preserving existing colors, radii, shadows, and responsive behavior.

- [ ] **Step 3: Update the existing import/export UI source test**

Replace assertions for `.project-create-form input` with assertions that the primary actions stay compact, the page menu exists, and project card action buttons remain present for targeted export.

- [ ] **Step 4: Verify GREEN for the scoped project-manager tests**

Run the Task 3 command again.

Expected: all selected tests PASS with zero failures.

### Task 5: Full verification in the Electron application

**Files:**
- Verify only; do not modify unrelated modules.

- [ ] **Step 1: Run the complete automated test suite**

Run `npm test` and require exit code 0.

- [ ] **Step 2: Run the production build**

Run `npm run build` and require exit code 0.

- [ ] **Step 3: Start the actual Electron application**

Run exactly:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Do not use browser pages or browser screenshots as evidence.

- [ ] **Step 4: Verify the requested interaction in Electron**

Confirm `/project-manager` remains mounted; top has one create button and no name field; overflow contains import but no duplicate create; empty-name confirmation is disabled with hint; valid creation closes the dialog and refreshes the list; creation/deletion/import/export success and failures use transient floating Toast; opening projects and existing project card actions still work.

- [ ] **Step 5: Run the project regression sanity checklist**

Confirm the main interface, background rhythm, Preview, Projection, dual-screen behavior, Dock, Dock dragging, split-bar dragging, lyrics paging, and pure black projection background remain operational.
