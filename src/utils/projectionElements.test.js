import test from "node:test";
import assert from "node:assert/strict";
import * as projectionElementApi from "./projectionElements.js";

import {
  appendImageElements,
  calculateContainedImageGeometry,
  composeLyricProjectionElements,
  getPrimaryLyricTextElement,
  normalizeLyricPageElements,
  normalizeSongGlobalElements,
  normalizeSlideProjectionElements,
  promotePageImageToSongGlobal,
  removeProjectionElement,
  replaceProjectionElement,
  sortProjectionElementsByLayer,
  synchronizeLegacyProjectionElements,
  synchronizePrimaryLyricTextElementLayout,
  synchronizeLyricPageTextElement
} from "./projectionElements.js";

test("projection element layer editing APIs are available for future UI controls", () => {
  for (const apiName of [
    "setProjectionElementLayerIndex",
    "moveProjectionElementLayerForward",
    "moveProjectionElementLayerBackward",
    "bringProjectionElementToFront",
    "sendProjectionElementToBack",
    "normalizeProjectionBackgroundLayerIndex"
  ]) {
    assert.equal(typeof projectionElementApi[apiName], "function", `${apiName} must be exported`);
  }
});

test("projection element layer APIs set, step, and bound visual order immutably", () => {
  const elements = [
    {
      id: "low-image",
      type: "image",
      layerIndex: 50,
      source: { src: "low.png" },
      position: { xPercent: 20, yPercent: 30 }
    },
    {
      id: "middle-image",
      type: "image",
      layerIndex: 100,
      source: { src: "middle.png" },
      size: { widthPercent: 40 }
    },
    {
      id: "high-text",
      type: "text",
      role: "lyric",
      layerIndex: 200,
      text: "High",
      style: { color: "#fff" }
    }
  ];
  const original = structuredClone(elements);

  const explicit = projectionElementApi.setProjectionElementLayerIndex(elements, "middle-image", 999);
  assert.deepEqual(explicit.map((element) => element.layerIndex), [50, 299, 200]);
  assert.notStrictEqual(explicit, elements);
  assert.notStrictEqual(explicit[1], elements[1]);
  assert.strictEqual(explicit[0], elements[0]);
  assert.strictEqual(
    projectionElementApi.setProjectionElementLayerIndex(elements, "missing", 20),
    elements
  );

  const forward = projectionElementApi.moveProjectionElementLayerForward(elements, "middle-image");
  assert.deepEqual(
    sortProjectionElementsByLayer(forward).map((element) => element.id),
    ["low-image", "high-text", "middle-image"]
  );

  const backward = projectionElementApi.moveProjectionElementLayerBackward(elements, "middle-image");
  assert.deepEqual(
    sortProjectionElementsByLayer(backward).map((element) => element.id),
    ["middle-image", "low-image", "high-text"]
  );

  const front = projectionElementApi.bringProjectionElementToFront(elements, "low-image");
  assert.deepEqual(
    sortProjectionElementsByLayer(front).map((element) => element.id),
    ["middle-image", "high-text", "low-image"]
  );
  const back = projectionElementApi.sendProjectionElementToBack(elements, "high-text");
  assert.deepEqual(
    sortProjectionElementsByLayer(back).map((element) => element.id),
    ["high-text", "low-image", "middle-image"]
  );

  for (const result of [explicit, forward, backward, front, back]) {
    assert.equal(result.every((element) => element.layerIndex >= 0 && element.layerIndex <= 299), true);
  }
  assert.deepEqual(forward.find((element) => element.id === "middle-image").size, { widthPercent: 40 });
  assert.deepEqual(back.find((element) => element.id === "high-text").style, { color: "#fff" });
  assert.deepEqual(elements, original);
});

test("one-step layer movement changes stable order when adjacent elements share a layer", () => {
  const tied = [
    { id: "first", type: "image", source: { src: "first.png" }, layerIndex: 100 },
    { id: "second", type: "image", source: { src: "second.png" }, layerIndex: 100 },
    { id: "third", type: "text", role: "lyric", text: "Third", style: {}, layerIndex: 200 }
  ];

  const moved = projectionElementApi.moveProjectionElementLayerForward(tied, "first");

  assert.deepEqual(
    sortProjectionElementsByLayer(moved).map((element) => element.id),
    ["second", "first", "third"]
  );
  assert.deepEqual(tied.map((element) => element.id), ["first", "second", "third"]);
});

