import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createProjectionStore } from "../store/projectionStore.js";
import { createGlobalRenderScheduler } from "../render/renderScheduler.js";
import {
  setPreviewSceneRequest,
  setProgramSceneRequest
} from "../store/actions.js";
import {
  createRuntimeStateFromLegacyResources,
  legacyProjectionStateToSceneRequest,
  recoverProjectionMirrorOutput,
  renderLegacyProjectionOutput,
  renderProjectionStoreOutput
} from "./projectionRuntimeAdapter.js";
import {
  createRuntimeStateFromLegacyResources as exportedCreateRuntimeStateFromLegacyResources,
  legacyProjectionStateToSceneRequest as exportedLegacyProjectionStateToSceneRequest,
  recoverProjectionMirrorOutput as exportedRecoverProjectionMirrorOutput,
  renderLegacyProjectionOutput as exportedRenderLegacyProjectionOutput,
  renderProjectionStoreOutput as exportedRenderProjectionStoreOutput
} from "../index.js";

test("legacy lyric state renders through v5 runtime adapter into a lyric render node with fixed geometry", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "lyric",
      songId: "song-1",
      lyricPageIndex: 1
    },
    resources: {
      songs: [
        {
          id: "song-1",
          lyricPages: [
            { lines: ["First page"] },
            { lines: ["Amazing grace", "How sweet the sound"] }
          ]
        }
      ]
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 1
  });
  assert.equal(result.snapshot.source, "preview");
  assert.deepEqual(result.renderResult.nodes, [
    {
      id: "lyric-song-1-1",
      kind: "lyric",
      autoSize: true,
      props: {
        editableText: {
          adapterKey: "lyric",
          text: "Amazing grace\nHow sweet the sound"
        },
        lines: ["Amazing grace", "How sweet the sound"]
      },
      style: {
        position: "absolute",
        left: "960px",
        top: "480px",
        width: "max-content",
        height: "max-content",
        transform: "translate(-50%, -50%)"
      }
    }
  ]);
});

test("legacy lyric state with explicit preview lines renders without song resources", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "lyric",
      songId: "draft-song",
      lyricPageIndex: 0,
      lyricPageLineIndexes: [0, 1],
      lyricLines: ["Preview line one", "Preview line two"],
      lyricText: "Preview line one",
      nextLyricText: "Preview line two"
    },
    resources: {
      songs: []
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "legacySnapshot",
    mode: "lyric",
    snapshot: {
      pagePayload: {
        pageIndex: 0,
        pageLineIndexes: [0, 1],
        lyricLines: ["Preview line one", "Preview line two"],
        lyricText: "Preview line one",
        nextLyricText: "Preview line two"
      }
    }
  });
  assert.deepEqual(result.renderResult.nodes, [
    {
      id: "lyric-snapshot",
      kind: "lyric",
      autoSize: true,
      props: {
        editableText: {
          adapterKey: "lyric",
          text: "Preview line one\nPreview line two"
        },
        lines: ["Preview line one", "Preview line two"]
      },
      style: {
        position: "absolute",
        left: "960px",
        top: "480px",
        width: "max-content",
        height: "max-content",
        transform: "translate(-50%, -50%)"
      }
    }
  ]);
});

test("legacy lyric state carries the existing rhythm state into the shared stage snapshot", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "lyric",
      lyricPageIndex: 0,
      lyricLines: ["Shared stage lyric"],
      rhythm: {
        enabled: true,
        active: false,
        speed: "medium"
      }
    }
  });

  assert.deepEqual(result.sceneRequest.rhythm, {
    enabled: true,
    active: false,
    speed: "medium"
  });
  assert.deepEqual(result.snapshot.scene.request.rhythm, result.sceneRequest.rhythm);
  assert.deepEqual(result.renderResult.scene.request.rhythm, result.sceneRequest.rhythm);
});

test("blank legacy state preserves the current background while clearing content", async () => {
  const background = {
    type: "video",
    url: "project-asset://backgrounds/worship-loop.mp4"
  };
  const result = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "blank",
      snapshot: {
        mode: "blank",
        background
      },
      rhythm: {
        enabled: true,
        active: true
      }
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "blank",
    background,
    rhythm: {
      enabled: true,
      active: true
    }
  });
  assert.deepEqual(result.renderResult.nodes, []);
});

