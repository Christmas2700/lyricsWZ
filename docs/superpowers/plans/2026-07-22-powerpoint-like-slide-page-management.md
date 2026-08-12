# PowerPoint-Like Slide Page Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Incrementally add PowerPoint-like group-scoped slide creation, duplication, deletion protection, sorting, page status, and keyboard navigation without changing the unified `elements` or Preview/Program/Projection architecture.

**Architecture:** Pure page construction, duplication, and group-local status derivation remain in `src/utils/slideGroups.js`. `V5AppShell.jsx` owns asynchronous editor-transaction settlement and existing React state orchestration, while `SlidePageThumbnailDock.jsx` remains a stateless view over canonical Preview resources.

**Tech Stack:** React 19, Vite 8, Node test runner, existing V5 stage/render pipeline, Electron 42.

---

### Task 1: Add canonical blank, duplicate, and status utilities

**Files:**
- Modify: `src/utils/slideGroups.js`
- Modify: `src/utils/slideGroups.test.js`

- [ ] **Step 1: Write failing utility tests**

Add tests that require a blank page with one canonical empty text element and no title role, a deep duplicate with fresh page/element IDs, and a group-local page indicator:

```js
test("blank pages start with canonical elements and no title layer", () => {
  const page = createBlankSlidePage({
    pageId: "slide-new",
    background: { type: "image", url: "default.jpg" },
    style: { slideContent: { fontSize: 48 } }
  });
  assert.equal(page.id, "slide-new");
  assert.equal(page.title, "");
  assert.equal(page.content, "");
  assert.deepEqual(page.elements.map((element) => element.type), ["text"]);
  assert.equal(page.elements[0].role, "text");
  assert.equal(page.elements.some((element) => element.role === "title"), false);
});

test("duplicating a page deep clones values and regenerates every id", () => {
  const source = {
    id: "slide-a",
    background: { type: "image", url: "bg.jpg" },
    style: { slideContent: { fontSize: 50 } },
    elements: [
      { id: "text-a", type: "text", text: "Hello", style: { xPercent: 40 } },
      { id: "image-a", type: "image", source: { src: "photo.jpg" }, position: { xPercent: 70 } }
    ]
  };
  const copy = duplicateSlidePage(source, {
    pageId: "slide-copy",
    createElementId: (element, index) => `slide-copy-${element.type}-${index + 1}`
  });
  assert.equal(copy.id, "slide-copy");
  assert.deepEqual(copy.elements.map((element) => element.id), ["slide-copy-text-1", "slide-copy-image-2"]);
  assert.notStrictEqual(copy.elements, source.elements);
  assert.notStrictEqual(copy.background, source.background);
  assert.notStrictEqual(copy.style.slideContent, source.style.slideContent);
  copy.elements[0].style.xPercent = 90;
  assert.equal(source.elements[0].style.xPercent, 40);
});

test("page indicators use only the current group", () => {
  const groups = [
    { id: "a", pages: [{ id: "a1" }, { id: "a2" }] },
    { id: "b", pages: [{ id: "b1" }, { id: "b2" }, { id: "b3" }] }
  ];
  assert.deepEqual(getSlideGroupPageIndicator(groups, 3), {
    groupIndex: 1,
    pageIndex: 1,
    current: 2,
    total: 3,
    label: "2/3"
  });
});
```

- [ ] **Step 2: Run the focused tests and confirm RED**

Run: `node --test src/utils/slideGroups.test.js`

Expected: FAIL because `createBlankSlidePage`, `duplicateSlidePage`, and `getSlideGroupPageIndicator` are not exported.

- [ ] **Step 3: Implement minimal pure helpers**

Add a recursive clone local to `slideGroups.js`, then export the three helpers. Default IDs use the existing `makeId`; tests inject deterministic IDs.

```js
function cloneSlideValue(value) {
  if (Array.isArray(value)) return value.map(cloneSlideValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, cloneSlideValue(nested)]));
}

export function createBlankSlidePage({ pageId = makeId("slide"), background = {}, style = {} } = {}) {
  const contentStyle = cloneSlideValue(style?.slideContent || {});
  return {
    id: pageId,
    type: "自定义",
    title: "",
    content: "",
    background: cloneSlideValue(background),
    style: cloneSlideValue(style),
    elements: [{
      id: `${pageId}-text-1`,
      type: "text",
      role: "text",
      text: "",
      style: contentStyle
    }]
  };
}

export function duplicateSlidePage(slide = {}, {
  pageId = makeId("slide"),
  createElementId = (element, index) => `${pageId}-${element?.type || "element"}-${index + 1}`
} = {}) {
  const copy = cloneSlideValue(slide);
  return {
    ...copy,
    id: pageId,
    elements: (Array.isArray(copy.elements) ? copy.elements : []).map((element, index) => ({
      ...element,
      id: createElementId(element, index)
    }))
  };
}

export function getSlideGroupPageIndicator(groups = [], flatIndex = 0) {
  const location = getGroupPageForFlatSlideIndex(groups, flatIndex);
  const total = Math.max(groups[location.groupIndex]?.pages?.length || 0, 1);
  const current = Math.min(location.pageIndex + 1, total);
  return { ...location, current, total, label: `${current}/${total}` };
}
```

