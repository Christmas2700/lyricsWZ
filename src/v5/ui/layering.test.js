import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../../App.css", import.meta.url), "utf8");

test("defines one shared layer scale for app content, chrome, and floating windows", () => {
  assert.match(css, /--z-main-content:\s*0;/);
  assert.match(css, /--z-main-chrome:\s*100;/);
  assert.match(css, /--z-floating-window:\s*1000;/);
  assert.match(css, /--z-danger-modal:\s*2000000000;/);
  assert.match(css, /\.console-header\s*\{[^}]*z-index:\s*var\(--z-main-chrome\)/s);
  assert.match(css, /\.console-three-column-layout\s*\{[^}]*z-index:\s*var\(--z-main-content\)/s);
  assert.match(css, /\.floating-window\s*\{[^}]*z-index:\s*calc\(var\(--z-floating-window\) \+ var\(--floating-window-order\)\)/s);
  assert.match(css, /\.modal-backdrop\s*\{[^}]*z-index:\s*var\(--z-danger-modal\)/s);
  assert.doesNotMatch(css, /\.song-edit-drawer\s*\{[^}]*z-index:/s);
});