test("legacy song titles render normally while slide-group titles resolve to a slide page", async () => {
  const songTitleResult = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "songTitle",
      songId: "song-1",
      snapshot: {
        mode: "songTitle",
        song: {
          id: "song-1",
          title: "Amazing Grace",
          tag: "Hymn"
        }
      }
    }
  });
  const groupTitleResult = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "slideGroupTitle",
      slideIndex: 0,
      snapshot: {
        mode: "slideGroupTitle",
        groupTitle: "Announcements"
      }
    },
    resources: {
      slides: [{
        id: "slide-1",
        textElements: [{ id: "text-1", text: "Page content" }]
      }]
    }
  });

  assert.equal(songTitleResult.sceneRequest.kind, "legacySnapshot");
  assert.deepEqual(songTitleResult.renderResult.nodes.map((node) => node.props.text), [
    "Amazing Grace"
  ]);
  assert.equal(groupTitleResult.sceneRequest.kind, "slide");
  assert.deepEqual(groupTitleResult.renderResult.nodes.map((node) => node.props.text), [
    "Page content"
  ]);
});

test("preview song title state without snapshot renders from resources", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "songTitle",
      songId: "song-1"
    },
    resources: {
      songs: [
        {
          id: "song-1",
          title: "Preview Title",
          tag: "Preview Tag"
        }
      ]
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "songTitle",
    songId: "song-1"
  });
  assert.deepEqual(result.renderResult.nodes.map((node) => node.props.text), [
    "Preview Title"
  ]);
});

test("preview song title state can render external song sandbox data", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "songTitle",
      externalSong: {
        id: "external-song",
        title: "External Preview",
        tag: "Sandbox Tag"
      }
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "legacySnapshot",
    mode: "songTitle",
    snapshot: {
      song: {
        id: "external-song",
        title: "External Preview"
      }
    }
  });
  assert.deepEqual(result.renderResult.nodes.map((node) => node.props.text), [
    "External Preview"
  ]);
});

test("welcome template metadata stays in control data but never renders in Preview or Projection", async () => {
  const welcomeSong = {
    id: "welcome-song",
    title: "欢迎新朋友",
    type: "新人欢迎歌曲",
    category: "固定模板",
    tag: "新人欢迎歌曲",
    tags: ["欢迎", "新人"],
    internalNote: "控制台内部说明",
    lyrics: ["愿你在这里感受到爱"],
    lyricPages: [{
      id: "welcome-page",
      lineIndexes: [0],
      type: "新人欢迎歌曲"
    }]
  };

  const previewTitle = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "songTitle",
      songId: welcomeSong.id
    },
    resources: {
      songs: [welcomeSong]
    }
  });
  const previewLyric = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "lyric",
      songId: welcomeSong.id,
      lyricPageIndex: 0
    },
    resources: {
      songs: [welcomeSong]
    }
  });
  const programTitle = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "songTitle",
      snapshot: {
        mode: "songTitle",
        song: welcomeSong
      }
    }
  });
  const programLyric = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "lyric",
      snapshot: {
        mode: "lyric",
        song: welcomeSong,
        pagePayload: {
          lyricPage: welcomeSong.lyricPages[0],
          lyricLines: welcomeSong.lyrics
        }
      }
    }
  });

  assert.equal(welcomeSong.type, "新人欢迎歌曲");
  assert.equal(welcomeSong.tag, "新人欢迎歌曲");
  assert.deepEqual(previewTitle.renderResult.nodes.map((node) => node.props.text), ["欢迎新朋友"]);
  assert.deepEqual(programTitle.renderResult.nodes.map((node) => node.props.text), ["欢迎新朋友"]);
  assert.deepEqual(previewLyric.renderResult.nodes.map((node) => node.props.lines), [
    ["愿你在这里感受到爱"]
  ]);
  assert.deepEqual(programLyric.renderResult.nodes.map((node) => node.props.lines), [
    ["愿你在这里感受到爱"]
  ]);
  for (const result of [previewTitle, previewLyric, programTitle, programLyric]) {
    assert.equal(JSON.stringify(result).includes("新人欢迎歌曲"), false);
    assert.equal(JSON.stringify(result).includes("控制台内部说明"), false);
  }
});

