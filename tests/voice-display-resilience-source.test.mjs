import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync(path.join(process.cwd(), "electron/main.cjs"), "utf8");

test("voice startup reports missing workers and mixer devices without spawning", () => {
  assert.match(source, /请选择调音台输入设备后再启动识别/);
  assert.match(source, /未找到离线语音识别 worker/);
  assert.match(source, /启动离线语音识别失败：\$\{error\.message\}/);
  assert.match(source, /voiceProcess = null/);
});

test("audio device enumeration degrades to a structured empty result", () => {
  assert.match(source, /voice:list-input-devices/);
  assert.match(source, /devices:\s*\[\]/);
  assert.match(source, /获取音频输入设备失败|解析音频输入设备列表失败/);
});

test("voice process cleanup supports stop and later restart", () => {
  assert.match(source, /function stopVoiceProcess/);
  assert.match(source, /voiceStopRequested = true/);
  assert.match(source, /voiceProcess\.kill/);
  assert.match(source, /app\.on\("before-quit"/);
});

test("projector refuses primary-display fallback and can be recreated after close", () => {
  assert.match(source, /const displayStatus = getProjectionDisplayStatus\(\)/);
  assert.match(source, /if \(!displayStatus\.connected \|\| displayStatus\.detectError\)/);
  assert.doesNotMatch(source, /externalDisplay \|\| primaryDisplay/);
  assert.match(source, /windowRef\.on\("closed"/);
  assert.match(source, /projectorWindow = null/);
  assert.match(source, /openProjectorWindowWithStandby\(standbyPayload\)/);
});

test("Vite SSR tests disable HMR sockets and contain no fixed websocket port", () => {
  const testFiles = fs.readdirSync(path.join(process.cwd(), "src"), { recursive: true })
    .filter((file) => String(file).endsWith(".test.js"));
  for (const relativePath of testFiles) {
    const testSource = fs.readFileSync(path.join(process.cwd(), "src", relativePath), "utf8");
    if (testSource.includes("createServer")) {
      assert.match(testSource, /hmr:\s*false/);
      assert.doesNotMatch(testSource, /24678/);
      assert.match(testSource, /await server\.close\(\)/);
    }
  }
});
