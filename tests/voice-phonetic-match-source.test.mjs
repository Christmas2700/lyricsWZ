import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const appShellPath = path.join(testDir, "../src/v5/ui/V5AppShell.jsx");
const appShellSource = fs.readFileSync(appShellPath, "utf8");

test("Chinese lyric scoring includes phonetic similarity for accented Mandarin", () => {
  assert.match(
    appShellSource,
    /import\s*\{\s*getChinesePhoneticSimilarity\s*\}\s*from\s*"\.\.\/\.\.\/utils\/voicePhoneticMatch\.js"/
  );
  assert.match(
    appShellSource,
    /const phoneticSimilarity = getChinesePhoneticSimilarity\(recognized, line\)/
  );
  assert.match(appShellSource, /phoneticSimilarity \* 0\.94/);
});
