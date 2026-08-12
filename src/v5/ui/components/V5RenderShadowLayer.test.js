import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";
import { resolveV5LegacyProjectionRenderRequest } from "../hooks/useV5LegacyProjectionRender.js";

const hookPath = resolve(process.cwd(), "src/v5/ui/hooks/useV5LegacyProjectionRender.js");
const componentPath = resolve(process.cwd(), "src/v5/ui/components/V5RenderShadowLayer.jsx");

const forbiddenMeasurementReferences = [
  "ResizeObserver",
  "getBoundingClientRect",
  "innerWidth",
  "innerHeight",
  "clientWidth",
  "clientHeight",
  "offsetWidth",
  "offsetHeight",
  "calculateProjectionStageLayout",
  "calculateOutputScale",
  "renderProjectionCanvas"
];

async function loadUiModule(modulePath) {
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
    return await server.ssrLoadModule(modulePath);
  } finally {
    await server.close();
  }
}

test("v5 shadow render hook and component do not use browser measurement or legacy canvas layout", () => {
  const combinedSource = [
    readFileSync(hookPath, "utf8"),
    readFileSync(componentPath, "utf8")
  ].join("\n");

  for (const forbiddenReference of forbiddenMeasurementReferences) {
    assert.equal(
      combinedSource.includes(forbiddenReference),
      false,
      `shadow bridge must not reference ${forbiddenReference}`
    );
  }
});

test("v5 shadow hook uses a semantic render key instead of raw object identity", () => {
  const hookSource = readFileSync(hookPath, "utf8");

  assert.equal(hookSource.includes("createStableRenderKey"), true);
  assert.equal(hookSource.includes("parseStableRenderKey"), true);
  assert.equal(hookSource.includes("}, [renderKey, recoverProjectionOutput, renderProjectionOutput]);"), true);
  assert.equal(hookSource.includes("}, [source, legacyState, resources, renderProjectionOutput]);"), false);
});

test("v5 shadow hook keeps the last completed frame mounted while the next render is pending", () => {
  const hookSource = readFileSync(hookPath, "utf8");

  assert.equal(hookSource.includes("setRenderState(EMPTY_RENDER_STATE);"), false);
});

test("v5 shadow projection resolves from latest program recovery without rendering", async () => {
  let recoveryCount = 0;
  let renderCount = 0;
  const recoveredOutput = {
    renderResult: {
      renderId: "program-latest",
      source: "program",
      nodes: []
    }
  };
  const result = await resolveV5LegacyProjectionRenderRequest({
    source: "projection",
    legacyState: {
      mode: "lyric"
    },
    resources: {
      songs: [{ id: "song-1" }]
    },
    recoverProjectionOutput() {
      recoveryCount += 1;

      return recoveredOutput;
    },
    renderProjectionOutput() {
      renderCount += 1;

      throw new Error("projection must not render independently");
    }
  });

  assert.equal(result, recoveredOutput);
  assert.equal(recoveryCount, 1);
  assert.equal(renderCount, 0);
});

test("v5 shadow projection falls back to program-source rendering when recovery is empty", async () => {
  const calls = [];
  const result = await resolveV5LegacyProjectionRenderRequest({
    source: "projection",
    legacyState: {
      mode: "blank"
    },
    resources: {
      songs: []
    },
    recoverProjectionOutput() {
      return null;
    },
    renderProjectionOutput(request) {
      calls.push(request);

      return {
        renderResult: {
          generation: 1,
          renderId: "projection-program-render",
          source: "program",
          nodes: []
        }
      };
    }
  });

  assert.deepEqual(calls, [
    {
      source: "program",
      legacyState: {
        mode: "blank"
      },
      resources: {
        songs: []
      }
    }
  ]);
  assert.equal(result.renderResult.source, "program");
});

test("v5 shadow preview and program still render through the shared adapter", async () => {
  const calls = [];
  const result = await resolveV5LegacyProjectionRenderRequest({
    source: "preview",
    legacyState: {
      mode: "blank"
    },
    resources: {
      songs: []
    },
    recoverProjectionOutput() {
      throw new Error("preview must not use projection recovery");
    },
    renderProjectionOutput(request) {
      calls.push(request);

      return {
        renderResult: {
          renderId: "preview-render",
          source: "preview",
          nodes: []
        }
      };
    }
  });

  assert.deepEqual(calls, [
    {
      source: "preview",
      legacyState: {
        mode: "blank"
      },
      resources: {
        songs: []
      }
    }
  ]);
  assert.equal(result.renderResult.renderId, "preview-render");
});

test("V5RenderShadowLayerView renders hidden non-interactive render metadata", async () => {
  const { V5RenderShadowLayerView } = await loadUiModule(
    "/src/v5/ui/components/V5RenderShadowLayer.jsx"
  );
  const element = V5RenderShadowLayerView({
    source: "preview",
    renderState: {
      error: null,
      renderResult: {
        renderId: "render-123",
        source: "preview",
        nodes: [
          {
            id: "node-1",
            kind: "lyric",
            props: {
              lines: ["Grace"]
            },
            style: {
              top: "240px"
            }
          }
        ]
      }
    }
  });

  assert.equal(element.type, "div");
  assert.equal(element.props.hidden, true);
  assert.equal(element.props["aria-hidden"], "true");
  assert.equal(element.props["data-v5-render-shadow"], true);
  assert.equal(element.props["data-source"], "preview");
  assert.equal(element.props["data-render-id"], "render-123");
  assert.deepEqual(element.props.style, {
    display: "none",
    pointerEvents: "none"
  });

  const [status, node] = element.props.children;
  assert.equal(status.props["data-v5-render-status"], "ready");
  assert.equal(node.props["data-v5-render-node"], "lyric");
  assert.equal(node.props["data-node-id"], "node-1");
  assert.equal(node.props["data-node-index"], 0);
  assert.equal(node.props.children, JSON.stringify({
    id: "node-1",
    kind: "lyric",
    props: {
      lines: ["Grace"]
    },
    style: {
      top: "240px"
    }
  }));
  const renderRoot = element.props.children[2];
  assert.equal(renderRoot.props["data-v5-render-root"], true);
  assert.equal(renderRoot.props.className, "v5-render-root v5-render-shadow-root");
  assert.equal(renderRoot.props["data-render-id"], "render-123");
});

test("V5RenderShadowLayerView degrades render failures to a hidden error marker", async () => {
  const { V5RenderShadowLayerView } = await loadUiModule(
    "/src/v5/ui/components/V5RenderShadowLayer.jsx"
  );
  const element = V5RenderShadowLayerView({
    source: "program",
    renderState: {
      error: new Error("renderer unavailable"),
      renderResult: null
    }
  });

  assert.equal(element.props.hidden, true);
  assert.equal(element.props["data-source"], "program");
  assert.equal(element.props["data-render-error"], "renderer unavailable");
  const [status] = Array.isArray(element.props.children)
    ? element.props.children
    : [element.props.children];

  assert.equal(status.props["data-v5-render-status"], "error");
});
