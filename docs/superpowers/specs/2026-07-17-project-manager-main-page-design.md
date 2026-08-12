# 项目管理主页面设计

## 目标

将“项目管理”从编辑工作台中的 `FloatingWindow` 改为 Electron 主窗口内的顶层 React 页面。离开工作台时只保存真实 dirty 数据，解除当前项目的编辑上下文，但保持第二屏投影窗口、投影内容和 IPC 通信不变。

## 现状与根因

- 项目已有 `/project-manager`、`/project-selector` 和 `/console` 顶层路由状态。
- 启动阶段的项目入口已经通过 `ProjectHomePanel` 全页渲染。
- 编辑工作台顶部“项目管理”按钮仍使用 `showProjectManager`，并将同一个 `ProjectHomePanel` 嵌入 `FloatingWindow`。
- 因此问题不是缺少项目管理页面，而是工作台入口绕过了已有顶层路由。

## 页面架构

### 项目管理主页面

- 继续复用 `ProjectHomePanel` 的项目列表、新建、导入、导出、重命名、缩略图和删除能力。
- 通过 `APP_ROUTES.PROJECT_MANAGER` 在主窗口根部渲染，占满整个内容区域。
- 使用独立的软件级导航区域，只展示软件名称和当前“项目管理”入口。
- 不挂载编辑工作台 `console-header`、三栏 Dock、歌词/PPT/背景音乐控制、Preview/Program、投影状态、当前项目名称或任何项目编辑浮窗。
- Electron 原生主窗口控制保持现状，不创建新的 `BrowserWindow`、`dialog`、modal 或 `FloatingWindow`。

### 编辑工作台

- 项目加载成功后继续进入 `APP_ROUTES.CONSOLE`。
- 现有完整编辑 Dock、项目名称、状态指示、歌词/PPT/音乐/背景控制和预览区域只在 console 路由挂载。

### Electron 主窗口状态

- 项目管理与编辑工作台之间的切换仅改变 React 路由和项目上下文。
- 不重建、隐藏或重新显示 Electron 主窗口。
- 不调用 `setSize()`、`setBounds()`、`setPosition()`、`center()`、`maximize()`、`unmaximize()`、`setFullScreen()` 或等价窗口控制接口。
- 切换前后的窗口尺寸、窗口位置、最大化状态和全屏状态必须保持完全不变。
- Electron 原生窗口控件和当前窗口装饰保持现状。

## 离开当前项目的数据流

顶部“项目管理”按钮调用单一异步入口 `enterProjectManager()`：

1. 防止重复点击导致并发离开流程。
2. 只把当前尚在编辑表单中的歌词内容草稿和 PPT 内容草稿合并到候选项目数据；不得把选择、播放、预览、投影或倒计时运行状态写入候选数据。
3. 调用 `saveIfDirty()`，而不是直接调用 `flushProjectSave()`。
4. `saveIfDirty()` 查询现有 dirty save coordinator：
   - clean 且无保存任务时立即返回，不调用数据库写入；
   - dirty 时取消防抖等待并保存最新快照；
   - 已有保存任务时等待同一个任务，不启动重复写入；如果任务期间又发生真实修改，则保存最新 dirty 版本后才返回；
   - 保存失败时保留当前项目上下文和 dirty 状态，不切换页面。
5. 保存成功或确认 clean 后，关闭项目编辑类本地 UI 状态，清除 `currentProjectId`、`currentProject`、undo 状态和持久化项目引用。
6. 将主窗口切换到 `APP_ROUTES.PROJECT_MANAGER`。

项目管理入口本身不标记 dirty。歌词/PPT页选择、下一句、预览、打开设置等运行态仍由现有可持久化内容签名排除，不因页面切换触发写入。

## 项目数据与运行态边界

进入项目管理前生成的保存快照必须继续经过 `createPersistableWorkspaceState()` 白名单过滤，dirty 签名也必须基于同一份过滤结果。

可持久化项目数据仅包括：

- 歌曲、歌词内容、歌词分页及其编辑样式；
- PPT 分组、页面内容、页面资源及其编辑样式；
- 项目设置和输出设置；
- 背景资源及倒计时的用户配置；
- 音乐列表、播放模式、项目音量和输出目标等用户配置。

