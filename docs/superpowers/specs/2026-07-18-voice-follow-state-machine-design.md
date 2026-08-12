# 语音自动跟随状态机设计

## 目标

在保留 Vosk 离线识别、模拟识别、现有模糊匹配和全部人工投影控制的前提下，把语音识别结果真正接入歌词控制系统。语音匹配成功时，Lyrics Control 精确高亮匹配歌词行；自动跟随开启时，经稳定性判断后同步更新 Program、Preview 和第二屏。任何自动失败均不得改变当前投影或阻塞后续识别。

## 范围与边界

- 识别层继续使用现有 Electron 语音进程、Vosk worker、模拟输入和歌词限定词库。
- 模糊匹配算法继续负责把识别文本映射为歌词 `index` 和 `confidence`，不在本功能中替换识别模型。
- 判断层新增独立、可单元测试的状态机与决策函数。
- 控制层复用现有歌词页、Program、Preview 和第二屏投影链路。
- 不删除或降低人工点击、上一句、下一句、空白页、键盘控制的能力。
- 不重构无关音乐、幻灯片、节奏、项目管理或渲染模块。

## 架构

### 识别层

识别层只产出标准事件：

```text
{
  text,
  source,
  isFinal
}
```

事件来源可以是 Vosk partial、Vosk final 或模拟识别。识别层不决定是否投影，也不直接修改 Preview、Program 或第二屏。

### 判断层

判断层接收：

```text
recognizedText
matchedIndex
confidence
currentProjectedIndex
previousCandidate
lastSuccessfulProjectionAt
minimumStayTime
voiceFollowAutoMode
worshipFlowState
controlRevision
```

判断层返回：

```text
decision: IGNORE | HIGHLIGHT | CONFIRM | HOLD | ADVANCE
requiredConfirmations
confirmationCount
reason
nextMachineState
```

判断层不调用 Electron API，也不直接更新 React 投影状态。

### 控制层

控制层只在判断结果为 `ADVANCE` 且控制版本仍有效时调用现有歌词投影链路。提交成功后才更新 Program 和 Preview；提交失败则保持二者不变，并把失败原因写入状态机调试快照。

## 自动跟随模式

新增运行状态 `voiceFollowAutoMode`。它是自动跟随开关的单一事实来源，并兼容读取旧项目中的 `autoFollowEnabled` 和 `voiceFollowMode`。保存新项目设置时写入 `voiceFollowAutoMode`，旧字段仅作为迁移输入保留，不继续作为并列运行状态。

关闭自动跟随时：

- Vosk 和模拟识别继续工作。
- 模糊匹配继续工作。
- 成功匹配的歌词行继续高亮。
- 不改变 Preview、Program 或第二屏。

开启自动跟随时，判断层执行下述规则。

## 敬拜流程状态

新增独立的 `WorshipFlowState`，用于区分当前是否处于歌曲演唱阶段。它与 `voiceFollowState` 分工明确：

- `WorshipFlowState` 是长期流程状态，决定是否允许自动歌词推进。
- `voiceFollowState` 是单次语音事务状态，追踪监听、匹配、确认、投影成功或失败。
- 两个状态机通过判断器输入和明确事件协作，不合并为一个状态枚举。

流程状态：

- `SONG`：当前歌曲正在演唱，允许按置信度、顺序和停留时间规则自动跟随。
- `SONG_END_PENDING`：最后一句已经确认并成功显示，正在等待现场延长、重复演唱或会众跟唱。
- `SONG_END`：等待期结束且没有新的当前歌曲有效匹配；保留当前歌曲和投影，不自动切换歌曲。
- `PRAYER`：祷告或讲话阶段，由人工进入；识别可以继续用于调试，但禁止自动歌词推进。
- `TRANSITION`：歌曲切换准备阶段；保留当前 Program，等待人工选择或确认下一首歌。

`WorshipFlowState` 是控制台运行时状态，不写入歌曲或歌词数据，也不发送到 Preview/第二屏渲染 payload。没有已人工确认的当前歌曲时默认进入 `TRANSITION`；人工投影或确认当前歌曲后进入 `SONG`。

运行时记录除状态枚举外，还保存当前歌曲 id、状态进入时间和 `SONG_END_PENDING` 截止时间。这些时间字段只服务于流程判断和开发调试，不进入歌词或投影数据。

### 流程转换

