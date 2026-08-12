# Preview 位置拖动编辑设计

## 目标与边界

在控制台上方的 Preview 预览画面增加透明位置编辑覆盖层。覆盖层只存在于 Preview，不进入下方 Projection 镜像，也不进入第二屏输出。现有 Preview、Projection、第二屏输出三层结构和投影提交链路保持不变。

支持编辑的元素：

- 当前歌词页的歌词文字区域
- 当前 PPT 页的标题
- 当前 PPT 页的正文
- 通知公告沿用 PPT 标题与正文模型

当前项目没有独立的“图片文字元素”模型，本次不新增该数据类型，也不改变已有图片位置功能。

## 交互

Preview 标题栏增加“编辑位置”开关，默认关闭。

关闭时，Preview 与现在一致，覆盖层不接收指针事件。开启时，覆盖层根据 Preview 的舞台快照为可编辑节点生成透明命中框；点击节点显示选中框，按住并拖动改变位置。退出编辑模式、切换资源或节点消失时清除选择。

拖动过程中只操作 Preview 编辑状态和对应项目内存数据。下方 Projection 与第二屏保持当前已发送快照，不响应鼠标，也不跟随 Preview 的未重新发送修改。

## 坐标与边界

所有位置计算使用逻辑舞台坐标，默认中心为 `(960, 540)`。指针坐标通过 Preview 舞台 DOM 矩形映射到快照中的逻辑舞台：

```text
logicalX = (clientX - stageRect.left) * stageWidth / stageRect.width
logicalY = (clientY - stageRect.top) * stageHeight / stageRect.height
```

该换算仅使用 Preview 舞台的缩放结果和逻辑分辨率，不使用窗口宽高作为投影坐标。

元素边界按其逻辑包围框限制：左、上边不得小于 `-20`，右、下边不得超过 `stageWidth + 20`、`stageHeight + 20`。因此元素最多越界 20 个逻辑像素，不会完全丢失。

## 辅助线与吸附

拖动时比较元素中心与画布中心。屏幕感知阈值以 14 个 Preview 屏幕像素为基准，并通过当前 Preview 缩放比例转换为逻辑舞台阈值：

```text
logicalSnapThreshold = 14 / previewScale
```

接近 `x = 960` 时吸附水平坐标并显示垂直中心线；接近 `y = 540` 时吸附垂直坐标并显示水平中心线；两个条件同时满足时吸附到画布中心。辅助线和选中框只在编辑模式的 Preview 覆盖层显示。

## 数据结构与兼容

歌词位置继续写入当前歌词页：

```text
lyricMain.xPercent
lyricMain.yPercent
```

PPT 标题和正文分别写入当前幻灯片样式：

```text
slideTitle.xPercent
slideTitle.yPercent
slideContent.xPercent
slideContent.yPercent
```

`verticalPosition` 保留在旧项目数据中。读取时优先使用 `yPercent`，不存在时回退到 `verticalPosition`；新的拖动和 XY 输入统一写入 `xPercent/yPercent`。已有项目无需迁移即可继续打开。

舞台场景组合器从当前歌词页或幻灯片样式解析节点位置，Preview、重新发送后的 Projection 和第二屏因此使用同一份 1920×1080 逻辑坐标。Program 快照继续冻结，Preview 编辑不会改变正在输出的内容。

## 双向同步

手动修改 XY 控件时，更新相同的 `xPercent/yPercent` 字段，Preview 重新生成舞台快照并移动节点。

鼠标拖动时，覆盖层把节点中心坐标转换为百分比并更新相同字段，XY 控件随 React 状态立即回显。一次拖动手势只形成一条撤销记录。

## 保存节流

拖动期间可以持续更新内存状态和 Preview，但不直接调用数据库保存。现有项目 dirty-save 协调器继续负责持久化。

每次拖动结束后重置一个专用 500ms 计时器；计时结束调用现有 `flushProjectSave()`。连续拖动会重置计时器，因此只在最后一次停止 500ms 后刷盘。该设计不修改其他项目操作现有的 1000ms 自动保存节奏，避免顶部保存状态反复闪烁和数据库高频写入。

## 撤销与重做

Preview 编辑模式维护独立的位置历史，最多保留 10 次已完成拖动：

- `Ctrl/Cmd + Z`：撤销最近一次位置拖动
- `Ctrl/Cmd + Shift + Z`：重做下一次位置拖动

历史项保存元素标识、资源标识、修改前坐标和修改后坐标。新拖动完成后清空 redo 栈。快捷键只在 Preview 编辑模式开启、焦点不在输入控件时拦截；其他情况下保留现有全局快捷键行为。撤销和重做同样更新内存，并走 500ms 位置保存计时器。

## 组件边界

- `OutputWorkspace`：只给 Preview 标题栏提供编辑开关，并只在 Preview 帧内挂载编辑覆盖层。
- `PreviewPositionEditor`：负责节点命中框、指针到逻辑坐标换算、选中框、边界、辅助线和吸附；不认识数据库或 Electron。
- `V5AppShell`：把拖动提交映射到当前歌词页或幻灯片样式，维护 10 步位置历史，并调度 500ms 保存。
- 场景/样式工具：把 `xPercent/yPercent` 解析为固定舞台节点几何，同时兼容 `verticalPosition`。
- Projection 和第二屏组件不接收编辑属性，不增加指针处理。

## 测试与验收

自动测试覆盖：

- Preview 屏幕坐标到 1920×1080 逻辑坐标换算
- 动态吸附阈值、水平/垂直/中心吸附
- 20px 越界限制
- 百分比坐标转换和 `verticalPosition` 回退
- 歌词、PPT 标题、PPT 正文的节点位置
- 10 步撤销/重做与新操作清空 redo
- 编辑关闭时覆盖层不响应
- OutputWorkspace 只在 Preview 挂载编辑层
- Projection 和第二屏不含编辑处理器
- 500ms 停止拖动保存调度

完成后运行项目测试和构建，再仅通过 Electron 桌面应用验证：歌词拖动、PPT 标题/正文拖动、辅助线、中心吸附、XY 双向同步、重新发送后位置一致、重启恢复、编辑关闭不移动，以及主界面、上下 Preview/Projection、Dock 拖动、分隔条、歌词翻页和纯黑投影背景回归。浏览器不作为验证证据。
