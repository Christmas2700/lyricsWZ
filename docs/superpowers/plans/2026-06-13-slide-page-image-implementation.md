# Slide Page Image Feature Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add one independent, project-backed image to each slide page so Preview updates during editing while Program and the projector only change after projection actions.

**Architecture:** Keep the existing `slideGroups[].pages[]` model and add a normalized `image` object directly on each slide page. Reuse the current draft/save/snapshot split: `slideForm` drives Preview, committed slide snapshots drive Program and the projector, and Electron copies selected images into the current project’s local asset directory before persisting slide data.

**Tech Stack:** React 19, Electron 42, Node.js `node:test`, existing slide editor utilities in `src/utils`, local project persistence through `electron/main.cjs` and `src/utils/projectStore.js`

---

## File Map

- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.jsx`
  Purpose: define slide-image defaults/normalization, wire editor controls, call the Electron image selector, and render slide images in Preview/Program.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.css`
  Purpose: style the slide image layer and the new editor controls without disturbing lyric layouts.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.js`
  Purpose: deep-clone `image` in drafts so each page keeps isolated image state while editing.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/projectionSnapshot.js`
  Purpose: keep slide snapshot handling explicit about preserving whole-slide data, including `image`, when building/restoring Program state.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/main.cjs`
  Purpose: add a secure “select and copy slide image into the current project” IPC flow and store images under the project asset directory.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/preload.cjs`
  Purpose: expose the new slide-image selector bridge to the renderer.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.test.js`
  Purpose: lock in draft deep-clone behavior for `image`.
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/projection-snapshot.test.mjs`
  Purpose: confirm slide Program snapshots preserve independent `image` data.