test("offering song and notification slide templates render content without classification metadata", async () => {
  const offering = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "songTitle",
      songId: "offering-song"
    },
    resources: {
      songs: [{
        id: "offering-song",
        title: "奉献诗歌",
        type: "奉献歌曲",
        tag: "奉献",
        lyrics: ["甘心乐意献上"]
      }]
    }
  });
  const notification = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "slide",
      slideIndex: 0
    },
    resources: {
      slides: [{
        id: "notice-slide",
        type: "通知公告",
        category: "固定模板",
        title: "聚会通知",
        content: "聚会将在七点开始"
      }]
    }
  });

  assert.deepEqual(offering.renderResult.nodes.map((node) => node.props.text), ["奉献诗歌"]);
  assert.deepEqual(notification.renderResult.nodes.map((node) => node.props.text), [
    "聚会通知",
    "聚会将在七点开始"
  ]);
  assert.equal(JSON.stringify(offering).includes("奉献歌曲"), false);
  assert.equal(JSON.stringify(notification).includes("通知公告"), false);
  assert.equal(JSON.stringify(notification).includes("固定模板"), false);
});

test("legacy slide shadow preserves committed snapshot instead of following edited resources", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "slide",
      slideIndex: 0,
      snapshot: {
        mode: "slide",
        page: {
          id: "slide-1",
          title: "Committed title",
          content: "Committed content"
        }
      }
    },
    resources: {
      slides: [
        {
          id: "slide-1",
          title: "Edited title",
          content: "Edited content"
        }
      ]
    }
  });

  assert.deepEqual(result.sceneRequest, {
    kind: "legacySnapshot",
    mode: "slide",
    snapshot: {
      mode: "slide",
      page: {
        id: "slide-1",
        title: "Committed title",
        content: "Committed content"
      }
    }
  });
  assert.deepEqual(result.renderResult.nodes.map((node) => node.props.text), [
    "Committed title",
    "Committed content"
  ]);
});

test("program and preview store outputs use different scene requests from the same store and remain independent", async () => {
  const store = createProjectionStore({
    resources: {
      songs: [
        {
          id: "song-1",
          lyricPages: [{ lines: ["Preview lyric"] }]
        }
      ],
      slideGroups: [
        {
          id: "group-1",
          pages: [{ id: "slide-1", title: "Program title", content: "Program content" }]
        }
      ]
    }
  });

  store.dispatch(setPreviewSceneRequest({ kind: "lyric", songId: "song-1", pageIndex: 0 }));
  store.dispatch(setProgramSceneRequest({ kind: "slide", slideId: "slide-1" }));

  const previewResult = await renderProjectionStoreOutput({ source: "preview", store });
  const programResult = await renderProjectionStoreOutput({ source: "program", store });

  assert.deepEqual(previewResult.sceneRequest, {
    kind: "lyric",
    songId: "song-1",
    pageIndex: 0
  });
  assert.deepEqual(programResult.sceneRequest, {
    kind: "slide",
    slideId: "slide-1"
  });
  assert.equal(previewResult.snapshot.source, "preview");
  assert.equal(programResult.snapshot.source, "program");
  assert.equal(previewResult.renderResult.nodes[0].kind, "lyric");
  assert.equal(programResult.renderResult.nodes[0].props.text, "Program title");
  assert.notEqual(previewResult.snapshot.renderId, programResult.snapshot.renderId);
});

test("unknown legacy state degrades to a blank render result without throw", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "not-a-real-mode",
      nested: {
        ignored: true
      }
    }
  });

  assert.deepEqual(result.sceneRequest, { kind: "blank" });
  assert.equal(result.snapshot.scene.kind, "blank");
  assert.deepEqual(result.renderResult.nodes, []);
});

test("projection source is normalized to program instead of creating an independent scene request", async () => {
  const result = await renderLegacyProjectionOutput({
    source: "projection",
    legacyState: {
      mode: "blank"
    }
  });

  assert.equal(result.snapshot.source, "program");
  assert.equal(result.renderResult.source, "program");
});

test("projection recovery reuses latest program render without stage recomputation", async () => {
  let computeCount = 0;
  const stageEngine = {
    compute({ source }) {
      computeCount += 1;

      return Object.freeze({
        version: computeCount,
        renderId: `program-recovery-${computeCount}`,
        timestamp: computeCount,
        source,
        stage: Object.freeze({ width: 1920, height: 1080 }),
        scene: Object.freeze({
          kind: "blank",
          request: Object.freeze({ kind: "blank" }),
          safeArea: Object.freeze({}),
          nodes: Object.freeze([])
        })
      });
    }
  };
  const renderScheduler = createGlobalRenderScheduler({
    render(snapshot) {
      return {
        renderId: snapshot.renderId,
        source: snapshot.source,
        nodes: []
      };
    }
  });

  assert.equal(recoverProjectionMirrorOutput({ renderScheduler }), null);

  const programOutput = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "blank"
    },
    stageEngine,
    renderScheduler
  });
  const recoveredOutput = recoverProjectionMirrorOutput({ renderScheduler });

  assert.equal(computeCount, 1);
  assert.equal(recoveredOutput.source, "program");
  assert.equal(recoveredOutput.snapshot, programOutput.snapshot);
  assert.equal(recoveredOutput.renderResult, programOutput.renderResult);
  assert.equal(computeCount, 1);
});