test("projection backgrounds migrate only inside the reserved background range", () => {
  const legacyBackground = { type: "video", url: "background.mp4", zIndex: 25 };
  const original = structuredClone(legacyBackground);

  assert.equal(projectionElementApi.normalizeProjectionBackgroundLayerIndex(), 0);
  assert.equal(projectionElementApi.normalizeProjectionBackgroundLayerIndex(legacyBackground), 25);
  assert.equal(projectionElementApi.normalizeProjectionBackgroundLayerIndex({ layerIndex: 80 }), 49);
  assert.equal(projectionElementApi.normalizeProjectionBackgroundLayerIndex({ layerIndex: -10 }), 0);
  assert.deepEqual(legacyBackground, original);
});

test("song global renderable elements compose with page elements and support page exclusions", () => {
  const sourceGlobalElements = [
    {
      id: "song-1-global-image-1",
      type: "image",
      source: { src: "global.png" },
      position: { xPercent: 25, yPercent: 35 },
      size: { widthPercent: 20 },
      rotation: 17
    },
    {
      id: "song-1-global-watermark",
      type: "text",
      role: "watermark",
      text: "Shared watermark",
      style: {},
      layerIndex: 140
    }
  ];
  const page = {
    id: "page-1",
    elements: [
      { id: "page-1-text", type: "text", role: "lyric", text: "Line", style: {} },
      { id: "page-1-image-1", type: "image", source: { src: "local.png" } }
    ]
  };
  const originalGlobalElements = structuredClone(sourceGlobalElements);
  const originalPage = structuredClone(page);

  const globalElements = normalizeSongGlobalElements(sourceGlobalElements, { songId: "song-1" });

  assert.equal(globalElements.length, 2);
  assert.equal(globalElements[0].rotation, 17);
  assert.deepEqual(
    composeLyricProjectionElements({ id: "song-1", globalElements }, page).map((element) => element.id),
    ["song-1-global-image-1", "page-1-image-1", "song-1-global-watermark", "page-1-text"]
  );
  assert.deepEqual(
    composeLyricProjectionElements(
      { id: "song-1", globalElements },
      { ...page, excludedGlobalElementIds: ["song-1-global-image-1"] }
    ).map((element) => element.id),
    ["page-1-image-1", "song-1-global-watermark", "page-1-text"]
  );
  assert.deepEqual(sourceGlobalElements, originalGlobalElements);
  assert.deepEqual(page, originalPage);
});

test("legacy projection elements migrate into reserved layer ranges without mutating source data", () => {
  const sourceImages = [
    { id: "default-image", type: "image", source: { src: "default.png" } },
    { id: "legacy-z-image", type: "image", source: { src: "legacy.png" }, zIndex: 75 },
    { id: "clamped-image", type: "image", source: { src: "clamped.png" }, layerIndex: 999 }
  ];
  const sourceSlide = {
    id: "layer-slide",
    elements: [
      { id: "default-ppt-text", type: "text", role: "content", text: "PPT", style: {} },
      { id: "explicit-text", type: "text", role: "content", text: "Explicit", style: {}, layerIndex: 160 },
      { id: "clamped-text", type: "text", role: "content", text: "Clamped", style: {}, layerIndex: -5 }
    ]
  };
  const originalImages = structuredClone(sourceImages);
  const originalSlide = structuredClone(sourceSlide);

  const images = normalizeSongGlobalElements(sourceImages, { songId: "layer-song" });
  const slide = normalizeSlideProjectionElements(sourceSlide);

  assert.deepEqual(images.map((element) => [element.id, element.layerIndex]), [
    ["default-image", 100],
    ["legacy-z-image", 75],
    ["clamped-image", 299]
  ]);
  assert.deepEqual(slide.elements.map((element) => [element.id, element.layerIndex]), [
    ["default-ppt-text", 200],
    ["explicit-text", 160],
    ["clamped-text", 0]
  ]);
  assert.equal(images[1].zIndex, undefined);
  assert.deepEqual(sourceImages, originalImages);
  assert.deepEqual(sourceSlide, originalSlide);
});

