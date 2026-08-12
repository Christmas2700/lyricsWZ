import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { shouldSkipRenderNodeUpdate } from "./renderNodeEditing.js";

const renderRootPath = resolve(process.cwd(), "src/v5/render/RenderRoot.jsx");
const forbiddenRuntimeReferences = [
  "ResizeObserver",
  "getBoundingClientRect",
  "innerWidth",
  "innerHeight",
  "clientWidth",
  "clientHeight",
  "offsetWidth",
  "offsetHeight",
  "calculateOutputScale",
  "aspectRatio",
  "aspect-ratio",
  "width: \"100%\"",
  "height: \"100%\""
];

async function loadRenderModule() {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    esbuild: {
      jsx: "automatic"
    },
    optimizeDeps: {
      noDiscovery: true
    },
    server: {
      hmr: false,
      middlewareMode: true
    }
  });

  try {
    return await server.ssrLoadModule("/src/v5/render/RenderRoot.jsx");
  } finally {
    await server.close();
  }
}

test("RenderRoot does not use output measurement or CSS-driven stage sizing", () => {
  const source = readFileSync(renderRootPath, "utf8");

  for (const forbiddenReference of forbiddenRuntimeReferences) {
    assert.equal(
      source.includes(forbiddenReference),
      false,
      `RenderRoot must not reference ${forbiddenReference}`
    );
  }
});

test("RenderRoot renders a fixed 1920x1080 DOM root from render results", async () => {
  const { RenderRoot } = await loadRenderModule();
  const renderResult = deepFreeze({
    renderId: "stage-engine-1-render-7",
    version: 7,
    source: "program",
    nodes: [
      {
        id: "title",
        kind: "text",
        props: {
          role: "title",
          text: "Opening Song"
        },
        style: {
          position: "absolute",
          left: "120px",
          top: "80px"
        }
      },
      {
        id: "lyric",
        kind: "lyric",
        props: {
          lines: ["Amazing grace", "How sweet the sound"]
        },
        style: {
          position: "absolute",
          left: "160px",
          top: "240px"
        }
      }
    ]
  });
  const before = JSON.stringify(renderResult);

  const element = RenderRoot({ renderResult, className: "shadow-proof" });

  assert.equal(JSON.stringify(renderResult), before);
  assert.equal(element.type, "div");
  assert.equal(element.props.className, "v5-render-root shadow-proof");
  assert.equal(element.props["data-v5-render-root"], true);
  assert.equal(element.props["data-render-id"], "stage-engine-1-render-7");
  assert.equal(element.props["data-render-source"], "program");
  assert.equal(element.props["data-render-version"], 7);
  assert.deepEqual(element.props.style, {
    position: "absolute",
    left: "0px",
    top: "0px",
    width: "1920px",
    height: "1080px",
    overflow: "hidden",
    pointerEvents: "none"
  });

  const markup = renderToStaticMarkup(element);
  assert.match(markup, /data-render-layer="background"/);
  assert.match(markup, /data-layer-index="0"/);
  assert.match(markup, /data-render-layer="content"/);
  assert.match(markup, /data-v5-render-node="text"/);
  assert.match(markup, /data-node-role="title"/);
  assert.match(markup, /Opening Song/);
  assert.match(markup, /left:120px;top:80px/);
  assert.match(markup, /data-v5-render-node="lyric"/);
  assert.match(markup, /Amazing grace/);
  assert.match(markup, /How sweet the sound/);
});

test("RenderRoot opts real text nodes into Preview interaction without replacing center geometry", async () => {
  const { RenderNodeView } = await loadRenderModule();
  const onDoubleClick = () => {};
  const lyricNode = RenderNodeView({
    node: {
      id: "lyric-1",
      kind: "lyric",
      autoSize: true,
      props: {
        editableText: { adapterKey: "lyric", text: "Editable" },
        lines: ["Editable"]
      },
      style: {
        position: "absolute",
        left: "960px",
        top: "540px",
        transform: "translate(-50%, -50%)"
      }
    },
    nodeInteraction: {
      enabled: true,
      getNodeProps(node) {
        assert.equal(node.id, "lyric-1");
        return {
          "data-preview-text-node": true,
          onDoubleClick,
          style: { pointerEvents: "auto" }
        };
      }
    }
  });

  assert.equal(lyricNode.props["data-auto-size-text"], true);
  assert.equal(lyricNode.props["data-preview-text-node"], true);
  assert.equal(lyricNode.props.onDoubleClick, onDoubleClick);
  assert.deepEqual(lyricNode.props.style, {
    position: "absolute",
    left: "960px",
    top: "540px",
    transform: "translate(-50%, -50%)",
    pointerEvents: "auto"
  });
});

