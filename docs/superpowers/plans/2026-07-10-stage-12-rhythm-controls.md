# Stage-12 Rhythm Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a unified background-rhythm enable switch, Flow/Pulse/Wave/Ambient mode selector, and live 0.5x–3x speed control that stays synchronized across Preview, Projection, and the independent Electron projector window.

**Architecture:** Replace the legacy `lyricRhythmSpeed` state with normalized `rhythmSettings`, pass live presentation settings beside immutable StageSnapshot data through the existing output clients, and send settings immediately over the existing projector IPC. Keep `ConsoleRhythmBackground` inside `RenderRoot` before stage content; use mode classes and `--rhythm-speed` so speed changes do not rebuild lyric snapshots.

**Tech Stack:** React 19, CSS custom properties/keyframes, Vite SSR test loading, Node `node:test`, Electron IPC.

---

### Task 1: Define and test the unified rhythm settings contract

**Files:**
- Create: `src/v5/rhythm/rhythmSettings.js`
- Create: `src/v5/rhythm/rhythmSettings.test.js`

- [ ] **Step 1: Write the failing normalization and legacy-migration tests**

Create tests covering the exact public contract:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RHYTHM_SETTINGS,
  RHYTHM_MODES,
  normalizeRhythmSettings
} from "./rhythmSettings.js";

test("rhythm settings default to enabled Flow at 1x", () => {
  assert.deepEqual(normalizeRhythmSettings(), DEFAULT_RHYTHM_SETTINGS);
  assert.deepEqual(RHYTHM_MODES, ["flow", "pulse", "wave", "ambient"]);
});

test("rhythm settings preserve valid mode and clamp numeric speed", () => {
  assert.deepEqual(
    normalizeRhythmSettings({ enabled: false, mode: "wave", speed: 4 }),
    { enabled: false, mode: "wave", speed: 3 }
  );
  assert.deepEqual(
    normalizeRhythmSettings({ enabled: true, mode: "unknown", speed: 0.1 }),
    { enabled: true, mode: "flow", speed: 0.5 }
  );
});

