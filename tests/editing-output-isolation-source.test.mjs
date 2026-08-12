import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const shellSource = fs.readFileSync(
  path.join(process.cwd(), "src/v5/ui/V5AppShell.jsx"),
  "utf8"
);

function getFunctionSource(functionName) {
  const start = shellSource.indexOf(`function ${functionName}(`);
  assert.notEqual(start, -1, `Missing function ${functionName}`);

  const signatureEnd = shellSource.indexOf(") {", start);
  const bodyStart = signatureEnd < 0 ? -1 : signatureEnd + 2;
  assert.notEqual(bodyStart, -1, `Missing body for ${functionName}`);

  let depth = 0;
  for (let index = bodyStart; index < shellSource.length; index += 1) {
    if (shellSource[index] === "{") depth += 1;
    if (shellSource[index] === "}") depth -= 1;
    if (depth === 0) return shellSource.slice(start, index + 1);
  }

  assert.fail(`Unclosed body for ${functionName}`);
}

const outputMutationPattern =
  /\b(?:setPreviewState|setProjectionMode|setProjectedSongId|setProgramSnapshot|setLastProjectedBackground|setCurrentLyricPageIndex|clearPreview|clearProjection)\s*\(/;

test("switching the current editing song leaves Preview and Projection untouched", () => {
  const selectSongSource = getFunctionSource("selectSong");
  const editingSelectionSource = getFunctionSource("selectSongForEditing");
  const songCardSource = getFunctionSource("handleSongCardClick");

  assert.match(selectSongSource, /selectSongForEditing\(song\.id\)/);
  assert.doesNotMatch(selectSongSource, /selectSongForPreview/);
  assert.doesNotMatch(editingSelectionSource, outputMutationPattern);
  assert.doesNotMatch(songCardSource, outputMutationPattern);
});

test("switching resource tabs, slide groups, or editing slides leaves outputs untouched", () => {
  for (const functionName of [
    "openSlidesPanel",
    "selectCountdownPanel",
    "selectSlideForEditing",
    "handleSlidePreviewClick",
    "handleSlideGroupSelect"
  ]) {
    assert.doesNotMatch(
      getFunctionSource(functionName),
      outputMutationPattern,
      `${functionName} must only update editing/control state`
    );
  }
});

test("Preview content is the stored Preview snapshot, not a fallback derived from the editing song", () => {
  assert.match(shellSource, /const effectivePreviewState = previewState;/);
  assert.doesNotMatch(
    shellSource,
    /const effectivePreviewState = \(\(\) => \{[\s\S]*?songFormLyricPages/
  );
});

test("explicit Preview and projection actions own Preview updates", () => {
  assert.match(
    getFunctionSource("selectSlideForPreview"),
    /setPreviewState\(buildSlidePreviewState\(safeIndex,\s*\{/
  );
  assert.match(getFunctionSource("selectLyricPageForPreview"), /setPreviewState\(/);
  assert.match(getFunctionSource("sendCurrentSelectionToPreview"), /selectLyricPageForPreview/);
  assert.match(getFunctionSource("clearPreview"), /setPreviewState\(/);

  for (const functionName of ["projectSongTitle", "projectLyricPage", "projectSlide"]) {
    assert.match(
      getFunctionSource(functionName),
      /setPreviewState\(cloneProjectionData\(nextProgramState\)\)/,
      `${functionName} must mirror the successfully projected snapshot into Preview`
    );
  }
});
