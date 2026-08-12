import { synchronizeLegacyProjectionElements } from "./projectionElements.js";

const PROJECT_SETTING_KEYS = [
  "backgroundType",
  "blankBackgroundMode",
  "displayStyle",
  "showSongTitlePage",
  "showSongTitleOnSelect",
  "showSongTagOnTitlePage",
  "showNextLyric",
  "lyricsLinesPerScreen",
  "slideDisplayMode",
  "rhythmSettings",
  "autoFollowEnabled",
  "voiceFollowMode",
  "voiceFollowAutoMode",
  "minimumStayTime",
  "songEndPendingDuration",
  "matchThreshold",
  "reverbToleranceEnabled",
  "voiceLanguageMode",
  "useSongVoiceGrammar",
  "singingToleranceEnabled",
  "singingMatchThreshold",
  "partialConfirmCount",
  "recognitionBufferSeconds",
  "minAutoProjectIntervalMs",
  "voiceBlockSize",
  "voiceRecognitionModel",
  "voiceInputMode",
  "selectedMixerInputDeviceIndex",
  "nextLineAdvanceMs",
  "consecutiveConfirmCount",
  "outputSettings"
];

function copyDefined(target, source, keys) {
  for (const key of keys) {
    if (source[key] !== undefined) {
      target[key] = source[key];
    }
  }
  return target;
}

function createPersistableCountdownSettings(settings = {}) {
  return copyDefined({}, settings, [
    "mode",
    "durationPreset",
    "customMinutes",
    "targetTime",
    "background"
  ]);
}

function createPersistableMusicState(music = {}) {
  return copyDefined({
    tracks: Array.isArray(music.tracks) ? music.tracks : []
  }, music, ["playMode", "volume", "outputTarget"]);
}

export function createPersistableWorkspaceState(workspaceState = {}) {
  const persisted = synchronizeLegacyProjectionElements({
    songs: Array.isArray(workspaceState.songs) ? workspaceState.songs : [],
    slideGroups: Array.isArray(workspaceState.slideGroups) ? workspaceState.slideGroups : [],
    slides: Array.isArray(workspaceState.slides) ? workspaceState.slides : [],
    countdownSettings: createPersistableCountdownSettings(workspaceState.countdownSettings),
    music: createPersistableMusicState(workspaceState.music)
  });

  return copyDefined(persisted, workspaceState, PROJECT_SETTING_KEYS);
}

function stableJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map(stableJsonValue);
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.keys(value)
    .sort()
    .reduce((result, key) => {
      if (value[key] !== undefined) {
        result[key] = stableJsonValue(value[key]);
      }
      return result;
    }, {});
}

function createSignatureWorkspaceState(workspaceState) {
  const persisted = createPersistableWorkspaceState(workspaceState);
  return {
    ...persisted,
    music: {
      ...persisted.music,
      tracks: persisted.music.tracks.map((track) => {
        const signatureTrack = { ...track };
        delete signatureTrack.duration;
        return signatureTrack;
      })
    }
  };
}

export function createProjectContentSignature(workspaceState = {}) {
  return JSON.stringify(stableJsonValue(createSignatureWorkspaceState(workspaceState)));
}