test("legacy rhythm speed migrates without creating duplicate state", () => {
  assert.deepEqual(normalizeRhythmSettings(undefined, "off"), {
    enabled: false,
    mode: "flow",
    speed: 1
  });
  assert.equal(normalizeRhythmSettings(undefined, "slow").speed, 0.5);
  assert.equal(normalizeRhythmSettings(undefined, "medium").speed, 1);
  assert.equal(normalizeRhythmSettings(undefined, "fast").speed, 2);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test src/v5/rhythm/rhythmSettings.test.js
```

Expected: FAIL because `rhythmSettings.js` does not exist.

- [ ] **Step 3: Implement the minimal normalized settings module**

Implement immutable mode/default constants and one normalizer:

```js
export const RHYTHM_MODES = Object.freeze(["flow", "pulse", "wave", "ambient"]);
export const DEFAULT_RHYTHM_SETTINGS = Object.freeze({
  enabled: true,
  mode: "flow",
  speed: 1
});

const LEGACY_SPEEDS = Object.freeze({ off: 1, slow: 0.5, medium: 1, fast: 2 });

export function normalizeRhythmSettings(settings, legacySpeed) {
  const source = settings && typeof settings === "object" ? settings : null;
  const legacyValue = Object.hasOwn(LEGACY_SPEEDS, legacySpeed)
    ? legacySpeed
    : null;
  const numericSpeed = Number(source?.speed);
  const speed = Number.isFinite(numericSpeed)
    ? Math.min(Math.max(numericSpeed, 0.5), 3)
    : legacyValue
      ? LEGACY_SPEEDS[legacyValue]
      : 1;

  return {
    enabled: source ? source.enabled !== false : legacyValue !== "off",
    mode: RHYTHM_MODES.includes(source?.mode) ? source.mode : "flow",
    speed
  };
}
```

- [ ] **Step 4: Run the test and verify GREEN**

Run: `node --test src/v5/rhythm/rhythmSettings.test.js`

Expected: 3 tests pass, 0 fail.

- [ ] **Step 5: Commit the settings contract**

```bash
git add src/v5/rhythm/rhythmSettings.js src/v5/rhythm/rhythmSettings.test.js
git commit -m "feat: define unified rhythm settings"
```

### Task 2: Build the dedicated RhythmSettingsPanel with TDD

**Files:**
- Create: `src/v5/ui/components/RhythmSettingsPanel.jsx`
- Create: `src/v5/ui/components/RhythmSettingsPanel.test.js`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`

- [ ] **Step 1: Write a failing component contract test**

Load the JSX module through Vite and render it to static markup. Assert the panel contains an enable control, all four mode options, a range input with `min="0.5"`, `max="3"`, `step="0.5"`, and the visible current value `1.0x`. Invoke the select and range handlers from the returned React tree and assert `onChange` receives complete next settings objects.

Core assertions:

```js
assert.match(markup, /背景律动/);
assert.match(markup, /Flow/);
assert.match(markup, /Pulse/);
assert.match(markup, /Wave/);
assert.match(markup, /Ambient/);
assert.match(markup, /min="0.5"/);
assert.match(markup, /max="3"/);
assert.match(markup, /step="0.5"/);
assert.match(markup, />1.0x</);
```

- [ ] **Step 2: Run the panel test and verify RED**

Run: `node --test src/v5/ui/components/RhythmSettingsPanel.test.js`

Expected: FAIL because the panel module does not exist.

- [ ] **Step 3: Implement the controlled settings panel**

Implement a stateless component with this interface:

```jsx
export function RhythmSettingsPanel({ settings, onChange }) {
  const updateSettings = (patch) => onChange?.({ ...settings, ...patch });

  return (
    <section className="rhythm-settings-panel" aria-label="背景律动设置">
      <div className="rhythm-settings-header">
        <strong>背景律动</strong>
        <button
          type="button"
          className={settings.enabled ? "is-active" : "secondary"}
          onClick={() => updateSettings({ enabled: !settings.enabled })}
        >
          {settings.enabled ? "开启" : "关闭"}
        </button>
      </div>
      <label>
        <span>模式</span>
        <select
          value={settings.mode}
          disabled={!settings.enabled}
          onChange={(event) => updateSettings({ mode: event.target.value })}
        >
          <option value="flow">Flow</option>
          <option value="pulse">Pulse</option>
          <option value="wave">Wave</option>
          <option value="ambient">Ambient</option>
        </select>
      </label>
      <label>
        <span>速度</span>
        <input
          type="range"
          min="0.5"
          max="3"
          step="0.5"
          value={settings.speed}
          disabled={!settings.enabled}
          onChange={(event) => updateSettings({ speed: Number(event.target.value) })}
        />
        <output>{settings.speed.toFixed(1)}x</output>
      </label>
    </section>
  );
}
```

- [ ] **Step 4: Replace the legacy speed buttons in LyricsControlDock**

Replace the `lyricRhythmSpeed` and `setLyricRhythmSpeed` props with `rhythmSettings` and `setRhythmSettings`. Import and mount:

```jsx
<RhythmSettingsPanel
  settings={rhythmSettings}
  onChange={setRhythmSettings}
/>
```

Keep the panel in the current central control/settings region; do not move it into the lyric list.

- [ ] **Step 5: Run the panel test and verify GREEN**

Run: `node --test src/v5/ui/components/RhythmSettingsPanel.test.js`

Expected: panel tests pass.

- [ ] **Step 6: Commit the panel**

```bash
git add src/v5/ui/components/RhythmSettingsPanel.jsx src/v5/ui/components/RhythmSettingsPanel.test.js src/v5/ui/components/LyricsControlDock.jsx
git commit -m "feat: add rhythm settings panel"
```

### Task 3: Pass live settings through the existing Stage Renderer

**Files:**
- Modify: `src/v5/ui/components/OutputWorkspace.jsx`
- Modify: `src/v5/ui/components/PreviewOutput.jsx`
- Modify: `src/v5/ui/components/ProgramOutput.jsx`
- Modify: `src/v5/ui/components/ProjectionOutput.jsx`
- Modify: `src/v5/render/RenderRoot.jsx`
- Modify: `src/v5/ui/components/ConsoleRhythmBackground.jsx`
- Modify: `src/v5/render/RenderRoot.test.js`
- Modify: `src/v5/outputs/outputContracts.test.js`

- [ ] **Step 1: Extend the output and render tests first**

Change the existing rhythm test input to separate live settings from the scene rhythm state:

```js
const rhythmSettings = { enabled: true, mode: "wave", speed: 2.5 };
const lyricMarkup = renderToStaticMarkup(
  React.createElement(RenderRoot, {
    renderResult: lyricRenderResult,
    rhythmSettings
  })
);

assert.equal(lyricMarkup.includes("rhythm-mode-wave"), true);
assert.equal(lyricMarkup.includes("--rhythm-speed:2.5"), true);
assert.equal(
  lyricMarkup.indexOf("lyric-rhythm-bg")
    < lyricMarkup.indexOf("data-v5-render-node=\"lyric\""),
  true
);
```

Extend `outputContracts.test.js` so both `OutputWorkspace` mounts and all three UI output clients must accept and forward `rhythmSettings` to `RenderRoot`.

- [ ] **Step 2: Run targeted tests and verify RED**

Run:

```bash
node --test src/v5/render/RenderRoot.test.js src/v5/outputs/outputContracts.test.js
```

Expected: FAIL because live settings are not yet forwarded and no mode/CSS variable is rendered.

- [ ] **Step 3: Add the live presentation prop chain**

Add `rhythmSettings` to `OutputWorkspace`; forward it to the UI `PreviewOutput`, `ProgramOutput`, and `ProjectionOutput`; each output passes it to `RenderRoot`:

```jsx
<RenderRoot
  renderResult={renderSnapshot(stageSnapshot)}
  rhythmSettings={rhythmSettings}
/>
```

Do not alter the fixed-stage output wrappers, StageSnapshot ownership, viewport calculation, or mount order.

- [ ] **Step 4: Let RenderRoot resolve visibility while the background receives presentation parameters**

Keep scene rhythm responsible for `enabled` and `active`, but remove legacy speed classes. Normalize the live prop and mount:

```jsx
<ConsoleRhythmBackground
  key="stage-rhythm-background"
  className={rhythmClassName}
  mode={normalizedSettings.mode}
  speed={normalizedSettings.speed}
/>
```

The background component only renders the existing container and four existing orb spans. Its root receives `rhythm-mode-${mode}` and:

```jsx
style={{ "--rhythm-speed": speed }}
```

- [ ] **Step 5: Run targeted tests and verify GREEN**

Run:

```bash
node --test src/v5/render/RenderRoot.test.js src/v5/outputs/outputContracts.test.js
```

Expected: both suites pass and the mount-order assertion remains green.

- [ ] **Step 6: Commit the renderer parameter chain**

```bash
git add src/v5/ui/components/OutputWorkspace.jsx src/v5/ui/components/PreviewOutput.jsx src/v5/ui/components/ProgramOutput.jsx src/v5/ui/components/ProjectionOutput.jsx src/v5/render/RenderRoot.jsx src/v5/ui/components/ConsoleRhythmBackground.jsx src/v5/render/RenderRoot.test.js src/v5/outputs/outputContracts.test.js
git commit -m "feat: pass live rhythm settings through outputs"
```

### Task 4: Replace duplicate app state and synchronize the projector window immediately

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/V5AppShellMigration.test.js`
- Modify: `src/utils/projectorSync.test.js`

- [ ] **Step 1: Write failing app-state and IPC regression tests**

Extend the migration test to require:

```js
assert.match(shellSource, /const \[rhythmSettings, setRhythmSettings\] = useState/);
assert.doesNotMatch(shellSource, /const \[lyricRhythmSpeed, setLyricRhythmSpeed\]/);
assert.match(shellSource, /rhythmSettings=\{rhythmSettings\}/);
assert.match(shellSource, /sendProgramToProjectorNow\([\s\S]*rhythmSettings/);
```

Extend the projector payload test with:

```js
rhythmSettings: { enabled: true, mode: "pulse", speed: 1.5 }
```

and assert the sent payload preserves that value independently of subsequent source mutation.

- [ ] **Step 2: Run targeted tests and verify RED**

Run:

```bash
node --test src/v5/ui/V5AppShellMigration.test.js src/utils/projectorSync.test.js
```

Expected: FAIL because the shell still owns `lyricRhythmSpeed` and does not immediately send live settings.

- [ ] **Step 3: Replace the state and persistence fields**

Import `normalizeRhythmSettings`. Initialize once:

```js
const [rhythmSettings, setRhythmSettings] = useState(() =>
  normalizeRhythmSettings(saved?.rhythmSettings, saved?.lyricRhythmSpeed)
);
```

Persist only `rhythmSettings`. During project/localStorage hydration, normalize `data.rhythmSettings` with `data.lyricRhythmSpeed` as a read-only legacy fallback. Remove all production reads and writes of `lyricRhythmSpeed`.

- [ ] **Step 4: Keep StageSnapshot rhythm data limited to visibility/activity**

Update `getProjectionStateRhythm` and program-state builders so snapshot rhythm contains only current visibility and voice activation:

```js
{
  enabled: ["lyric", "blank"].includes(state?.mode) && rhythmSettings.enabled,
  active: resolvedSnapshotActive ?? isVoiceRhythmActive
}
```

Mode and speed stay in the live output prop, so slider movement does not change the stable render key used by `useV5LegacyProjectionRender`.

- [ ] **Step 5: Send and apply live settings over existing Electron IPC**

When `rhythmSettings` changes in the console and the projector window is open, call the existing `sendProgramToProjectorNow` with the current Program state plus normalized `rhythmSettings`. In `applyProgramProjectionState`, apply received settings before rendering:

```js
if (nextProgramState.rhythmSettings) {
  setRhythmSettings(normalizeRhythmSettings(nextProgramState.rhythmSettings));
}
```

Also load the field during the projector window's localStorage fallback path. Do not create a new IPC channel.

- [ ] **Step 6: Pass the shared settings into both OutputWorkspace mounts and the panel**

Both console Preview/Projection and the independent projector branch receive:

```jsx
rhythmSettings={rhythmSettings}
```

Pass `rhythmSettings` and `setRhythmSettings` to `LyricsControlDock` through its existing prop object.

- [ ] **Step 7: Run targeted tests and verify GREEN**

Run:

```bash
node --test src/v5/rhythm/rhythmSettings.test.js src/v5/ui/V5AppShellMigration.test.js src/utils/projectorSync.test.js src/v5/outputs/outputContracts.test.js src/v5/render/RenderRoot.test.js
```

Expected: all targeted tests pass.

- [ ] **Step 8: Commit state migration and synchronization**

```bash
git add src/v5/ui/V5AppShell.jsx src/v5/ui/V5AppShellMigration.test.js src/utils/projectorSync.test.js
git commit -m "feat: synchronize rhythm settings across outputs"
```

### Task 5: Implement four CSS animation modes and compact dark controls

**Files:**
- Modify: `src/App.css`
- Modify: `src/v5/ui/V5AppShellMigration.test.js`

- [ ] **Step 1: Add failing CSS contract assertions**

Require the stylesheet to contain all four mode selectors, `--rhythm-speed`, duration division, and the dedicated panel classes while retaining the absolute Stage background rule:

```js
assert.match(cssSource, /\.rhythm-mode-flow/);
assert.match(cssSource, /\.rhythm-mode-pulse/);
assert.match(cssSource, /\.rhythm-mode-wave/);
assert.match(cssSource, /\.rhythm-mode-ambient/);
assert.match(cssSource, /var\(--rhythm-speed/);
assert.match(cssSource, /calc\([^)]*\/\s*var\(--rhythm-speed/);
assert.match(cssSource, /\.rhythm-settings-panel/);
```

- [ ] **Step 2: Run the migration test and verify RED**

Run: `node --test src/v5/ui/V5AppShellMigration.test.js`

Expected: FAIL because the four mode rules and new panel styles are absent.

- [ ] **Step 3: Replace legacy speed classes with mode-specific base durations**

Keep the current gradients, four orb elements, and existing Flow keyframes. Define base duration variables per mode and divide them by the live multiplier:

```css
.rhythm-mode-flow {
  --orb-a-base-duration: 10s;
  --orb-b-base-duration: 13s;
  --orb-c-base-duration: 16s;
  --orb-d-base-duration: 19s;
  --rhythm-wash-base-duration: 18s;
  --rhythm-pulse-base-duration: 1.6s;
}

.orb-a {
  animation-duration: calc(var(--orb-a-base-duration, 10s) / var(--rhythm-speed, 1));
}
```

- Flow uses the existing travel paths and wash.
- Pulse assigns a new expansion/contraction keyframe to the same four orbs, with staggered delays and stronger active-state breath.
- Wave assigns continuous, phase-shifted wave keyframes to the same orbs.
- Ambient reuses gentle travel with longer base durations and lower opacity.

Do not change `.lyric-rhythm-bg` positioning, z-index, dimensions, or Stage parent selectors.

- [ ] **Step 4: Style the dedicated panel in the existing dark UI language**

Replace the obsolete `.rhythm-speed-*` control styles with scoped `.rhythm-settings-*` rules. Keep compact spacing, `#020617`/`#111827` surfaces, slate borders, blue active state, and a single-row slider/value layout where width permits.

- [ ] **Step 5: Run the CSS contract and targeted render tests**

Run:

```bash
node --test src/v5/ui/V5AppShellMigration.test.js src/v5/ui/components/RhythmSettingsPanel.test.js src/v5/render/RenderRoot.test.js
```

Expected: all tests pass.

- [ ] **Step 6: Commit CSS modes and panel styling**

```bash
git add src/App.css src/v5/ui/V5AppShellMigration.test.js
git commit -m "feat: add rhythm animation modes"
```

### Task 6: Full automated and Electron verification

**Files:**
- Verify all modified files; do not add browser-test artifacts.

- [ ] **Step 1: Run the complete Node test suite**

Run:

```bash
node --test
```

Expected: 0 failing tests.

- [ ] **Step 2: Run lint and production build**

Run:

```bash
npm run lint
npm run build
```

Expected: both commands exit 0.

- [ ] **Step 3: Check the final diff and state duplication**

Run:

```bash
git diff --check
rg -n "lyricRhythmSpeed|rhythm-speed-(slow|medium|fast)" src
git status --short
```

Expected: no whitespace errors; no production legacy state/speed classes remain; only intended files are modified.

- [ ] **Step 4: Start the required Electron application**

Run exactly:

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Do not run `npm run dev` separately and do not open `http://127.0.0.1:5173` in a browser.

- [ ] **Step 5: Verify the requested behavior in Electron**

In the running desktop app verify:

- Default Flow mode appears and animates.
- Pulse, Wave, and Ambient visibly switch without remounting the background outside Stage Canvas.
- 0.5x, 1x, 1.5x, 2x, 2.5x, and 3x visibly change animation speed immediately.
- Preview and Projection change together.
- Open the independent projector window and verify mode, speed, and enable/disable changes arrive immediately without re-projecting the lyric page.
- Lyrics still page forward/backward correctly.
- Dock controls, Dock dragging, and both split-bar drags still work.
- Blank projection remains pure black.

- [ ] **Step 6: Record final evidence and commit any verification-only test adjustments**

If no changes were needed, do not create an empty commit. If a verified defect required a fix, return to RED/GREEN for that defect, rerun Tasks 6.1–6.5, then commit only the scoped fix.

## Plan self-review

- Spec coverage: unified state, legacy migration, four modes, 0.5x–3x speed, enable preservation, CSS-variable performance, Preview/Projection/projector IPC synchronization, Electron-only testing, lyrics and Dock regression checks are all assigned to tasks.
- Placeholder scan: no placeholder markers or unspecified test steps remain.
- Type consistency: every layer uses `rhythmSettings` with `{ enabled, mode, speed }`; legacy `lyricRhythmSpeed` is read only as a migration fallback and never retained as state.
