import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const shell = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const dock = fs.readFileSync(path.join(root, "src/v5/ui/components/LyricsControlDock.jsx"), "utf8");
const css = fs.readFileSync(path.join(root, "src/App.css"), "utf8");
const worshipControlsPath = path.join(
  root,
  "src/v5/ui/components/WorshipFlowControls.jsx",
);

function functionSource(source, functionName, nextFunctionName) {
  const start = source.indexOf(`function ${functionName}`);
  const end = source.indexOf(`function ${nextFunctionName}`, start + 1);
  assert.notEqual(start, -1, `${functionName} should exist`);
  assert.notEqual(end, -1, `${nextFunctionName} should follow ${functionName}`);
  return source.slice(start, end);
}

test("shell connects recognition to the independent voice-follow modules", () => {
  assert.match(shell, /evaluateVoiceFollowDecision/);
  assert.match(shell, /createVoiceHighlightController/);
  assert.match(shell, /createVoiceFollowMachine/);
  assert.match(shell, /transitionVoiceFollowMachine/);
  assert.match(shell, /createWorshipFlowState/);
  assert.match(shell, /transitionWorshipFlowState/);
  assert.match(shell, /const \[voiceFollowAutoMode, setVoiceFollowAutoMode\]/);
  assert.match(shell, /const \[voiceHighlightedIndex, setVoiceHighlightedIndex\]/);
  assert.match(shell, /const \[voiceCandidate, setVoiceCandidate\]/);
  assert.match(shell, /const voiceHighlightTimeout = DEFAULT_VOICE_HIGHLIGHT_TIMEOUT/);
  assert.doesNotMatch(shell, /const \[autoFollowEnabled, setAutoFollowEnabled\]/);
  assert.doesNotMatch(shell, /const \[voiceFollowMode, setVoiceFollowMode\]/);
});

test("stage 4 routes ADVANCE through the guarded projection controller", () => {
  const recognition = functionSource(
    shell,
    "processRecognizedVoiceText",
    "simulateVoiceRecognition",
  );
  const projection = functionSource(
    shell,
    "executeVoiceFollowAdvance",
    "processRecognizedVoiceText",
  );

  assert.match(recognition, /evaluateVoiceFollowDecision/);
  assert.match(recognition, /voiceHighlightControllerRef\.current\?\.show/);
  assert.match(recognition, /executeVoiceFollowAdvance\s*\(/);
  assert.match(projection, /await executeVoiceProjection\s*\(/);
  assert.match(projection, /projectMatchedLyric:\s*\([^)]*\)\s*=>\s*projectMatchedLyricLine/);
  assert.match(projection, /syncPreview:\s*\([^)]*\)\s*=>\s*previewMatchedLyricLine/);
  assert.match(projection, /controlSource:\s*"voice"/);
  assert.match(projection, /VOICE_FOLLOW_EVENTS\.PROJECT_SUCCESS/);
  assert.match(projection, /VOICE_FOLLOW_EVENTS\.PROJECT_FAILURE/);
});

test("manual projection creates a newer control revision and projection intent", () => {
  const manualControl = functionSource(
    shell,
    "beginManualProjectionControl",
    "processRecognizedVoiceText",
  );

  assert.match(shell, /const projectionIntentSequenceRef = useRef\(0\)/);
  assert.match(manualControl, /controlRevisionRef\.current \+= 1/);
  assert.match(manualControl, /projectionIntentSequenceRef\.current \+= 1/);
  assert.match(shell, /controlSource = "manual"/);
  assert.match(shell, /projectionIntentId/);
  assert.match(shell, /controlRevision/);
});

test("all existing manual projection entry points supersede automatic control", () => {
  const manualEntryFunctions = [
    ["projectSongTitle", "projectSongSequenceItem"],
    ["projectCountdown", "startCountdown"],
    ["projectLyricPage", "projectMatchedLyricLine"],
    ["projectSlide", "clearProjection"],
    ["clearProjection", "saveNow"],
  ];

  for (const [functionName, nextFunctionName] of manualEntryFunctions) {
    const source = functionSource(shell, functionName, nextFunctionName);
    assert.match(
      source,
      /beginManualProjectionControl/,
      `${functionName} should invalidate automatic control`,
    );
  }
});

test("turning auto follow off invalidates an in-flight automatic request", () => {
  const handler = functionSource(
    shell,
    "handleVoiceFollowAutoModeChange",
    "handleManualWorshipFlowChange",
  );

  assert.match(handler, /beginManualProjectionControl/);
  assert.match(handler, /setVoiceFollowAutoMode\(enabled\)/);
  assert.match(shell, /setVoiceFollowAutoMode:\s*handleVoiceFollowAutoModeChange/);
});

