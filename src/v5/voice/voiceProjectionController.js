export async function executeVoiceProjection(request, dependencies) {
  if (request.decision !== "ADVANCE") {
    return { status: "SKIPPED" };
  }

  if (!dependencies.isControlRevisionCurrent(request.controlRevision)) {
    return { status: "SUPERSEDED", reason: "Manual override" };
  }

  const result = await dependencies.projectMatchedLyric(request);
  if (result?.code === "PROJECTION_SUPERSEDED") {
    return {
      status: "SUPERSEDED",
      reason: result.message || "Manual override",
    };
  }
  if (result?.success !== true) {
    return {
      status: "FAILED",
      reason: result?.message || result?.code || "Projection failed",
    };
  }

  if (!dependencies.isControlRevisionCurrent(request.controlRevision)) {
    return { status: "SUPERSEDED", reason: "Manual override" };
  }

  dependencies.syncPreview(request, result.pagePayload);
  return { status: "SUCCESS", pagePayload: result.pagePayload };
}