test("default runtime instances are shared across adapter calls", async () => {
  const firstResult = await renderLegacyProjectionOutput({
    source: "program",
    legacyState: {
      mode: "blank"
    }
  });
  const secondResult = await renderLegacyProjectionOutput({
    source: "preview",
    legacyState: {
      mode: "blank"
    }
  });

  assert.equal(secondResult.snapshot.version, firstResult.snapshot.version + 1);
  assert.notEqual(firstResult.snapshot.renderId, secondResult.snapshot.renderId);
});

test("legacy resources are cloned into json-safe v5 runtime state", () => {
  const cyclicSong = {
    id: "song-1",
    lyricPages: [{ lines: ["Safe"] }],
    handler: () => "ignored"
  };
  cyclicSong.self = cyclicSong;

  const state = createRuntimeStateFromLegacyResources({
    songs: [cyclicSong],
    slideGroups: undefined,
    slides: [{ id: "slide-1", title: "Notice", unsafe: Symbol("ignored") }],
    styles: {
      globalSafeArea: {
        top: NaN
      }
    }
  });

  assert.deepEqual(state, {
    resources: {
      songs: [
        {
          id: "song-1",
          lyricPages: [{ lines: ["Safe"] }]
        }
      ],
      slideGroups: [],
      slides: [{ id: "slide-1", title: "Notice" }]
    },
    styles: {
      globalSafeArea: {
        top: null
      }
    }
  });
  assert.doesNotThrow(() => JSON.stringify(state));
});

test("legacy scene request mapping uses safe values for supported modes", () => {
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "countdown",
      countdownSettings: {
        label: "Starts soon",
        remainingSeconds: 90
      }
    }),
    {
      kind: "countdown",
      label: "Starts soon",
      secondsRemaining: 90
    }
  );
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "slide",
      slideIndex: 3,
      snapshot: {
        page: {
          id: "slide-3"
        }
      }
    }),
    {
      kind: "legacySnapshot",
      mode: "slide",
      snapshot: {
        page: {
          id: "slide-3"
        }
      }
    }
  );
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "songTitle",
      songId: "song-1",
    }),
    {
      kind: "songTitle",
      songId: "song-1"
    }
  );
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "songTitle",
      songId: "song-1",
      externalSong: {
        title: "External title"
      },
    }),
    {
      kind: "legacySnapshot",
      mode: "songTitle",
      snapshot: {
        song: {
          title: "External title"
        }
      }
    }
  );
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "songTitle",
      songId: "song-1",
      snapshot: {
        song: {
          title: "Song title"
        }
      }
    }),
    {
      kind: "legacySnapshot",
      mode: "songTitle",
      snapshot: {
        song: {
          title: "Song title"
        }
      }
    }
  );
  assert.deepEqual(
    legacyProjectionStateToSceneRequest({
      mode: "slideGroupTitle",
      slideIndex: 0,
      snapshot: {
        groupTitle: "Group title"
      }
    }),
    {
      kind: "slide",
      slideIndex: 0
    }
  );
});

test("adapter helpers are exported from the v5 public index", () => {
  assert.equal(exportedCreateRuntimeStateFromLegacyResources, createRuntimeStateFromLegacyResources);
  assert.equal(exportedLegacyProjectionStateToSceneRequest, legacyProjectionStateToSceneRequest);
  assert.equal(exportedRecoverProjectionMirrorOutput, recoverProjectionMirrorOutput);
  assert.equal(exportedRenderLegacyProjectionOutput, renderLegacyProjectionOutput);
  assert.equal(exportedRenderProjectionStoreOutput, renderProjectionStoreOutput);
});

test("runtime adapter source contains no browser or layout measurement dependencies", async () => {
  const source = await readFile(new URL("./projectionRuntimeAdapter.js", import.meta.url), "utf8");

  for (const forbiddenReference of [
    "document",
    "window",
    "ResizeObserver",
    "getBoundingClientRect"
  ]) {
    assert.equal(
      source.includes(forbiddenReference),
      false,
      `adapter source should not reference ${forbiddenReference}`
    );
  }
});
