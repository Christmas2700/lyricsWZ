import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  UNDO_SNAPSHOT_COOLDOWN_MS,
  getProjectUndoJsonPath,
  saveProjectDocumentWithUndo,
  undoProjectDocument
} = require("../electron/projectUndo.cjs");

function createTempProjectPaths() {
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-projection-undo-"));
  const projectDir = path.join(projectRoot, "project-a");
  fs.mkdirSync(projectDir, { recursive: true });
  return {
    projectRoot,
    projectDir,
    projectFilePath: path.join(projectDir, "project.json"),
    undoFilePath: path.join(projectDir, "undo.json")
  };
}

test("getProjectUndoJsonPath stores undo snapshots next to the project file", () => {
  const projectDir = "/tmp/projects/project-123";
  assert.equal(getProjectUndoJsonPath(projectDir), "/tmp/projects/project-123/undo.json");
});

test("saveProjectDocumentWithUndo snapshots the previous project file and throttles overwrite for 3 seconds", () => {
  const { projectFilePath, undoFilePath } = createTempProjectPaths();
  const snapshotTimes = {};
  const originalProject = {
    id: "project-a",
    name: "初始项目",
    updatedAt: "2026-05-31T00:00:00.000Z",
    data: { songs: [{ id: 1, title: "旧内容" }], slides: [] }
  };

  fs.writeFileSync(projectFilePath, JSON.stringify(originalProject, null, 2), "utf8");

  const firstSave = saveProjectDocumentWithUndo({
    projectId: "project-a",
    nextProjectDocument: {
      ...originalProject,
      updatedAt: "2026-05-31T00:00:01.000Z",
      data: { songs: [{ id: 1, title: "第一次修改" }], slides: [] }
    },
    projectFilePath,
    undoFilePath,
    lastUndoSnapshotAtByProjectId: snapshotTimes,
    now: 1_000
  });

  assert.equal(firstSave.didWriteUndoSnapshot, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(undoFilePath, "utf8")), originalProject);

  const secondSave = saveProjectDocumentWithUndo({
    projectId: "project-a",
    nextProjectDocument: {
      ...originalProject,
      updatedAt: "2026-05-31T00:00:02.000Z",
      data: { songs: [{ id: 1, title: "第二次修改" }], slides: [] }
    },
    projectFilePath,
    undoFilePath,
    lastUndoSnapshotAtByProjectId: snapshotTimes,
    now: 1_000 + UNDO_SNAPSHOT_COOLDOWN_MS - 1
  });

  assert.equal(secondSave.didWriteUndoSnapshot, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(undoFilePath, "utf8")), originalProject);
});

test("undoProjectDocument restores the previous snapshot and removes undo.json", () => {
  const { projectFilePath, undoFilePath } = createTempProjectPaths();
  const currentProject = {
    id: "project-a",
    name: "主日项目",
    updatedAt: "2026-05-31T00:00:03.000Z",
    data: { songs: [{ id: 1, title: "当前内容" }], slides: [{ id: "slide-1" }] }
  };
  const previousProject = {
    id: "project-a",
    name: "主日项目",
    updatedAt: "2026-05-31T00:00:01.000Z",
    data: { songs: [{ id: 1, title: "撤回前内容" }], slides: [] }
  };

  fs.writeFileSync(projectFilePath, JSON.stringify(currentProject, null, 2), "utf8");
  fs.writeFileSync(undoFilePath, JSON.stringify(previousProject, null, 2), "utf8");

  const restored = undoProjectDocument({ projectFilePath, undoFilePath });

  assert.deepEqual(restored, previousProject);
  assert.deepEqual(JSON.parse(fs.readFileSync(projectFilePath, "utf8")), previousProject);
  assert.equal(fs.existsSync(undoFilePath), false);
});