- Create: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs`
  Purpose: source-level regression checks for the new renderer/editor/Electron hook points.

## Preconditions

- The workspace at `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection` currently has no `.git` directory.
- During execution, “commit” steps become “checkpoint” steps unless the repo is reattached to Git before implementation starts.
- Test commands should run from `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection`.

### Task 1: Lock in Draft and Snapshot Image Isolation

**Files:**
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.js`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/projectionSnapshot.js`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.test.js`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/projection-snapshot.test.mjs`

- [ ] **Step 1: Write the failing draft-clone test**

```js
test("slide draft deep clones nested slide image objects", () => {
  const sourceSlide = normalizeSlide({
    id: "slide-1",
    image: {
      src: "file:///project/assets/slide-images/one.png",
      name: "one.png",
      x: 50,
      y: 50,
      width: 35,
      opacity: 1,
      visible: true
    }
  });

  const draft = buildSlideDraft(sourceSlide, normalizeSlide);
  draft.image.x = 12;
  draft.image.width = 48;
  draft.image.visible = false;

  assert.equal(sourceSlide.image.x, 50);
  assert.equal(sourceSlide.image.width, 35);
  assert.equal(sourceSlide.image.visible, true);
});
```

- [ ] **Step 2: Run the targeted draft test to verify it fails**

Run:

```bash
node --test src/utils/slideEditorState.test.js
```

Expected: FAIL because `buildSlideDraft()` does not yet deep-clone `image`, so mutating the draft leaks back into the source object.

- [ ] **Step 3: Write the failing slide-snapshot preservation test**

```js
test("buildSlideProgramState preserves independent slide image snapshot data", () => {
  const slide = {
    id: "slide-1",
    title: "公告",
    content: "内容",
    image: {
      src: "file:///project/assets/slide-images/a.png",
      name: "a.png",
      x: 44,
      y: 63,
      width: 28,
      opacity: 0.85,
      visible: true
    }
  };

  const programState = buildSlideProgramState({
    slide,
    slideIndex: 0,
    displayStyle: {
      slideTitle: { fontSize: 72 },
      slideContent: { fontSize: 36 }
    }
  });

  programState.snapshot.slide.image.x = 10;

  assert.equal(slide.image.x, 44);
  assert.equal(programState.snapshot.slide.image.width, 28);
});
```

- [ ] **Step 4: Run the targeted snapshot test to verify it fails or proves the current gap**

Run:

```bash
node --test tests/projection-snapshot.test.mjs
```

Expected: either FAIL if the snapshot path is not preserving independent slide image data yet, or PASS and confirm no production change is needed in `projectionSnapshot.js` beyond keeping the tests.

- [ ] **Step 5: Implement the minimal deep-clone support in the draft utility**

Update `buildSlideDraft()` in `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.js` so it clones `image` alongside `background` and `style`:

```js
export function buildSlideDraft(slide, normalizeSlide) {
  const normalizedSlide = normalizeSlideWith(slide, normalizeSlide);
  return {
    ...normalizedSlide,
    background: normalizedSlide?.background
      ? cloneValue(normalizedSlide.background)
      : normalizedSlide?.background,
    style: normalizedSlide?.style
      ? cloneValue(normalizedSlide.style)
      : normalizedSlide?.style,
    image: normalizedSlide?.image
      ? cloneValue(normalizedSlide.image)
      : normalizedSlide?.image
  };
}
```

- [ ] **Step 6: Make the snapshot expectation explicit if needed**

If Step 4 failed, keep `buildSlideProgramState()` cloning the full slide snapshot by passing the full `slide` object unchanged into `createProjectionSnapshot()`:

```js
snapshot: createProjectionSnapshot("slide", {
  slide,
  slideIndex,
  displayStyle
}, now)
```

If Step 4 already passed, keep code behavior unchanged and only preserve the new test coverage.

- [ ] **Step 7: Run both targeted tests to verify they pass**

Run:

```bash
node --test src/utils/slideEditorState.test.js tests/projection-snapshot.test.mjs
```

Expected: PASS with the new draft image isolation test green and the snapshot image preservation test green.

- [ ] **Step 8: Checkpoint the utility-layer work**

If Git becomes available:

```bash
git add src/utils/slideEditorState.js src/utils/slideEditorState.test.js src/utils/projectionSnapshot.js tests/projection-snapshot.test.mjs
git commit -m "test: lock in slide image draft and snapshot isolation"
```

If Git is still unavailable: record a checkpoint by saving the modified files and the passing `node --test` output in the task notes before moving on.

### Task 2: Add Slide Image Defaults, Normalization, and Editor State Updates

**Files:**
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.jsx`
- Test: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs`

- [ ] **Step 1: Write the failing source-level normalization/editor test**

Create `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs` with checks like:

```js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("slide source defines independent default image data and normalization", () => {
  assert.match(appSource, /const defaultSlideImage = \{/);
  assert.match(appSource, /function normalizeSlideImage\(image = \{\}\)/);
  assert.match(appSource, /image: normalizeSlideImage\(slide\.image\)/);
});

test("slide editor updates image state immutably", () => {
  assert.match(appSource, /setSlideForm\(\(prev\) => \(\{/);
  assert.match(appSource, /image: \{\s*\.\.\.prev\.image/);
});
```

- [ ] **Step 2: Run the source-level test to verify it fails**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: FAIL because `defaultSlideImage`, `normalizeSlideImage()`, and the new immutable image update helpers do not exist yet.

- [ ] **Step 3: Add default image data and normalization in `App.jsx`**

Near the existing slide helpers in `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.jsx`, add:

```js
const defaultSlideImage = {
  src: "",
  name: "",
  x: 50,
  y: 50,
  width: 35,
  opacity: 1,
  visible: true
};

function normalizeSlideImage(image = {}) {
  return {
    src: typeof image?.src === "string"
      ? image.src
      : typeof image?.url === "string"
        ? image.url
        : typeof image?.imagePath === "string"
          ? image.imagePath
          : "",
    name: typeof image?.name === "string" ? image.name : "",
    x: clampNumber(image?.x, 0, 100, defaultSlideImage.x),
    y: clampNumber(image?.y, 0, 100, defaultSlideImage.y),
    width: clampNumber(image?.width, 5, 100, defaultSlideImage.width),
    opacity: clampNumber(image?.opacity, 0, 1, defaultSlideImage.opacity),
    visible: image?.visible !== false
  };
}
```

- [ ] **Step 4: Wire slide normalization and default slide creation to use `image`**

Update the existing slide helpers:

```js
function withNormalizedSlide(slide = {}, fallbackDisplayStyle = defaultDisplayStyle) {
  return {
    ...slide,
    id: slide.id || createSlideId(),
    background: normalizeBackground(slide.background),
    style: normalizeSlideTextStyle(slide.style, normalizeDisplayStyle(fallbackDisplayStyle)),
    image: normalizeSlideImage(slide.image)
  };
}

function createDefaultSlide() {
  return withNormalizedSlide({
    type: "自定义",
    title: "请编辑标题",
    content: "请在这里输入要投影的内容。",
    background: emptyBackground,
    style: normalizeSlideTextStyle({}, defaultDisplayStyle),
    image: cloneProjectionData(defaultSlideImage)
  });
}
```

- [ ] **Step 5: Add small image update helpers for the editor**

In `App.jsx`, add helpers the UI can call:

```js
function updateSlideImage(patch) {
  setSlideForm((prev) => ({
    ...prev,
    image: {
      ...normalizeSlideImage(prev.image),
      ...patch
    }
  }));
}

function clearSlideImage() {
  updateSlideImage({
    src: "",
    name: "",
    visible: false
  });
}
```

- [ ] **Step 6: Run the source-level test to verify it passes**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: PASS with the new default image shape, normalization, and immutable update pattern all present in source.

- [ ] **Step 7: Checkpoint the state-model work**

If Git becomes available:

```bash
git add src/App.jsx tests/slide-page-image-source.test.mjs
git commit -m "feat: add slide image defaults and editor state helpers"
```

If Git is still unavailable: record a checkpoint by saving the updated files and the passing source-level test output.

### Task 3: Add Electron Slide Image Import and Project-Local Asset Copying

**Files:**
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/main.cjs`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/preload.cjs`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs`

- [ ] **Step 1: Extend the source-level test with IPC expectations**

Add assertions like:

```js
const mainSource = fs.readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
const preloadSource = fs.readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8");

test("main process exposes a slide image selector that copies files into the current project", () => {
  assert.match(mainSource, /ipcMain\.handle\("select-slide-image"/);
  assert.match(mainSource, /slide-images/);
  assert.match(mainSource, /copyFile/);
});

test("preload exposes the slide image selector bridge", () => {
  assert.match(preloadSource, /selectSlideImage: \(projectId\) => ipcRenderer\.invoke\("select-slide-image", \{ projectId \}\)/);
});
```

- [ ] **Step 2: Run the source-level test to verify it fails**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: FAIL because the new IPC channel and preload bridge are not implemented yet.

- [ ] **Step 3: Add the preload bridge**

Update `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/preload.cjs`:

```js
selectSlideImage: (projectId) => ipcRenderer.invoke("select-slide-image", { projectId }),
```

Place it next to the existing project background image helpers.

- [ ] **Step 4: Implement the main-process selector and project-local copy**

In `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/electron/main.cjs`, follow the existing background-image pattern:

```js
ipcMain.handle("select-slide-image", async (_event, payload = {}) => {
  try {
    const projectId = String(payload.projectId || "").trim();
    if (!projectId) {
      throw new Error("请先保存项目，再添加幻灯片图片");
    }

    const projectDir = ensurePathInsideDir(getProjectsDir(), getProjectDir(projectId), "项目路径");
    const slideImagesDir = path.join(projectDir, "assets", "slide-images");
    fs.mkdirSync(slideImagesDir, { recursive: true });

    const openResult = await dialog.showOpenDialog(mainWindow, {
      title: "选择幻灯片图片",
      properties: ["openFile"],
      filters: [
        { name: "图片", extensions: ["jpg", "jpeg", "png", "webp", "gif"] }
      ]
    });

    if (openResult.canceled || !openResult.filePaths?.[0]) {
      return { ok: true, canceled: true };
    }

    const sourcePath = openResult.filePaths[0];
    const extension = path.extname(sourcePath).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(extension)) {
      throw new Error("仅支持 jpg、jpeg、png、webp、gif 图片");
    }

    const safeFileName = sanitizeFileName(path.basename(sourcePath), extension || ".png");
    const storedFileName = `${projectId}-${Date.now()}-${safeFileName}`;
    const targetPath = path.join(slideImagesDir, storedFileName);
    await fs.promises.copyFile(sourcePath, targetPath);

    return {
      ok: true,
      canceled: false,
      image: {
        url: pathToFileURL(targetPath).href,
        name: path.basename(sourcePath),
        filePath: targetPath
      }
    };
  } catch (error) {
    return { ok: false, message: `选择幻灯片图片失败：${error.message}` };
  }
});
```

- [ ] **Step 5: Run the source-level test to verify it passes**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: PASS with the main-process IPC and preload bridge assertions green.

- [ ] **Step 6: Checkpoint the Electron import flow**

If Git becomes available:

```bash
git add electron/main.cjs electron/preload.cjs tests/slide-page-image-source.test.mjs
git commit -m "feat: import slide images into project-local assets"
```

If Git is still unavailable: record a checkpoint by saving the modified Electron files and the passing test output.

### Task 4: Add the Slide Image Editor UI and Projection Rendering

**Files:**
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.jsx`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.css`
- Modify: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs`

- [ ] **Step 1: Extend the source-level test for the renderer and editor controls**

Add assertions like:

```js
test("slide editor source includes image controls and projection rendering", () => {
  assert.match(appSource, /选择图片/);
  assert.match(appSource, /删除图片/);
  assert.match(appSource, /显示图片/);
  assert.match(appSource, /className="slide-page-image"/);
  assert.match(appSource, /window\.electronAPI\?\.selectSlideImage/);
});

const cssSource = fs.readFileSync(new URL("../src/App.css", import.meta.url), "utf8");

test("slide image styles keep images below text and inside the stage", () => {
  assert.match(cssSource, /\.slide-page-image \{/);
  assert.match(cssSource, /object-fit: contain/);
  assert.match(cssSource, /\.slide-content-layer \{/);
});
```

- [ ] **Step 2: Run the source-level test to verify it fails**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: FAIL because the UI controls, image renderer, and CSS classes do not exist yet.

- [ ] **Step 3: Add the async image picker handler in `App.jsx`**

Add a renderer helper that only updates `slideForm.image`:

```js
async function handleSelectSlideImage() {
  if (!currentProjectId) {
    alert("请先保存项目，再添加幻灯片图片。");
    return;
  }

  const result = await window.electronAPI?.selectSlideImage?.(currentProjectId);
  if (!result?.ok) {
    alert(result?.message || "选择幻灯片图片失败");
    return;
  }
  if (result.canceled || !result.image?.url) {
    return;
  }

  updateSlideImage({
    src: result.image.url,
    name: result.image.name || "",
    x: normalizeSlideImage(slideFormRef.current?.image).x,
    y: normalizeSlideImage(slideFormRef.current?.image).y,
    width: normalizeSlideImage(slideFormRef.current?.image).width,
    opacity: normalizeSlideImage(slideFormRef.current?.image).opacity,
    visible: true
  });
}
```

- [ ] **Step 4: Add the image controls in the slide editor card**

Under the existing `BackgroundPicker` block in `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.jsx`, add:

```jsx
<section className="slide-image-controls">
  <div className="editor-actions compact">
    <strong>图片</strong>
  </div>
  <div className="two-buttons">
    <button className="secondary" onClick={handleSelectSlideImage}>选择图片</button>
    <button className="secondary" onClick={clearSlideImage} disabled={!editSlide.image?.src}>删除图片</button>
  </div>
  <label className="checkbox-row">
    <input
      type="checkbox"
      checked={editSlide.image?.visible !== false}
      onChange={(event) => updateSlideImage({ visible: event.target.checked })}
    />
    显示图片
  </label>
  <div className="slide-image-control-row">
    <span>X 位置</span>
    <input type="range" min="0" max="100" value={editSlide.image?.x ?? 50} onChange={(event) => updateSlideImage({ x: Number(event.target.value) })} />
    <strong>{Math.round(editSlide.image?.x ?? 50)}</strong>
  </div>
  <div className="slide-image-control-row">
    <span>Y 位置</span>
    <input type="range" min="0" max="100" value={editSlide.image?.y ?? 50} onChange={(event) => updateSlideImage({ y: Number(event.target.value) })} />
    <strong>{Math.round(editSlide.image?.y ?? 50)}</strong>
  </div>
  <div className="slide-image-control-row">
    <span>宽度</span>
    <input type="range" min="5" max="100" value={editSlide.image?.width ?? 35} onChange={(event) => updateSlideImage({ width: Number(event.target.value) })} />
    <strong>{Math.round(editSlide.image?.width ?? 35)}</strong>
  </div>
  <div className="slide-image-control-row">
    <span>透明度</span>
    <input type="range" min="0" max="1" step="0.05" value={editSlide.image?.opacity ?? 1} onChange={(event) => updateSlideImage({ opacity: Number(event.target.value) })} />
    <strong>{(editSlide.image?.opacity ?? 1).toFixed(2)}</strong>
  </div>
</section>
```

- [ ] **Step 5: Render the image layer below text in `renderSlideProjection()`**

Refactor the slide projection return to wrap text in a content layer:

```jsx
function renderSlideProjection(slide, displayMode, textStyles) {
  const title = slide?.title?.trim() || "";
  const content = slide?.content?.trim() || "";
  const image = normalizeSlideImage(slide?.image);

  return (
    <div className="projected-slide">
      {image.visible && image.src && (
        <img
          className="slide-page-image"
          src={image.src}
          alt=""
          style={{
            left: `${image.x}%`,
            top: `${image.y}%`,
            width: `${image.width}%`,
            opacity: image.opacity,
            transform: "translate(-50%, -50%)"
          }}
        />
      )}
      <div className="slide-content-layer">
        {displayMode !== "contentOnly" && title && (
          <h1 className="projected-slide-title" style={textStyles.title}>{title}</h1>
        )}
        {displayMode !== "titleOnly" && content && (
          <p className="projected-slide-content" style={textStyles.content}>{content}</p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Add the CSS for the image layer and controls**

Update `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/App.css`:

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

.slide-image-controls {
  margin-top: 12px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.slide-image-control-row {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr) 56px;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
}
```

- [ ] **Step 7: Run the source-level test to verify it passes**

Run:

```bash
node --test tests/slide-page-image-source.test.mjs
```

Expected: PASS with the editor-control, selector-call, renderer, and CSS assertions green.

- [ ] **Step 8: Checkpoint the UI/rendering work**

If Git becomes available:

```bash
git add src/App.jsx src/App.css tests/slide-page-image-source.test.mjs
git commit -m "feat: edit and render independent slide page images"
```

If Git is still unavailable: record a checkpoint by saving the changed files and the passing source-level test output.

### Task 5: Run Integrated Regression Tests and Manual Electron Verification

**Files:**
- Test: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/src/utils/slideEditorState.test.js`
- Test: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/projection-snapshot.test.mjs`
- Test: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/slide-page-image-source.test.mjs`
- Test: `/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection/tests/project-package.test.mjs`

- [ ] **Step 1: Run the focused automated test suite**

Run:

```bash
node --test \
  src/utils/slideEditorState.test.js \
  tests/projection-snapshot.test.mjs \
  tests/slide-page-image-source.test.mjs \
  tests/project-package.test.mjs
```

Expected: PASS. `project-package.test.mjs` is included to catch any regressions in project-local asset assumptions now that slide images are stored under a project `assets` directory.

- [ ] **Step 2: Run lint to catch JSX/CSS integration mistakes**

Run:

```bash
npm run lint
```

Expected: PASS with no new lint errors.

- [ ] **Step 3: Start the Electron app for manual verification**

Run:

```bash
npm run electron:dev
```

Expected: Vite starts on `http://localhost:5173` and Electron opens the lyrics projection desktop app.

- [ ] **Step 4: Manually verify Preview-only editing behavior**

Walk through:

```txt
1. Open or create a saved project.
2. Go to 幻灯片.
3. On page 1, click 选择图片 and import a png/jpg/webp/gif.
4. Move X/Y and width sliders.
5. Confirm Preview updates immediately.
6. Confirm Program does not change yet.
```

Expected: Preview reflects the new image and layout instantly; Program remains frozen on the last projected snapshot.

- [ ] **Step 5: Manually verify per-page isolation and projection handoff**

Walk through:

```txt
1. Switch to page 2 and confirm page 1's image does not appear automatically.
2. Add a different image to page 2.
3. Project page 1 and confirm Program shows page 1's image.
4. Project page 2 and confirm Program shows page 2's image.
5. Change page 2 image layout again.
6. Click 发送预览到投影 and confirm Program and the projector catch up only then.
```

Expected: each page keeps independent image data and Program/Projector only update on projection actions.

- [ ] **Step 6: Manually verify delete and persistence behavior**

Walk through:

```txt
1. Delete the current page image.
2. Confirm Preview image disappears immediately.
3. Confirm Program still shows the last projected image.
4. Project the page again and confirm Program removes the image.
5. Save the project, quit the app, reopen it, and confirm the remaining slide images and layouts persist.
```

Expected: delete behavior respects the Preview/Program split and saved projects reopen with image state intact.

- [ ] **Step 7: Record the final checkpoint**

If Git becomes available:

```bash
git add src/App.jsx src/App.css src/utils/slideEditorState.js src/utils/slideEditorState.test.js src/utils/projectionSnapshot.js electron/main.cjs electron/preload.cjs tests/projection-snapshot.test.mjs tests/slide-page-image-source.test.mjs
git commit -m "feat: add independent slide page images"
```

If Git is still unavailable: record the full command output from Step 1 and Step 2 plus the manual verification notes as the implementation checkpoint.

## Self-Review

- Spec coverage checked: data model, Electron image import, Preview/Program split, projector behavior, persistence, and regression testing each have explicit tasks.
- Placeholder scan checked: no `TODO`, `TBD`, or unnamed “write tests later” steps remain.
- Type consistency checked: the plan consistently uses `image`, `selectSlideImage(projectId)`, `snapshot.slide.image`, and `normalizeSlideImage()`.
