import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "@babel/parser";

const dockSource = readFileSync(
  new URL("./LyricsControlDock.jsx", import.meta.url),
  "utf8"
);

function getClassName(node) {
  const attribute = node.openingElement.attributes.find(
    (item) => item.type === "JSXAttribute" && item.name?.name === "className"
  );
  return attribute?.value?.type === "StringLiteral" ? attribute.value.value : "";
}

function walk(node, ancestors, visit) {
  if (!node || typeof node !== "object") return;

  visit(node, ancestors);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      value.forEach((child) => walk(child, [...ancestors, node], visit));
    } else if (value && typeof value === "object" && value.type) {
      walk(value, [...ancestors, node], visit);
    }
  }
}

test("background rhythm panel is a sibling of the voice follow card", () => {
  const ast = parse(dockSource, { sourceType: "module", plugins: ["jsx"] });
  let rhythmAncestors = null;

  walk(ast, [], (node, ancestors) => {
    if (
      node.type === "JSXElement" &&
      node.openingElement.name.type === "JSXIdentifier" &&
      node.openingElement.name.name === "RhythmSettingsPanel"
    ) {
      rhythmAncestors = ancestors;
    }
  });

  assert.ok(rhythmAncestors, "RhythmSettingsPanel should be rendered in LyricsControlDock");
  assert.equal(
    rhythmAncestors.some(
      (node) => node.type === "JSXElement" && getClassName(node).split(/\s+/).includes("voice-follow-card")
    ),
    false,
    "RhythmSettingsPanel must not be nested inside the voice follow card"
  );
});