```text
SONG -> SONG_END_PENDING     最后一句得到有效确认且最后歌词页已成功投影
SONG_END_PENDING -> SONG     等待期内检测到当前歌曲新的有效歌词匹配
SONG_END_PENDING -> SONG_END 等待期结束且没有新的有效歌词匹配
SONG -> PRAYER               人工进入祷告/讲话
SONG_END_PENDING -> PRAYER   人工进入祷告/讲话
SONG_END_PENDING -> TRANSITION 人工选择下一首歌曲
SONG_END -> PRAYER           人工进入祷告/讲话
SONG_END -> TRANSITION       人工选择下一首歌曲
PRAYER -> TRANSITION         人工选择歌曲或进入切歌准备
TRANSITION -> SONG           人工确认开始跟随，或人工投影所选歌曲
任意状态 -> SONG/PRAYER/
TRANSITION/SONG_END_PENDING/
SONG_END                     人工显式设置流程状态
```

进入 `SONG_END_PENDING` 的判定以最后一句歌词 index 得到有效语音确认、且包含最后一句的歌词页已经成功投影为准，而不是“最后一页刚被选中”为准：

- 如果最后一句需要新投影，第二屏提交成功后进入 `SONG_END_PENDING`。
- 如果最后一句已包含在当前已成功投影的歌词页，确认该句后不重复发送投影，直接进入 `SONG_END_PENDING`。
- 投影失败时不得进入 `SONG_END_PENDING`，继续保持原来的 `WorshipFlowState`。
- 人工可随时显式进入或离开 `SONG_END_PENDING`、`SONG_END`。

### SONG_END_PENDING 结束保护

新增流程参数 `songEndPendingDuration`，默认值为 `15000ms`。设置只允许以下值：

```text
10000ms
15000ms
20000ms
30000ms
```

进入 `SONG_END_PENDING` 时记录：

```text
songEndPendingEnteredAt
songEndPendingDeadline = songEndPendingEnteredAt + songEndPendingDuration
songEndPendingSongId
```

在等待期内：

- Program、Preview、第二屏和当前歌曲保持不变。
- 自动换歌和普通自动推进仍然暂停。
- 如果识别到同一 `songEndPendingSongId` 中新的有效歌词匹配，按普通置信度确认：`confidence >= 0.75` 一次，`0.60 <= confidence < 0.75` 连续两次；低于 0.60 忽略。
- 有效候选可以是重复的最后一句，也可以是当前歌曲中的其他歌词行。
- 确认成功后先恢复 `SONG`，清除本次 `SONG_END_PENDING` 时间上下文，再允许该候选按现有控制版本、重复保护和投影规则处理。
- 如果恢复候选仍是最后一句，且最后歌词页仍已成功投影，则处理完该候选后重新进入新的 `SONG_END_PENDING`，以新的 15 秒窗口继续等待；不会重复发送同一歌词页。
- 候选属于其他歌曲时不得自动恢复或自动换歌，只能进入可选的人工提示流程。
- 任何人工操作或人工流程切换都会立即取消等待期、清除语音候选，并按人工意图执行。

等待期内没有确认到当前歌曲新的有效歌词匹配时，截止时间到达后进入 `SONG_END`。该转换不改变 Program、Preview 或第二屏。进入 `SONG_END` 后只能由人工选择歌曲、人工改变流程状态，或通过可选的新歌提示由人工确认后离开。

### 非歌曲阶段规则

- `SONG_END_PENDING`、`SONG_END`、`PRAYER` 和 `TRANSITION` 中，判断器不得直接返回会触发投影的 `ADVANCE`；`SONG_END_PENDING` 必须先通过同歌有效匹配恢复 `SONG`。
- `SONG_END_PENDING` 保留当前歌曲、Program、Preview 和第二屏状态，只监听当前歌曲的恢复候选。
- `SONG_END` 保留当前歌曲、Program、Preview 和第二屏状态。
- `SONG_END` 中 `confidence < 0.75` 的语音结果直接 `IGNORE`，不更新候选确认。
- `SONG_END` 中当前歌曲的高置信度结果可以用于调试或临时高亮，但不能自动换歌。
- `PRAYER` 中有效匹配最多产生 `HIGHLIGHT`，不推进歌词。
- `TRANSITION` 中有效匹配最多产生 `HIGHLIGHT` 或人工提示，不推进歌词。
- 人工点击、键盘、空白页、歌曲选择和流程状态切换始终拥有最高权限。

### 下一首歌曲与辅助提示

