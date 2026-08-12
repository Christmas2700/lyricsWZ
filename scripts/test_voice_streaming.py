import unittest

from scripts.voice_streaming import (
    StreamingVoiceSegmenter,
    is_hotword_compatibility_error,
    normalize_hotwords,
)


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
            normalize_hotwords(
                ["[unk]", " 恩典 ", "恩典", "主爱", "a"],
                max_items=2,
                max_chars=4,
            ),
            ["恩典", "主爱"],
        )

    def test_hotword_compatibility_errors_are_detected_narrowly(self):
        self.assertTrue(
            is_hotword_compatibility_error(
                TypeError("generate() got an unexpected keyword argument 'hotword'")
            )
        )
        self.assertFalse(
            is_hotword_compatibility_error(RuntimeError("model inference failed"))
        )


if __name__ == "__main__":
    unittest.main()
