import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("project home source exposes import and export actions from App.jsx", () => {
  const source = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

  assert.match(source, /导入项目/);
  assert.match(source, /导出/);
  assert.match(source, /window\.electronAPI\?\.importProject/);
  assert.match(source, /window\.electronAPI\?\.exportProject/);
});

test("project home styles keep primary and low-frequency project actions compact", () => {
  const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

  assert.match(css, /\.project-home-page \.project-home-primary-actions\s*\{[\s\S]*?display:\s*flex;[\s\S]*?justify-content:\s*flex-end;/);
  assert.match(css, /\.project-home-page \.project-page-menu-wrap\s*\{[\s\S]*?position:\s*relative;/);
  assert.match(css, /\.project-home-page \.project-page-menu\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?right:\s*0;/);
  assert.match(css, /\.project-home-page \.project-card-actions,[\s\S]*?display:\s*flex;[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(css, /\.project-home-page \.project-card-action-button\s*\{[\s\S]*?min-height:\s*36px;[\s\S]*?white-space:\s*nowrap;/);
  assert.match(css, /@media \(max-width:\s*640px\)[\s\S]*\.project-home-page \.project-home-primary-actions\s*\{[\s\S]*justify-content:\s*flex-start;/);
});