下一首歌曲默认由人工从歌曲库选择。选择不同歌曲时进入 `TRANSITION`；在人工投影该歌曲或显式确认“开始跟随”后进入 `SONG`。任何流程状态都不得自动选择或自动投影下一首歌曲。

可选的“新歌曲检测”只允许作为操作员提示扩展：在 `SONG_END_PENDING`、`SONG_END`、`PRAYER` 或 `TRANSITION` 中，如果现有匹配能力能够以高置信度识别另一首歌曲，可以显示“检测到新歌曲，是否开始跟随？”。提示必须满足高置信度和重复确认，并且只能由人工确认后进入 `TRANSITION`/`SONG`。本轮核心完成标准只要求预留提示事件接口，不要求新增跨全曲库识别、扩充 Vosk 词库或自动换歌；如果实现该检测需要扩大识别层，必须先更新设计。

## 分级置信度规则

对于当前歌词之后 1 至 3 句的正常向前候选：

| Confidence | 要求 | 结果 |
| --- | --- | --- |
| `>= 0.75` | 同一 index 1 次 | 允许切换 |
| `>= 0.60` 且 `< 0.75` | 同一 index 连续 2 次 | 第二次允许切换 |
| `< 0.60` | 不确认 | 忽略并保持当前投影 |

同一句歌词已经投影或候选仍属于当前投影歌词页时，不重复发送投影。

## 顺序与跳跃保护

`currentProjectedIndex + 1` 是最正常的推进方向。向前 2 至 3 句仍使用普通分级规则，以容忍识别遗漏。

向前跳跃超过 3 句或向后跳转视为异常跳跃：

| Confidence | 要求 | 结果 |
| --- | --- | --- |
| `>= 0.90` | 同一 index 1 次 | 允许切换 |
| `>= 0.75` 且 `< 0.90` | 同一 index 连续 2 次 | 第二次允许切换 |
| `>= 0.60` 且 `< 0.75` | 同一 index 连续 3 次 | 第三次允许切换 |
| `< 0.60` | 不确认 | 忽略 |

候选 index 变化时，上一候选的确认次数立即清零。低置信度、无歌词、空文本和过短文本均不得改变当前投影。

## 最小停留时间

新增项目级语音参数 `minimumStayTime`，默认值为 `1000ms`，设置范围为 `800ms`、`1000ms`、`1200ms`。

- 每次 Program 成功投影后记录成功时间，包括人工投影和自动投影。
- 在 `minimumStayTime` 未满足前，自动候选最多进入 `CONFIRMING`/`HOLD`，不得发送投影。
- 人工控制不受最小停留时间限制。
- 人工操作成功或开始执行时立即清除自动候选及确认次数。
- 现有旧设置 `minAutoProjectIntervalMs` 可作为迁移默认值，但不再作为独立并列规则。

## 状态机

状态枚举：

- `IDLE`：等待识别，或刚被人工操作重置。
- `LISTENING`：正在接收 partial/final/模拟识别事件。
- `MATCHED`：模糊匹配找到候选歌词。
- `CONFIRMING`：等待更多相同 index 确认，或等待最小停留时间。
- `PROJECTING`：控制层正在向现有投影链路提交候选歌词。
- `SUCCESS`：Program、Preview 和第二屏已成功同步。
- `FAILED`：投影链路失败；当前投影和 Preview 未改变。

主要转换：

```text
IDLE -> LISTENING
LISTENING -> IDLE            无有效文本或低置信度
LISTENING -> MATCHED         找到达到最低阈值的候选
MATCHED -> CONFIRMING        需要更多确认或等待 minimumStayTime
MATCHED -> PROJECTING        已满足全部判断条件
CONFIRMING -> MATCHED        收到相同候选的新确认
CONFIRMING -> LISTENING      候选变化或失效
PROJECTING -> SUCCESS        第二屏提交成功且本地状态同步成功
PROJECTING -> FAILED         第二屏、Projection window 或发送失败
SUCCESS -> LISTENING         收到下一条识别事件
FAILED -> LISTENING          收到下一条识别事件
任意状态 -> IDLE             人工操作、关闭自动跟随或清空识别
```

状态转换保存为内存中的有限历史记录，默认保留最近 20 条，便于调试且不会增长为长期日志。

## 人工控制优先级

所有人工投影入口共用一个控制版本号：

- 点击歌词投影
- 上一句
- 下一句
- 空白页
- 键盘投影控制
- 从 Preview 发送到 Projection

人工操作开始时：

