import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");

test("renderer hydrates and subscribes to live projection display status", () => {
  assert.match(shellSource, /getProjectionDisplayStatus/);
  assert.match(shellSource, /onProjectionDisplayStatusChange/);
  assert.match(shellSource, /setProjectionDisplayStatus/);
  assert.match(shellSource, /detecting:\s*true/);
  assert.match(shellSource, /detectError:\s*null/);
  assert.match(shellSource, /connected:\s*false/);
  assert.match(shellSource, /displayInfo:\s*null/);
});

test("one availability guard protects projection entry points", () => {
  assert.match(shellSource, /async function commitProgramState\(/);
  assert.match(shellSource, /submitProjectorProgramState/);
  assert.match(shellSource, /window\.electronAPI\?\.submitProjection/);
  assert.match(shellSource, /acknowledgeProjectionApplied/);
  assert.match(shellSource, /showProjectionStatusDialog/);
  for (const functionName of [
    "projectSongTitle",
    "projectCountdown",
    "projectLyricPage",
    "projectSlide"
  ]) {
    assert.match(
      shellSource,
      new RegExp(`async\\s+function ${functionName}\\([^)]*\\)[\\s\\S]{0,2600}?await (?:commitProgramState|prepareCountdownProjection)\\(`),
      `${functionName} must await the shared transactional projection commit`
    );
  }
  assert.match(
    shellSource,
    /async function clearProjection\(\)[\s\S]{0,2600}?await window\.electronAPI\?\.showProjectionStandby/
  );
  assert.match(
    shellSource,
    /async function toggleProjectorWindow\(\)[\s\S]{0,2600}?openProjectorWindow/
  );
  assert.doesNotMatch(
    shellSource,
    /async function toggleProjectorWindow\(\)[\s\S]{0,2600}?commitProgramState\(programState\)/
  );
  assert.doesNotMatch(
    shellSource,
    /async function toggleProjectorWindow\(\)[\s\S]{0,1400}?getProjectionDisplayStatus\(\)/
  );
});

test("renderer commits output only after projection submit success and clears it on disconnect", () => {
  assert.match(shellSource, /const \[hasSuccessfulProjectionOutput, setHasSuccessfulProjectionOutput\]/);
  assert.match(shellSource, /const result = await submitProjectorProgramState/);
  assert.match(shellSource, /if \(result\?\.success === true\)[\s\S]{0,300}?setHasSuccessfulProjectionOutput\(true\)/);
  assert.match(shellSource, /if \(!status\.connected\)[\s\S]{0,200}?setHasSuccessfulProjectionOutput\(false\)/);
  assert.match(shellSource, /projectionDisplayStatus=\{projectionDisplayStatus\}/);
  assert.match(shellSource, /hasSuccessfulProjectionOutput=\{hasSuccessfulProjectionOutput\}/);
});

test("projection workspace keeps both panes and renders all connection empty states", () => {
  const workspaceSource = fs.readFileSync(
    path.join(root, "src/v5/ui/components/OutputWorkspace.jsx"),
    "utf8"
  );
  assert.match(workspaceSource, /Preview 预览/);
  assert.match(workspaceSource, /Projection 投影/);
  assert.match(workspaceSource, /正在检测投影屏幕/);
  assert.match(workspaceSource, /未连接投影屏幕/);
  assert.match(workspaceSource, /连接第二显示器后可发送投影内容/);
  assert.match(workspaceSource, /投影屏幕已连接，等待发送内容/);
  assert.match(workspaceSource, /showProjectionContent\s*\?\s*"正在输出"/);
});

test("top status area renders detecting, error, disconnected, and connected display details", () => {
  assert.match(shellSource, /projectionDisplayStatus\.detecting/);
  assert.match(shellSource, /projectionDisplayStatus\.detectError/);
  assert.match(shellSource, /projectionDisplayStatus\.connected/);
  assert.match(shellSource, /正在检测/);
  assert.match(shellSource, /显示器检测失败，请检查系统权限。/);
  assert.match(shellSource, /未连接投影屏幕/);
  assert.match(shellSource, /已连接第二屏/);
  assert.match(shellSource, /const displayInfo = projectionDisplayStatus\.displayInfo/);
  assert.match(shellSource, /displayInfo\?\.name/);
  assert.match(shellSource, /displayInfo\?\.width/);
  assert.match(shellSource, /displayInfo\?\.height/);
  assert.match(shellSource, /displayInfo\?\.x/);
  assert.match(shellSource, /displayInfo\?\.y/);
  assert.match(shellSource, /className={`projection-status \$\{projectionMode\}`}/);
});
