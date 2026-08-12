import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mainProcessSource = readFileSync(
  resolve(process.cwd(), "electron/main.cjs"),
  "utf8"
);

test("main window resets Electron page zoom to a 1:1 UI scale", () => {
  const createMainWindowSource = mainProcessSource.match(
    /function createMainWindow\(\) \{[\s\S]*?\n\}/
  )?.[0] || "";

  assert.match(
    createMainWindowSource,
    /mainWindow\.webContents\.setZoomFactor\(1\)/
  );
});

test("projector window does not reuse the main-window zoom reset", () => {
  const createProjectorWindowSource = mainProcessSource.match(
    /function createProjectorWindow\(\) \{[\s\S]*?\n\}/
  )?.[0] || "";

  assert.doesNotMatch(
    createProjectorWindowSource,
    /mainWindow\.webContents\.setZoomFactor/
  );
});
