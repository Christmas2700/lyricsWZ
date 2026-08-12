# 背景音乐多曲播放列表与排序设计

## 目标与边界

在现有 `musicState` 上增量增加多曲列表，不替换现有主机/投影音频播放链路，不新增数据库或持久化机制。保留播放、暂停、进度、音量、列表循环、单曲循环和停止的现有交互与输出目标。

变更仅涉及音乐状态归一化、Electron 音乐导入元数据、当前 Dock 的音乐区域、局部播放列表组件、当前项目 `music` 字段和相关测试。

## 数据结构

`musicState` 新增 `tracks` 和 `currentTrackId`，并保留 `fileName`、`fileUrl`、`filePath` 作为当前歌曲的兼容派生字段。

```js
{
  tracks: [
    {
      id: "music-uuid",
      name: "song.mp3",
      source: "project-asset://...",
      filePath: "/absolute/imported/path/song.mp3",
      originalPath: "/absolute/source/path/song.mp3",
      fileSize: 123456,
      modifiedAt: 1720000000000,
      duration: 0,
      addedAt: 1720000000000
    }
  ],
  currentTrackId: "music-uuid",
  fileName: "song.mp3",
  fileUrl: "project-asset://...",
  filePath: "/absolute/imported/path/song.mp3",
  isPlaying: false,
  status: "paused",
  errorMessage: "",
  playMode: "stop",
  volume: 0.8,
  outputTarget: "host"
}
```

`normalizeMusicState` 会用 `currentTrackId` 查找当前歌曲并派生三个兼容字段。旧项目只有 `fileUrl/fileName/filePath` 时，归一化将它迁移为单项 `tracks`，生成可重现的 legacy ID，并设为 `currentTrackId`。

## 稳定 ID 与重复判断

Electron 导入结果返回 `id`、原始路径、大小和修改时间。新导入的 ID 使用 `crypto.randomUUID()`，不依赖数组下标。重复键使用规范化后的 `originalPath + fileSize + modifiedAt`。不使用显示名称作为重复依据，因此同名但内容不同的文件可导入。无原始路径的 Web File 降级使用 `name + size + lastModified`。

## 批量导入

文件选择器启用 `multiple`。控制层将 `FileList` 转为稳定数组，先与现有列表比较重复键，再逐个调用现有 `import-music-file` IPC。每个文件独立 `try/catch`，成功项按选择顺序追加，失败和重复项累积具体原因。导入状态和统计在音乐控制区显示，不只写控制台。

第一次向空列表导入时选中第一首，但不自动播放；向已有列表追加时不改变当前歌曲。

## 列表、选曲与排序

`MusicPlaylist` 和 memo 化的 `MusicPlaylistItem` 局部组件接收 `tracks`、`currentTrackId` 和稳定回调。列表项的 React key 为 `track.id`。点击非操作区选中歌曲，沿用当前产品逻辑：加载但不自动播放。长名使用省略号和 `title`。

拖拽仅从手柄开始，用 track ID 作为 drag payload，通过目标项上半/下半显示插入位置。手柄和排序按钮阻止点击、指针和 drag 事件向 Dock/窗口冒泡。上移和下移使用同一个纯排序函数，边界按钮禁用。

排序只替换 `tracks` 的顺序，不修改 `currentTrackId`、派生的 `fileUrl`、audio DOM 或局部进度状态，因此正在播放时不会 reload `src` 或重置 `currentTime`。

## 播放模式与结束处理

播放结束时通过 `currentTrackId` 在当时最新的 `tracks` 中定位：

- `loop`：切到当前顺序的下一首，末尾回到第一首，并继续播放。
- `single`：保持当前 ID，将当前音频回到开头继续播放。
- `stop`：暂停并将进度归零，不切换歌曲。

主机音频与投影音频都将结束事件归一为同一个队列决策，但保留当前 IPC 状态回传链路。

## 删除与丢失音源

删除前使用现有桌面端确认交互。删除非当前歌曲只移除列表项。删除当前歌曲时立即暂停，清空 `currentTrackId` 及兼容派生字段，并让局部音频元素移除 `src`、load 空源、将进度和时长归零；不自动选择或播放下一首。

播放前继续通过 `inspect-music-file` 检查导入后文件。文件丢失时保留 `currentTrackId` 和列表项，设置暂停及包含歌名的可见错误，不自动跳曲。

## 持久化与项目切换

`buildPersistedState()` 已把 `musicState` 写入当前项目数据。新字段继续经过该 `music` 字段保存；排序、删除和导入都只更新 `musicState`，由现有延迟保存机制写回当前项目。项目切换和启动恢复继续调用 `normalizeMusicState(data.music)`，因此各项目保留各自列表与顺序。

## 性能与布局

播放进度仍由 `LyricsControlDock` 内部 `playbackProgress` 持有，不写入 `V5AppShell`。列表使用限高内部滚动，不改变 Dock 宽度或外部滚动容器。列表项 memo 化，回调保持稳定；高频 `timeupdate` 只重渲染局部控制区，不更新 Shell、Preview 或 Projection 状态。

## 错误反馈

导入期间显示“正在导入 N 首…”。完成后显示成功、重复、失败计数，失败和重复条目附带文件名与原因。播放错误以 `《歌名》加载失败：原因` 形式显示在当前音乐状态区。

## 测试与验收

先在纯音乐队列工具和源码合同测试中补充失败用例，确认 RED 后实现。自动化覆盖旧数据迁移、批量导入容错和去重、拖拽/按钮排序、稳定当前 ID、新顺序的下一首与播放模式、删除、丢失音源、项目保存/恢复以及局部进度状态合同。

完整自动化测试和 Vite 构建通过后，仅使用：

```bash
cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev
```

在 Electron 中验证三曲导入、排序不中断、新顺序续播、三种模式、删除、重启恢复及 Dock/Preview/Projection/歌词/背景/语音识别回归面。不使用浏览器验证作为证据。
