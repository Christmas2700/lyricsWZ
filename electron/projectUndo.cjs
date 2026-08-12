const fs = require("fs");
const path = require("path");
const { atomicWriteStringSync } = require("./atomicJsonFile.cjs");

const UNDO_SNAPSHOT_COOLDOWN_MS = 3000;

function getProjectUndoJsonPath(projectDir) {
  return path.join(projectDir, "undo.json");
}

function hasProjectUndoSnapshot({ fsModule = fs, undoFilePath }) {
  return fsModule.existsSync(undoFilePath);
}

function shouldWriteUndoSnapshot(lastUndoSnapshotAt, now = Date.now()) {
  return (
    !Number.isFinite(lastUndoSnapshotAt)
    || now - Number(lastUndoSnapshotAt) >= UNDO_SNAPSHOT_COOLDOWN_MS
  );
}

function saveProjectDocumentWithUndo({
  fsModule = fs,
  projectId,
  nextProjectDocument,
  projectFilePath,
  undoFilePath,
  lastUndoSnapshotAtByProjectId = {},
  now = Date.now(),
  skipUndoSnapshot = false
}) {
  fsModule.mkdirSync(path.dirname(projectFilePath), { recursive: true });

  let didWriteUndoSnapshot = false;

  if (
    !skipUndoSnapshot
    && fsModule.existsSync(projectFilePath)
    && shouldWriteUndoSnapshot(lastUndoSnapshotAtByProjectId[projectId], now)
  ) {
    atomicWriteStringSync(
      undoFilePath,
      fsModule.readFileSync(projectFilePath, "utf8"),
      { fsModule }
    );
    lastUndoSnapshotAtByProjectId[projectId] = now;
    didWriteUndoSnapshot = true;
  }

  atomicWriteStringSync(
    projectFilePath,
    JSON.stringify(nextProjectDocument, null, 2),
    { fsModule }
  );

  return {
    projectDocument: nextProjectDocument,
    didWriteUndoSnapshot,
    hasUndo: hasProjectUndoSnapshot({ fsModule, undoFilePath })
  };
}

function undoProjectDocument({ fsModule = fs, projectFilePath, undoFilePath }) {
  if (!hasProjectUndoSnapshot({ fsModule, undoFilePath })) {
    throw new Error("暂无可撤回修改");
  }

  const undoRaw = fsModule.readFileSync(undoFilePath, "utf8");
  const restoredDocument = JSON.parse(undoRaw);

  atomicWriteStringSync(projectFilePath, undoRaw, { fsModule });
  fsModule.unlinkSync(undoFilePath);

  return restoredDocument;
}

module.exports = {
  UNDO_SNAPSHOT_COOLDOWN_MS,
  getProjectUndoJsonPath,
  hasProjectUndoSnapshot,
  saveProjectDocumentWithUndo,
  shouldWriteUndoSnapshot,
  undoProjectDocument
};
