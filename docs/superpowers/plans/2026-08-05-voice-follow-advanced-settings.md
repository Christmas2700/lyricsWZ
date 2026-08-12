# Voice Follow Advanced Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate ordinary voice-follow controls from default-hidden developer diagnostics, remove duplicate configuration entry points, and add a confirmed restore-defaults action without changing recognition or projection behavior.

**Architecture:** Keep every setting connected to its existing `V5AppShell` state and setter. Reorder only the voice-follow advanced JSX in `LyricsControlDock`, reuse `showVoiceFollowDebugInfo` as the single developer disclosure state, remove the duplicate global debug visibility control, and add local CSS for the compact two-level layout.

**Tech Stack:** React JSX, existing CSS, Node.js built-in test runner, Vite/Electron.

---

### Task 1: Lock the new UI contract with a failing source test

**Files:**
- Modify: `tests/voice-follow-ui-source.test.mjs:171-220`
- Test: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Replace the old advanced-settings assertions with structural boundaries**

Add helper extraction around the advanced panel, ordinary settings, and developer disclosure. Assert that the ordinary section contains `voiceFollowAutoMode`, both follow presets, the two thresholds, the four timing controls, and the restore button. Assert that it does not contain model/source/grammar/audio-block/debug controls.

```js
const advancedPanelStart = dock.indexOf('<div className="voice-follow-advanced-panel">');
const developerToggleStart = dock.indexOf('className="voice-follow-developer-toggle"', advancedPanelStart);
const developerPanelStart = dock.indexOf('{showVoiceFollowDebugInfo && (', developerToggleStart);
const advancedPanelEnd = dock.indexOf('\n              )}', developerPanelStart);
const ordinarySettings = dock.slice(advancedPanelStart, developerToggleStart);
const developerSettings = dock.slice(developerPanelStart, advancedPanelEnd);

assert.match(ordinarySettings, /voiceFollowAutoMode/);
assert.match(ordinarySettings, /快速跟随/);
assert.match(ordinarySettings, /稳定跟随/);
assert.match(ordinarySettings, /匹配阈值/);
assert.match(ordinarySettings, /唱歌阈值/);
assert.match(ordinarySettings, /提前显示/);
assert.match(ordinarySettings, /最小停留时间/);
assert.match(ordinarySettings, /partial确认/);
assert.match(ordinarySettings, /识别缓冲/);
assert.match(ordinarySettings, /恢复默认设置/);
assert.doesNotMatch(ordinarySettings, /识别模型|识别来源|音频块|Voice Follow Debug/);

assert.match(developerSettings, /识别模型/);
assert.match(developerSettings, /识别来源/);
assert.match(developerSettings, /识别语言/);
assert.match(developerSettings, /使用限定词库/);
assert.match(developerSettings, /音频块/);
assert.match(developerSettings, /Voice Follow Debug/);
assert.match(developerSettings, /voiceFollowMachine\?\.history/);
assert.match(developerSettings, /worshipFlowState\?\.history/);
```

- [ ] **Step 2: Assert duplicate entry points are absent**

Count only the editable `minimumStayTime` binding and assert the global settings drawer no longer contains the old voice-debug switch.

```js
assert.equal((dock.match(/value=\{minimumStayTime\}/g) || []).length, 1);
assert.doesNotMatch(dock, />minimumStayTime</);
assert.doesNotMatch(dock, /自动最小停留/);
assert.doesNotMatch(shell, /<b>显示语音跟随调试信息<\/b>/);
```

- [ ] **Step 3: Assert restore-default behavior and isolation**

Extract `handleRestoreVoiceFollowDefaults` and assert the confirmation gate, exact six setter calls, buffer cleanup, and confirmation reset. Assert it does not touch the debug state, project state, song state, or projection setters.

```js
const restoreDefaults = functionSource(
  dock,
  "handleRestoreVoiceFollowDefaults",
  "handlePrimaryVoiceFollowAction",
);

assert.match(restoreDefaults, /window\.confirm/);
assert.match(restoreDefaults, /setMatchThreshold\(0\.6\)/);
assert.match(restoreDefaults, /setSingingMatchThreshold\(0\.4\)/);
assert.match(restoreDefaults, /setNextLineAdvanceMs\(300\)/);
assert.match(restoreDefaults, /setMinimumStayTime\(1000\)/);
assert.match(restoreDefaults, /setPartialConfirmCount\(2\)/);
assert.match(restoreDefaults, /setRecognitionBufferSeconds\(0\.6\)/);
assert.match(restoreDefaults, /recognitionBufferRef\.current = \[\]/);
assert.match(restoreDefaults, /setRecognitionBufferText\(""\)/);
assert.match(restoreDefaults, /resetVoiceConfirmation\(\)/);
assert.doesNotMatch(restoreDefaults, /setShowVoiceFollowDebugInfo|setVoiceFollowAutoMode|setSongs|setProgram|setPreview|project/);
```

