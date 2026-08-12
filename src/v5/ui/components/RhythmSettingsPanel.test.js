import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

async function loadPanelModule() {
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
    return await server.ssrLoadModule(
      "/src/v5/ui/components/RhythmSettingsPanel.jsx"
    );
  } finally {
    await server.close();
  }
}

function collectElements(node, elements = []) {
  if (Array.isArray(node)) {
    node.forEach((child) => collectElements(child, elements));
    return elements;
  }

  if (!node || typeof node !== "object" || !node.props) {
    return elements;
  }

  elements.push(node);
  collectElements(node.props.children, elements);
  return elements;
}

test("RhythmSettingsPanel renders enable mode and 0.5x to 3x speed controls", async () => {
  const { RhythmSettingsPanel } = await loadPanelModule();
  const element = RhythmSettingsPanel({
    settings: { enabled: true, mode: "flow", speed: 1 },
    onChange: () => {}
  });
  const markup = renderToStaticMarkup(element);

  assert.match(markup, /背景律动/);
  assert.match(markup, /Flow/);
  assert.match(markup, /Pulse/);
  assert.match(markup, /Wave/);
  assert.match(markup, /Ambient/);
  assert.match(markup, /type="range"/);
  assert.match(markup, /min="0.5"/);
  assert.match(markup, /max="3"/);
  assert.match(markup, /step="0.5"/);
  assert.match(markup, />1.0x</);
});

test("RhythmSettingsPanel emits complete next settings for every control", async () => {
  const { RhythmSettingsPanel } = await loadPanelModule();
  const changes = [];
  const settings = { enabled: true, mode: "flow", speed: 1 };
  const element = RhythmSettingsPanel({
    settings,
    onChange: (nextSettings) => changes.push(nextSettings)
  });
  const elements = collectElements(element);
  const toggle = elements.find((child) => child.type === "button");
  const modeSelect = elements.find((child) => child.type === "select");
  const speedRange = elements.find(
    (child) => child.type === "input" && child.props.type === "range"
  );

  toggle.props.onClick();
  modeSelect.props.onChange({ target: { value: "pulse" } });
  speedRange.props.onChange({ target: { value: "1.5" } });

  assert.deepEqual(changes, [
    { enabled: false, mode: "flow", speed: 1 },
    { enabled: true, mode: "pulse", speed: 1 },
    { enabled: true, mode: "flow", speed: 1.5 }
  ]);
});
