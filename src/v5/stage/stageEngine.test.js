import test from "node:test";
import assert from "node:assert/strict";
import { createGlobalStageEngine } from "./stageEngine.js";

test("stage engine emits frozen snapshots with identity metadata", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(snapshot.stage, { width: 1920, height: 1080 });
  assert.equal(snapshot.source, "program");
  assert.equal(snapshot.generation, 1);
  assert.equal(typeof snapshot.renderId, "string");
  assert.equal(typeof snapshot.timestamp, "number");
  assert.equal(snapshot.timestamp, 1);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.scene), true);
  assert.equal(Object.isFrozen(snapshot.scene.request), true);
  assert.match(snapshot.renderId, /^stage-engine-\d+-program-generation-1-render-1$/);
  assert.equal("viewport" in snapshot, false);
});

test("stage engine emits the selected 4K logical stage without changing base scene coordinates", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: { kind: "countdown", secondsRemaining: 10 },
    state: {
      outputSettings: {
        outputResolution: { width: 3840, height: 2160 }
      }
    }
  });

  assert.deepEqual(snapshot.stage, { width: 3840, height: 2160 });
  assert.equal(snapshot.scene.nodes[0].width, 1920);
  assert.equal(snapshot.scene.nodes[0].height, 1080);
});

test("stage engine version increments only on compute from store state", () => {
  const engine = createGlobalStageEngine();
  const first = engine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });
  const second = engine.compute({
    source: "preview",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(first.version, 1);
  assert.equal(second.version, 2);
  assert.equal(first.generation, 1);
  assert.equal(second.generation, 1);
});

test("stage engine default timestamp progression is deterministic across compute calls", () => {
  const engine = createGlobalStageEngine();
  const first = engine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });
  const second = engine.compute({
    source: "preview",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(first.timestamp, 1);
  assert.equal(second.timestamp, 2);
});

test("stage engine constructor input cannot influence deterministic timestamps", () => {
  const engine = createGlobalStageEngine({
    now: () => 9999
  });
  const first = engine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });
  const second = engine.compute({
    source: "preview",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(first.timestamp, 1);
  assert.equal(second.timestamp, 2);
});

test("stage engine sanitizes cyclic input without recursive overflow", () => {
  const engine = createGlobalStageEngine();
  const sceneRequest = { kind: "lyric" };
  sceneRequest.self = sceneRequest;

  const globalSafeArea = {};
  globalSafeArea.self = globalSafeArea;

  const snapshot = engine.compute({
    source: "program",
    sceneRequest,
    state: {
      styles: {
        globalSafeArea
      }
    }
  });

  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.timestamp, 1);
  assert.equal(snapshot.generation, 1);
  assert.match(snapshot.renderId, /^stage-engine-\d+-program-generation-1-render-1$/);
  assert.equal(snapshot.scene.request.self, null);
  assert.equal(snapshot.scene.safeArea.self, null);
  assert.doesNotThrow(() => JSON.stringify(snapshot));
});