test("editing text keeps browser-owned content outside the React child tree", async () => {
  const { RenderNodeView } = await loadRenderModule();
  const previousProps = {
    node: {
      id: "lyric-1",
      kind: "lyric",
      props: {
        editableText: { adapterKey: "lyric", text: "First line\nSecond line" },
        lines: ["First line", "Second line"]
      }
    },
    index: 0,
    nodeInteraction: {
      enabled: true,
      editingNodeId: "lyric-1",
      getNodeProps() {
        return { contentEditable: true };
      }
    }
  };
  const nextProps = {
    ...previousProps,
    node: {
      ...previousProps.node,
      props: {
        ...previousProps.node.props,
        editableText: { adapterKey: "lyric", text: "Live browser edit" },
        lines: ["Live browser edit"]
      }
    }
  };

  const editableNode = RenderNodeView(previousProps);

  assert.equal(editableNode.props.contentEditable, true);
  assert.equal(editableNode.props.children, undefined);
  assert.deepEqual(editableNode.props.dangerouslySetInnerHTML, {
    __html: "First line<br>Second line"
  });
  assert.equal(shouldSkipRenderNodeUpdate(previousProps, nextProps), true);
  assert.equal(shouldSkipRenderNodeUpdate(
    previousProps,
    {
      ...nextProps,
      nodeInteraction: { ...nextProps.nodeInteraction, editingNodeId: null }
    }
  ), false);
});

test("RenderRoot keeps interaction disabled for non-text nodes and normal output", async () => {
  const { RenderRoot } = await loadRenderModule();
  let interactionCalls = 0;
  const nodeInteraction = {
    enabled: true,
    getNodeProps() {
      interactionCalls += 1;
      return { contentEditable: true };
    }
  };
  const element = RenderRoot({
    renderResult: {
      nodes: [{ id: "countdown", kind: "countdown", props: {} }]
    },
    nodeInteraction
  });

  assert.equal(interactionCalls, 0);
  assert.equal(element.props.children[0].props.contentEditable, undefined);
});

test("RenderRoot renders an image element and opts it into shared Preview interaction", async () => {
  const { RenderNodeView } = await loadRenderModule();
  let interactedNodeId = null;
  const imageNode = RenderNodeView({
    node: {
      id: "image-1",
      kind: "image",
      props: {
        editableElement: { elementId: "image-1", type: "image", adapterKey: "slide-element:image-1" },
        source: { src: "project-asset://image.png" },
        opacity: 0.75,
        objectFit: "contain"
      },
      style: { position: "absolute", left: "960px", top: "540px", width: "480px", height: "auto" }
    },
    nodeInteraction: {
      enabled: true,
      getNodeProps(node) {
        interactedNodeId = node.id;
        return { "data-preview-element-node": true, style: { pointerEvents: "auto" } };
      }
    }
  });

  assert.equal(interactedNodeId, "image-1");
  assert.equal(imageNode.type, "img");
  assert.equal(imageNode.props.src, "project-asset://image.png");
  assert.equal(imageNode.props.alt, "");
  assert.equal(imageNode.props["data-preview-element-node"], true);
  assert.equal(imageNode.props.style.opacity, 0.75);
  assert.equal(imageNode.props.style.objectFit, "contain");
});

test("empty ordinary slide text has a measurable helper in Preview only", async () => {
  const { RenderNodeView } = await loadRenderModule();
  const node = {
    id: "slide-slide-1-text-text-1",
    kind: "text",
    props: {
      role: "text",
      text: "",
      editableText: { adapterKey: "slide-text:text-1", text: "" }
    },
    style: { left: "960px", top: "626px" }
  };
  const previewNode = RenderNodeView({
    node,
    nodeInteraction: {
      enabled: true,
      getNodeProps() {
        return { "data-preview-empty-text": true };
      }
    }
  });
  const programNode = RenderNodeView({ node });

  assert.equal(previewNode.props["data-preview-empty-text"], true);
  assert.equal(previewNode.props.children.type, "span");
  assert.equal(previewNode.props.children.props.children, "双击编辑文字");
  assert.equal(programNode.props["data-preview-empty-text"], undefined);
  assert.equal(programNode.props.children, "");
});

