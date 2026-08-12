import test from "node:test";
import assert from "node:assert/strict";
import { createRenderEngine, StaleRenderSnapshotError } from "./renderEngine.js";

function createSnapshot(overrides = {}) {
  const nodes = overrides.nodes ?? [
    {
      id: "title",
      kind: "text",
      x: 120,
      y: 80,
      width: 640,
      height: 120,
      text: "Opening Song"
    }
  ];

  return deepFreeze({
    version: overrides.version ?? 1,
    generation: overrides.generation ?? 1,
    renderId:
      overrides.renderId ??
      `stage-engine-1-${overrides.source ?? "program"}-generation-${overrides.generation ?? 1}-render-${overrides.version ?? 1}`,
    timestamp: overrides.timestamp ?? overrides.version ?? 1,
    source: overrides.source ?? "program",
    stage: overrides.stage ?? { width: 1920, height: 1080 },
    scene: overrides.scene ?? {
      kind: overrides.kind ?? "slide",
      request: overrides.request ?? { kind: overrides.kind ?? "slide" },
      safeArea: overrides.safeArea ?? {},
      nodes
    }
  });
}

test("render engine consumes Phase 3 snapshot shape and returns a serializable render result", () => {
  const engine = createRenderEngine();
  const snapshot = createSnapshot();
  const result = engine.render(snapshot);

  assert.deepEqual(result, {
    renderId: snapshot.renderId,
    generation: 1,
    version: 1,
    timestamp: 1,
    source: "program",
    stage: { width: 1920, height: 1080 },
    scene: {
      kind: "slide",
      request: { kind: "slide" },
      safeArea: {}
    },
    nodes: [
      {
        id: "title",
        kind: "text",
        props: {
          text: "Opening Song"
        },
        style: {
          position: "absolute",
          left: "120px",
          top: "80px",
          width: "640px",
          height: "120px"
        }
      }
    ]
  });
  assert.doesNotThrow(() => JSON.stringify(result));
});

test("render engine does not mutate frozen snapshots", () => {
  const engine = createRenderEngine();
  const snapshot = createSnapshot({
    version: 2,
    renderId: "stage-engine-1-render-2"
  });
  const before = JSON.stringify(snapshot);

  engine.render(snapshot);

  assert.equal(JSON.stringify(snapshot), before);
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.scene), true);
  assert.equal(Object.isFrozen(snapshot.scene.nodes), true);
});

test("render engine rejects stale snapshots within the same stage engine generation", () => {
  const engine = createRenderEngine();

  engine.render(
        createSnapshot({
          version: 3,
          generation: 3,
          renderId: "stage-engine-1-program-generation-3-render-3"
        })
      );

  assert.throws(
    () =>
      engine.render(
        createSnapshot({
          version: 2,
          generation: 2,
          renderId: "stage-engine-1-program-generation-2-render-2"
        })
      ),
      StaleRenderSnapshotError
  );
});

test("render engine accepts fresh snapshots from a different source generation with lower version", () => {
  const engine = createRenderEngine();

  engine.render(
    createSnapshot({
      version: 4,
      source: "program",
      generation: 4,
      renderId: "stage-engine-1-program-generation-4-render-4"
    })
  );

  const result = engine.render(
    createSnapshot({
      version: 1,
      source: "preview",
      generation: 1,
      renderId: "stage-engine-1-preview-generation-1-render-1"
    })
  );

  assert.equal(result.renderId, "stage-engine-1-preview-generation-1-render-1");
  assert.equal(result.generation, 1);
  assert.equal(result.version, 1);
});

test("render engine falls back to scene kind renderers without owning layout", () => {
  const engine = createRenderEngine();
  const countdown = createSnapshot({
    version: 4,
    renderId: "stage-engine-1-render-4",
    kind: "countdown",
    request: {
      kind: "countdown",
      label: "Service starts in",
      secondsRemaining: 30
    },
    nodes: []
  });
  const blank = createSnapshot({
    version: 5,
    renderId: "stage-engine-1-render-5",
    kind: "blank",
    request: { kind: "blank" },
    nodes: []
  });

  const countdownResult = engine.render(countdown);
  const blankResult = engine.render(blank);

  assert.deepEqual(countdownResult.nodes, [
    {
      id: "countdown",
      kind: "countdown",
      props: {
        label: "Service starts in",
        secondsRemaining: 30
      },
      style: {}
    }
  ]);
  assert.deepEqual(blankResult.nodes, []);
});

test("render engine turns lyric scene nodes into positioned dom-friendly nodes without mutation", () => {
  const engine = createRenderEngine();
  const snapshot = createSnapshot({
    version: 6,
    renderId: "stage-engine-1-render-6",
    kind: "lyric",
    request: { kind: "lyric", songId: "song-1", pageIndex: 0 },
    nodes: [
      {
        id: "lyric-song-1-0",
        kind: "lyric",
        x: 160,
        y: 240,
        width: 1600,
        height: 480,
        lines: ["Amazing grace"]
      }
    ]
  });
  const before = JSON.stringify(snapshot);

  const result = engine.render(snapshot);

  assert.deepEqual(result.nodes, [
    {
      id: "lyric-song-1-0",
      kind: "lyric",
      props: { lines: ["Amazing grace"] },
      style: {
        position: "absolute",
        left: "160px",
        top: "240px",
        width: "1600px",
        height: "480px"
      }
    }
  ]);
  assert.equal(JSON.stringify(snapshot), before);
  assert.equal(Object.isFrozen(snapshot.scene.nodes[0]), true);
});

test("render engine maps countdown scene graph geometry without computing layout", () => {
  const engine = createRenderEngine();
  const snapshot = createSnapshot({
    version: 7,
    renderId: "stage-engine-1-render-7",
    kind: "countdown",
    request: {
      kind: "countdown",
      label: "Service starts in",
      secondsRemaining: 30
    },
    nodes: [
      {
        id: "countdown",
        kind: "countdown",
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
        label: "Service starts in",
        secondsRemaining: 30
      }
    ]
  });

  const result = engine.render(snapshot);

  assert.deepEqual(result.nodes, [
    {
      id: "countdown",
      kind: "countdown",
      props: {
        label: "Service starts in",
        secondsRemaining: 30
      },
      style: {
        position: "absolute",
        left: "0px",
        top: "0px",
        width: "1920px",
        height: "1080px"
      }
    }
  ]);
});

function deepFreeze(value) {
  if (!isObjectLike(value) || Object.isFrozen(value)) {
    return value;
  }

  for (const nestedValue of Object.values(value)) {
    deepFreeze(nestedValue);
  }

  return Object.freeze(value);
}

function isObjectLike(value) {
  return value !== null && typeof value === "object";
}
