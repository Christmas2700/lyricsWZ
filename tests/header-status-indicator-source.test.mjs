import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const shellSource = fs.readFileSync(path.join(root, "src/v5/ui/V5AppShell.jsx"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "src/App.css"), "utf8");
const componentPath = path.join(root, "src/v5/ui/components/StatusIndicator.jsx");

test("console header keeps voice and save indicators while projection becomes the top Dock switch", () => {
  assert.equal(fs.existsSync(componentPath), true, "StatusIndicator component should exist");
  assert.match(shellSource, /import StatusIndicator from "\.\/components\/StatusIndicator\.jsx";/);

  const headerStart = shellSource.indexOf('<div className="header-status">');
  const headerEnd = shellSource.indexOf("</header>", headerStart);
  const headerSource = shellSource.slice(headerStart, headerEnd);

  assert.equal((headerSource.match(/<StatusIndicator\b/g) || []).length, 2);
  assert.match(headerSource, /projectionIndicator\.label/);
  assert.match(headerSource, /title=\{projectionIndicator\.detail\}/);
  assert.match(headerSource, /projection-switch-control/);
  assert.match(headerSource, /label=\{voiceStatus\.label\}/);
  assert.match(headerSource, /label=\{`\u4fdd\u5b58\u72b6\u6001：\$\{saveStatusText\}`\}/);
  assert.doesNotMatch(headerSource, /projection-connection-indicator/);
  assert.doesNotMatch(headerSource, /className=\{`projection-status/);
});

test("shared indicator and header projection mode expose one coordinated visual contract", () => {
  assert.match(cssSource, /\.status-indicator\s*\{/);
  assert.match(cssSource, /\.status-indicator__dot\s*\{/);
  assert.match(cssSource, /\.status-indicator--normal/);
  assert.match(cssSource, /\.status-indicator--warning/);
  assert.match(cssSource, /\.status-indicator--error/);
  assert.match(cssSource, /\.status-indicator__detail/);
  const componentSource = fs.readFileSync(componentPath, "utf8");
  assert.match(componentSource, /onClick/);
  assert.match(componentSource, /status-indicator__detail/);
  assert.match(componentSource, /aria-expanded/);
  assert.match(cssSource, /\.header-status \.projection-status\s*\{/);
});