test("RenderRoot mounts the lyric rhythm inside the fixed stage before lyric content only", async () => {
  const { RenderRoot } = await loadRenderModule();
  const lyricRenderResult = {
    renderId: "stage-engine-1-program-generation-1-render-1",
    generation: 1,
    version: 1,
    source: "program",
    scene: {
      kind: "legacySnapshot",
      request: {
        kind: "legacySnapshot",
        mode: "lyric",
        rhythm: {
          enabled: true,
          active: true,
          speed: "fast"
        }
      }
    },
    nodes: [
      {
        id: "lyric",
        kind: "lyric",
        props: { lines: ["Amazing grace"] },
        style: { position: "absolute" }
      }
    ]
  };
  const slideRenderResult = {
    ...lyricRenderResult,
    renderId: "stage-engine-1-program-generation-2-render-2",
    generation: 2,
    version: 2,
    scene: {
      kind: "legacySnapshot",
      request: {
        kind: "legacySnapshot",
        mode: "slide",
        rhythm: {
          enabled: true,
          active: true,
          speed: "fast"
        }
      }
    }
  };

  const lyricMarkup = renderToStaticMarkup(
    React.createElement(RenderRoot, {
      renderResult: lyricRenderResult,
      rhythmSettings: {
        enabled: true,
        mode: "wave",
        speed: 2.5
      }
    })
  );
  const slideMarkup = renderToStaticMarkup(
    React.createElement(RenderRoot, { renderResult: slideRenderResult })
  );

  assert.equal(lyricMarkup.includes("lyric-rhythm-bg rhythm-active rhythm-mode-wave"), true);
  assert.equal(lyricMarkup.includes("--rhythm-speed:2.5"), true);
  assert.equal(lyricMarkup.includes("rhythm-speed-fast"), false);
  assert.equal(lyricMarkup.includes("rhythm-orb orb-a"), true);
  assert.equal(
    lyricMarkup.indexOf("lyric-rhythm-bg") < lyricMarkup.indexOf("data-v5-render-node=\"lyric\""),
    true
  );
  assert.equal(slideMarkup.includes("lyric-rhythm-bg"), false);
});

test("RenderRoot swaps the animated rhythm for a full-stage static background when motion is disabled", async () => {
  const { RenderRoot } = await loadRenderModule();
  const renderResult = {
    renderId: "stage-engine-1-program-generation-3-render-3",
    generation: 3,
    version: 3,
    source: "program",
    scene: {
      kind: "legacySnapshot",
      request: {
        kind: "legacySnapshot",
        mode: "blank",
        rhythm: {
          enabled: false,
          active: false
        }
      }
    },
    nodes: []
  };

  const staticMarkup = renderToStaticMarkup(
    React.createElement(RenderRoot, {
      renderResult,
      rhythmSettings: {
        enabled: false,
        mode: "flow",
        speed: 1
      }
    })
  );
  const animatedMarkup = renderToStaticMarkup(
    React.createElement(RenderRoot, {
      renderResult: {
        ...renderResult,
        scene: {
          ...renderResult.scene,
          request: {
            ...renderResult.scene.request,
            rhythm: { enabled: true, active: false }
          }
        }
      },
      rhythmSettings: {
        enabled: true,
        mode: "flow",
        speed: 1
      }
    })
  );

  assert.equal(staticMarkup.includes("static-projection-background"), true);
  assert.equal(staticMarkup.includes("lyric-rhythm-bg"), false);
  assert.equal(animatedMarkup.includes("lyric-rhythm-bg"), true);
  assert.equal(animatedMarkup.includes("static-projection-background"), false);
});

