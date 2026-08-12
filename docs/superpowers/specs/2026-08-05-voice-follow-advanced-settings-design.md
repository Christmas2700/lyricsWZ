# 语音跟随高级设置重构设计

## 目标

在不改变语音识别算法、自动跟随流程、投影流程和状态机逻辑的前提下，重新整理“语音跟随高级设置”。普通用户只看到影响实际跟随体验的设置，识别底层和状态机调试入口收进默认关闭的开发调试区。

目标是让高级设置默认展示高度减少约 35%-45%，并消除同一参数的重复展示或重复控制入口。

## 已选方案

采用“单页普通设置 + 内嵌开发调试折叠区”。

- 不另开弹窗，避免新增窗口状态和数据同步。
- 不使用标签页，避免普通设置和调试设置在视觉上同级。
- 沿用 `LyricsControlDock` 中现有 state、setter 和事件处理器，只重排 JSX 结构和局部样式。

## 页面结构

### 顶部状态区

高级设置展开后，顶部以紧凑状态条显示：

1. 自动跟随开关，继续使用 `voiceFollowAutoMode` 和现有 setter。
2. 当前 Confidence，继续读取 `voiceMatchResult?.confidence`。
3. 当前识别状态，继续使用 `voiceHeaderStatusLabel` 和 `voiceStatus.className`。

不再在顶部显示 `minimumStayTime`、`voiceHighlightTimeout` 或其他英文内部参数卡片。

### 普通用户设置区

仅保留以下设置，并全部继续连接现有变量：

- 跟随模式：“快速跟随”和“稳定跟随”继续调用原有多参数预设 setter。
- 匹配阈值：`matchThreshold` / `setMatchThreshold`。
- 唱歌阈值：`singingMatchThreshold` / `setSingingMatchThreshold`。
- 提前显示时间：`nextLineAdvanceMs` / `setNextLineAdvanceMs`。
- 最小停留时间：`minimumStayTime` / `setMinimumStayTime`。
- partial 确认次数：`partialConfirmCount` / `setPartialConfirmCount`。
- 识别缓冲时间：`recognitionBufferSeconds` / `setRecognitionBufferSeconds`。

`minimumStayTime` 只保留一个下拉控件，显示名称统一为“最小停留时间”。删除原有 `minimumStayTime` 只读卡片和“自动最小停留”文案，不增加任何第二数据源。

### 恢复默认设置

普通用户设置区底部增加“恢复默认设置”按钮。点击后使用项目现有 `window.confirm` 交互显示简短确认，只有确认后才执行恢复。

恢复值为：

| 参数 | 推荐默认值 |
| --- | --- |
| 匹配阈值 | `0.60` |
| 唱歌阈值 | `0.40` |
| 提前显示 | `300ms` |
| 最小停留时间 | `1000ms` |
| partial 确认 | `2` 次 |
| 识别缓冲 | `0.6` 秒 |

确认后直接调用六个现有 setter，清空 `recognitionBufferRef` 和当前缓冲文本，再调用现有 `resetVoiceConfirmation()` 清理旧的临时候选确认。恢复操作不修改：

- `voiceFollowAutoMode`；
- 识别模型、识别来源、语言或词库；
- `voiceBlockSize`；
- `showVoiceFollowDebugInfo` 和折叠展开状态；
- 项目数据、歌曲数据、Program、Preview 或第二屏投影状态。

### 开发调试区

开发调试区在高级设置内作为单一折叠区，默认关闭。该折叠入口是语音跟随调试信息的唯一显示入口；删除全局输出设置中重复的“显示语音跟随调试信息”开关。

展开后保留并重组现有入口：

- Voice Follow Debug：识别文本、confidence、匹配歌词、当前投影、判断结果、原因。
- 识别控制：识别启停、更新当前歌曲词库、模拟识别。
- 识别模型：Vosk / SenseVoice 原有选择器。
- 识别来源：电脑麦克风、调音台输入和输入设备选择。
- 语言与词库：识别语言、限定词库、混响容错和唱歌容错。
- 音频块：`voiceBlockSize` 原有选择器。
- 内部状态：`WorshipFlowControls`、识别运行信息、词库状态、`voiceFollowMachine.state` 和只读的 `voiceHighlightTimeout`。
- 调试日志：只读渲染 `voiceFollowMachine.history` 和 `worshipFlowState.history` 中已有的最近转换记录。

不新增日志收集、新状态或新持久化字段。

## 数据流和状态边界

- 所有可调参数使用 `V5AppShell` 已有 state 和 setter。
- 不修改 `evaluateVoiceFollowDecision`、`transitionVoiceFollowMachine`、`transitionWorshipFlowState` 或任何 worker。
- 不修改自动投影提交、人工投影、候选确认、高亮超时和歌曲结束判断。
- 快速/稳定跟随预设保持现有值和现有副作用。
- 开发调试区的展开状态不写入项目保存数据。

## 错误处理

- 用户取消恢复确认时，不调用任何 setter。
- 恢复后清除旧识别缓冲和临时确认，避免新参数与旧候选混用。
- 无调试日志时显示“暂无状态转换记录”，不生成伪造记录。

## 测试和验收

1. 先更新 `tests/voice-follow-ui-source.test.mjs`，证明旧结构不满足以下要求：
   - 普通区有八项指定操作与状态。
   - `minimumStayTime` 只有一个可编辑入口。
   - 开发调试区默认隐藏，并包含规定的开发入口和日志。
   - 全局输出设置不再显示重复的语音跟随调试开关。
   - 恢复默认需要确认，并仅写入六个指定值。
2. 实施局部 JSX/CSS 调整后，重新运行定向测试和全量相关测试。
3. 运行 `npm run build`。
4. 只使用 `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev` 启动 Electron。
5. 在 Electron 实机界面确认：开发区默认折叠、八项普通操作可用、恢复确认的取消/确认路径正确、参数恢复后项目与投影状态不变。
6. 检查主界面、Preview、Program、Projection、Dock、拖拽、分割条、歌词翻页和纯黑投影背景未受影响。

## 非目标

- 不改变语音识别模型、音频分块或歌词匹配算法。
- 不改变自动跟随、状态机、歌曲结束或投影提交流程。
- 不引入新的设置存储或第二参数数据源。
- 不重构与语音设置无关的页面或模块。