- [ ] **Step 4: Run the focused test and verify RED**

Run:

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

Expected: FAIL because the old advanced panel still exposes model/source/debug controls in the ordinary section and has no `handleRestoreVoiceFollowDefaults`.

### Task 2: Implement the compact ordinary settings section

**Files:**
- Modify: `src/v5/ui/components/LyricsControlDock.jsx:203-230, 822-1231`
- Test: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Add the confirmed restore-default handler**

Insert before `handlePrimaryVoiceFollowAction`:

```jsx
function handleRestoreVoiceFollowDefaults() {
  const confirmed = window.confirm("确定恢复语音跟随的推荐默认设置吗？");
  if (!confirmed) return;

  setMatchThreshold(0.6);
  setSingingMatchThreshold(0.4);
  setNextLineAdvanceMs(300);
  setMinimumStayTime(1000);
  setPartialConfirmCount(2);
  setRecognitionBufferSeconds(0.6);
  recognitionBufferRef.current = [];
  setRecognitionBufferText("");
  resetVoiceConfirmation();
}
```

- [ ] **Step 2: Replace the metrics cards with a compact status strip**

Render three items wired to the existing data:

```jsx
<div className="voice-follow-user-status">
  <label className="switch-small voice-follow-auto-switch">
    自动跟随
    <input
      type="checkbox"
      checked={voiceFollowAutoMode}
      onChange={(event) => {
        setVoiceFollowAutoMode(event.target.checked);
        resetVoiceConfirmation();
      }}
    />
  </label>
  <div><span>Confidence</span><strong>{Number(voiceMatchResult?.confidence || 0).toFixed(2)}</strong></div>
  <div><span>识别状态</span><strong className={`voice-status-pill ${voiceStatus.className}`}>{voiceHeaderStatusLabel}</strong></div>
</div>
```

- [ ] **Step 3: Keep only ordinary settings before the developer disclosure**

Move the existing fast/stable buttons, `matchThreshold`, `singingMatchThreshold`, `nextLineAdvanceMs`, `minimumStayTime`, `partialConfirmCount`, and `recognitionBufferSeconds` controls into a `voice-follow-user-settings` container. Rename the one editable minimum stay label to `最小停留时间`. Remove the duplicate auto-follow switch from the former mixed control row and remove the read-only `minimumStayTime`/`voiceHighlightTimeout` cards.

- [ ] **Step 4: Add the restore button beneath the ordinary controls**

```jsx
<button
  className="small-action secondary voice-follow-restore-defaults"
  type="button"
  onClick={handleRestoreVoiceFollowDefaults}
>
  恢复默认设置
</button>
```

- [ ] **Step 5: Run the focused test**

Run:

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

Expected: still FAIL until the developer section and duplicate global entry are reorganized in Task 3.

### Task 3: Move developer-only controls behind one disclosure

**Files:**
- Modify: `src/v5/ui/components/LyricsControlDock.jsx:850-1309`
- Modify: `src/v5/ui/V5AppShell.jsx:11143-11162`
- Test: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Replace the checkbox with one accessible developer disclosure button**

```jsx
<button
  className="voice-follow-developer-toggle"
  type="button"
  aria-expanded={showVoiceFollowDebugInfo}
  onClick={() => setShowVoiceFollowDebugInfo((visible) => !visible)}
>
  <span><strong>开发调试</strong><small>识别底层、内部状态与调试日志</small></span>
  <span aria-hidden="true">{showVoiceFollowDebugInfo ? "收起" : "展开"}</span>
</button>
```

- [ ] **Step 2: Wrap all developer controls in the existing default-false state**

Move recognition actions, `WorshipFlowControls`, model/source selection, language/grammar/tolerance controls, simulated recognition, `voiceBlockSize`, grammar/runtime status, match summary, and Voice Follow Debug beneath:

```jsx
{showVoiceFollowDebugInfo && (
  <div className="voice-follow-developer-panel">
    <WorshipFlowControls
      worshipFlowState={worshipFlowState}
      onManualStateChange={onManualWorshipFlowChange}
    />
  </div>
)}
```

The `WorshipFlowControls` snippet shows the wrapper boundary. Place the existing recognition actions immediately after it, followed by the existing model card, source card, language/grammar/tolerance controls, simulated recognition row, audio-block selector, grammar/runtime status, match summary, and Voice Follow Debug in that order. Copy their current JSX without changing any `value`, `checked`, `onChange`, or `onClick` expression.