1. 增加控制版本号。
2. 清除候选 index、确认次数和延迟任务。
3. 状态机回到 `IDLE`，原因为 `Manual override`。
4. 立即执行人工投影，不应用 `minimumStayTime`。

自动投影请求必须携带创建时的控制版本。提交前及异步完成时再次核对版本；版本过期的自动请求不能覆盖人工操作。投影提交链路采用“最新控制意图生效”的保护，确保较慢的旧自动请求不会在较新的人工请求之后落屏。

## 歌词高亮

匹配高亮是独立反馈状态，不复用 Preview 或 Program 的选中状态：

- 独立的临时状态 `voiceHighlightedIndex` 保存当前高亮行；`voiceMatchResult` 和状态机调试快照不作为高亮寿命来源。
- `voiceMatchResult.matchedIndex` 达到最低置信度后，把该 index 写入 `voiceHighlightedIndex`，并对对应歌词行添加语音匹配样式。
- 歌词页卡片可同时显示 Preview、Program 和语音匹配三种不同状态。
- 自动模式关闭时只更新语音匹配高亮。
- 投影失败时保留语音匹配高亮。
- 清空识别、切换歌曲或收到新的有效候选时更新或清除旧高亮。

### 高亮自动失效

新增语音显示参数 `voiceHighlightTimeout`，默认值为 `3000ms`。它只控制 Lyrics Control 中的语音匹配高亮寿命，不参与自动跟随判断和状态机转换。

- 有效匹配是 `matchedIndex >= 0` 且 `confidence >= 0.60` 的匹配。
- 有效匹配出现后立即高亮对应歌词行，并重新启动 3000ms 失效计时器。
- 新的有效匹配出现时立即替换旧高亮；如果仍是同一 index，则保持高亮并重新计时。
- 低置信度、空文本或无匹配结果不会延长旧高亮时间。
- 3000ms 内没有新的有效匹配时，只把 `voiceHighlightedIndex` 清空。
- 高亮失效不得清除候选确认、改变 `voiceFollowState`、取消正在执行的自动投影或改变调试历史。
- 高亮失效不得修改 Program、Preview、第二屏或歌曲/歌词数据。
- 清空识别、切换歌曲和组件卸载时取消旧计时器并清除语音高亮，避免定时器作用到新的歌曲上下文。

## 投影成功与失败

自动判断进入 `PROJECTING` 后：

1. 构造包含匹配歌词的现有歌词页 Program state。
2. 通过现有 Electron 投影提交接口更新第二屏。
3. 只有接口返回成功且控制版本仍有效时，提交本地 Program state。
4. 成功后把 Preview 同步到相同歌词页。
5. 更新成功时间，清除候选确认，状态进入 `SUCCESS`。

下列任一情况均进入 `FAILED`：

- 未检测到第二屏。
- Projection window 创建或更新失败。
- 投影 payload 发送失败。
- 请求被更新的人工控制版本取代。

失败时：

- Program 保持原状。
- Preview 保持原状。
- 第二屏保持原状或由更新的人工请求覆盖。
- 匹配高亮保留。
- 记录可读失败原因。
- Vosk/模拟识别监听不停止；下一条有效识别重新进入判断流程。

## 开发调试信息

在现有“设置 → 开发工具”中新增“显示语音跟随调试信息”开关，默认关闭。该开关是当前运行会话的本地 React 状态，不写入歌曲、歌词、项目保存数据或投影 payload。

开启后只在设置窗口中显示 `Voice Follow Debug` 面板：

- 当前状态与上一次状态。
- 当前 `WorshipFlowState`。
- 识别文本。
- 匹配歌词行号。
- Confidence。
- 当前投影歌词行号。
- 判断结果。
- 原因或失败信息。
- 候选确认次数与目标次数。
- `minimumStayTime` 剩余时间。
- `SONG_END_PENDING` 剩余时间、配置时长和当前歌曲。
- 最近 20 条状态转换。

该面板不挂载到 Preview、Program 渲染舞台或 Projection window，因此不会出现在正常演出界面和第二屏。

## 强制实施阶段

实现必须按以下阶段顺序进行。前一阶段的完成标准未满足前，不得进入下一阶段。在阶段 1 和阶段 2 完成前，不修改 `V5AppShell.jsx`，也不改动现有投影主流程。

### 阶段 1：独立判断器模块

建立不依赖 React 和 Electron 的 Voice Follow Decision Engine。输入为：

