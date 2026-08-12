# Stage-12 背景律动调速与模式选择设计

## 目标

在不改变现有 Stage Canvas 架构、背景挂载位置和四光球结构的前提下，为背景律动增加统一的开启状态、模式选择和 0.5x–3x 实时速度控制。Preview、Projection 和独立投影窗口共享同一份设置并立即同步。

## 现有结构

当前 `RenderRoot` 在固定 1920×1080 Stage 内，将 `ConsoleRhythmBackground` 放在歌词渲染节点之前。`ConsoleRhythmBackground` 只输出背景容器和四个现有光球；动画样式位于 `src/App.css`。

现有控制使用独立的 `lyricRhythmSpeed` 状态，值为 `off`、`slow`、`medium` 或 `fast`，并把速度写入投影快照。这个结构能够控制是否显示律动和三个速度档，但不能表达模式，也会让实时调速依赖舞台快照更新。

## 状态设计

用一份 `rhythmSettings` 状态替换 `lyricRhythmSpeed`：

```js
{
  enabled: true,
  mode: "flow",
  speed: 1
}
```

- `enabled`：保留现有“关闭背景律动”能力。
- `mode`：只允许 `flow`、`pulse`、`wave`、`ambient`，默认 `flow`。
- `speed`：限制在 `0.5`–`3`，UI 步进为 `0.5`，默认 `1`。

加载旧项目时迁移 `lyricRhythmSpeed`：`off` 映射为 `enabled: false`；`slow`、`medium`、`fast` 分别映射为 `0.5`、`1`、`2`。没有旧值或新值时使用默认设置。保存时只写入 `rhythmSettings`，不继续维护重复状态。

## 数据流与同步

设置使用显式参数链路传递：

```text
V5AppShell rhythmSettings
  → OutputWorkspace
  → PreviewOutput / ProgramOutput / ProjectionOutput
  → RenderRoot
  → ConsoleRhythmBackground
```

Preview 和 Program 在控制台窗口中接收同一个 `rhythmSettings` 对象。独立投影窗口通过现有 Electron 投影状态 IPC 接收相同设置；控制台修改设置后立即发送当前 Program 状态和新的 `rhythmSettings`，不等待自动保存，也不要求重新投影歌词页。

舞台内容快照继续负责歌词、幻灯片、背景素材和语音律动激活状态。`mode` 与 `speed` 作为实时展示参数沿输出组件传递，不写回舞台内容快照，因此拖动速度滑杆不会触发歌词内容快照重建。背景是否显示仍由当前舞台类型和 `enabled` 决定。

## 组件设计

新增 `RhythmSettingsPanel.jsx`，职责仅限于显示和修改律动设置：

- 开启/关闭按钮或开关。
- Flow、Pulse、Wave、Ambient 下拉选择。
- 0.5x–3x、步进 0.5x 的范围滑杆及当前倍率文本。

组件放在现有中央控制/设置区域，替换当前“关 / 慢 / 中 / 快”按钮组，不进入歌曲或歌词列表。样式沿用现有深色卡片、紧凑控件和蓝色激活态。

`ConsoleRhythmBackground` 保持展示职责，只接收 `className`、`mode` 和 `speed`，继续输出原有背景容器与四个光球。它不持有 React 状态，也不实现控制逻辑。

## 动画设计

背景挂载位置、渐变颜色、四光球 DOM 和歌词层级不变。模式只添加 CSS 类和动画参数：

- Flow：沿用当前柔和流动与渐变旋转，作为默认模式。
- Pulse：使用现有光球做节奏式扩散和收缩；语音律动激活时提高强度。
- Wave：让现有光球连续做错相波动。
- Ambient：保持较低透明度和更缓慢的氛围漂移。

`ConsoleRhythmBackground` 在容器上设置 `--rhythm-speed`。各模式以基础时长除以该变量得到实际动画时长。速度修改只更新 CSS 自定义属性和模式类；歌词节点、Dock 和分页状态不参与更新。

## 错误与兼容处理

- 无效模式回退到 `flow`。
- 非数字速度使用默认值 `1`；有限数值限制到 `0.5`–`3`。
- 缺失设置使用 `{ enabled: true, mode: "flow", speed: 1 }`。
- 旧项目速度值按迁移规则转换。
- 独立投影窗口收到不完整 IPC 数据时保留默认值并正常渲染。

## 测试设计

先写失败测试，再实现最小代码：

1. 状态规范化与旧值迁移测试：默认值、四种模式、速度边界、旧 `off/slow/medium/fast`。
2. `RenderRoot` 测试：背景仍在固定 Stage 内且位于歌词节点之前，并把模式和 CSS 速度变量传给背景组件。
3. 输出链路测试：Preview、Program、Projection 都收到同一设置。
4. 独立投影同步测试：投影 IPC 载荷携带 `rhythmSettings`，接收端立即应用。
5. UI 测试：面板包含开关、四种模式和 0.5x–3x 滑杆。

自动测试和构建完成后，只使用以下命令启动实际 Electron 应用：

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

Electron 验证覆盖默认 Flow、Pulse、Wave、Ambient、实时调速、Preview/Projection/独立投影同步、歌词翻页、Dock 与拖动、分隔条拖动以及纯黑空白投影背景。不会使用浏览器页面或浏览器截图作为验证证据。

## 修改边界

只修改律动状态、专用控制组件、现有输出参数链路、背景参数解析和局部 CSS/测试。不会移动 `ConsoleRhythmBackground`，不会改变 Stage Canvas、歌词渲染架构、Dock 行为、分页逻辑或投影内容布局。
