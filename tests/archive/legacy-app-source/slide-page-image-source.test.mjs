import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const appSource = fs.readFileSync(new URL("../src/v5/ui/V5AppShell.jsx", import.meta.url), "utf8");
const mainSource = fs.readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
const preloadSource = fs.readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8");
const cssSource = fs.readFileSync(new URL("../src/App.css", import.meta.url), "utf8");

test("slide source defines independent default image data and normalization", () => {
  assert.match(appSource, /const defaultSlideImage = \{/);
  assert.match(appSource, /function normalizeSlideImage\(image = \{\}\)/);
  assert.match(appSource, /image: normalizeSlideImage\(slide\.image\)/);
});

test("slide editor updates image state immutably", () => {
  assert.match(appSource, /setSlideForm\(\(prev\) => \(\{/);
  assert.match(appSource, /image: \{\s*\.\.\.prev\.image/);
});

test("main process exposes a slide image selector that copies files into the current project", () => {
  assert.match(mainSource, /ipcMain\.handle\("select-slide-image"/);
  assert.match(mainSource, /slide-images/);
  assert.match(mainSource, /copyFile/);
});

test("preload exposes the slide image selector bridge", () => {
  assert.match(
    preloadSource,
    /selectSlideImage: \(projectId\) => ipcRenderer\.invoke\("select-slide-image", \{ projectId \}\)/
  );
});

test("slide editor source includes image controls and projection rendering", () => {
  assert.match(appSource, /选择图片/);
  assert.match(appSource, /删除图片/);
  assert.match(appSource, /显示图片/);
  assert.match(appSource, /className="slide-page-image"/);
  assert.match(appSource, /window\.electronAPI\?\.selectSlideImage/);
});

test("slide image styles keep images below text and inside the stage", () => {
  assert.match(cssSource, /\.slide-page-image \{/);
  assert.match(cssSource, /object-fit: contain/);
  assert.match(cssSource, /\.slide-content-layer \{/);
});
