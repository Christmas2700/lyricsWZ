from collections import deque


def normalize_hotwords(grammar, max_items=64, max_chars=800):
    normalized = []
    seen = set()
    total_chars = 0

    for item in grammar or []:
        phrase = str(item or "").strip()
        if not phrase or phrase == "[unk]" or len(phrase) < 2 or phrase in seen:
            continue
        if len(normalized) >= max_items or total_chars + len(phrase) > max_chars:
            break
        normalized.append(phrase)
        seen.add(phrase)
        total_chars += len(phrase)

    return normalized


def is_hotword_compatibility_error(error):
    message = str(error or "").lower()
    return "hotword" in message and any(
        marker in message for marker in ("unsupported", "unexpected", "keyword")
    )


class StreamingVoiceSegmenter:
    def __init__(
        self,
        *,
        sample_rate=16000,
        pre_roll_ms=300,
        end_silence_ms=400,
        min_segment_ms=500,
        max_segment_ms=6000,
        onset_chunks=2,
        min_speech_rms=120,
        noise_multiplier=2.5,
    ):
        self.sample_rate = max(1, int(sample_rate))
        self.pre_roll_samples = self._samples_for_ms(pre_roll_ms)
        self.end_silence_samples = self._samples_for_ms(end_silence_ms)
        self.min_segment_samples = self._samples_for_ms(min_segment_ms)
        self.max_segment_samples = self._samples_for_ms(max_segment_ms)
        self.onset_chunks = max(1, int(onset_chunks))
        self.min_speech_rms = max(0.0, float(min_speech_rms))
        self.noise_multiplier = max(1.0, float(noise_multiplier))
        self.noise_floor = 0.0
        self._pre_roll = deque()
        self._pre_roll_sample_count = 0
        self._active_chunks = []
        self._active_sample_count = 0
        self._trailing_silence_samples = 0
        self._speech_onset_count = 0
        self._active = False

    def _samples_for_ms(self, milliseconds):
        return max(1, int(self.sample_rate * max(0, int(milliseconds)) / 1000))

    def _speech_threshold(self):
        return max(self.min_speech_rms, self.noise_floor * self.noise_multiplier)

    def _update_noise_floor(self, rms):
        if self.noise_floor <= 0:
            self.noise_floor = rms
        else:
            self.noise_floor = self.noise_floor * 0.95 + rms * 0.05

    def _append_pre_roll(self, chunk, sample_count):
        self._pre_roll.append((chunk, sample_count))
        self._pre_roll_sample_count += sample_count
        while self._pre_roll and self._pre_roll_sample_count > self.pre_roll_samples:
            _old_chunk, old_sample_count = self._pre_roll.popleft()
            self._pre_roll_sample_count -= old_sample_count

    def _remember_tail(self, chunks):
        self._pre_roll.clear()
        self._pre_roll_sample_count = 0
        for chunk, sample_count in reversed(chunks):
            if self._pre_roll_sample_count >= self.pre_roll_samples:
                break
            self._pre_roll.appendleft((chunk, sample_count))
            self._pre_roll_sample_count += sample_count

    def _finish_segment(self):
        completed = list(self._active_chunks)
        self._remember_tail(completed)
        self._active_chunks = []
        self._active_sample_count = 0
        self._trailing_silence_samples = 0
        self._speech_onset_count = 0
        self._active = False
        return [[chunk for chunk, _sample_count in completed]]

    def push(self, chunk, sample_count, rms):
        sample_count = max(0, int(sample_count))
        rms = max(0.0, float(rms))
        if sample_count == 0:
            return []

        is_speech = rms >= self._speech_threshold()
        if not self._active:
            self._append_pre_roll(chunk, sample_count)
            if is_speech:
                self._speech_onset_count += 1
            else:
                self._speech_onset_count = 0
                self._update_noise_floor(rms)

            if self._speech_onset_count < self.onset_chunks:
                return []

            self._active = True
            self._active_chunks = list(self._pre_roll)
            self._active_sample_count = sum(count for _item, count in self._active_chunks)
            self._pre_roll.clear()
            self._pre_roll_sample_count = 0
            self._trailing_silence_samples = 0
        else:
            self._active_chunks.append((chunk, sample_count))
            self._active_sample_count += sample_count
            if is_speech:
                self._trailing_silence_samples = 0
            else:
                self._trailing_silence_samples += sample_count

        if self._active_sample_count >= self.max_segment_samples:
            return self._finish_segment()
        if (
            self._active_sample_count >= self.min_segment_samples
            and self._trailing_silence_samples >= self.end_silence_samples
        ):
            return self._finish_segment()
        return []

    def flush(self):
        if self._active and self._active_sample_count >= self.min_segment_samples:
            return self._finish_segment()
        self._active_chunks = []
        self._active_sample_count = 0
        self._trailing_silence_samples = 0
        self._speech_onset_count = 0
        self._active = False
        return []