- [ ] **Step 4: Run and confirm GREEN**

Run: `node --test src/utils/slideGroups.test.js`

Expected: all slide-group tests pass.

### Task 2: Make thumbnails canonical and expose page commands

**Files:**
- Modify: `src/utils/slideTextElements.js`
- Modify: `src/utils/slideTextElements.test.js`
- Modify: `src/v5/ui/components/SlidePageThumbnailDock.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Write failing canonical-thumbnail and command tests**

Require `getSlideTextSummary()` to read canonical text elements whenever `elements` exists, even if legacy `textElements`, `title`, or `content` conflicts. Extend the structure test to require `duplicateSlide` and forbid direct thumbnail reads of `.title`, `.content`, `.image`, or `.textElements`.

```js
test("slide summaries prefer canonical elements over legacy text", () => {
  assert.equal(getSlideTextSummary({
    title: "LEGACY TITLE",
    content: "LEGACY CONTENT",
    textElements: [{ text: "LEGACY TEXT" }],
    elements: [{ id: "text-1", type: "text", text: "CANONICAL" }]
  }), "CANONICAL");
});
```

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/utils/slideTextElements.test.js tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because the summary reads `textElements` and the thumbnail has no duplicate action.

- [ ] **Step 3: Implement the canonical summary and thumbnail actions**

Make `getSlideTextSummary()` select `slide.elements.filter(type === "text")` when canonical elements exist. Add a `duplicateSlide` prop and button to `SlidePageThumbnailDock`. Change the delete button to remain clickable for the final page so the exact protection message can be shown by the shared handler; expose `aria-disabled` styling instead of silently disabling it.

Keep thumbnail pixels rendered only through:

```jsx
<PreviewOutputFrame ...>
  <V5RenderSurface
    source="preview"
    legacyState={buildSlidePreviewState(flatIndex)}
    resources={slideThumbnailResources}
  />
</PreviewOutputFrame>
```

No thumbnail-specific title, content, or image renderer is introduced.

- [ ] **Step 4: Run and confirm GREEN**

Run: `node --test src/utils/slideTextElements.test.js tests/slide-workspace-structure-source.test.mjs`

Expected: focused tests pass.

### Task 3: Settle unified text transactions before every structural operation

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/SongLibraryDock.jsx`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Add failing source contracts**

Require one helper named `settlePreviewTextBeforeSlideStructure` and require add, duplicate, delete, reorder/drop, and group selection handlers to await it before calling `commitSlideDraftToGroups`, `setSlideGroups`, or `setSelectedSlideGroupId`.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because current operations either do not settle the transaction or start an unawaited commit.

- [ ] **Step 3: Add the transaction gate and async orchestration**

Add:

```js
async function settlePreviewTextBeforeSlideStructure() {
  if (!previewTextTransactionRef.current) return true;
  return commitPendingPreviewTextEdit({ flush: true });
}
```

Convert page add, duplicate, delete, reorder/drop, and group selection to async handlers. Each begins with:

```js
if (!(await settlePreviewTextBeforeSlideStructure())) return;
```

Move inline group-selection state changes from `SongLibraryDock` into an `onSelectSlideGroup(groupId, groupIndex)` callback owned by `V5AppShell`. After settlement, commit the draft, select the group's first page, and update Preview without calling `projectSlide`, `commitProgramState`, or the Electron submit bridge.

- [ ] **Step 4: Use the canonical blank and duplicate helpers**

Replace `createDefaultSlide()` with `createBlankSlidePage()` followed by `withNormalizedSlide()`. It must not force the floating editor open. Replace the current duplicate spread with `duplicateSlidePage()` so all element IDs are new.

Change the last-page alert to the exact contract:

```js
alert("至少需要保留一张幻灯片。");
```

- [ ] **Step 5: Run and confirm GREEN**