test("RenderRoot isolates rhythm state in a background layer without requiring a content rerender", async () => {
  const { RenderRoot } = await loadRenderModule();
  const renderResult = {
    renderId: "stage-engine-1-program-generation-8-render-8",
    generation: 8,
    version: 8,
    source: "program",
    stage: { width: 1920, height: 1080 },
    scene: {
      kind: "legacySnapshot",
      request: {
        kind: "legacySnapshot",
        mode: "lyric",
        snapshot: {
          pagePayload: {
            lyricLines: ["位置保持不变"]
          }
        }
      }
    },
    nodes: [
      {
        id: "lyric-stable",
        kind: "lyric",
        autoSize: true,
        props: { lines: ["位置保持不变"] },
        style: {
          position: "absolute",
          left: "960px",
          top: "540px",
          transform: "translate(-50%, -50%)"
        }
      }
    ]
  };

  const markup = renderToStaticMarkup(
    React.createElement(RenderRoot, {
      renderResult,
      rhythmSettings: {
        enabled: true,
        active: true,
        mode: "pulse",
        speed: 2
      }
    })
  );

  assert.match(markup, /data-render-layer="background"/);
  assert.match(markup, /data-render-layer="content"/);
  assert.match(markup, /lyric-rhythm-bg rhythm-active rhythm-mode-pulse/);
  assert.equal(markup.indexOf("data-render-layer=\"background\"") < markup.indexOf("data-render-layer=\"content\""), true);
  assert.equal(markup.includes("left:960px;top:540px"), true);
});

test("RenderRoot keeps a video background mounted below an empty blank content layer", async () => {
  const { RenderRoot } = await loadRenderModule();
  const videoUrl = "project-asset://backgrounds/worship-loop.mp4";
  const renderResult = {
    renderId: "stage-engine-1-program-generation-4-render-4",
    generation: 4,
    version: 4,
    source: "program",
    scene: {
      kind: "blank",
      request: {
        kind: "blank",
        background: {
          type: "video",
          url: videoUrl
        },
        rhythm: {
          enabled: false,
          active: false
        }
      }
    },
    nodes: []
  };

  const markup = renderToStaticMarkup(
    React.createElement(RenderRoot, { renderResult })
  );

  assert.equal(markup.includes(`<video class="projection-background" src="${videoUrl}"`), true);
  assert.equal(markup.includes("autoPlay=\"\""), true);
  assert.equal(markup.includes("loop=\"\""), true);
  assert.equal(markup.includes("static-projection-background"), false);
  assert.equal(markup.includes("data-v5-render-node"), false);
});

test("RenderRoot keeps content mounted while background media and rhythm are enabled in priority order", async () => {
  const { RenderRoot } = await loadRenderModule();
  const renderResult = {
    renderId: "priority-render",
    source: "program",
    scene: {
      kind: "legacySnapshot",
      request: {
        mode: "lyric",
        background: { type: "video", url: "project-asset://priority.mp4" },
        rhythm: { enabled: true, active: true }
      }
    },
    nodes: [{ id: "lyric", kind: "lyric", props: { lines: ["内容优先"] } }]
  };
  const renderMarkup = (visualPhases) => renderToStaticMarkup(
    React.createElement(RenderRoot, {
      renderResult,
      rhythmSettings: { enabled: true, active: true, mode: "pulse", speed: 1 },
      visualPhases
    })
  );

  const contentOnly = renderMarkup({ background: false, effects: false });
  const withBackground = renderMarkup({ background: true, effects: false });
  const withEffects = renderMarkup({ background: true, effects: true });

  assert.match(contentOnly, /内容优先/);
  assert.doesNotMatch(contentOnly, /priority\.mp4|lyric-rhythm-bg/);
  assert.match(withBackground, /priority\.mp4/);
  assert.doesNotMatch(withBackground, /lyric-rhythm-bg/);
  assert.match(withEffects, /priority\.mp4/);
  assert.match(withEffects, /lyric-rhythm-bg/);
});

test("RenderNodeView maps countdown and asset states without computing layout", async () => {
  const { RenderNodeView } = await loadRenderModule();
  const countdown = RenderNodeView({
    index: 0,
    node: {
      id: "countdown",
      kind: "countdown",
      props: {
        label: "Starts in",
        secondsRemaining: 30
      }
    }
  });
  const media = RenderNodeView({
    index: 1,
    node: {
      id: "media-hero",
      kind: "media-fallback",
      props: {
        assetId: "hero",
        assetKind: "image",
        status: "missing"
      }
    }
  });

  assert.equal(countdown.props["data-v5-render-node"], "countdown");
  assert.deepEqual(countdown.props.style, {});
  assert.equal(countdown.props.children[0].props.children, "Starts in");
  assert.equal(countdown.props.children[1].props.children, "30");
  assert.equal(media.props["data-v5-render-node"], "media-fallback");
  assert.equal(media.props["data-asset-id"], "hero");
  assert.equal(media.props["data-asset-kind"], "image");
  assert.equal(media.props["data-asset-status"], "missing");
});

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.freeze(value);

    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }

  return value;
}