test("lyric composition sorts global and page elements by layer while preserving stable ties", () => {
  const song = {
    id: "layer-song",
    globalElements: [
      { id: "global-image-a", type: "image", source: { src: "a.png" }, layerIndex: 100 },
      { id: "global-image-b", type: "image", source: { src: "b.png" }, layerIndex: 100 }
    ]
  };
  const page = {
    id: "layer-page",
    elements: [
      { id: "lyric-text", type: "text", role: "lyric", text: "Line", style: {}, layerIndex: 200 },
      { id: "page-image-low", type: "image", source: { src: "low.png" }, layerIndex: 80 },
      { id: "page-image-tie", type: "image", source: { src: "tie.png" }, layerIndex: 100 }
    ]
  };
  const originalSong = structuredClone(song);
  const originalPage = structuredClone(page);

  assert.deepEqual(
    composeLyricProjectionElements(song, page).map((element) => element.id),
    ["page-image-low", "global-image-a", "global-image-b", "page-image-tie", "lyric-text"]
  );
  assert.deepEqual(song, originalSong);
  assert.deepEqual(page, originalPage);
});

test("promoting a page image clones it into the song layer and removes the page duplicate", () => {
  const lyricText = {
    id: "page-1-text",
    type: "text",
    role: "lyric",
    text: "Line",
    style: { fontSize: 58 }
  };
  const localImage = {
    id: "page-1-image-1",
    type: "image",
    source: {
      src: "local.png",
      name: "local",
      filePath: "/tmp/local.png",
      relativePath: "assets/local.png",
      naturalWidth: 1200,
      naturalHeight: 800
    },
    position: { xPercent: 27, yPercent: 63 },
    size: { widthPercent: 41, heightPercent: 32 },
    opacity: 0.8,
    scale: 1.25,
    rotation: 23,
    layerIndex: 123,
    objectFit: "cover",
    visible: true
  };
  const pageElements = [lyricText, localImage];
  const globalElements = [{
    id: "song-1-global-image-1",
    type: "image",
    source: { src: "existing.png" }
  }];

  const promoted = promotePageImageToSongGlobal({
    songId: "song-1",
    globalElements,
    pageElements,
    elementId: localImage.id
  });

  assert.equal(promoted.globalElementId, "song-1-global-image-2");
  assert.deepEqual(promoted.pageElements, [lyricText]);
  assert.deepEqual(promoted.globalElements.at(-1), {
    ...localImage,
    id: "song-1-global-image-2"
  });
  assert.equal(promotePageImageToSongGlobal({
    songId: "song-1",
    globalElements,
    pageElements,
    elementId: "missing"
  }), null);
  assert.equal(promotePageImageToSongGlobal({
    songId: "song-1",
    globalElements,
    pageElements,
    elementId: lyricText.id
  }), null);
  assert.deepEqual(pageElements, [lyricText, localImage]);
  assert.deepEqual(globalElements, [{
    id: "song-1-global-image-1",
    type: "image",
    source: { src: "existing.png" }
  }]);
});

test("new projection images contain within 95 percent of the 1920 by 1080 stage", () => {
  assert.deepEqual(
    calculateContainedImageGeometry({ imageWidth: 1920, imageHeight: 1080 }),
    {
      x: 48,
      y: 27,
      width: 1824,
      height: 1026,
      xPercent: 50,
      yPercent: 50,
      widthPercent: 95,
      heightPercent: 95,
      scale: 0.95
    }
  );

  const portrait = calculateContainedImageGeometry({
    imageWidth: 1080,
    imageHeight: 1920
  });
  assert.equal(portrait.width, 577.125);
  assert.equal(portrait.height, 1026);
  assert.equal(portrait.widthPercent, 30.05859375);
  assert.equal(portrait.heightPercent, 95);
  assert.equal(portrait.xPercent, 50);
  assert.equal(portrait.yPercent, 50);

  const fourByThree = calculateContainedImageGeometry({
    imageWidth: 1600,
    imageHeight: 1200
  });
  assert.equal(fourByThree.width, 1368);
  assert.equal(fourByThree.height, 1026);
  assert.equal(fourByThree.widthPercent, 71.25);
  assert.equal(fourByThree.heightPercent, 95);
});

test("imported images persist intrinsic dimensions and calculated shared geometry", () => {
  const appended = appendImageElements([], [{
    src: "wide.png",
    naturalWidth: 1920,
    naturalHeight: 1080
  }], { resourceId: "slide-wide" });

  assert.deepEqual(appended[0].source, {
    src: "wide.png",
    name: "",
    filePath: "",
    relativePath: "",
    naturalWidth: 1920,
    naturalHeight: 1080
  });
  assert.deepEqual(appended[0].position, { xPercent: 50, yPercent: 50 });
  assert.deepEqual(appended[0].size, { widthPercent: 95, heightPercent: 95 });
  assert.equal(appended[0].scale, 1);
  assert.equal(appended[0].rotation, 0);
  assert.equal(appended[0].objectFit, "contain");
});