Run: `node --test src/utils/slideGroups.test.js tests/slide-workspace-structure-source.test.mjs tests/projection-elements-runtime-source.test.mjs`

Expected: all focused tests pass.

### Task 4: Add group-scoped projection status

**Files:**
- Modify: `src/v5/ui/V5AppShell.jsx`
- Modify: `src/v5/ui/components/LyricsControlDock.jsx`
- Modify: `tests/slide-workspace-structure-source.test.mjs`

- [ ] **Step 1: Write failing status source tests**

Require `getSlideGroupPageIndicator(slideGroups, liveSlideIndex)` for Projection status and `getSlideGroupPageIndicator(slideGroups, previewState.slideIndex)` for Preview status. Require the rendered label form `幻灯片 ${indicator.label}`.

- [ ] **Step 2: Run and confirm RED**

Run: `node --test tests/slide-workspace-structure-source.test.mjs`

Expected: FAIL because slide status is the generic `正在投影幻灯片`.

- [ ] **Step 3: Derive both labels from the existing flat-index mapping**

Extend `getProjectionStatus` with an optional slide label:

```js
function getProjectionStatus(projectionMode, slidePageLabel = "") {
  if (projectionMode === "songTitle") return "正在投影歌名页";
  if (projectionMode === "countdown") return "正在投影倒计时";
  if (projectionMode === "slide") {
    return slidePageLabel ? `幻灯片 ${slidePageLabel}` : "正在投影幻灯片";
  }
  if (projectionMode === "blank") return "已进入空白页";
  return "正在投影歌词";
}
```

Projection uses `liveSlideIndex`; Preview uses its own selected slide index. Switching groups already selects page zero, so the Preview label becomes `幻灯片 1/N`. The denominator is never `flattenSlideGroups(...).length`.

- [ ] **Step 4: Run and confirm GREEN**

Run: `node --test src/utils/slideGroups.test.js tests/slide-workspace-structure-source.test.mjs`

Expected: focused tests pass.

### Task 5: Make Space navigate slides while preserving text input

**Files:**
- Modify: `src/utils/keyboardNavigation.js`
- Modify: `src/utils/keyboardNavigation.test.js`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] **Step 1: Write failing keyboard tests**

Add:

```js
test("Space advances slides but remains ignored for song navigation", () => {
  assert.deepEqual(getKeyboardNavigationAction({
    ...workspaceState,
    key: "Space",
    keyboardControlMode: "slides",
    activeResource: "slides",
    projectionMode: "slide",
    previewMode: "slide"
  }), {
    type: "projectNext",
    preventDefault: true,
    navigationMode: "slides"
  });
  assert.equal(getKeyboardNavigationAction({ ...workspaceState, key: "Space" }).type, "ignore");
});

test("typing targets include every editable control", () => {
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
});
```

- [ ] **Step 2: Run and confirm RED**

Run: `node --test src/utils/keyboardNavigation.test.js`

Expected: FAIL because Space is not a slide navigation key.

- [ ] **Step 3: Add slide-only Space mapping**

Normalize `event.code === "Space"` to the helper key `Space`. In `getKeyboardNavigationAction`, accept Space only after the navigation mode resolves to `slides`; map it to the same next action as right/down. Keep the existing blank-output Space behavior for non-slide modes. Retain the early `isTypingTarget(event.target)` return before either behavior.

- [ ] **Step 4: Run and confirm GREEN**

Run: `node --test src/utils/keyboardNavigation.test.js`

Expected: keyboard tests pass and editable targets never navigate.

### Task 6: Full regression and Electron verification

**Files:**
- No planned production changes. Any regression fix begins with a failing test.

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`

Expected: zero failures.

- [ ] **Step 2: Run lint and build**

Run: `npm run lint && npm run build`

Expected: lint has zero errors and build exits 0. Existing unrelated warnings must be reported, not hidden.

- [ ] **Step 3: Start the real desktop app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

- [ ] **Step 4: Verify slide management in Electron**

Confirm left groups only; canonical/background thumbnails; select Preview-only; add blank after current; duplicate with preserved appearance; drag reorder; normal delete; exact final-page alert; active border; group switch to `1/N`; direction keys and Space; and no navigation while editing text.

- [ ] **Step 5: Verify Projection and regressions in Electron**

Manually project a slide and confirm `幻灯片 X/N` plus the real second-screen output. Confirm selection alone does not submit. Sanity-check lyrics paging, shared elements editing, backgrounds, Program/Projection separation, automatic following, Dock/divider behavior, and black projection output. Do not use browser evidence.
