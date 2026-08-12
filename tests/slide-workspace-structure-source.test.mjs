import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const leftDockPath = resolve(root, "src/v5/ui/components/SongLibraryDock.jsx");
const centerDockPath = resolve(root, "src/v5/ui/components/LyricsControlDock.jsx");
const thumbnailDockPath = resolve(root, "src/v5/ui/components/SlidePageThumbnailDock.jsx");
const shellPath = resolve(root, "src/v5/ui/V5AppShell.jsx");
const projectionSnapshotPath = resolve(root, "src/utils/projectionSnapshot.js");
const cssPath = resolve(root, "src/App.css");

const leftDockSource = readFileSync(leftDockPath, "utf8");
const centerDockSource = readFileSync(centerDockPath, "utf8");
const shellSource = readFileSync(shellPath, "utf8");
const projectionSnapshotSource = readFileSync(projectionSnapshotPath, "utf8");
const cssSource = readFileSync(cssPath, "utf8");
const thumbnailDockSource = existsSync(thumbnailDockPath)
  ? readFileSync(thumbnailDockPath, "utf8")
  : "";

test("the left slide dock owns groups only", () => {
  assert.match(leftDockSource, /className="slide-groups-list"/);
  assert.match(leftDockSource, /addSlideGroup/);
  assert.match(leftDockSource, /moveCurrentSlideGroup/);
  assert.match(leftDockSource, /deleteSelectedSlideGroup/);
  assert.doesNotMatch(leftDockSource, /slide-pages-section/);
  assert.doesNotMatch(leftDockSource, /slide-page-card/);
  assert.doesNotMatch(leftDockSource, /selectedSlidePages\.map/);
  assert.doesNotMatch(leftDockSource, /投影标题页|buildSlideGroupTitlePreview|projectSlideGroupTitle/);
});

test("projection snapshots cannot create slide-group title pages", () => {
  assert.doesNotMatch(projectionSnapshotSource, /buildSlideGroupTitle/);
  assert.doesNotMatch(projectionSnapshotSource, /buildSlideGroupCardPreviewState/);
});

test("the center dock owns one selected-group page thumbnail list", () => {
  assert.equal(existsSync(thumbnailDockPath), true);
  assert.match(centerDockSource, /import\s+\{\s*SlidePageThumbnailDock\s*\}/);
  assert.equal((centerDockSource.match(/<SlidePageThumbnailDock\b/g) || []).length, 1);
  assert.match(centerDockSource, /activeResource === "slides"/);
});

test("slide thumbnails reuse the shared V5 output and existing page handlers", () => {
  assert.match(thumbnailDockSource, /V5RenderSurface/);
  assert.match(thumbnailDockSource, /PreviewOutputFrame/);
  assert.match(thumbnailDockSource, /aspect-ratio|slide-page-thumbnail-stage/);
  assert.match(thumbnailDockSource, /handleSlidePreviewClick/);
  assert.match(thumbnailDockSource, /handleSlideDragStart/);
  assert.match(thumbnailDockSource, /handleSlideDrop/);
  assert.match(thumbnailDockSource, /addSlide/);
  assert.match(thumbnailDockSource, /deleteSlideAt/);
  assert.match(thumbnailDockSource, /duplicateSlide/);
  assert.match(thumbnailDockSource, /projectSlide/);
  assert.match(thumbnailDockSource, /selectSlideForEditing/);
  assert.doesNotMatch(thumbnailDockSource, /setProjection|commitProgramState|submitProjection/);
  assert.doesNotMatch(thumbnailDockSource, /slide\.(?:title|content|image|textElements)/);
  assert.doesNotMatch(thumbnailDockSource, /\sdisabled=\{selectedSlidePages\.length <= 1\}/);
  assert.match(thumbnailDockSource, /\+ 新增幻灯片/);
  assert.doesNotMatch(thumbnailDockSource, /新增内容页|详细设置/);
});

test("slide editing exposes page content without title or page-type concepts", () => {
  const slideEditor = centerDockSource.match(
    /\{showSlideEditor && editSlide && \([\s\S]*?\n\s*\)\}/
  )?.[0] || centerDockSource;

  assert.doesNotMatch(slideEditor, /幻灯片标题 \/ 主题|<label>类型<\/label>|标题 \+ 内容|只显示标题|只显示内容/);
  assert.doesNotMatch(slideEditor, /updateSelectedSlideGroupTitle|slideGroupTitleInputRef/);
  assert.match(slideEditor, /普通文本/);
  assert.match(slideEditor, /幻灯片背景设置/);
});