以下运行态不得进入保存快照，也不得改变 dirty 签名：

- 当前歌词播放位置、当前歌词页和当前选中歌词行；
- 当前选中的歌曲、PPT 分组或 PPT 页面；
- Preview 当前页面和 Program/Projection 当前页面；
- 当前投影模式、投影暂停状态和已提交的 program snapshot；
- 当前音乐曲目、播放/暂停状态和播放时间；
- 倒计时运行/暂停状态、剩余秒数和结束时间；
- 当前工作台标签、键盘控制模式及其他纯界面浏览状态。

“提交草稿”只表示把用户正在编辑但尚未离开表单的内容字段纳入候选项目数据。它不是提交当前工作台运行快照，也不得因为离开工作台而扩大持久化字段。

## 重新打开项目的数据流

1. 用户点击项目卡片。
2. 现有 `openProject()` 通过 `readProject(projectId)` 加载项目数据库文档。
3. `getWorkspaceStateFromProjectData()` 恢复歌曲、PPT、背景、音乐、设置及其他持久化工作区数据。
4. 重建 clean baseline，避免加载动作被识别为修改。
5. 切换到 `APP_ROUTES.CONSOLE`，重新挂载完整编辑工作台。

## 投影隔离

- `enterProjectManager()` 不调用 `closeProjectorWindow()`、`openProjectorWindow()`、`commitProgramState()`、`clearProjection()` 或任何投影 IPC。
- 不修改 Electron 主进程投影 `BrowserWindow` 的创建、生命周期和显示器选择逻辑。
- 主窗口退出编辑上下文时不清空 program snapshot；第二屏继续显示进入项目管理前已经提交的内容。
- 项目管理页面不挂载 console Preview/Program，但这只是主窗口视图卸载，不改变输出端状态。

## 清理范围

- 删除 `showProjectManager` 本地状态。
- 删除 `windowId="project-manager"` 的 `FloatingWindow` 挂载及其专用 CSS。
- 更新旧迁移测试，不再把 project manager 视为普通浮动编辑器。
- 保留其他确有用途的 `FloatingWindow`、Electron `BrowserWindow` 和文件选择/确认 `dialog`；本次只删除项目管理相关旧代码。

## 错误处理

- 保存失败：留在工作台，显示保存失败/项目操作提示，允许用户修正或重试。
- 项目列表读取失败：项目管理页显示现有错误状态，不回退到编辑工作台。
- 项目打开失败：留在项目管理页并显示错误，不创建半初始化项目上下文。
- 重复点击：复用同一个离开任务或在任务完成前禁用入口，避免重复保存和重复路由切换。

## 测试与验收

### 自动测试

- 持久化边界：歌词/PPT内容、项目设置、背景资源和音乐列表改变 dirty 签名；歌词位置、选中行、Preview/Program 页面、音乐时间和倒计时进度不改变 dirty 签名且不进入保存快照。
- dirty coordinator：clean 的 `saveIfDirty` 零写入；dirty 时写入一次；保存中调用只等待同一任务；保存期间出现新 dirty 时保存最新版本。
- 源码/结构：项目管理入口使用顶层路由；不存在 `windowId="project-manager"`、`showProjectManager` 或 project manager 专用浮窗 CSS。
- 路由：项目管理页不挂载 console Dock 和 Preview/Program；打开项目后返回 console。
- 投影隔离：离开项目的处理函数不引用投影窗口开关、清空或 program 提交接口。
- 主窗口稳定性：项目管理切换路径不调用窗口尺寸、位置、最大化或全屏控制接口，人工验证切换前后窗口状态一致。

### Electron 验收流程

使用且只使用：

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

执行：启动软件 → 项目管理 → 打开项目 → 编辑歌词 → 投影第二屏 → 点击项目管理 → 主窗口显示全屏项目管理且无编辑 Dock → 第二屏内容保持 → 再打开项目 → 歌词/PPT/音乐/背景状态恢复。

同时回归 Preview、Projection、双屏、Dock 拖动、分栏拖动、歌词翻页和纯黑投影背景。
