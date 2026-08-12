import { sanitizeJsonValue } from "../sceneNodes.js";

export function renderCountdownScene(snapshot) {
  const request = snapshot?.scene?.request ?? {};

  return [
    {
      id: "countdown",
      kind: "countdown",
      label: sanitizeJsonValue(request.label),
      secondsRemaining: sanitizeJsonValue(request.secondsRemaining)
    }
  ];
}
