# Accented Voice Recognition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve offline SenseVoice recognition and lyric following for accented, connected, and lightly reverberant Chinese speech without replacing the model or changing unrelated application architecture.

**Architecture:** Add a dependency-free streaming endpoint segmenter and hotword normalizer beside the SenseVoice worker, then feed its completed speech segments and bounded current-song context into FunASR. Pass the already-computed lyric matching threshold into the existing decision engine so recognition and auto-follow use one confidence contract while retaining repeat-confirmation and protected-jump safeguards.

**Tech Stack:** Python 3 `unittest`, FunASR/SenseVoice, Electron CommonJS IPC, React, Node.js built-in test runner

---

## File map

- Create `scripts/voice_streaming.py`: pure streaming segmentation and hotword normalization logic with no FunASR or sound-device imports.
- Create `scripts/test_voice_streaming.py`: deterministic unit tests for segmentation and context limits.
- Modify `scripts/sensevoice_worker.py`: consume the segmenter, accept song-context commands, and pass bounded hotwords to recognition.
- Modify `electron/main.cjs`: send existing grammar updates to SenseVoice instead of discarding them.
- Modify `src/v5/voice/voiceFollowDecision.js`: accept a bounded per-recognition minimum confidence.
- Modify `src/v5/voice/voiceFollowDecision.test.js`: lock default and explicit-threshold behavior.
- Modify `src/v5/ui/V5AppShell.jsx`: pass `effectiveThreshold` into the decision input.

### Task 1: Streaming endpoint segmentation and context normalization

**Files:**
- Create: `scripts/test_voice_streaming.py`
- Create: `scripts/voice_streaming.py`

- [ ] **Step 1: Write failing segmentation and context tests**

```python
import unittest

from scripts.voice_streaming import StreamingVoiceSegmenter, normalize_hotwords


class StreamingVoiceSegmenterTest(unittest.TestCase):
    def make_segmenter(self):
        return StreamingVoiceSegmenter(
            sample_rate=1000,
            pre_roll_ms=200,
            end_silence_ms=200,
            min_segment_ms=200,
            max_segment_ms=800,
            onset_chunks=1,
            min_speech_rms=100,
        )

    def test_silence_does_not_emit(self):
        segmenter = self.make_segmenter()
        self.assertEqual(segmenter.push("silence", 100, 20), [])
        self.assertEqual(segmenter.flush(), [])

    def test_speech_keeps_preroll_and_ends_after_trailing_silence(self):
        segmenter = self.make_segmenter()
        segmenter.push("pre", 100, 20)
        segmenter.push("speech-1", 100, 300)
        segmenter.push("speech-2", 100, 300)
        self.assertEqual(segmenter.push("tail-1", 100, 20), [])
        self.assertEqual(
            segmenter.push("tail-2", 100, 20),
            [["pre", "speech-1", "speech-2", "tail-1", "tail-2"]],
        )

    def test_max_duration_forces_a_segment(self):
        segmenter = self.make_segmenter()
        emitted = []
        for index in range(8):
            emitted.extend(segmenter.push(f"speech-{index}", 100, 300))
        self.assertEqual(len(emitted), 1)
        self.assertEqual(len(emitted[0]), 8)

    def test_hotwords_are_deduplicated_and_bounded(self):
        self.assertEqual(
            normalize_hotwords(["[unk]", " 恩典 ", "恩典", "主爱", "a"], max_items=2, max_chars=4),
            ["恩典", "主爱"],
        )
```

- [ ] **Step 2: Run tests and verify RED**

Run: `/usr/bin/python3 -m unittest scripts/test_voice_streaming.py -v`

Expected: FAIL with `ModuleNotFoundError: No module named 'voice_streaming'`.

- [ ] **Step 3: Implement the minimal pure module**

Implement `normalize_hotwords(grammar, max_items=64, max_chars=800)` to remove `[unk]`, one-character entries, duplicates, and entries beyond both bounds. Implement `StreamingVoiceSegmenter.push(chunk, sample_count, rms)` with adaptive noise-floor tracking, pre-roll, onset confirmation, trailing-silence completion, and maximum-duration completion; implement `flush()` for shutdown/test completion.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `/usr/bin/python3 -m unittest scripts/test_voice_streaming.py -v`

Expected: 4 tests PASS.

### Task 2: Integrate segmentation and song context into SenseVoice

**Files:**
- Modify: `scripts/test_voice_streaming.py`
- Modify: `scripts/voice_streaming.py`
- Modify: `scripts/sensevoice_worker.py`
- Modify: `electron/main.cjs:1785-1903`

- [ ] **Step 1: Add failing tests for hotword compatibility fallback detection**

Extend the Python tests to import `is_hotword_compatibility_error` and prove it returns true for an unexpected `hotword` keyword error, but false for an unrelated model inference error.

- [ ] **Step 2: Run tests and verify RED**