test("legacy width-only images remain visible without destructive migration", () => {
  const normalized = normalizeSlideProjectionElements({
    id: "legacy-width-slide",
    elements: [{
      id: "legacy-width-image",
      type: "image",
      source: { src: "legacy.png" },
      position: { xPercent: 60, yPercent: 45 },
      size: { widthPercent: 35 },
      visible: true
    }]
  });
  const image = normalized.elements.find((element) => element.type === "image");

  assert.equal(image.source.src, "legacy.png");
  assert.deepEqual(image.position, { xPercent: 60, yPercent: 45 });
  assert.deepEqual(image.size, { widthPercent: 35, heightPercent: null });
});

test("whole-song layout sync copies only the canonical primary lyric text style", () => {
  const sourceStyle = {
    xPercent: 37,
    yPercent: 63,
    fontFamily: "Noto Sans SC",
    fontStyle: "italic",
    fontWeight: 700,
    fontSize: 58,
    lineHeight: 1.35,
    textAlign: "left",
    color: "#ffcc00",
    letterSpacing: 2
  };
  const pages = [
    {
      id: "page-1",
      lineIndexes: [0],
      background: { type: "image", url: "page-one-bg.png" },
      customState: { keep: true },
      elements: [
        {
          id: "page-1-lyric",
          type: "text",
          role: "lyric",
          text: "First lyric",
          style: { xPercent: 50, yPercent: 50, color: "#ffffff" }
        },
        {
          id: "page-1-image",
          type: "image",
          source: { src: "first.png" },
          position: { xPercent: 75, yPercent: 50 },
          size: { widthPercent: 30 },
          visible: true
        },
        {
          id: "page-1-note",
          type: "text",
          role: "note",
          text: "Do not restyle me",
          style: { color: "#00ff00" }
        }
      ]
    },
    {
      id: "page-2",
      lineIndexes: [2],
      background: { type: "video", url: "page-two-bg.mp4" },
      elements: [
        {
          id: "page-2-note",
          type: "text",
          role: "note",
          text: "Source note",
          style: { xPercent: 10, yPercent: 10, color: "#00ffff" }
        },
        {
          id: "page-2-lyric",
          type: "text",
          role: "lyric",
          text: "Third lyric",
          style: sourceStyle
        },
        {
          id: "page-2-image",
          type: "image",
          source: { src: "source.png" },
          position: { xPercent: 20, yPercent: 30 },
          size: { widthPercent: 25 },
          visible: true
        }
      ]
    }
  ];

  const synchronized = synchronizePrimaryLyricTextElementLayout(pages, pages[1]);

  assert.deepEqual(synchronized[0].elements[0].style, sourceStyle);
  assert.notEqual(synchronized[0].elements[0].style, sourceStyle);
  assert.equal(synchronized[0].elements[0].text, "First lyric");
  assert.equal(synchronized[0].elements[0].id, "page-1-lyric");
  assert.equal(synchronized[0].elements[1], pages[0].elements[1]);
  assert.equal(synchronized[0].elements[1].source.src, "first.png");
  assert.equal(synchronized[0].elements[2], pages[0].elements[2]);
  assert.deepEqual(synchronized[0].elements[2].style, { color: "#00ff00" });
  assert.equal(synchronized[0].id, "page-1");
  assert.deepEqual(synchronized[0].lineIndexes, [0]);
  assert.deepEqual(synchronized[0].background, pages[0].background);
  assert.deepEqual(synchronized[0].customState, { keep: true });
  assert.equal(synchronized[1].elements[0], pages[1].elements[0]);
  assert.equal(synchronized[1].elements[2], pages[1].elements[2]);
});

test("primary lyric selection falls back to the first text element and never selects images", () => {
  const image = { id: "image-first", type: "image", source: { src: "photo.png" } };
  const firstText = { id: "text-first", type: "text", role: "note", text: "Fallback", style: {} };
  const secondText = { id: "text-second", type: "text", text: "Secondary", style: {} };

  assert.equal(getPrimaryLyricTextElement([image, firstText, secondText]), firstText);
  assert.equal(getPrimaryLyricTextElement([image]), null);

  const pageWithoutText = { id: "image-only", elements: [image] };
  const pages = [pageWithoutText];
  assert.equal(synchronizePrimaryLyricTextElementLayout(pages, pageWithoutText), pages);
});

