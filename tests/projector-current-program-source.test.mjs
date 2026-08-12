import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const shell = fs.readFileSync(
  path.join(process.cwd(), "src/v5/ui/V5AppShell.jsx"),
  "utf8",
);
const main = fs.readFileSync(path.join(process.cwd(), "electron/main.cjs"), "utf8");
const preload = fs.readFileSync(path.join(process.cwd(), "electron/preload.cjs"), "utf8");

test("the physical projector renders the current Program snapshot instead of a stale recovered frame", () => {
  const projectorBranchEnd = shell.indexOf(
    "if (!isProjectorWindow && projectViewMode === \"booting\")",
  );
  const projectorBranchStart = shell.lastIndexOf(
    "if (isProjectorWindow) {",
    projectorBranchEnd,
  );

  assert.notEqual(projectorBranchStart, -1);
  assert.notEqual(projectorBranchEnd, -1);

  const projectorBranch = shell.slice(projectorBranchStart, projectorBranchEnd);
  assert.match(projectorBranch, /stageSnapshot=\{programOutputRenderState\.snapshot\}/);
  assert.doesNotMatch(projectorBranch, /projectionOutputRenderState/);
  assert.doesNotMatch(shell, /const projectionOutputRenderState = useV5LegacyProjectionRender/);
});

test("projector skips saved workspace hydration and storage polling", () => {
  assert.match(shell, /const saved = isProjectorWindow \? null : loadSavedState\(\)/);
  const listenerStart = shell.indexOf("const unsubscribeProjectorState");
  const effectStart = shell.lastIndexOf("useEffect(() => {", listenerStart);
  const effectEnd = shell.indexOf("}, [isProjectorWindow]);", effectStart);
  const projectorEffect = shell.slice(effectStart, effectEnd);

  assert.notEqual(effectStart, -1);
  assert.doesNotMatch(projectorEffect, /localStorage|getItem|setInterval|storage/);
  assert.match(projectorEffect, /notifyProjectorReady/);
});

test("main renderer continuously publishes only the compact current Program snapshot", () => {
  assert.match(preload, /syncProjectorState:\s*\(payload\)\s*=>\s*ipcRenderer\.send\("projector:sync-state"/);
  assert.match(preload, /notifyProjectorReady:\s*\(\)\s*=>\s*ipcRenderer\.send\("projector:ready"/);
  assert.match(main, /ipcMain\.on\("projector:sync-state"/);
  assert.match(main, /ipcMain\.on\("projector:ready"/);
  assert.match(shell, /createProjectorPayload\(programState/);
  assert.match(shell, /syncProjectorState\(latestCompactProjectionPayload\)/);
  assert.doesNotMatch(shell, /syncProjectorState\([^)]*songs/);
  assert.doesNotMatch(shell, /syncProjectorState\([^)]*slideGroups/);
});