Run: `/usr/bin/python3 -m unittest scripts/test_voice_streaming.py -v`

Expected: FAIL with `ImportError` because `is_hotword_compatibility_error` does not exist yet.

- [ ] **Step 3: Complete bounded context behavior and worker integration**

Add `is_hotword_compatibility_error(error)` to `voice_streaming.py`; it must only classify errors whose message mentions `hotword` together with `unsupported`, `unexpected`, or `keyword`. Update `sensevoice_worker.py` to:

```python
from voice_streaming import StreamingVoiceSegmenter, normalize_hotwords

segmenter = StreamingVoiceSegmenter(sample_rate=SAMPLE_RATE)
current_hotwords = []
current_song_title = ""
```

Handle `updateGrammar` commands by normalizing at most 64 phrases/800 characters, store the song title, and emit an updated status. Replace the fixed-length buffer with `segmenter.push(chunk, len(chunk), rms)`, concatenate each emitted chunk list, and call `model.generate(..., hotword=" ".join(current_hotwords))` only when context exists. If the runtime reports hotword as unsupported, log once and retry that segment without the optional argument.

Remove the SenseVoice early returns in `sendVoiceGrammarToWorker` and `voice:update-grammar` so the existing IPC payload reaches either worker. Keep Vosk behavior unchanged.

- [ ] **Step 4: Run focused verification**

Run:

```bash
/usr/bin/python3 -m unittest scripts/test_voice_streaming.py -v
/usr/bin/python3 -m py_compile scripts/voice_streaming.py scripts/sensevoice_worker.py
node --check electron/main.cjs
```

Expected: all Python tests PASS and both syntax checks exit 0.

### Task 3: Unify lyric-match and auto-follow confidence

**Files:**
- Modify: `src/v5/voice/voiceFollowDecision.test.js`
- Modify: `src/v5/voice/voiceFollowDecision.js`
- Modify: `src/v5/ui/V5AppShell.jsx:7722-7740`

- [ ] **Step 1: Write failing decision-engine tests**

```javascript
test("an explicit singing threshold allows a repeated accented match below 0.60", () => {
  const first = evaluateVoiceFollowDecision(input({
    confidence: 0.48,
    minimumConfidence: 0.45,
  }));
  const second = evaluateVoiceFollowDecision(input({
    confidence: 0.48,
    minimumConfidence: 0.45,
    previousCandidate: first.nextCandidate,
  }));

  assert.equal(first.decision, VOICE_FOLLOW_DECISIONS.CONFIRM);
  assert.equal(second.decision, VOICE_FOLLOW_DECISIONS.ADVANCE);
});

test("an invalid explicit threshold falls back to 0.60", () => {
  const result = evaluateVoiceFollowDecision(input({
    confidence: 0.59,
    minimumConfidence: 0.1,
  }));
  assert.equal(result.decision, VOICE_FOLLOW_DECISIONS.IGNORE);
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test src/v5/voice/voiceFollowDecision.test.js`

Expected: the explicit singing-threshold test FAILS because confidence below 0.60 is ignored.

- [ ] **Step 3: Implement the bounded confidence contract**

In `evaluateVoiceFollowDecision`, derive `minimumConfidence` from `input.minimumConfidence` only when it is within 0.35–0.9; otherwise use 0.6. Replace the fixed `confidence < 0.6` guard with `confidence < minimumConfidence`. In `V5AppShell`, add `minimumConfidence: effectiveThreshold` to `decisionInput`.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test src/v5/voice/voiceFollowDecision.test.js`

Expected: all decision tests PASS.

### Task 4: Full verification and Electron regression

**Files:**
- Verify all files listed above without unrelated edits.

- [ ] **Step 1: Run automated verification**

Run:

```bash
/usr/bin/python3 -m unittest scripts/test_voice_streaming.py -v
npm test
npm run build
git diff --check
```

Expected: all tests PASS, Vite build succeeds, and diff check is clean.

- [ ] **Step 2: Start the required Electron app**

Run: `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`

Expected: the Electron control console opens, SenseVoice reaches ready/running state, and no worker syntax/import error appears.

- [ ] **Step 3: Verify behavior in Electron**

Confirm current-song context updates reach the running SenseVoice worker; microphone input produces recognition results; medium/low accented fuzzy matches require confirmation rather than being unconditionally discarded; main interface, rhythm background, Preview, Projection, dual-screen status, Dock interactions, split-bar dragging, lyric paging, and black blank projection remain operable.

- [ ] **Step 4: Review final scope**

Run: `git status --short` and `git diff -- scripts/voice_streaming.py scripts/test_voice_streaming.py scripts/sensevoice_worker.py electron/main.cjs src/v5/voice/voiceFollowDecision.js src/v5/voice/voiceFollowDecision.test.js src/v5/ui/V5AppShell.jsx`

Expected: only the planned voice-related hunks are attributable to this task; pre-existing unrelated working-tree changes remain untouched.
