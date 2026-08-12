# 《lyrics-projection 图层系统与功能回归测试报告》

## 1. 结论

统一 `layerIndex` 图层系统已实现，所有要求的回归项目均通过。旧项目在内存归一化时获得默认层级，不修改磁盘中的原始数据；下一次正常保存时会写入 `layerIndex`。Preview 与 Projection 使用同一排序后的元素列表，整首歌曲图片只保存在 `song.globalElements`，不会复制到各歌词页。

测试日期：2026-08-09

## 2. 修改前备份

- 有效精简备份：`/Volumes/B/SW backup/lyrics-projection-before-layer-system-20260809-144615-lean`（约 48 MB）
- 包含：源代码、项目配置和必要资源。
- 排除：`.git`、`node_modules`、`dist`、`build`、`release`、缓存、测试输出、用户数据、运行时包、生成二进制和大模型文件。
- 说明：首次完整复制目录 `/Volumes/B/SW backup/lyrics-projection-before-layer-system-20260809-144615`（约 1.0 GB）仍保留；未执行不可恢复删除。

## 3. 修改文件列表

### 生产代码

- `src/utils/projectionElements.js`
- `src/v5/stage/sceneComposer.js`
- `src/v5/render/sceneNodes.js`
- `src/v5/render/RenderRoot.jsx`
- `src/v5/ui/V5AppShell.jsx`

### 测试代码

- `src/utils/projectionElements.test.js`
- `src/utils/projectionSnapshot.test.js`
- `src/utils/projectPersistence.test.js`
- `src/v5/stage/stageEngine.test.js`
- `src/v5/render/sceneNodes.test.js`
- `src/v5/render/RenderRoot.test.js`
- `tests/projection-elements-runtime-source.test.mjs`

### 设计、计划与报告

- `docs/superpowers/specs/2026-08-09-unified-layer-system-design.md`
- `docs/superpowers/plans/2026-08-09-unified-layer-system.md`
- `docs/testing/lyrics-projection-layer-system-regression-report.md`

## 4. 数据结构变化

每个可渲染元素统一支持：

```js
{
  id: "...",
  type: "image | text | ...",
  layerIndex: 100,
  position: {},
  size: {}
}
```

预留区间：

| 区间 | 层级 | 默认值 | 元素类型 |
| --- | --- | --- | --- |
| 0–49 | 背景层 | 0 | 背景颜色、背景图片、背景视频、背景律动 |
| 50–149 | 装饰层 | 100 | Logo、水印、图片、图形元素 |
| 150–249 | 内容层 | 200 | 歌词、PPT 文字、经文文字 |
| 250–299 | 前景层 | 250 | 倒计时、高亮、临时提示 |

兼容规则：

- 读取 `layerIndex`，同时兼容 `zIndex` 别名。
- 无层级的背景归一化为 `0`，图片/Logo/水印归一化为 `100`，歌词/PPT 文字归一化为 `200`。
- 超出范围的普通元素限制在 `0–299`；背景限制在 `0–49`。
- 同层元素保持原有稳定顺序，避免旧项目视觉顺序变化。
- 不执行破坏性 schema 重写或批量迁移；旧文件原数据保持不变。

最终歌词页元素列表为：

```text
background + song.globalElements + currentPage.elements
                  ↓
          layerIndex 稳定升序
```

整首歌曲图片同步后保留在 `song.globalElements`，并保留 `position`、`size`、`scale`、`rotation`、`opacity`、`layerIndex`；原页面图片被移除，不向其他页面复制。

新增数据接口：

- `setProjectionElementLayerIndex`
- `moveProjectionElementLayerForward`
- `moveProjectionElementLayerBackward`
- `bringProjectionElementToFront`
- `sendProjectionElementToBack`

上述接口均为不可变更新；跨层移动交换层级，同层移动调整稳定顺序。

## 5. 测试环境

- 操作系统：macOS 26.5（Build 25F71），Apple Silicon arm64
- Node.js：v25.9.0
- npm：11.12.1
- Electron：42.0.1
- Vite：8.0.12
- React：19.2.6
- 验证应用：本地 Electron 桌面应用
- 启动命令：`npm run electron:dev`
- 第二屏：Electron 检测到扩展显示，1470×956，坐标 `(-1470, 322)`
- UI 测试项目：`Codex图层系统回归测试-20260809`
- 未使用浏览器作为测试证据。

## 6. 自动化测试结果

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 完整测试套件 | 通过 | 370/370 通过 |
| ESLint | 通过 | 0 error；6 个已有 Hook 警告，未新增图层相关警告 |
| 生产构建 | 通过 | Vite 构建成功；仅存在既有的大包体提示 |
| 图层默认值与别名 | 通过 | 背景 0、图片 100、文字 200、倒计时 250；兼容 `zIndex` |
| 稳定排序与边界 | 通过 | 升序、同层稳定、0–299 边界均通过 |
| 图层编辑接口 | 通过 | 上移、下移、置顶、置底、指定层级全部通过 |
| Preview/Projection 场景一致性 | 通过 | live/snapshot、歌词/PPT、全局/页面元素均走同一排序链路 |
| 快照与持久化 | 通过 | `layerIndex`、位置、尺寸、缩放、旋转、透明度完整保留 |

