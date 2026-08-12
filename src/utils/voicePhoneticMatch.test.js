import test from "node:test";
import assert from "node:assert/strict";

import { getChinesePhoneticSimilarity } from "./voicePhoneticMatch.js";

test("matches lyric phrases when accented Mandarin is transcribed as homophones", () => {
  const similarity = getChinesePhoneticSimilarity(
    "我们线上暂没",
    "我们献上赞美"
  );

  assert.ok(similarity >= 0.9, `expected strong phonetic match, got ${similarity}`);
});

test("does not treat unrelated Chinese phrases as a phonetic match", () => {
  const similarity = getChinesePhoneticSimilarity(
    "今天天气很好",
    "荣耀归于真神"
  );

  assert.ok(similarity < 0.55, `expected weak phonetic match, got ${similarity}`);
});
