# 背景音乐多曲播放列表与排序 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 `musicState` 和项目保存链路内增加可持久化的多曲导入、列表、排序和删除，且排序不中断当前播放。

**Architecture:** 使用一个小型纯函数模块归一化 track、去重、排序和续播决策；`V5AppShell` 仍持有低频 `musicState`并通过当前项目 `music` 字段保存；`LyricsControlDock` 继续持有 audio 元素和高频进度，并渲染局部 memo 化列表。

**Tech Stack:** React 19, Electron IPC, Node.js `node:test`, Vite, 现有 `project-asset://` 资源协议与项目 JSON 保存机制。

---

### Task 1: 纯播放列表模型与旧数据迁移

**Files:**
- Create: `src/v5/music/musicPlaylist.js`
- Create: `src/v5/music/musicPlaylist.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] 先写失败测试：覆盖旧单曲迁移、稳定 legacy ID、`currentTrackId` 派生兼容字段和无效当前 ID 清空。
- [ ] 运行 `node --test src/v5/music/musicPlaylist.test.js`，确认因模块/行为尚未存在而失败。
- [ ] 实现 `createLegacyTrackId`、`normalizeMusicTrack`、`normalizeMusicTracks` 和 `deriveCurrentTrackFields`，然后让 `normalizeMusicState` 增量使用它们。
- [ ] 重跑定向测试和 `tests/music-output-source.test.mjs`，确认通过且现有主机/投影合同不回归。

### Task 2: 批量导入、元数据和重复检测

**Files:**
- Modify: `electron/main.cjs`
- Modify: `src/v5/music/musicPlaylist.js`
- Modify: `src/v5/music/musicPlaylist.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `tests/music-output-source.test.mjs`

- [ ] 先写失败测试：`buildTrackDuplicateKey` 根据原始路径+大小+修改时间去重，同名不同元数据不重复；批量管道的一项失败不阻断其他项且成功项追加。
- [ ] 运行定向测试确认 RED。
- [ ] 扩展 `import-music-file` 响应：返回 `crypto.randomUUID()` ID、原始路径、`stat.size`、`stat.mtimeMs`、资源 URL 与导入后路径；保留现有格式校验和单文件 IPC。
- [ ] 将选择器改为 `multiple`，实现逐文件导入和局部导入报告，不覆盖已有 tracks。
- [ ] 重跑定向测试确认 GREEN。

### Task 3: 稳定 ID 排序和最新队列续播

**Files:**
- Modify: `src/v5/music/musicPlaylist.js`
- Modify: `src/v5/music/musicPlaylist.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] 先写失败测试：`reorderTracksById`、`moveTrackByOffset`、`getNextTrackId` 覆盖拖拽、上/下移、当前 ID 不变、新顺序下一首、首尾循环、单曲和停止。
- [ ] 运行定向测试确认 RED。
- [ ] 实现纯函数，所有入口都用 ID，下标只作函数内部的瞬时位置计算。
- [ ] 在 Shell 增加排序回调与统一 ended 队列决策，排序 patch 仅修改 `tracks`，切曲 patch 才修改 `currentTrackId`。
- [ ] 重跑测试确认 GREEN。

### Task 4: 局部播放列表 UI 与拖拽交互

**Files:**
- Create: `src/v5/ui/components/MusicPlaylist.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `src/App.css`
- Modify: `tests/music-output-source.test.mjs`

- [ ] 先写失败源码合同测试：`track.id` key、仅手柄 draggable、拖拽反馈、上/下移边界禁用、操作区阻止选曲、限高内滚动与长名 title。
- [ ] 运行 `node --test tests/music-output-source.test.mjs`，确认 RED。
- [ ] 实现 memo 化列表和列表项，使用 track ID drag payload 和上/下半插入位置，排序/删除控件阻止冒泡。
- [ ] 在现有深色音乐卡片内嵌入列表，不改 Dock 宽度，不改外层滚动。
- [ ] 重跑定向测试确认 GREEN。

### Task 5: 选曲、删除、丢失音源和局部进度重置

**Files:**
- Modify: `src/v5/music/musicPlaylist.js`
- Modify: `src/v5/music/musicPlaylist.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `tests/music-output-source.test.mjs`

- [ ] 先写失败测试：选曲不自动播放；删除非当前项不影响播放字段；删除当前项清空选择并停止；丢失音源保留列表项和当前 ID。
- [ ] 运行定向测试确认 RED。
- [ ] 实现选曲、确认删除和文件丢失回调，播放错误包含歌名。
- [ ] 当 `currentTrackId` 从有值变为空时，Dock 局部暂停 audio、移除 `src`、`load()` 并将 `playbackProgress` 归零；纯排序不触发该路径。
- [ ] 重跑测试确认 GREEN。

### Task 6: 当前项目持久化、项目切换与性能合同

**Files:**
- Modify: `src/v5/music/musicPlaylist.test.js`
- Modify: `tests/music-output-source.test.mjs`
- Modify: `tests/project-store.test.mjs`
- Modify: `src/v5/ui/V5AppShell.jsx` only if tests expose a missing existing save dependency

- [ ] 先写失败测试：保存/恢复保留 tracks 顺序和 current ID，项目切换调用归一化恢复各自列表，进度仍只在 `LyricsControlDock`，列表 key 不使用 index。
- [ ] 运行定向测试确认 RED；如现有保存链路已满足某项，调整测试聚焦新增数据的实际缺口。
- [ ] 仅补齐暴露出的持久化缺口，继续使用 `buildPersistedState().music` 和现有项目写入机制。
- [ ] 重跑定向测试确认 GREEN。

### Task 7: 完整自动化、构建和 Electron 验收

**Files:**
- Verify all modified files

- [ ] 运行所有定向音乐测试，确认 18 项需求各有对应证据。
- [ ] 运行 `npm test`，记录通过/失败数和任何与本任务无关的基线问题。
- [ ] 运行 `npm run build`，确认 Vite 构建退出码为 0。
- [ ] 使用唯一允许的启动命令 `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev` 启动 Electron。
- [ ] 在 Electron 中验证三曲批量导入、列表、拖拽、上/下移、排序不中断、新顺序续播、三种模式、删除当前/非当前歌曲、关闭重开恢复。
- [ ] 检查顶部 Dock 无闪烁，歌词、Preview、Projection、背景、语音识别、Dock 拖动和分栏拖动无回归；不使用浏览器证据。

## Plan self-review

- 需求覆盖：18 项自动化需求已分配到 Tasks 1–6；完整 Electron 清单在 Task 7。
- 范围：没有新数据库、第二套持久化或新播放架构；只增加纯函数与局部列表组件。
- 类型一致：全程使用 `tracks`、`currentTrackId`、`track.id`、`track.source` 和兼容派生的 `fileName/fileUrl/filePath`。
- 无占位符：实施步骤、命令、预期 RED/GREEN 与验收面均已明确。
