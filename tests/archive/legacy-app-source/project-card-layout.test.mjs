import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("project rename controls use bounded card-local classes", () => {
  const source = fs.readFileSync(path.join(root, "src/components/ProjectHome.jsx"), "utf8");

  assert.match(source, /className="project-name-edit-row"/);
  assert.match(source, /className="project-name-input"/);
  assert.match(source, /className="project-name-save-button"/);
  assert.match(source, /className="project-name"/);
});

test("project card edit layout prevents overflow", () => {
  const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

  assert.match(css, /\.project-card,\s*\.project-card \* \{[\s\S]*?box-sizing: border-box;[\s\S]*?\}/);
  assert.match(css, /\.project-card \{[\s\S]*?overflow: hidden;[\s\S]*?\}/);
  assert.match(css, /\.project-name-edit-row \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) auto;[\s\S]*?max-width: 100%;[\s\S]*?\}/);
  assert.match(css, /\.project-name-input \{[\s\S]*?min-width: 0;[\s\S]*?max-width: 100%;[\s\S]*?\}/);
  assert.match(css, /\.project-name-save-button \{[\s\S]*?white-space: nowrap;[\s\S]*?\}/);
  assert.match(css, /\.project-name \{[\s\S]*?overflow-wrap:\s*break-word;[\s\S]*?word-break:\s*normal;[\s\S]*?white-space:\s*normal;[\s\S]*?\}/);
});

test("project card switches to vertical layout before narrow widths crush the content", () => {
  const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

  assert.match(css, /@media \(max-width:\s*900px\)\s*\{[\s\S]*\.project-card\s*\{[\s\S]*padding:\s*0;[\s\S]*\}[\s\S]*\.project-card-overlay\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\);[\s\S]*gap:\s*16px;[\s\S]*\}[\s\S]*\.project-card-content\s*\{[\s\S]*text-align:\s*left;[\s\S]*\}/);
  assert.match(css, /@media \(max-width:\s*640px\)\s*\{[\s\S]*\.project-name\s*\{[\s\S]*font-size:\s*20px;[\s\S]*\}[\s\S]*\.project-card-action-button\s*\{[\s\S]*min-width:\s*96px;[\s\S]*\}/);
});