```text
recognizedText
matchedIndex
confidence
currentProjectedIndex
voiceFollowAutoMode
worshipFlowState
previousCandidate
lastSuccessfulProjectionAt
minimumStayTime
controlRevision
```

输出只能是：

```text
IGNORE
HIGHLIGHT
CONFIRM
HOLD
ADVANCE
```

判断器不得调用 React、Electron API、Preview 或 Projection，不得修改歌词数据。阶段完成标准是分级置信度、异常跳跃、重复保护、停留时间和自动模式关闭等判断器单元测试全部通过。

判断器只有在 `worshipFlowState === SONG` 时才可能返回 `ADVANCE`。在 `SONG_END_PENDING`、`SONG_END`、`PRAYER` 和 `TRANSITION` 中必须返回 `IGNORE`、`HIGHLIGHT` 或 `HOLD`，并提供可读原因；`SONG_END_PENDING` 的同歌有效匹配由敬拜流程状态机先恢复 `SONG`，再重新进入正常判断。

### 阶段 2：独立状态机与测试

建立并测试 `IDLE`、`LISTENING`、`MATCHED`、`CONFIRMING`、`PROJECTING`、`SUCCESS`、`FAILED` 的全部合法状态转换。重点覆盖：

1. 正常歌词推进。
2. 低置信度忽略。
3. 异常跳跃保护。
4. 人工操作覆盖自动结果。
5. 自动请求控制版本失效。
6. 投影失败后下一条识别可以恢复。
7. `SONG` 最后一句确认且投影成功后进入 `SONG_END_PENDING`。
8. `SONG_END_PENDING`、`SONG_END`、`PRAYER`、`TRANSITION` 禁止直接自动推进。
9. 人工流程切换覆盖正在确认或投影的自动事务。
10. `SONG_END_PENDING` 内确认同歌有效歌词后恢复 `SONG`。
11. 重复末句恢复 `SONG` 后重新进入新的等待期，但不重复发送同一歌词页。
12. 等待期到达 10/15/20/30 秒配置值后进入 `SONG_END`，不改变 Program、Preview 或第二屏。

阶段完成标准是状态机测试全部通过，且状态机模块不依赖 React 或 Electron。

### 阶段 3：接入现有歌词系统

只有阶段 1、2 的测试通过后，才把识别层事件接入判断器和现有歌词状态。此阶段负责：

- 在 Lyrics Control 精确显示语音匹配行高亮。
- 实现独立的 `voiceHighlightTimeout = 3000ms` 显示计时器。
- 保持歌曲和歌词数据结构不变，不新增歌词来源。
- 自动跟随关闭时只产生高亮反馈。
- 自动跟随开启且规则满足时产生 `ADVANCE`，但此阶段不重新设计投影系统。
- 在 Lyrics Control 提供最小流程状态反馈和人工进入 `PRAYER`、`TRANSITION`、`SONG` 的控制；`SONG_END_PENDING` 和 `SONG_END` 可自动进入，也可人工设置。

阶段完成标准是组件/集成测试证明关闭自动跟随只高亮、开启后可产生 `ADVANCE`，且高亮会独立替换和自动失效。

### 阶段 4：接入现有投影链路

只调用已有 Program 更新、Preview 更新和第二屏发送接口，不建立新的投影系统。执行顺序为：

```text
Decision Engine 返回 ADVANCE
-> 调用现有歌词投影函数
-> 第二屏提交成功
-> 更新本地 Program
-> 同步 Preview
```

第二屏连接失败、Projection window 更新失败或发送失败时，Program、Preview 和第二屏保持不变；语音高亮保留到自身计时器失效；状态机记录失败原因并继续等待下一条识别。

阶段完成标准是控制层测试覆盖成功同步、失败不改变状态、人工版本覆盖以及旧自动请求失效。

### 阶段 5：Electron 实机验证

只使用以下命令启动和验证：

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

必须覆盖：

1. 麦克风真实输入。
2. 模拟识别输入。
3. 自动跟随关闭。
4. 自动跟随开启。
5. 第二屏连接。
6. 第二屏断开。
7. 人工点击覆盖自动跟随。
8. 键盘控制覆盖自动跟随。
9. 空白页覆盖自动跟随。
10. 快速歌曲。
11. 重复副歌。
12. 高亮在 3000ms 无新有效匹配后独立消失。
13. 最后一句确认且投影成功后进入 `SONG_END_PENDING`，不会自动切换下一首。
14. `PRAYER` 和 `TRANSITION` 暂停自动歌词推进。
15. 人工选择下一首并明确开始后才恢复 `SONG`。
16. `SONG_END_PENDING` 中同歌新有效匹配恢复 `SONG`。
17. 10/15/20/30 秒配置以及默认 15 秒到期转换。
18. `SONG_END` 保持当前歌曲和投影，等待人工流程控制。

