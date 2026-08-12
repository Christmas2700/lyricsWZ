import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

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

test("V5RenderSurfaceView renders RenderRoot as the visible output when render result is ready", async () => {
  const { V5RenderSurfaceView } = await loadUiModule(
    "/src/v5/ui/components/V5RenderSurface.jsx"
  );
  const element = V5RenderSurfaceView({
    fallback: "legacy-fallback",
    renderState: {
      error: null,
      renderResult: {
        generation: 2,
        renderId: "stage-engine-1-preview-generation-2-render-7",
        source: "preview",
        version: 7,
        nodes: []
      }
    }
  });

  assert.equal(typeof element.type, "function");
  assert.equal(element.props.renderResult.renderId, "stage-engine-1-preview-generation-2-render-7");
  assert.equal(element.props.renderResult.source, "preview");
  assert.equal(element.props.renderResult.generation, 2);
});

test("V5RenderSurfaceView falls back to the legacy renderer only while v5 render output is unavailable", async () => {
  const { V5RenderSurfaceView } = await loadUiModule(
    "/src/v5/ui/components/V5RenderSurface.jsx"
  );
  const element = V5RenderSurfaceView({
    fallback: "legacy-fallback",
    renderState: {
      error: new Error("render pending"),
      renderResult: null
    }
  });

  assert.equal(element, "legacy-fallback");
});
