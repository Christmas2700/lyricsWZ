# 幻灯片内容页图片功能设计

## 背景

当前项目已经支持：

- 幻灯片标题分组 `slideGroups`
- 每个标题下多页内容 `pages`
- `Preview` 与 `Program` 分离
- `Program snapshot` 冻结投影逻辑
- 独立投影窗口跟随 `Program`

本次只为幻灯片内容页增加图片能力，不修改歌词分页、歌词投影、语音识别、Vosk、SenseVoice 和项目管理核心结构。

## 目标

为每一张幻灯片内容页增加独立图片配置，满足以下行为：

- 每页最多添加一张图片
- 图片可从本地选择
- 图片在编辑时实时显示在 `Preview`
- 图片支持调整位置、宽度、透明度
- 每页图片数据独立，互不影响
- `Program` 不实时跟随编辑
- 只有点击“投影此页”或“发送预览到投影”后，`Program` 和独立投影窗口才显示最新图片
- 保存项目后，图片和布局参数可恢复

## 非目标

- 不增加多图片管理
- 不增加图片层级编辑
- 不把图片能力扩展到歌词页
- 不重构 `slideGroups` 结构
- 不引入全局图片资源表

## 方案总览

采用“每页独立 `image` 对象 + 复制图片到项目资源目录”的方案。

- 幻灯片页数据继续保存在 `slideGroups[].pages[]`
- 每页新增独立 `image` 字段
- 选择图片时通过 Electron 复制到当前项目的图片资源目录
- `Preview` 读取 `slideForm.image`
- `Program` / `Projector` 只读取 `snapshot.slide.image`

这样可以最小化对现有代码路径的影响，同时保留当前 `Preview` / `Program` 的冻结边界。

## 数据设计

### 幻灯片页结构

每个幻灯片页增加 `image` 字段：

```js
image: {
  src: "",
  name: "",
  x: 50,
  y: 50,
  width: 35,
  opacity: 1,
  visible: true
}
```

字段说明：

- `src`: 复制到项目资源目录后的 `file://` URL
- `name`: 当前图片文件名，用于编辑区显示
- `x`: 图片水平位置百分比，范围 `0-100`
- `y`: 图片垂直位置百分比，范围 `0-100`
- `width`: 图片宽度百分比，范围 `5-100`
- `opacity`: 透明度，范围 `0-1`
- `visible`: 是否显示图片

本次不保存 `height`，图片高度由浏览器根据原始比例和 `object-fit: contain` 自动计算，避免变形。

### 归一化与默认值

新增 `normalizeSlideImage()`，负责：

- 为旧数据补齐默认 `image`
- 兼容可能存在的旧字段，例如 `imagePath`
- 约束数值范围，避免超出舞台边界过多

`withNormalizedSlide()` 需要将 `image` 一并归一化。

`createDefaultSlide()` 需要为新页创建独立的默认 `image` 对象，不能复用同一个引用。

## 编辑态与深拷贝

现有 `slideForm` 是当前幻灯片页的编辑草稿。本次要保证图片字段也遵守同样的编辑规则：

- `buildSlideDraft()` 深拷贝 `image`
- `saveSlideDraftToList()` 保存时把 `image` 合并回对应页
- `getPreviewSlideSource()` 在预览当前编辑页时返回带独立 `image` 的 draft

这样可以避免以下问题：

- 切页后图片状态串页
- 多页共享同一个 `image` 对象
- 修改第 1 页图片时，第 2 页同步变化

## 图片资源流程

### 选择图片

新增 Electron API：`window.electronAPI.selectSlideImage(projectId)`

主进程职责：

1. 打开图片文件选择框
2. 仅允许 `png`、`jpg`、`jpeg`、`webp`、`gif`
3. 校验当前必须存在 `projectId`
4. 将源文件复制到当前项目的图片资源目录
5. 返回复制结果

建议返回结构：

```js
{
  ok: true,
  canceled: false,
  image: {
    url: "file:///...",
    name: "example.png",
    filePath: "/absolute/path/to/copied/file.png"
  }
}
```

### 资源目录

图片复制到当前项目目录下的专用目录，例如：

```txt
<project>/assets/slide-images/
```

命名策略沿用背景图复制思路，采用：

- `projectId`
- 时间戳
- 清理后的原始文件名

这样可以：

- 避免覆盖同名文件
- 允许同一张源图多次导入
- 保证项目迁移后仍能读取

### 无项目时的行为

本次不回退到“直接保存绝对路径”模式。

如果当前没有已保存项目，则“选择图片”按钮提示用户先保存或创建项目，再进行图片导入。这样可以保证图片始终归属到项目资源目录，避免后续路径失效。

## 编辑面板设计

在右侧“当前幻灯片”编辑卡片中，放在背景设置之后，新增“图片”控制区。

控件包括：

- `选择图片`
- `删除图片`
- `显示图片` 开关
- `X 位置`
- `Y 位置`
- `宽度`
- `透明度`

状态更新统一走不可变写法：

```js
setSlideForm((prev) => ({
  ...prev,
  image: {
    ...prev.image,
    x: Number(value)
  }
}));
```

禁止直接写：

```js
slideForm.image.x = value
```

## 渲染设计

### Preview

`Preview` 继续通过 `getPreviewSlideSource()` 获取当前页数据。

当预览页正好是当前编辑页时，返回的是 `slideForm` 的草稿副本，因此：