如果任一阶段发现必须进行大规模修改，应停止实现，说明原因并先更新本设计。歌曲库、幻灯片、倒计时、背景、投影窗口、Preview 和第二屏属于必须保持稳定的回归范围。

## 测试策略

### 判断层单元测试

- 高置信度正常前进 1 次即 `ADVANCE`。
- 中等置信度第一次 `CONFIRM`、相同 index 第二次 `ADVANCE`。
- 低置信度 `IGNORE`。
- 向前超过 3 句按 0.90/0.75/0.60 分级确认。
- 向后跳转使用异常跳跃规则。
- 候选 index 变化会清零旧确认。
- 已投影同一句或同一歌词页返回重复保护结果。
- `minimumStayTime` 未满足时返回 `HOLD`。
- `voiceFollowAutoMode` 关闭时只返回高亮反馈，不允许投影。
- 只有 `WorshipFlowState.SONG` 允许 `ADVANCE`。
- 最后一句有效确认且投影成功后，控制层进入 `SONG_END_PENDING`。
- `SONG_END_PENDING` 中同歌有效匹配按 0.75 一次、0.60-0.75 两次的规则恢复 `SONG`。
- `SONG_END` 低于 0.75 的结果 `IGNORE`，高置信度结果也不得自动换歌。
- `PRAYER` 和 `TRANSITION` 中有效匹配最多产生 `HIGHLIGHT`。
- `SONG_END_PENDING` 中其他歌曲候选和低于 0.60 的结果不会恢复 `SONG` 或延长等待期。

### 状态机单元测试

- 覆盖所有合法状态转换。
- 人工覆盖从任意状态回到 `IDLE` 并使旧控制版本失效。
- `FAILED` 后下一条识别能回到 `LISTENING`。
- 调试历史最多保留 20 条且不进入持久化数据。
- `WorshipFlowState` 的合法转换可追踪，人工转换会使旧自动控制版本失效。
- `SONG_END_PENDING` 的同歌恢复、到期进入 `SONG_END` 和人工取消等待期均可追踪。

### 控制层与界面测试

- 自动成功后 Program、Preview 和第二屏使用同一歌词页。
- 投影失败时 Program、Preview 不变，匹配高亮和失败原因保留。
- 模拟/关闭自动模式只高亮，不跳转。
- 精确匹配歌词行显示独立高亮样式。
- 新的有效匹配立即替换旧高亮，并重置 `voiceHighlightTimeout`。
- 3000ms 没有新有效匹配时只清除高亮，不改变状态机、Program、Preview 或第二屏。
- 低置信度和无效匹配不会延长高亮寿命。
- 调试开关默认关闭，调试面板只存在于设置窗口。
- 旧项目设置可迁移到 `voiceFollowAutoMode` 和 `minimumStayTime`。
- 歌曲最后一句确认且投影成功后保留当前歌曲、Program、Preview 和第二屏并进入 `SONG_END_PENDING`，不自动选择下一首。
- `SONG_END_PENDING` 到期进入 `SONG_END` 时不改变当前显示；只有同歌有效匹配恢复 `SONG` 后才重新允许自动推进。

### Electron 实机验证

- 使用麦克风唱歌词验证自动跳转。
- 验证 Preview 与第二屏同步。
- 验证高、中、低置信度和异常跳跃保护。
- 验证最小停留时间避免快速连跳。
- 验证人工点击、上一句、下一句、空白页和键盘控制立即生效。
- 关闭自动跟随后验证只高亮不跳转。
- 断开第二屏或模拟发送失败，验证识别继续工作且当前状态不变。
- 验证调试信息不出现在 Preview 和第二屏。
- 验证语音高亮 3000ms 自动失效且不影响正在显示的歌词。
- 验证 `SONG_END_PENDING`、`SONG_END`、`PRAYER`、`TRANSITION` 不会直接触发自动投影。
- 验证人工选择下一首歌曲和人工流程控制始终即时生效。
- 验证 `SONG_END_PENDING` 中同歌有效歌词可恢复 `SONG`，等待期无新匹配后进入 `SONG_END`。

Electron 验证只使用：

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

不使用浏览器页面或浏览器截图作为完成证据。
