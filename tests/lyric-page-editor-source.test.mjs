import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDir, "..");
const appSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");

test("lyric page editor keeps line selection and lyric text editing in one panel", () => {
  assert.match(appSource, /const \[lyricPageTextDraft, setLyricPageTextDraft\] = useState\(\{\}\);/);
  assert.match(appSource, />选择本页歌词</);
  assert.match(appSource, />修改已选歌词文字</);
  assert.match(appSource, /Object\.fromEntries\(/);
  assert.match(appSource, /setLyricPageTextDraft\(\(oldDraft\) => \{/);
});

test("lyric page editor save path updates both selected line indexes and shared lyrics text", () => {
  assert.match(appSource, /Object\.entries\(lyricPageTextDraft\)\.forEach\(\(\[lineIndex, text\]\) => \{/);
  assert.match(appSource, /nextLyrics\[safeLineIndex\] = textValue;/);
  assert.match(appSource, /lyricPages: normalizedLyricPages/);
  assert.match(appSource, /lyricsText: nextLyrics\.join\("\\n"\)/);
});

test("lyric page editor styles include compact selection and textarea sections", () => {
  assert.match(cssSource, /\.lyric-page-editor \{[\s\S]*?display: flex;[\s\S]*?flex-direction: column;/);
  assert.match(cssSource, /\.lyric-page-line-choice \{[\s\S]*?grid-template-columns:\s*auto 48px minmax\(0, 1fr\);/);
  assert.match(cssSource, /\.lyric-page-line-textarea-row \{[\s\S]*?grid-template-columns:\s*56px minmax\(0, 1fr\);/);
  assert.match(cssSource, /\.lyric-page-line-textarea \{[\s\S]*?resize:\s*vertical;/);
});