## 7. 完整功能回归

| 测试项目 | 结果 | 验证内容 |
| --- | --- | --- |
| 歌词编辑 | 通过 | Electron 中设置字号 88、颜色 `#ffcc66`、位置 x=42/y=65、左对齐；保存后磁盘数据一致。字体保持 Microsoft YaHei。 |
| 歌词样式同步 | 通过 | 开启整首歌样式同步，将 x 从 42 调整为 41；三张歌词页均写入 `style.xPercent=41`，图片全局数据不受影响。 |
| 图片编辑 | 通过 | Electron 中导入 PNG、拖动、四角等比缩放、删除；删除后用项目撤回恢复。旋转字段的归一化、快照、持久化和渲染链路自动化测试通过。 |
| 图层排序 | 通过 | 图片 `layerIndex=100`，歌词 `layerIndex=200`；Preview/Projection 中歌词稳定显示在图片上方。同层稳定顺序和跨层接口测试通过。 |
| 整首歌曲同步 | 通过 | 页面图片同步后变为单个 `song.globalElements`；页面元素中不再存在图片副本，按钮显示为 `lyric-element:1-global-image-1`。 |
| Preview | 通过 | 三张歌词页均显示一张共享图片和对应歌词；不重复、不丢失，图片位置/尺寸保持。 |
| Projection | 通过 | 第 2、3 张歌词页分别投影，Projection 与 Preview 图像及歌词一致；切换歌词未丢失共享图片。 |
| 投影快照 | 通过 | 快照深拷贝并保存 `layerIndex`、position、size、scale、rotation、opacity；live/snapshot 场景排序一致。 |
| 保存恢复 | 通过 | 关闭项目并重新打开后，`globalElements`、图片 `layerIndex=100`、歌词 `layerIndex=200` 及图片几何信息保持；视觉位置与关闭前一致。 |
| 第二屏投影 | 通过 | 成功开启扩展屏投影窗口；Electron 状态为“投影开启”，第 2/3 页切换后第二屏输出持续更新。 |
| 项目切换 | 通过 | 从测试项目切换至“00 后芥菜种 6 月 2周”，再切回测试项目；歌曲、共享图片和保存状态正确恢复。 |
| 背景律动 | 通过 | Electron 中关闭并重新开启背景律动；速度滑块执行增量和减量后恢复 1.0x，状态与控制能力正常。 |
| Dock 与分隔条 | 通过 | 左/中 Dock 分隔条和中/右 Preview 分隔条均实际拖动成功，布局随拖动更新；随后恢复原宽度。 |
| 歌词分页 | 通过 | 从第 1 页使用“下一项”进入第 2 页，再用“上一项”返回第 1 页；共享图片全程保持。 |
| 纯黑空白投影 | 通过 | 第二屏开启时先输出歌词，再进入空白页；状态显示“已进入空白页”，Preview/Program 内容清空并恢复纯黑输出。 |
| 背景与前景默认层 | 通过 | 背景节点固定层 0；倒计时节点默认层 250；渲染节点输出对应 CSS `z-index`。 |
| PPT/幻灯片文字兼容 | 通过 | 幻灯片文字默认层 200；live/snapshot 场景测试通过，原有布局数据未改变。 |

## 8. 保存文件实测证据

Electron 自动保存后的项目文件中：

- `song.globalElements` 数量：1
- 全局图片：`layerIndex=100`
- 全局图片位置：`xPercent=59.148655207283596`，`yPercent=62.94620211407057`
- 全局图片尺寸：`widthPercent=46.35198934702316`，`heightPercent=86.72916702560325`
- `scale=1`，`rotation=0`，`opacity=1`
- 三张歌词页只包含各自的文字元素，不包含图片副本
- 三个歌词文字元素均为 `layerIndex=200`
- 歌词样式：字号 88、颜色 `#ffcc66`、左对齐；整歌同步后各页 `xPercent=41`

## 9. 失败项

无失败项。

非阻断提示：

- ESLint 保留 6 个既有 React Hook 警告，位置在 `src/layout/useStableViewport.js` 和 `src/v5/ui/V5AppShell.jsx`；不是本次图层改动引入。
- Vite 保留既有的单包超过 500 kB 提示，不影响本次功能与构建结果。

## 10. 最终判定

**通过。** 统一图层系统、`globalElements` 排序、整首歌曲图片共享、基础图层数据接口、Preview/Projection 一致性、快照、保存恢复、第二屏和项目切换均满足本次要求。