test("group selection opens its first page for editing without changing Preview", () => {
  const slideGroupsSection = leftDockSource.match(
    /<section className="slide-groups-section">[\s\S]*?<\/section>/
  )?.[0] || "";

  const groupSelectionFunction = shellSource.match(
    /async function handleSlideGroupSelect[\s\S]*?\n  }/
  )?.[0] || "";

  assert.match(slideGroupsSection, /onSelectSlideGroup/);
  assert.match(groupSelectionFunction, /getFlatSlideIndexFromGroupPage\([\s\S]*?targetGroupIndex,[\s\S]*?0/);
  assert.doesNotMatch(groupSelectionFunction, /setPreviewState|clearPreview|clearProjection/);
  assert.doesNotMatch(slideGroupsSection, /slideGroupTitle|标题页/);
});

test("ordinary page selection updates editing state without changing Preview or Projection", () => {
  const selectionFunction = shellSource.match(
    /function selectSlideForEditing[\s\S]*?\n  }\n\n  function updateSlide/
  )?.[0] || "";
  const clickFunction = shellSource.match(
    /function handleSlidePreviewClick[\s\S]*?\n  }\n\n  function handleSlideContextDelete/
  )?.[0] || "";

  assert.match(selectionFunction, /openEditor/);
  assert.match(selectionFunction, /setShowSlideEditor/);
  assert.match(selectionFunction, /if \(openEditor\)[\s\S]*?setPreviewPositionEditing\(true\)/);
  assert.doesNotMatch(selectionFunction, /setPreviewState|clearPreview|clearProjection/);
  assert.match(clickFunction, /openEditor:\s*false/);
  assert.doesNotMatch(clickFunction, /setPreviewState|clearPreview|clearProjection|commitProgramState|projectSlide\(|submitProjection/);
});

test("slide structural operations settle the unified text transaction first", () => {
  const getFunctionSource = (name) => {
    const asyncSignature = `async function ${name}`;
    const plainSignature = `function ${name}`;
    const start = shellSource.indexOf(asyncSignature) >= 0
      ? shellSource.indexOf(asyncSignature)
      : shellSource.indexOf(plainSignature);
    assert.notEqual(start, -1, `${name} must exist`);
    const nextPlainFunction = shellSource.indexOf("\n  function ", start + 1);
    const nextAsyncFunction = shellSource.indexOf("\n  async function ", start + 1);
    const end = [nextPlainFunction, nextAsyncFunction]
      .filter((index) => index >= 0)
      .reduce((nearest, index) => Math.min(nearest, index), shellSource.length);
    return shellSource.slice(start, end < 0 ? shellSource.length : end);
  };

  assert.match(shellSource, /async function settlePreviewTextBeforeSlideStructure/);
  for (const functionName of [
    "handleSlideGroupSelect",
    "reorderSlideToTarget",
    "addSlideGroup",
    "deleteSelectedSlideGroup",
    "moveCurrentSlideGroup",
    "addSlide",
    "duplicateSlide",
    "deleteSlideAt",
    "moveCurrentSlidePage"
  ]) {
    const functionSource = getFunctionSource(functionName);
    const settleIndex = functionSource.indexOf("await settlePreviewTextBeforeSlideStructure()");
    const commitIndex = functionSource.indexOf("commitSlideDraftToGroups(");
    assert.notEqual(settleIndex, -1, functionName);
    if (commitIndex >= 0) {
      assert.ok(settleIndex < commitIndex, `${functionName} must settle before committing`);
    }
  }
  assert.match(shellSource, /createBlankSlidePage/);
  assert.match(shellSource, /duplicateSlidePage/);
  assert.match(shellSource, /alert\("至少需要保留一张幻灯片。"\)/);
  assert.match(leftDockSource, /onSelectSlideGroup/);
  assert.doesNotMatch(leftDockSource, /setSelectedSlideGroupId\(group\.id\)/);
});

test("duplicating a page preserves the projected page by stable id", () => {
  const duplicateFunction = shellSource.match(
    /async function duplicateSlide[\s\S]*?\n  }\n\n  async function deleteSlideAt/
  )?.[0] || "";

  assert.match(duplicateFunction, /const liveSlideId =/);
  assert.match(duplicateFunction, /setLiveSlideIndex\(getSlideIndexById\(nextSlides, liveSlideId, liveSlideIndex\)\)/);
});