test("lyric projection returns real status and Preview waits for controller success", () => {
  const lyricProjector = functionSource(
    shell,
    "projectLyricPage",
    "projectMatchedLyricLine",
  );

  assert.match(shell, /async function projectMatchedLyricLine/);
  assert.match(lyricProjector, /return \{\s*\.\.\.result,\s*pagePayload/);
  assert.match(lyricProjector, /success:\s*true,\s*pagePayload/);
  assert.doesNotMatch(lyricProjector, /previewMatchedLyricLine\s*\(/);
});

test("SONG_END_PENDING expires through a state-only timer", () => {
  assert.match(shell, /worshipFlowState\.pendingDeadline/);
  assert.match(shell, /type:\s*WORSHIP_FLOW_EVENTS\.PENDING_TIMEOUT/);
  assert.match(shell, /type:\s*WORSHIP_FLOW_EVENTS\.CURRENT_SONG_MATCH/);
  assert.match(shell, /type:\s*WORSHIP_FLOW_EVENTS\.FINAL_LYRIC_PROJECTED/);
  assert.match(shell, /decision\.reason === "Already projected"/);
  assert.match(shell, /final lyric was already visible/i);
});

test("lyrics control renders a transient exact-line voice match", () => {
  assert.match(dock, /lineIndex === voiceHighlightedIndex/);
  assert.match(dock, /is-voice-match/);
  assert.match(css, /\.lyrics-pages-list \.lyric-page-line\.is-voice-match/);
  assert.match(shell, /voiceHighlightedIndex/);
});

test("worship flow controls expose manual flow and four pending durations", () => {
  assert.equal(fs.existsSync(worshipControlsPath), true);
  const controls = fs.readFileSync(worshipControlsPath, "utf8");

  assert.match(dock, /<WorshipFlowControls/);
  assert.match(controls, /SONG_END_PENDING/);
  assert.match(controls, /SONG_END/);
  assert.match(controls, /\[10000, 15000, 20000, 30000\]/);
  assert.match(controls, /onManualStateChange/);
  assert.match(css, /\.worship-flow-controls/);
});

test("voice follow main surface is operator-facing and hides developer controls", () => {
  const panelStart = dock.indexOf('<section className="editor-card voice-follow-card">');
  const advancedStart = dock.indexOf("{showVoiceFollowAdvancedSettings && (", panelStart);

  assert.notEqual(panelStart, -1, "voice follow card should exist");
  assert.notEqual(advancedStart, -1, "advanced settings boundary should exist");

  const operatorSurface = dock.slice(panelStart, advancedStart);
  assert.match(operatorSurface, /自动跟随已开启/);
  assert.match(operatorSurface, /自动跟随暂停/);
  assert.match(operatorSurface, /麦克风/);
  assert.match(operatorSurface, /当前歌曲/);
  assert.match(operatorSurface, /当前跟随状态/);
  assert.match(operatorSurface, /开始语音跟随/);
  assert.match(operatorSurface, /暂停自动跟随/);
  assert.match(operatorSurface, /恢复自动跟随/);
  assert.match(operatorSurface, /⚙\s*高级设置/);
  assert.doesNotMatch(operatorSurface, /<WorshipFlowControls/);
  assert.doesNotMatch(operatorSurface, /识别模型|模拟识别|匹配阈值|结束确认/);
  assert.match(css, /\.voice-operator-summary/);
  assert.match(css, /\.voice-follow-primary-action/);
});

test("voice follow advanced settings separate ordinary controls from developer tools", () => {
  const advancedPanelStart = dock.indexOf('<div className="voice-follow-advanced-panel">');
  const developerToggleStart = dock.indexOf('className="voice-follow-developer-toggle"', advancedPanelStart);
  const developerPanelStart = dock.indexOf("{showVoiceFollowDebugInfo && (", developerToggleStart);
  const advancedPanelEnd = dock.indexOf("\n              )}", developerPanelStart);

  assert.notEqual(advancedPanelStart, -1, "advanced settings panel should exist");
  assert.notEqual(developerToggleStart, -1, "developer disclosure should exist");
  assert.notEqual(developerPanelStart, -1, "developer panel should use the existing default-off state");
  assert.notEqual(advancedPanelEnd, -1, "advanced settings panel should close after developer tools");

  const ordinarySettings = dock.slice(advancedPanelStart, developerToggleStart);
  const developerSettings = dock.slice(developerPanelStart, advancedPanelEnd);

  assert.match(dock, /const \[showVoiceFollowAdvancedSettings, setShowVoiceFollowAdvancedSettings\]/);
  assert.match(dock, /showVoiceFollowAdvancedSettings &&/);
  assert.match(dock, /语音跟随高级设置/);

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

  assert.match(developerSettings, /<WorshipFlowControls/);
  assert.match(developerSettings, /识别模型/);
  assert.match(developerSettings, /识别来源/);
  assert.match(developerSettings, /识别语言/);
  assert.match(developerSettings, /使用限定词库/);
  assert.match(developerSettings, /音频块/);
  assert.match(developerSettings, /Voice Follow Debug/);
  assert.match(developerSettings, /voiceFollowMachine\?\.history/);
  assert.match(developerSettings, /worshipFlowState\?\.history/);
  assert.match(developerSettings, /voiceHighlightTimeout/);

  assert.equal((dock.match(/value=\{minimumStayTime\}/g) || []).length, 1);
  assert.doesNotMatch(dock, />minimumStayTime</);
  assert.doesNotMatch(dock, /自动最小停留/);
  assert.doesNotMatch(shell, /<b>显示语音跟随调试信息<\/b>/);

  assert.match(css, /\.voice-follow-advanced-panel/);
  assert.match(css, /\.voice-follow-user-status/);
  assert.match(css, /\.voice-follow-user-settings/);
  assert.match(css, /\.voice-follow-developer-toggle/);
  assert.match(css, /\.voice-follow-developer-panel/);

  const controls = fs.readFileSync(worshipControlsPath, "utf8");
  assert.match(controls, /WorshipFlowState 当前状态/);
  assert.match(controls, /歌曲结束确认时间/);
});

test("restore voice-follow defaults confirms and resets only ordinary tuning", () => {
  const restoreDefaults = functionSource(
    dock,
    "handleRestoreVoiceFollowDefaults",
    "handlePrimaryVoiceFollowAction",
  );

  assert.match(restoreDefaults, /window\.confirm/);
  assert.match(restoreDefaults, /if \(!confirmed\) return/);
  assert.match(restoreDefaults, /setMatchThreshold\(0\.6\)/);
  assert.match(restoreDefaults, /setSingingMatchThreshold\(0\.4\)/);
  assert.match(restoreDefaults, /setNextLineAdvanceMs\(300\)/);
  assert.match(restoreDefaults, /setMinimumStayTime\(1000\)/);
  assert.match(restoreDefaults, /setPartialConfirmCount\(2\)/);
  assert.match(restoreDefaults, /setRecognitionBufferSeconds\(0\.6\)/);
  assert.match(restoreDefaults, /recognitionBufferRef\.current = \[\]/);
  assert.match(restoreDefaults, /setRecognitionBufferText\(""\)/);
  assert.match(restoreDefaults, /resetVoiceConfirmation\(\)/);
  assert.doesNotMatch(
    restoreDefaults,
    /setShowVoiceFollowDebugInfo|setVoiceFollowAutoMode|setSongs|setProgram|setPreview|project/,
  );
});

test("SenseVoice debug status reports the active song context size", () => {
  assert.doesNotMatch(
    shell,
    /activeVoiceRecognitionModel === "sensevoice"\s*\?\s*0\s*:/,
  );
  assert.match(shell, /const voiceDebugGrammarSize = voiceGrammarStatus\.grammarSize \?\? 0/);
});

test("voice highlight is feedback only and is not written to output surfaces", () => {
  const previewAndProgramComponents = [
    path.join(root, "src/v5/ui/components/OutputWorkspace.jsx"),
    path.join(root, "src/v5/render/RenderRoot.jsx"),
  ].filter((filePath) => fs.existsSync(filePath));

  for (const filePath of previewAndProgramComponents) {
    const source = fs.readFileSync(filePath, "utf8");
    assert.doesNotMatch(source, /voiceHighlightedIndex|is-voice-match/);
    assert.doesNotMatch(source, /showVoiceFollowDebugInfo|Voice Follow Debug/);
  }
});

test("voice-follow debug information is a default-off console-only developer tool", () => {
  assert.match(shell, /const \[showVoiceFollowDebugInfo, setShowVoiceFollowDebugInfo\] = useState\(false\)/);
  assert.match(shell, /showVoiceFollowDebugInfo/);
  assert.match(dock, /showVoiceFollowDebugInfo &&/);
  assert.match(dock, /aria-expanded=\{showVoiceFollowDebugInfo\}/);
  assert.match(dock, /开发调试/);
  assert.match(dock, /Voice Follow Debug/);
  assert.match(dock, /当前投影/);
  assert.match(dock, /判断结果/);
  assert.match(dock, /原因/);
  assert.doesNotMatch(shell, /<b>显示语音跟随调试信息<\/b>/);
});
