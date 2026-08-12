const GEOMETRY_KEYS = new Set(["x", "y", "width", "height", "centerX", "centerY"]);
const STRUCTURAL_KEYS = new Set(["id", "kind", "type", "style", "autoSize", "layerIndex", ...GEOMETRY_KEYS]);

export function mapSceneNodes(nodes = []) {
  if (!Array.isArray(nodes)) {
    return [];
  }

  return nodes.map((node, index) => createRenderNode(node, index));
}

export function createRenderNode(node, index = 0) {
  const safeNode = isRecord(node) ? node : {};
  const style = {
    ...sanitizeJsonRecord(safeNode.style),
    ...createGeometryStyle(safeNode),
    ...createLayerStyle(safeNode)
  };

  return {
    id: normalizeNodeId(safeNode.id, index),
    kind: normalizeNodeKind(safeNode),
    autoSize: safeNode.autoSize === true,
    props: createNodeProps(safeNode),
    style
  };
}

function createLayerStyle(node) {
  const layerIndex = Number(node?.layerIndex);
  return Number.isFinite(layerIndex) ? { zIndex: layerIndex } : {};
}

export function createGeometryStyle(node) {
  if (
    node?.kind === "image"
    && Number.isFinite(node?.centerX)
    && Number.isFinite(node?.centerY)
    && Number.isFinite(node?.width)
  ) {
    return {
      position: "absolute",
      left: `${node.centerX}px`,
      top: `${node.centerY}px`,
      width: `${node.width}px`,
      height: Number.isFinite(node.height) ? `${node.height}px` : "auto",
      transform: "translate(-50%, -50%)"
    };
  }

  if (
    node?.autoSize === true
    && Number.isFinite(node?.centerX)
    && Number.isFinite(node?.centerY)
  ) {
    return {
      position: "absolute",
      left: `${node.centerX}px`,
      top: `${node.centerY}px`,
      width: "max-content",
      height: "max-content",
      transform: "translate(-50%, -50%)"
    };
  }

  const style = {};

  if (hasAnyGeometry(node)) {
    style.position = "absolute";
  }

  if (Number.isFinite(node.x)) {
    style.left = `${node.x}px`;
  }

  if (Number.isFinite(node.y)) {
    style.top = `${node.y}px`;
  }

  if (Number.isFinite(node.width)) {
    style.width = `${node.width}px`;
  }

  if (Number.isFinite(node.height)) {
    style.height = `${node.height}px`;
  }

  return style;
}

export function sanitizeJsonRecord(value, seen = new WeakSet()) {
  if (!isRecord(value)) {
    return {};
  }

  if (seen.has(value)) {
    return {};
  }

  seen.add(value);

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      sanitizeJsonValue(nestedValue, seen)
    ])
  );
}

export function sanitizeJsonValue(value, seen = new WeakSet()) {
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return null;
    }

    seen.add(value);

    return value.map((item) => sanitizeJsonValue(item, seen));
  }

  if (isRecord(value)) {
    return sanitizeJsonRecord(value, seen);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  return null;
}

function createNodeProps(node) {
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !STRUCTURAL_KEYS.has(key))
      .map(([key, value]) => [key, sanitizeJsonValue(value)])
  );
}

function normalizeNodeId(id, index) {
  return typeof id === "string" && id.length > 0 ? id : `node-${index + 1}`;
}

function normalizeNodeKind(node) {
  if (typeof node.kind === "string" && node.kind.length > 0) {
    return node.kind;
  }

  if (typeof node.type === "string" && node.type.length > 0) {
    return node.type;
  }

  return "node";
}

function hasAnyGeometry(node) {
  return [...GEOMETRY_KEYS].some((key) => Number.isFinite(node[key]));
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