test("lyric data mutations update canonical text without moving its center", () => {
  const page = normalizeLyricPageElements({
    songId: "song-sync",
    lyrics: ["before"],
    page: {
      id: "page-sync",
      lineIndexes: [0],
      elements: [{
        id: "page-sync-text",
        type: "text",
        role: "lyric",
        text: "before",
        style: { xPercent: 37, yPercent: 62, width: 400, heightPercent: 20 }
      }]
    }
  });
  const synchronized = synchronizeLyricPageTextElement(page, ["after"]);

  assert.equal(synchronized.elements[0].text, "after");
  assert.equal(synchronized.elements[0].style.xPercent, 37);
  assert.equal(synchronized.elements[0].style.yPercent, 62);
  assert.equal("width" in synchronized.elements[0].style, false);
  assert.equal("heightPercent" in synchronized.elements[0].style, false);
});

test("legacy lyric side image becomes stable canonical elements exactly once", () => {
  const migrated = normalizeLyricPageElements({
    songId: "song-1",
    lyrics: ["Line one"],
    page: {
      id: "page-1",
      lineIndexes: [0],
      sideImage: {
        enabled: true,
        url: "legacy.png",
        name: "legacy.png",
        xPercent: 72,
        yPercent: 48,
        widthPercent: 30,
        heightPercent: 60,
        objectFit: "cover"
      }
    }
  });

  assert.deepEqual(
    migrated.elements.map(({ id, type }) => ({ id, type })),
    [
      { id: "page-1-text-lyric", type: "text" },
      { id: "page-1-image-legacy-side-image", type: "image" }
    ]
  );
  assert.equal(migrated.elements[0].text, "Line one");
  assert.deepEqual(migrated.elements[1].position, { xPercent: 72, yPercent: 48 });
  assert.deepEqual(migrated.elements[1].size, { widthPercent: 30, heightPercent: 60 });
  assert.deepEqual(
    normalizeLyricPageElements({ songId: "song-1", lyrics: ["Line one"], page: migrated }),
    migrated
  );
});

test("song-level legacy image is a fallback only when the lyric page has no image", () => {
  const fallback = {
    enabled: true,
    url: "song-default.png",
    xPercent: 75,
    yPercent: 50,
    widthPercent: 32,
    heightPercent: 70
  };
  const migrated = normalizeLyricPageElements({
    songId: "song-1",
    lyrics: ["Fallback"],
    page: { id: "page-2", lineIndexes: [0] },
    fallbackSideImage: fallback
  });

  assert.equal(migrated.elements[1].id, "page-2-image-legacy-song-side-image");
  assert.equal(migrated.elements[1].source.src, "song-default.png");

  const pageOwned = normalizeLyricPageElements({
    songId: "song-1",
    lyrics: ["Page owned"],
    page: {
      id: "page-3",
      lineIndexes: [0],
      sideImage: { enabled: true, url: "page.png" }
    },
    fallbackSideImage: fallback
  });
  assert.equal(pageOwned.elements.length, 2);
  assert.equal(pageOwned.elements[1].source.src, "page.png");
});

test("legacy slide text and image become canonical text and image elements", () => {
  const migrated = normalizeSlideProjectionElements({
    id: "slide-1",
    textElements: [
      { id: "body", text: "Body", style: { xPercent: 30, yPercent: 40 } }
    ],
    image: {
      src: "slide.png",
      name: "slide.png",
      x: 64,
      y: 42,
      width: 35,
      opacity: 0.8,
      visible: true
    }
  });

  assert.deepEqual(
    migrated.elements.map(({ id, type }) => ({ id, type })),
    [
      { id: "body", type: "text" },
      { id: "slide-1-image-legacy-slide-image", type: "image" }
    ]
  );
  assert.deepEqual(migrated.elements[1].position, { xPercent: 64, yPercent: 42 });
  assert.equal(migrated.elements[1].size.widthPercent, 35);
});

test("canonical elements are authoritative over conflicting legacy fields", () => {
  const slide = normalizeSlideProjectionElements({
    id: "slide-2",
    elements: [
      { id: "canonical-text", type: "text", role: "slide", text: "Canonical", style: {} },
      {
        id: "canonical-image",
        type: "image",
        source: { src: "canonical.png" },
        position: { xPercent: 20, yPercent: 30 },
        size: { widthPercent: 25 },
        visible: true
      }
    ],
    textElements: [{ id: "legacy-text", text: "Legacy" }],
    image: { src: "legacy.png", visible: true }
  });

  assert.deepEqual(slide.elements.map((element) => element.id), ["canonical-text", "canonical-image"]);
  assert.equal(slide.elements[1].source.src, "canonical.png");
});