test("Preview and Projection slide status use current-group page indicators", () => {
  assert.match(shellSource, /getSlideGroupPageIndicator/);
  assert.match(shellSource, /const previewSlidePageIndicator = getSlideGroupPageIndicator\(/);
  assert.match(shellSource, /const projectedSlidePageIndicator = getSlideGroupPageIndicator\(/);
  assert.match(shellSource, /getProjectionStatus\(\s*previewState\.mode,\s*previewSlidePageIndicator\.label\s*\)/);
  assert.match(shellSource, /getProjectionStatus\(\s*projectionMode,\s*projectedSlidePageIndicator\.label\s*\)/);
  assert.match(shellSource, /`幻灯片 \$\{slidePageLabel\}`/);
});

test("opening the slide workspace does not cover thumbnails with the detail editor", () => {
  const openPanelFunction = shellSource.match(
    /function openSlidesPanel\(\)[\s\S]*?\n  }\n\n  function startAddingSong/
  )?.[0] || "";

  assert.match(openPanelFunction, /setActiveResource\("slides"\)/);
  assert.doesNotMatch(openPanelFunction, /setShowSlideEditor\(true\)/);
});

test("slide groups and page thumbnails each own a scoped scroll column", () => {
  const groupListRule = cssSource.match(/\.slide-groups-list\s*\{[\s\S]*?\}/)?.[0] || "";
  const groupCardRule = cssSource.match(/\.slide-group-card\s*\{[\s\S]*?\}/)?.[0] || "";
  const thumbnailDockRule = cssSource.match(/\.slide-page-thumbnail-dock\s*\{[\s\S]*?\}/)?.[0] || "";
  const thumbnailListRule = cssSource.match(/\.slide-page-thumbnail-list\s*\{[\s\S]*?\}/)?.[0] || "";
  const thumbnailStageRule = cssSource.match(/\.slide-page-thumbnail-stage\s*\{[\s\S]*?\}/)?.[0] || "";

  assert.match(groupListRule, /flex-direction:\s*column/);
  assert.match(groupListRule, /overflow-y:\s*auto/);
  assert.match(groupCardRule, /width:\s*100%/);
  assert.match(thumbnailDockRule, /display:\s*flex/);
  assert.match(thumbnailDockRule, /flex-direction:\s*column/);
  assert.match(thumbnailDockRule, /overflow:\s*hidden/);
  assert.match(thumbnailListRule, /overflow-y:\s*auto/);
  assert.match(thumbnailStageRule, /aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(cssSource, /\.slide-page-thumbnail-card\.active/);
  assert.match(cssSource, /\.slide-page-thumbnail-card\.is-dragging/);
  assert.match(cssSource, /\.slide-page-thumbnail-card\.is-drop-target/);
});

test("slide save awaits persistence before closing the secondary editor", () => {
  const saveFunction = shellSource.match(
    /async function saveSlideAndCloseEditor\(\)[\s\S]*?\n  \}/
  )?.[0] || "";

  assert.match(saveFunction, /await saveNow\(\)/);
  assert.match(saveFunction, /setShowSlideEditor\(false\)/);
  assert.match(saveFunction, /if \(!didSave\) return/);
  assert.match(centerDockSource, /saveSlideAndCloseEditor/);
});

test("legacy slide renderer prefers ordinary text elements and never injects a group title", () => {
  const renderFunction = shellSource.match(
    /function renderSlideProjection[\s\S]*?\n  }\n\n  function getProjectionStateBackground/
  )?.[0] || "";
  const slideModeBranch = shellSource.match(
    /if \(state\.mode === "slide"\) \{[\s\S]*?\n    }\n\n    if \(state\.mode === "songTitle"\)/
  )?.[0] || "";

  assert.match(renderFunction, /slide\.textElements/);
  assert.match(renderFunction, /projected-slide-text-element/);
  assert.doesNotMatch(renderFunction, /groupTitle|projected-slide-page-group-title/);
  assert.match(slideModeBranch, /renderSlideProjection/);
  assert.doesNotMatch(slideModeBranch, /snapshot\?\.groupTitle|liveGroup\?\.title/);
});