test("failed computes do not consume version or timestamp identity", () => {
  const engine = createGlobalStageEngine();
  const cyclicSceneRequest = { kind: "lyric" };
  cyclicSceneRequest.self = cyclicSceneRequest;

  const first = engine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(first.version, 1);
  assert.equal(first.timestamp, 1);

  const originalEntries = Object.entries;
  try {
    Object.entries = function patchedEntries(value) {
      if (value === cyclicSceneRequest) {
        throw new Error("entry failure");
      }

      return originalEntries(value);
    };

    assert.throws(
      () =>
        engine.compute({
          source: "program",
          sceneRequest: cyclicSceneRequest,
          state: { styles: { globalSafeArea: {} } }
        }),
      /entry failure/
    );
  } finally {
    Object.entries = originalEntries;
  }

  const second = engine.compute({
    source: "preview",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(second.version, 2);
  assert.equal(second.timestamp, 2);
});

test("stage engine render ids stay distinct across fresh engine instances", () => {
  const firstEngine = createGlobalStageEngine();
  const secondEngine = createGlobalStageEngine();

  const firstSnapshot = firstEngine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });
  const secondSnapshot = secondEngine.compute({
    source: "program",
    sceneRequest: { kind: "blank" },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.notEqual(firstSnapshot.renderId, secondSnapshot.renderId);
});

test("stage engine sanitizes unsupported leaf values to keep snapshots json serializable", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: {
      kind: "lyric",
      handler: () => "ignored",
      token: Symbol("token"),
      count: 1n,
      nested: {
        value: undefined,
        items: [() => "ignored", Symbol("item"), 2n, NaN, Infinity, -Infinity, "ok"]
      }
    },
    state: {
      styles: {
        globalSafeArea: {
          top: undefined,
          left: () => "ignored",
          right: Symbol("right"),
          bottom: 4n,
          nested: {
            value: NaN
          }
        }
      }
    }
  });

  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.scene), true);
  assert.equal(Object.isFrozen(snapshot.scene.request), true);
  assert.doesNotThrow(() => JSON.stringify(snapshot));
  const serializedSnapshot = JSON.parse(JSON.stringify(snapshot));

  assert.match(serializedSnapshot.renderId, /^stage-engine-\d+-program-generation-1-render-1$/);
  assert.deepEqual(serializedSnapshot, {
    generation: 1,
    version: 1,
    renderId: serializedSnapshot.renderId,
    timestamp: 1,
    source: "program",
    stage: { width: 1920, height: 1080 },
    scene: {
      kind: "lyric",
      request: {
        kind: "lyric",
        handler: null,
        token: null,
        count: null,
        nested: {
          value: null,
          items: [null, null, null, null, null, null, "ok"]
        }
      },
      safeArea: {
        top: null,
        left: null,
        right: null,
        bottom: null,
        nested: {
          value: null
        }
      },
      nodes: []
    }
  });
});