test("multiple imported images append distinct ids and share immutable element mutation helpers", () => {
  const base = [{ id: "page-4-text-lyric", type: "text", role: "lyric", text: "Text", style: {} }];
  const appended = appendImageElements(base, [
    { src: "one.png", name: "one.png" },
    { src: "two.png", name: "two.png" }
  ], { resourceId: "page-4" });

  assert.deepEqual(appended.map((element) => element.id), [
    "page-4-text-lyric",
    "page-4-image-1",
    "page-4-image-2"
  ]);
  const moved = replaceProjectionElement(appended, "page-4-image-2", {
    position: { xPercent: 82, yPercent: 61 }
  });
  assert.deepEqual(moved[2].position, { xPercent: 82, yPercent: 61 });
  assert.deepEqual(appended[2].position, { xPercent: 54, yPercent: 54 });
  assert.deepEqual(
    removeProjectionElement(moved, "page-4-image-1").map((element) => element.id),
    ["page-4-text-lyric", "page-4-image-2"]
  );
});

test("save compatibility writes only the first image and reload preserves every canonical image", () => {
  const workspace = {
    songs: [{
      id: "song-1",
      lyrics: ["Saved line"],
      lyricPages: [{
        id: "page-5",
        lineIndexes: [0],
        elements: [
          { id: "page-5-text-lyric", type: "text", role: "lyric", text: "Saved line", style: {} },
          { id: "page-5-image-1", type: "image", source: { src: "first.png" }, position: { xPercent: 20, yPercent: 30 }, size: { widthPercent: 25 }, visible: true },
          { id: "page-5-image-2", type: "image", source: { src: "second.png" }, position: { xPercent: 70, yPercent: 60 }, size: { widthPercent: 30 }, visible: true }
        ]
      }]
    }],
    slideGroups: [{
      id: "group-1",
      pages: [{
        id: "slide-3",
        elements: [
          { id: "slide-text", type: "text", role: "slide", text: "Slide", style: {} },
          { id: "slide-image-1", type: "image", source: { src: "slide-first.png" }, position: { xPercent: 55, yPercent: 45 }, size: { widthPercent: 35 }, visible: true },
          { id: "slide-image-2", type: "image", source: { src: "slide-second.png" }, position: { xPercent: 75, yPercent: 65 }, size: { widthPercent: 25 }, visible: true }
        ]
      }]
    }]
  };

  const saved = synchronizeLegacyProjectionElements(workspace);
  assert.equal(saved.songs[0].lyricPages[0].sideImage.url, "first.png");
  assert.equal(saved.slideGroups[0].pages[0].image.src, "slide-first.png");
  assert.equal(saved.songs[0].lyricPages[0].elements.length, 3);
  assert.equal(saved.slideGroups[0].pages[0].elements.length, 3);

  const reloadedLyric = normalizeLyricPageElements({
    songId: "song-1",
    lyrics: saved.songs[0].lyrics,
    page: saved.songs[0].lyricPages[0]
  });
  const reloadedSlide = normalizeSlideProjectionElements(saved.slideGroups[0].pages[0]);
  assert.deepEqual(reloadedLyric.elements.map((element) => element.id), [
    "page-5-text-lyric",
    "page-5-image-1",
    "page-5-image-2"
  ]);
  assert.deepEqual(reloadedSlide.elements.map((element) => element.id), [
    "slide-text",
    "slide-image-1",
    "slide-image-2"
  ]);
});

test("deleting every image writes empty disabled legacy fallbacks", () => {
  const saved = synchronizeLegacyProjectionElements({
    songs: [{
      id: "song-empty",
      lyrics: ["Text"],
      lyricPages: [{
        id: "page-empty",
        lineIndexes: [0],
        sideImage: { enabled: true, url: "old.png" },
        elements: [{ id: "page-empty-text-lyric", type: "text", role: "lyric", text: "Text", style: {} }]
      }]
    }],
    slides: [{
      id: "slide-empty",
      image: { src: "old-slide.png", visible: true },
      elements: [{ id: "slide-empty-text", type: "text", role: "slide", text: "Text", style: {} }]
    }]
  });

  assert.equal(saved.songs[0].lyricPages[0].sideImage.enabled, false);
  assert.equal(saved.songs[0].lyricPages[0].sideImage.url, "");
  assert.equal(saved.slides[0].image.visible, false);
  assert.equal(saved.slides[0].image.src, "");
});
