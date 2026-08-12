export function shouldSkipRenderNodeUpdate(previousProps, nextProps) {
  const previousNodeId = normalizeText(previousProps?.node?.id);
  const nextNodeId = normalizeText(nextProps?.node?.id);
  if (!previousNodeId || previousNodeId !== nextNodeId) return false;

  return isEditingNode(previousProps) && isEditingNode(nextProps);
}

export function createEditableTextMarkup(props, kind) {
  const editableText = isRecord(props?.editableText)
    ? props.editableText.text
    : kind === "lyric"
      ? normalizeTextArray(props?.lines).join("\n")
      : props?.text;
  return escapeHtml(normalizeText(editableText)).replace(/\n/g, "<br>");
}

function isEditingNode(renderNodeProps) {
  const nodeId = normalizeText(renderNodeProps?.node?.id);
  const interaction = renderNodeProps?.nodeInteraction;
  return interaction?.enabled === true
    && normalizeText(interaction.editingNodeId) === nodeId;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeTextArray(value) {
  return Array.isArray(value)
    ? value.map((item) => normalizeText(item)).filter((item) => item.length > 0)
    : [];
}

function normalizeText(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
