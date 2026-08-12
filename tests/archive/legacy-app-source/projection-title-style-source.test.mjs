import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDir, "..");
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

test("projection title rendering resolves Program styles from frozen snapshot displayStyle", () => {
  assert.match(appSource, /const resolvedDisplayStyle = state\.snapshot\?\.displayStyle[\s\S]*normalizeDisplayStyle\(state\.snapshot\.displayStyle\)[\s\S]*: displayStyle;/);
  assert.match(appSource, /const resolvedTitleStyle = \{[\s\S]*fontSize: getCanvasFontSize\(resolvedDisplayStyle\.slideTitle\.fontSize\)/);
  assert.match(appSource, /mode: state\?\.mode,\s*fontSize: resolvedTitleStyle\?\.fontSize,\s*resolvedTitleStyle/);
});
