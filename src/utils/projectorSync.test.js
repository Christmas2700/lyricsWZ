import test from "node:test";
import assert from "node:assert/strict";

import {
  commitProjectorProgramState,
  createProjectorPayload,
  submitProjectorProgramState
} from "./projectorSync.js";

test("createProjectorPayload deep clones nested projection data and merges extras", () => {
  const programState = {
    mode: "lyric",
    lyricLines: ["第一句", "第二句"],
    rhythmSettings: {
      enabled: true,
      mode: "pulse",
      speed: 1.5
    },
    snapshot: {
      renderedAt: 123,
      song: {
        id: "song-1",
        title: "测试诗歌"
      }
    }
  };

  const payload = createProjectorPayload(programState, {
    showCountdownOverlay: true,
    music: {
      isPlaying: true
    }
  });

  assert.notStrictEqual(payload, programState);
  assert.notStrictEqual(payload.snapshot, programState.snapshot);
  assert.notStrictEqual(payload.snapshot.song, programState.snapshot.song);
  assert.notStrictEqual(payload.lyricLines, programState.lyricLines);
  assert.notStrictEqual(payload.rhythmSettings, programState.rhythmSettings);
  assert.equal(payload.showCountdownOverlay, true);
  assert.equal(payload.music.isPlaying, true);

  payload.snapshot.song.title = "已修改";
  payload.lyricLines[0] = "已修改";
  payload.music.isPlaying = false;
  payload.rhythmSettings.speed = 3;

  assert.equal(programState.snapshot.song.title, "测试诗歌");
  assert.equal(programState.lyricLines[0], "第一句");
  assert.equal(programState.rhythmSettings.speed, 1.5);
});

test("commitProjectorProgramState applies locally and sends a separate immediate IPC payload", () => {
  const programState = {
    mode: "slide",
    slideIndex: 2,
    snapshot: {
      renderedAt: 456,
      slide: {
        id: "slide-2",
        title: "欢迎"
      }
    }
  };
  const localStates = [];
  const sentPayloads = [];
  const logCalls = [];

  const committedState = commitProjectorProgramState(programState, {
    applyProgramState: (nextState) => {
      localStates.push(nextState);
    },
    sendProjectorState: (payload) => {
      sentPayloads.push(payload);
    },
    extras: {
      showCountdownOverlay: false
    },
    performanceNow: () => 12.5,
    dateNow: () => 789,
    logger: {
      log: (...args) => logCalls.push(args)
    }
  });

  assert.equal(localStates.length, 1);
  assert.equal(sentPayloads.length, 1);
  assert.notStrictEqual(committedState, programState);
  assert.notStrictEqual(localStates[0], sentPayloads[0]);
  assert.deepEqual(localStates[0], programState);
  assert.equal(sentPayloads[0].showCountdownOverlay, false);
  assert.equal(logCalls[0][0], "[projector latency commit]");
  assert.equal(logCalls[0][1].mode, "slide");
  assert.equal(logCalls[0][1].sentAt, 12.5);
  assert.equal(logCalls[0][1].id, 456);
  assert.equal(logCalls[1][0], "[projector latency send ipc]");
  assert.equal(logCalls[1][1].mode, "slide");

  sentPayloads[0].snapshot.slide.title = "已修改";

  assert.equal(localStates[0].snapshot.slide.title, "欢迎");
  assert.equal(programState.snapshot.slide.title, "欢迎");
});

test("submitProjectorProgramState applies program state only after main-process success", async () => {
  const events = [];
  const state = { mode: "lyric", lyricLines: ["主恩典"] };

  const result = await submitProjectorProgramState(state, {
    submitProjection: async (payload) => {
      events.push(["submit", payload.mode]);
      return { success: true };
    },
    applyProgramState: (nextState) => events.push(["apply", nextState.mode])
  });

  assert.deepEqual(result, { success: true });
  assert.deepEqual(events, [["submit", "lyric"], ["apply", "lyric"]]);
});

test("submitProjectorProgramState preserves program state when main process rejects", async () => {
  let applyCalls = 0;
  const failure = {
    success: false,
    code: "NO_SECOND_DISPLAY",
    message: "未检测到第二显示器，请连接投影设备后重试。"
  };

  const result = await submitProjectorProgramState({ mode: "slide" }, {
    submitProjection: async () => failure,
    applyProgramState: () => {
      applyCalls += 1;
    }
  });

  assert.deepEqual(result, failure);
  assert.equal(applyCalls, 0);
});

test("submitProjectorProgramState does not apply a superseded projection intent", async () => {
  let applyCalls = 0;
  const superseded = {
    success: false,
    code: "PROJECTION_SUPERSEDED",
    message: "投影请求已被较新的人工操作覆盖。"
  };

  const result = await submitProjectorProgramState({ mode: "lyric" }, {
    extras: {
      controlSource: "voice",
      projectionIntentId: 11
    },
    submitProjection: async (payload) => {
      assert.equal(payload.controlSource, "voice");
      assert.equal(payload.projectionIntentId, 11);
      return superseded;
    },
    applyProgramState: () => {
      applyCalls += 1;
    }
  });

  assert.deepEqual(result, superseded);
  assert.equal(applyCalls, 0);
});