- [ ] **Step 3: Render existing histories as read-only debug logs**

```jsx
<div className="voice-follow-debug-log">
  <strong>调试日志</strong>
  {[...(voiceFollowMachine?.history || []), ...(worshipFlowState?.history || [])].length ? (
    <div className="voice-follow-debug-log__entries">
      {[...(voiceFollowMachine?.history || []), ...(worshipFlowState?.history || [])]
        .sort((left, right) => Number(right.at || 0) - Number(left.at || 0))
        .slice(0, 20)
        .map((entry, index) => (
          <p key={`${entry.at || 0}-${entry.event || "event"}-${index}`}>
            {entry.from || "-"} → {entry.to || "-"} · {entry.event || "UNKNOWN"}
            {entry.reason ? ` · ${entry.reason}` : ""}
          </p>
        ))}
    </div>
  ) : <p>暂无状态转换记录</p>}
</div>
```

- [ ] **Step 4: Remove the duplicate global voice-debug visibility switch**

Delete only the `setting-switch-row` whose label is `显示语音跟随调试信息` from the output settings drawer. Keep `showVoiceFollowDebugInfo` state itself because it remains the developer disclosure state in `LyricsControlDock`.

- [ ] **Step 5: Run the focused test and verify GREEN**

Run:

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

Expected: PASS.

### Task 4: Apply compact professional styling

**Files:**
- Modify: `src/App.css:5397-5480, 5701-5835`
- Test: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Replace obsolete metrics/debug-toggle styles**

Add targeted styles for `.voice-follow-user-status`, `.voice-follow-user-settings`, `.voice-follow-timing-grid`, `.voice-follow-developer-toggle`, `.voice-follow-developer-panel`, `.voice-follow-restore-defaults`, and `.voice-follow-debug-log`. Keep the advanced panel grid gap compact and do not change projector/output selectors.

```css
.voice-follow-user-status {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(82px, 0.8fr) minmax(110px, 1fr);
  gap: 6px;
}

.voice-follow-developer-panel {
  display: grid;
  gap: 8px;
  padding-top: 2px;
}

.voice-follow-debug-log__entries {
  max-height: 180px;
  overflow: auto;
}
```

- [ ] **Step 2: Add a narrow-width fallback**

Under the existing responsive area, stack `.voice-follow-user-status` and `.voice-follow-timing-grid` to one column when the dock is narrow, while retaining compact gaps.

- [ ] **Step 3: Run focused UI source tests**

Run:

```bash
node --test tests/voice-follow-ui-source.test.mjs
```

Expected: PASS.

### Task 5: Verify behavior and Electron UI

**Files:**
- Verify: `src/v5/ui/components/LyricsControlDock.jsx`
- Verify: `src/v5/ui/V5AppShell.jsx`
- Verify: `src/App.css`
- Verify: `tests/voice-follow-ui-source.test.mjs`

- [ ] **Step 1: Run related voice-follow tests**

```bash
node --test tests/voice-follow-ui-source.test.mjs src/v5/voice/voiceFollowDecision.test.js src/v5/voice/voiceFollowMachine.test.js src/v5/voice/worshipFlowState.test.js
```

Expected: all tests PASS with zero failures.

- [ ] **Step 2: Run the production build**

```bash
npm run build
```

Expected: exit code 0.

- [ ] **Step 3: Inspect the final diff and confirm scope**

```bash
git diff --check
git diff -- src/v5/ui/components/LyricsControlDock.jsx src/v5/ui/V5AppShell.jsx src/App.css tests/voice-follow-ui-source.test.mjs
```

Expected: no whitespace errors; no voice decision, worker, state-machine, project, song, or projection implementation files changed.

- [ ] **Step 4: Start the required Electron desktop app**

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Expected: Vite and Electron start successfully without using a browser page.

- [ ] **Step 5: Verify the requested Electron behavior**

In the desktop app confirm the advanced settings top strip, seven ordinary control groups plus automatic-follow switch, single minimum-stay control, default-hidden developer section, developer controls/logs after expansion, and restore-default confirmation cancel/accept paths. Confirm the accept path changes only the six values and leaves automatic follow, developer disclosure, selected song, Preview, Program, and Projection state unchanged.

- [ ] **Step 6: Verify the required regression surface**

Check the main interface, background rhythm, Preview, Program/Projection, dual-screen behavior, Dock dragging, split-bar dragging, lyric paging, and pure-black projection background. Use only Electron as visual evidence.
