import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const mainSource = fs.readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
const preloadSource = fs.readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8");
const shellSource = fs.readFileSync(new URL("../src/v5/ui/V5AppShell.jsx", import.meta.url), "utf8");
const projectionOutputSource = fs.readFileSync(
  new URL("../src/v5/ui/components/ProjectionOutput.jsx", import.meta.url),
  "utf8"
);

test("rhythm updates use a background-only IPC path", () => {
  assert.match(preloadSource, /updateProjectorRhythm/);
  assert.match(preloadSource, /onProjectorRhythmUpdate/);
  assert.match(mainSource, /projection:update-rhythm/);
  assert.match(mainSource, /projector:rhythm-update/);
  assert.match(shellSource, /updateProjectorRhythm\(rhythmSettings\)/);
  assert.match(shellSource, /onProjectorRhythmUpdate/);
  assert.doesNotMatch(
    shellSource,
    /sendProgramToProjectorNow\(undefined,\s*\{\s*rhythmSettings\s*\}\)/
  );
});

test("projection content render is memoized independently from background rhythm props", () => {
  assert.match(projectionOutputSource, /useMemo/);
  assert.match(
    projectionOutputSource,
    /useMemo\(\(\)\s*=>\s*renderSnapshot\(stageSnapshot\),\s*\[stageSnapshot\]\)/
  );
});

test("IPC-backed projector has no whole-workspace storage refresh fallback", () => {
  const listenerStart = shellSource.indexOf("const unsubscribeProjectorState");
  const effectStart = shellSource.lastIndexOf("useEffect(() => {", listenerStart);
  const effectEnd = shellSource.indexOf("}, [isProjectorWindow]);", effectStart);
  const projectorEffect = shellSource.slice(effectStart, effectEnd);

  assert.doesNotMatch(projectorEffect, /localStorage|setInterval|addEventListener\("storage"/);
  assert.match(projectorEffect, /notifyProjectorReady/);
});

test("projection output schedules background before rhythm effects", () => {
  assert.match(projectionOutputSource, /requestAnimationFrame/);
  assert.match(projectionOutputSource, /background:\s*effectiveVisualPhase\s*>=\s*1/);
  assert.match(projectionOutputSource, /effects:\s*effectiveVisualPhase\s*>=\s*2/);
  assert.ok(
    projectionOutputSource.indexOf("setVisualPhase(1)")
      < projectionOutputSource.indexOf("setVisualPhase(2)")
  );
});