- 选择图片后 `Preview` 立即显示
- 调整位置、宽度、透明度时 `Preview` 立即更新
- 只影响当前页

### Program / Projector

`Program` 与独立投影窗口只读取 `snapshot.slide.image`，不读取 `slideForm.image`。

现有流程保持不变：

- `projectSlide()` 先提交当前编辑页草稿
- 再通过 `buildSlideProgramState()` 生成带完整 `slide` 数据的 snapshot

因此：

- 编辑图片过程中不会实时影响 `Program`
- 只有点击“投影此页”或“发送预览到投影”后，图片才进入 snapshot
- 独立投影窗口继续跟随 `Program snapshot`

## 视觉层级

保持当前舞台结构，新增图片层：

1. 背景层
2. 背景律动层
3. 图片层
4. 文字层

图片默认低于文字，避免遮挡标题和正文。

`renderSlideProjection()` 在标题和正文渲染之前插入图片层，文字仍使用现有定位逻辑。

图片样式：

```css
.slide-page-image {
  position: absolute;
  z-index: 2;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}

.slide-content-layer {
  position: relative;
  z-index: 3;
}
```

图片布局样式使用：

- `left: ${x}%`
- `top: ${y}%`
- `width: ${width}%`
- `opacity`
- `transform: translate(-50%, -50%)`

## 保存与恢复

现有项目保存路径已经会把 `slideGroups` 一起写入 `project.data`，因此本次不新增新的项目数据入口。

只要以下几点成立，图片即可自动持久化：

- `slide.image` 被纳入 `slideGroups`
- `buildPersistedState()` 使用的 `slideGroups` 中包含图片数据
- `normalizeSlideGroupsData()` 和 `withNormalizedSlide()` 恢复时补齐默认值
- `hydrateProgramSnapshotFromSavedState()` 使用的幻灯片数据包含 `image`

本次不需要单独的图片索引表。

## 兼容策略

### 旧项目

旧项目没有 `image` 字段时：

- 自动补默认值
- 不报错
- 不影响已有幻灯片内容

### 快照恢复

当前 `projectionMode === "slide"` 时，`hydrateProgramSnapshotFromSavedState()` 会从保存的幻灯片列表中恢复当前投影页。

因此只要保存态中的幻灯片页已经带有 `image`，恢复后的 `Program snapshot` 也会带上图片。

## 测试计划

### 自动化测试

补充 `src/utils/slideEditorState.test.js`：

- `buildSlideDraft()` 会深拷贝 `image`
- 修改 draft 的 `image` 不会污染原始 slide
- `getPreviewSlideSource()` 在编辑当前页时返回带独立 `image` 的 draft

如有必要，补充 `projectionSnapshot` 相关测试，确认 `buildSlideProgramState()` 保留 `slide.image`。

### 手工验证

1. 启动 `npm run electron:dev`
2. 进入幻灯片页编辑
3. 给第 1 页选择图片，确认 `Preview` 立即显示
4. 修改 `x/y/width/opacity`，确认只更新 `Preview`
5. 切到第 2 页，确认不会继承第 1 页图片
6. 给第 2 页添加不同图片，确认不影响第 1 页
7. 点击“投影此页”，确认 `Program` 显示正确图片
8. 修改图片布局后，不点击投影，确认 `Program` 不变
9. 点击“发送预览到投影”，确认 `Program` 与独立投影窗口同步更新
10. 删除图片，确认 `Preview` 立即消失，`Program` 保持旧图直到再次投影
11. 保存项目，退出重开，确认图片与布局恢复
12. 回归歌词、空白页背景律动、Vosk、SenseVoice，确认无回归

## 影响文件

- `src/App.jsx`
- `src/App.css`
- `src/utils/slideEditorState.js`
- `src/utils/slideEditorState.test.js`
- `src/utils/projectionSnapshot.js`（如需要补测试或小幅兼容）
- `electron/main.cjs`
- `electron/preload.cjs`

## 开发顺序

1. 增加 `normalizeSlideImage()` 和默认图片对象
2. 让幻灯片 draft / 保存 / 预览链路深拷贝 `image`
3. 增加 Electron `selectSlideImage(projectId)` 资源复制 API
4. 增加编辑区图片控制组件
5. 增加 `renderSlideProjection()` 图片层和样式
6. 补自动化测试
7. 进行 Electron 手工回归验证

## 风险与控制

### 风险 1：多页共享图片对象

控制方式：

- 新建页时创建独立默认 `image`
- draft 构建时深拷贝 `image`

### 风险 2：编辑时 Program 实时变动

控制方式：

- `Program` 只读 `snapshot.slide.image`
- 不让渲染路径直接读取 `slideForm.image`

### 风险 3：图片资源丢失

控制方式：

- 不保存原始路径
- 一律复制到项目资源目录

### 风险 4：旧项目恢复异常

控制方式：

- 归一化函数对缺失字段兜底
- 恢复时保持对旧结构兼容

## 验收结果输出

完成实现后需要明确回答：

1. 每页图片字段名是什么
2. 选择图片的 Electron API 名称是什么
3. 图片保存为项目资源复制路径还是其他形式
4. 图片位置 / 大小保存在哪个对象中
5. `Preview` 是否读取 `slideForm.image`
6. `Program` 是否读取 `snapshot.slide.image`
7. 是否确认每页 `image` 对象为独立深拷贝