test("scene composer maps lyric requests into stable scene nodes", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    state: {
      resources: {
        songs: [
          {
            id: "song-1",
            lyricPages: [{ lines: ["Amazing grace", "How sweet the sound"] }]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.deepEqual(snapshot.scene.nodes, [
    {
      id: "lyric-song-1-0",
      kind: "lyric",
      layerIndex: 200,
      centerX: 960,
      centerY: 480,
      autoSize: true,
      editableText: {
        adapterKey: "lyric",
        text: "Amazing grace\nHow sweet the sound"
      },
      lines: ["Amazing grace", "How sweet the sound"]
    }
  ]);
});

test("scene composer positions lyric nodes from the current page xPercent and yPercent", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    state: {
      resources: {
        songs: [
          {
            id: "song-1",
            lyricPages: [
              {
                lines: ["Move this lyric"],
                lyricStyle: { lyricMain: { xPercent: 25, yPercent: 75 } }
              }
            ]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes[0].centerX, 480);
  assert.equal(snapshot.scene.nodes[0].centerY, 810);
});

test("canonical text elements use elements position instead of a centered style fallback", () => {
  const engine = createGlobalStageEngine();
  const resources = {
    songs: [{
      id: "positioned-song",
      lyrics: ["Keep me at the upper left"],
      lyricPages: [{
        id: "positioned-page",
        lineIndexes: [0],
        elements: [{
          id: "positioned-lyric",
          type: "text",
          role: "lyric",
          text: "Keep me at the upper left",
          position: { xPercent: 18, yPercent: 22 },
          style: { xPercent: 50, yPercent: 50, fontSize: 64 }
        }]
      }]
    }]
  };

  const preview = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "positioned-song", pageIndex: 0 },
    state: { resources, styles: { globalSafeArea: {} } }
  });
  const program = engine.compute({
    source: "program",
    sceneRequest: { kind: "lyric", songId: "positioned-song", pageIndex: 0 },
    state: { resources, styles: { globalSafeArea: {} } }
  });

  assert.equal(preview.scene.nodes[0].centerX, 345.6);
  assert.equal(preview.scene.nodes[0].centerY, 237.6);
  assert.equal(program.scene.nodes[0].centerX, 345.6);
  assert.equal(program.scene.nodes[0].centerY, 237.6);
});

test("scene composer filters malformed lyric line indexes instead of coercing them to the first line", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    state: {
      resources: {
        songs: [
          {
            id: "song-1",
            lyrics: ["Do not duplicate", "Keep this line", "And this line"],
            lyricPages: [{ lineIndexes: ["bad", "1", -1, 2, 100, null] }]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.deepEqual(snapshot.scene.nodes, [
    {
      id: "lyric-song-1-0",
      kind: "lyric",
      layerIndex: 200,
      centerX: 960,
      centerY: 480,
      autoSize: true,
      editableText: {
        adapterKey: "lyric",
        text: "Keep this line\nAnd this line"
      },
      lines: ["Keep this line", "And this line"]
    }
  ]);
});

test("scene composer maps slide requests into stable title and content nodes", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: { kind: "slide", slideId: "slide-2" },
    state: {
      resources: {
        slideGroups: [
          {
            id: "group-1",
            pages: [
              { id: "slide-1", title: "First", content: "Ignored" },
              { id: "slide-2", title: "Welcome", content: "Service begins now" }
            ]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.deepEqual(snapshot.scene.nodes, [
    {
      id: "slide-slide-2-title",
      kind: "text",
      layerIndex: 200,
      role: "title",
      centerX: 960,
      centerY: 240,
      autoSize: true,
      editableElement: {
        elementId: "slide-2-text-title",
        type: "text",
        adapterKey: "slide-element:slide-2-text-title"
      },
      editableText: { adapterKey: "slide-element:slide-2-text-title", text: "Welcome" },
      text: "Welcome"
    },
    {
      id: "slide-slide-2-content",
      kind: "text",
      layerIndex: 200,
      role: "content",
      centerX: 960,
      centerY: 620,
      autoSize: true,
      editableElement: {
        elementId: "slide-2-text-content",
        type: "text",
        adapterKey: "slide-element:slide-2-text-content"
      },
      editableText: { adapterKey: "slide-element:slide-2-text-content", text: "Service begins now" },
      text: "Service begins now"
    }
  ]);
});

test("scene composer positions slide title and content from xPercent and yPercent", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "slide", slideId: "slide-1" },
    state: {
      resources: {
        slides: [
          {
            id: "slide-1",
            title: "Notice",
            content: "Bring a friend",
            style: {
              slideTitle: { xPercent: 25, yPercent: 30 },
              slideContent: { xPercent: 75, yPercent: 70 }
            }
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes[0].centerX, 480);
  assert.equal(snapshot.scene.nodes[0].centerY, 324);
  assert.equal(snapshot.scene.nodes[1].centerX, 1440);
  assert.equal(snapshot.scene.nodes[1].centerY, 756);
});

test("scene composer renders ordinary slide text elements without title semantics", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "slide", slideId: "slide-ordinary" },
    state: {
      resources: {
        slides: [
          {
            id: "slide-ordinary",
            title: "Legacy title stays stored",
            content: "Legacy content stays stored",
            textElements: [
              {
                id: "text-1",
                text: "Ordinary page text",
                style: { xPercent: 25, yPercent: 70, fontSize: 48 }
              }
            ]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes.length, 1);
  assert.equal(snapshot.scene.nodes[0].id, "slide-slide-ordinary-text-text-1");
  assert.equal(snapshot.scene.nodes[0].role, "text");
  assert.equal(snapshot.scene.nodes[0].centerX, 480);
  assert.equal(snapshot.scene.nodes[0].centerY, 756);
  assert.equal(snapshot.scene.nodes[0].editableText.adapterKey, "slide-element:text-1");
  assert.equal(snapshot.scene.nodes[0].editableText.text, "Ordinary page text");
});

test("scene composer maps canonical lyric text and multiple images in element order", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-elements", pageIndex: 0 },
    state: {
      resources: {
        songs: [{
          id: "song-elements",
          lyrics: ["Legacy must not render"],
          lyricPages: [{
            id: "lyric-page-elements",
            lineIndexes: [0],
            sideImage: { enabled: true, url: "legacy.png" },
            elements: [
              {
                id: "lyric-text",
                type: "text",
                role: "lyric",
                text: "Canonical lyric",
                style: { xPercent: 42, yPercent: 55, fontSize: 66 }
              },
              {
                id: "lyric-image-one",
                type: "image",
                source: { src: "one.png" },
                position: { xPercent: 70, yPercent: 40 },
                size: { widthPercent: 25, heightPercent: 60 },
                scale: 1.2,
                rotation: 15,
                visible: true
              },
              {
                id: "lyric-image-two",
                type: "image",
                source: { src: "two.png" },
                position: { xPercent: 80, yPercent: 65 },
                size: { widthPercent: 20 },
                visible: true
              }
            ]
          }]
        }]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.deepEqual(snapshot.scene.nodes.map((node) => node.id), [
    "lyric-image-one",
    "lyric-image-two",
    "lyric-text"
  ]);
  assert.equal(snapshot.scene.nodes[2].editableElement.elementId, "lyric-text");
  assert.equal(snapshot.scene.nodes[2].editableText.text, "Canonical lyric");
  assert.equal(snapshot.scene.nodes[0].kind, "image");
  assert.equal(snapshot.scene.nodes[0].height, 648);
  assert.equal(snapshot.scene.nodes[0].scale, 1.2);
  assert.equal(snapshot.scene.nodes[0].rotation, 15);
  assert.deepEqual(snapshot.scene.nodes[0].editableElement, {
    elementId: "lyric-image-one",
    type: "image",
    adapterKey: "lyric-element:lyric-image-one",
    elementLayer: "page"
  });
  assert.equal(snapshot.scene.nodes[0].source.src, "one.png");
});

test("song global images render before page elements across lyric pages and honor exclusions", () => {
  const engine = createGlobalStageEngine();
  const song = {
    id: "song-global",
    lyrics: ["Page one", "Page two"],
    globalElements: [{
      id: "song-global-global-image-1",
      type: "image",
      layerIndex: 120,
      source: { src: "shared.png" },
      position: { xPercent: 30, yPercent: 40 },
      size: { widthPercent: 25, heightPercent: 20 },
      scale: 1.2,
      rotation: 18,
      visible: true
    }],
    lyricPages: [
      {
        id: "song-global-page-1",
        lineIndexes: [0],
        elements: [{
            id: "song-global-page-1-text",
            type: "text",
            role: "lyric",
            text: "Page one",
            layerIndex: 200,
            style: {}
          }, {
            id: "song-global-page-1-image-low",
            type: "image",
            layerIndex: 80,
            source: { src: "page-low.png" },
            position: { xPercent: 20, yPercent: 30 },
            size: { widthPercent: 10 },
            visible: true
          }]
      },
      {
        id: "song-global-page-2",
        lineIndexes: [1],
        excludedGlobalElementIds: ["song-global-global-image-1"],
        elements: [{
          id: "song-global-page-2-text",
          type: "text",
          role: "lyric",
          text: "Page two",
          style: {}
        }]
      }
    ]
  };
  const firstPage = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: song.id, pageIndex: 0 },
    state: { resources: { songs: [song] }, styles: { globalSafeArea: {} } }
  });
  const secondPage = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: song.id, pageIndex: 1 },
    state: { resources: { songs: [song] }, styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(firstPage.scene.nodes.map((node) => node.id), [
    "song-global-page-1-image-low",
    "song-global-global-image-1",
    "song-global-page-1-text"
  ]);
  assert.deepEqual(firstPage.scene.nodes.map((node) => node.layerIndex), [80, 120, 200]);
  const globalNode = firstPage.scene.nodes[1];
  assert.equal(globalNode.centerX, 576);
  assert.equal(globalNode.centerY, 432);
  assert.equal(globalNode.width, 480);
  assert.equal(globalNode.height, 216);
  assert.equal(globalNode.scale, 1.2);
  assert.equal(globalNode.rotation, 18);
  assert.deepEqual(globalNode.editableElement, {
    elementId: "song-global-global-image-1",
    type: "image",
    adapterKey: "lyric-element:song-global-global-image-1",
    elementLayer: "song-global"
  });
  assert.equal(firstPage.scene.nodes[0].editableElement.elementLayer, "page");
  assert.equal(firstPage.scene.nodes[2].editableElement.elementLayer, "page");
  assert.deepEqual(secondPage.scene.nodes.map((node) => node.id), [
    "song-global-page-2-text"
  ]);
});

test("canonical slide elements override conflicting legacy text and image fields", () => {
  const engine = createGlobalStageEngine();
  const resources = {
    slides: [{
      id: "slide-elements",
      textElements: [{ id: "legacy-text", text: "Legacy" }],
      image: { src: "legacy.png", visible: true },
      elements: [
        { id: "slide-text", type: "text", role: "slide", text: "Canonical", style: { xPercent: 50, yPercent: 50 }, layerIndex: 200 },
        { id: "slide-image-a", type: "image", source: { src: "a.png" }, position: { xPercent: 25, yPercent: 30 }, size: { widthPercent: 30 }, visible: true, layerIndex: 100 },
        { id: "slide-image-b", type: "image", source: { src: "b.png" }, position: { xPercent: 75, yPercent: 70 }, size: { widthPercent: 25 }, visible: true, layerIndex: 120 }
      ]
    }]
  };
  const preview = engine.compute({
    source: "preview",
    sceneRequest: { kind: "slide", slideId: "slide-elements" },
    state: { resources, styles: { globalSafeArea: {} } }
  });
  const program = engine.compute({
    source: "program",
    sceneRequest: { kind: "slide", slideId: "slide-elements" },
    state: { resources, styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(preview.scene.nodes.map((node) => node.id), [
    "slide-image-a",
    "slide-image-b",
    "slide-text"
  ]);
  assert.deepEqual(preview.scene.nodes.map((node) => node.layerIndex), [100, 120, 200]);
  assert.deepEqual(program.scene.nodes, preview.scene.nodes);
});

test("an empty ordinary slide text element stays editable while remaining visually empty", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "slide", slideId: "slide-empty" },
    state: {
      resources: {
        slides: [
          {
            id: "slide-empty",
            textElements: [
              { id: "text-empty", text: "", style: { xPercent: 50, yPercent: 58 } }
            ]
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes.length, 1);
  assert.equal(snapshot.scene.nodes[0].text, "");
  assert.equal(snapshot.scene.nodes[0].editableText.adapterKey, "slide-element:text-empty");
});

test("scene composer falls back to verticalPosition for legacy slide styles", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "slide", slideId: "slide-1" },
    state: {
      resources: {
        slides: [
          {
            id: "slide-1",
            title: "Legacy",
            style: { slideTitle: { verticalPosition: 60 } }
          }
        ]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes[0].centerY, 648);
});

test("scene composer carries editable metadata and measured text styles for every author text type", () => {
  const engine = createGlobalStageEngine();
  const lyric = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    state: {
      resources: {
        songs: [{
          id: "song-1",
          lyricPages: [{
            lines: ["Styled"],
            lyricStyle: {
              lyricMain: {
                fontFamily: "KaiTi",
                fontSize: 88,
                lineHeight: 1.4,
                letterSpacing: 3,
                textAlign: "left"
              }
            }
          }]
        }]
      },
      styles: { globalSafeArea: {} }
    }
  });
  const title = engine.compute({
    source: "preview",
    sceneRequest: {
      kind: "legacySnapshot",
      mode: "songTitle",
      snapshot: { song: { title: "Song", tag: "Tag" } }
    },
    state: { styles: { globalSafeArea: {} } }
  });
  const group = engine.compute({
    source: "preview",
    sceneRequest: {
      kind: "legacySnapshot",
      mode: "slideGroupTitle",
      snapshot: { groupTitle: "Offering", style: { x: 30, y: 65 } }
    },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(lyric.scene.nodes[0].style, {
    fontFamily: "KaiTi",
    fontSize: 88,
    lineHeight: 1.4,
    letterSpacing: 3,
    textAlign: "left"
  });
  assert.deepEqual(title.scene.nodes.map((node) => node.editableText.adapterKey), ["song-title"]);
  assert.deepEqual(group.scene.nodes, []);
});

test("stage engine emits frozen json-serializable content snapshots", () => {
  const engine = createGlobalStageEngine();
  const lyricSnapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    state: {
      resources: {
        songs: [{ id: "song-1", lyrics: ["Fallback lyric"] }]
      },
      styles: { globalSafeArea: {} }
    }
  });
  const slideSnapshot = engine.compute({
    source: "program",
    sceneRequest: { kind: "slide", slideIndex: 0 },
    state: {
      resources: {
        slides: [{ id: "slide-1", title: "Notice", content: "Bring a friend" }]
      },
      styles: { globalSafeArea: {} }
    }
  });

  for (const snapshot of [lyricSnapshot, slideSnapshot]) {
    assert.equal(Object.isFrozen(snapshot), true);
    assert.equal(Object.isFrozen(snapshot.scene), true);
    assert.equal(Object.isFrozen(snapshot.scene.nodes), true);
    assert.equal(Object.isFrozen(snapshot.scene.nodes[0]), true);
    assert.doesNotThrow(() => JSON.stringify(snapshot));
  }
});

test("scene composer degrades missing lyric and slide resources to blank nodes", () => {
  const engine = createGlobalStageEngine();
  const missingLyric = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "missing", pageIndex: 3 },
    state: { resources: { songs: [] }, styles: { globalSafeArea: {} } }
  });
  const missingSlide = engine.compute({
    source: "program",
    sceneRequest: { kind: "slide", slideId: "missing" },
    state: { resources: { slideGroups: [] }, styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(missingLyric.scene.nodes, []);
  assert.deepEqual(missingSlide.scene.nodes, []);
});

test("scene composer maps countdown requests into fixed logical geometry", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: {
      kind: "countdown",
      label: "Service starts in",
      secondsRemaining: 30
    },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(snapshot.scene.nodes, [
    {
      id: "countdown",
      kind: "countdown",
      layerIndex: 250,
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      label: "Service starts in",
      secondsRemaining: 30
    }
  ]);
  assert.equal(snapshot.scene.nodes[0].editableText, undefined);
});

test("canonical lyric elements render when legacy lyric payload is empty", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "preview",
    sceneRequest: { kind: "lyric", songId: "canonical-only", pageIndex: 0 },
    state: {
      resources: {
        songs: [{
          id: "canonical-only",
          lyrics: [],
          lyricPages: [{
            id: "canonical-only-page",
            lineIndexes: [],
            elements: [{
              id: "canonical-only-text",
              type: "text",
              role: "lyric",
              text: "CANONICAL",
              style: { xPercent: 50, yPercent: 50 }
            }]
          }]
        }]
      },
      styles: { globalSafeArea: {} }
    }
  });

  assert.equal(snapshot.scene.nodes.length, 1);
  assert.equal(snapshot.scene.nodes[0].editableText.text, "CANONICAL");
});

test("canonical lyric snapshot renders without song lyrics", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: {
      kind: "legacySnapshot",
      mode: "lyric",
      snapshot: {
        pagePayload: {
          lyricPage: {
            id: "snapshot-page",
            lineIndexes: [],
            elements: [{
              id: "snapshot-text",
              type: "text",
              role: "lyric",
              text: "SNAPSHOT CANONICAL",
              style: {}
            }]
          }
        }
      }
    },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.equal(snapshot.scene.nodes.length, 1);
  assert.equal(snapshot.scene.nodes[0].editableText.text, "SNAPSHOT CANONICAL");
});

test("canonical lyric snapshot renders song global images with ownership metadata", () => {
  const engine = createGlobalStageEngine();
  const snapshot = engine.compute({
    source: "program",
    sceneRequest: {
      kind: "legacySnapshot",
      mode: "lyric",
      snapshot: {
        song: {
          id: "snapshot-song",
          globalElements: [{
            id: "snapshot-song-global-image-1",
            type: "image",
            layerIndex: 120,
            source: { src: "snapshot-shared.png" },
            position: { xPercent: 50, yPercent: 50 },
            size: { widthPercent: 40 },
            visible: true
          }]
        },
        pagePayload: {
          lyricPage: {
            id: "snapshot-page-with-global",
            lineIndexes: [],
            elements: [{
              id: "snapshot-page-text",
              type: "text",
              role: "lyric",
              text: "SNAPSHOT WITH GLOBAL",
              layerIndex: 200,
              style: {}
            }, {
              id: "snapshot-page-image-low",
              type: "image",
              layerIndex: 80,
              source: { src: "snapshot-page-low.png" },
              position: { xPercent: 20, yPercent: 20 },
              size: { widthPercent: 15 },
              visible: true
            }]
          }
        }
      }
    },
    state: { styles: { globalSafeArea: {} } }
  });

  assert.deepEqual(snapshot.scene.nodes.map((node) => node.id), [
    "snapshot-page-image-low",
    "snapshot-song-global-image-1",
    "snapshot-page-text"
  ]);
  assert.deepEqual(snapshot.scene.nodes.map((node) => node.layerIndex), [80, 120, 200]);
  assert.equal(snapshot.scene.nodes[0].editableElement.elementLayer, "page");
  assert.equal(snapshot.scene.nodes[1].editableElement.elementLayer, "song-global");
  assert.equal(snapshot.scene.nodes[2].editableElement.elementLayer, "page");
});
