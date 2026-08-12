import { pinyin } from "pinyin-pro";

function getEditDistance(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_item, index) => index);

  for (let aIndex = 1; aIndex <= a.length; aIndex += 1) {
    const current = [aIndex];
    for (let bIndex = 1; bIndex <= b.length; bIndex += 1) {
      const substitutionCost = a[aIndex - 1] === b[bIndex - 1] ? 0 : 1;
      current[bIndex] = Math.min(
        current[bIndex - 1] + 1,
        previous[bIndex] + 1,
        previous[bIndex - 1] + substitutionCost
      );
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[b.length];
}

function getPinyinSyllables(text) {
  const chineseText = (String(text || "").match(/[\p{Script=Han}]/gu) || []).join("");
  if (!chineseText) return [];
  return pinyin(chineseText, {
    toneType: "none",
    type: "array"
  }).filter(Boolean);
}

export function getChinesePhoneticSimilarity(a, b) {
  const aSyllables = getPinyinSyllables(a);
  const bSyllables = getPinyinSyllables(b);
  const longestLength = Math.max(aSyllables.length, bSyllables.length);

  if (longestLength < 2 || !aSyllables.length || !bSyllables.length) return 0;
  return 1 - getEditDistance(aSyllables, bSyllables) / longestLength;
}
