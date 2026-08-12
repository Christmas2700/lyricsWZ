import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("./FloatingWindow.jsx", import.meta.url), "utf8");

test("renders a non-modal dialog shell without a backdrop", () => {
  assert.match(source, /role="dialog"/);
  assert.doesNotMatch(source, /aria-modal/);
  assert.doesNotMatch(source, /modal-backdrop/);
});

test("starts movement only from the floating window title bar", () => {
  assert.match(source, /className="floating-window-header"/);
  assert.match(source, /onPointerDown=\{handleDragPointerDown\}/);
  assert.doesNotMatch(source, /floating-window-body[^>]+onPointerDown/);
});

test("tracks pointer movement globally and saves geometry at interaction end", () => {
  assert.match(source, /window\.addEventListener\("pointermove"/);
  assert.match(source, /window\.addEventListener\("pointerup"/);
  assert.match(source, /saveFloatingWindowGeometry/);
});

test("supports optional bottom-right resizing and click-to-front", () => {
  assert.match(source, /resizable &&/);
  assert.match(source, /floating-window-resize-handle/);
  assert.match(source, /onPointerDown=\{handleResizePointerDown\}/);
  assert.match(source, /onPointerDownCapture=\{bringToFront\}/);
  assert.match(source, /allocateFloatingWindowZIndex/);
  assert.match(source, /startPointerInteraction\(event, "resizing"\)/);
});

test("portals every floating window above parent stacking contexts", () => {
  assert.match(source, /import \{ createPortal \} from "react-dom"/);
  assert.match(source, /return createPortal\(/);
  assert.match(source, /document\.body/);
  assert.match(source, /"--floating-window-order": windowOrder/);
  assert.doesNotMatch(source, /\bzIndex\s*[,}]/);
});

test("reclamps open windows when the viewport changes", () => {
  assert.match(source, /window\.addEventListener\("resize"/);
  assert.match(source, /clampFloatingWindowGeometry/);
});
