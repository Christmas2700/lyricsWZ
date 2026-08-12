import json
import sys


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


emit({
    "type": "status",
    "stage": "starting",
    "status": "starting",
    "starting": True,
    "available": True,
    "running": False,
    "mode": "offline",
    "reason": "SenseVoice worker starting",
    "modelStatus": "SenseVoice worker starting",
    "recognitionModel": "sensevoice",
    "language": "zh",
})


import contextlib
import io
import pathlib
import queue
import re
import threading

from voice_streaming import (
    StreamingVoiceSegmenter,
    is_hotword_compatibility_error,
    normalize_hotwords,
)


SAMPLE_RATE = 16000
STREAM_BLOCKSIZE = 1600
MODEL_RELATIVE_PATH = pathlib.Path("models") / "SenseVoiceSmall"
MODEL_SENTINEL = "model.pt"
DEFAULT_SEGMENT_MS = 2500
MIN_SEGMENT_MS = 1600
MAX_SEGMENT_MS = 4000

TAG_PATTERN = re.compile(r"<\|[^|]+\|>")
EMOJI_PATTERN = re.compile(r"[\U0001F300-\U0001FAFF\U00002700-\U000027BF\U0001F1E6-\U0001F1FF]+")


def normalize_device_index(value):
    if value in (None, "", "default", "none", "null"):
        return None

    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def normalize_segment_ms(value):
    try:
        number = int(value)
    except (TypeError, ValueError):
        number = DEFAULT_SEGMENT_MS
    return max(MIN_SEGMENT_MS, min(MAX_SEGMENT_MS, number))


def build_status(
    reason,
    *,
    available,
    running,
    input_mode,
    input_device_index,
    input_device_name,
    stage="status",
    status="running",
    starting=None,
):
    return {
        "type": "status",
        "stage": stage,
        "status": status,
        "starting": (not running and available) if starting is None else starting,
        "available": available,
        "running": running,
        "mode": "offline",
        "reason": reason,
        "modelStatus": reason,
        "recognitionModel": "sensevoice",
        "language": "zh",
        "modelPath": MODEL_RELATIVE_PATH.as_posix(),
        "inputMode": input_mode,
        "inputDeviceIndex": input_device_index,
        "inputDeviceName": input_device_name
    }


def extract_texts(result, postprocess):
    if isinstance(result, dict):
        result_items = [result]
    elif isinstance(result, list):
        result_items = result
    else:
        result_items = []

    texts = []
    for item in result_items:
        text = ""
        if isinstance(item, dict):
            text = item.get("text", "")
        if not text:
            continue
        text = postprocess(text)
        text = TAG_PATTERN.sub("", text)
        text = EMOJI_PATTERN.sub("", text)
        text = re.sub(r"\s+", "", text).strip()
        if text:
            texts.append(text)
    return texts


def main():
    project_root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path.cwd()).resolve()
    segment_ms = normalize_segment_ms(sys.argv[2] if len(sys.argv) > 2 else DEFAULT_SEGMENT_MS)
    selected_device_index = normalize_device_index(sys.argv[4] if len(sys.argv) > 4 else None)
    model_dir = project_root / MODEL_RELATIVE_PATH
    input_mode = "mixer" if selected_device_index is not None else "computer"
    input_device_name = "电脑默认输入设备"

    emit(build_status(
        "SenseVoice 模型加载中...",
        available=True,
        running=False,
        input_mode=input_mode,
        input_device_index=selected_device_index,
        input_device_name=input_device_name,
        stage="starting",
        status="starting",
        starting=True
    ))

    if not model_dir.exists() or not (model_dir / MODEL_SENTINEL).exists():
        emit(build_status(
            "SenseVoice 启动失败，请确认已安装依赖并下载模型；可切回 Vosk 快速模式",
            available=False,
            running=False,
            input_mode=input_mode,
            input_device_index=selected_device_index,
            input_device_name=input_device_name,
            stage="error",
            status="error",
            starting=False
        ))
        return 1

    emit(build_status(
        "正在加载 SenseVoice 依赖...",
        available=True,
        running=False,
        input_mode=input_mode,
        input_device_index=selected_device_index,
        input_device_name=input_device_name,
        stage="importing",
        status="starting",
        starting=True
    ))

    try:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            import numpy as np
            import sounddevice as sd
            from funasr import AutoModel
            from funasr.utils.postprocess_utils import rich_transcription_postprocess
    except Exception as exc:
        emit(build_status(
            f"SenseVoice 启动失败，请确认已安装依赖并下载模型：{exc}",
            available=False,
            running=False,
            input_mode=input_mode,
            input_device_index=selected_device_index,
            input_device_name=input_device_name,
            stage="error",
            status="error",
            starting=False
        ))
        return 1

    emit(build_status(
        "正在加载 SenseVoice 模型...",
        available=True,
        running=False,
        input_mode=input_mode,
        input_device_index=selected_device_index,
        input_device_name=input_device_name,
        stage="loading_model",
        status="starting",
        starting=True
    ))

    try:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            model = AutoModel(
                model=str(model_dir),
                vad_model="fsmn-vad",
                vad_kwargs={"max_single_segment_time": 30000},
                trust_remote_code=True,
                disable_update=True,
                device="cpu",
            )
    except Exception as exc:
        emit(build_status(
            f"SenseVoice 启动失败，请确认已安装依赖并下载模型：{exc}",
            available=False,
            running=False,
            input_mode=input_mode,
            input_device_index=selected_device_index,
            input_device_name=input_device_name,
            stage="error",
            status="error",
            starting=False
        ))
        return 1

    emit(build_status(
        "SenseVoice 模型已加载",
        available=True,
        running=False,
        input_mode=input_mode,
        input_device_index=selected_device_index,
        input_device_name=input_device_name,
        stage="model_loaded",
        status="starting",
        starting=True
    ))

    emit(build_status(
        "正在打开音频输入...",
        available=True,
        running=False,
        input_mode=input_mode,
        input_device_index=selected_device_index,
        input_device_name=input_device_name,
        stage="opening_audio",
        status="starting",
        starting=True
    ))

    try:
        if selected_device_index is not None:
            device_info = sd.query_devices(selected_device_index, "input")
            input_device_name = str(device_info.get("name") or f"输入设备 {selected_device_index}").strip() or f"输入设备 {selected_device_index}"
        else:
            default_input_index = normalize_device_index((sd.default.device or [None, None])[0])
            if default_input_index is not None:
                device_info = sd.query_devices(default_input_index, "input")
                input_device_name = str(device_info.get("name") or "电脑默认输入设备").strip() or "电脑默认输入设备"
    except Exception:
        emit(build_status(
            "当前输入设备不可用，请检查麦克风权限或切换回 Vosk 快速模式",
            available=False,
            running=False,
            input_mode=input_mode,
            input_device_index=selected_device_index,
            input_device_name=input_device_name,
            stage="error",
            status="error",
            starting=False
        ))
        return 1

    audio_queue = queue.Queue()
    command_queue = queue.Queue()
    segmenter = StreamingVoiceSegmenter(
        sample_rate=SAMPLE_RATE,
        max_segment_ms=segment_ms + 2000,
    )
    current_hotwords = []
    current_song_title = ""
    hotword_supported = True
    hotword_warning_emitted = False

    def stdin_reader():
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                command_queue.put(json.loads(line))
            except Exception:
                continue

    def audio_callback(indata, _frames, _time_info, status):
        if status:
            print(str(status), file=sys.stderr, flush=True)
        audio_queue.put(indata.copy().reshape(-1))

    try:
        threading.Thread(target=stdin_reader, daemon=True).start()

        stream_options = {
            "samplerate": SAMPLE_RATE,
            "blocksize": STREAM_BLOCKSIZE,
            "dtype": "int16",
            "channels": 1,
            "callback": audio_callback
        }
        if selected_device_index is not None:
            stream_options["device"] = selected_device_index

        with sd.InputStream(**stream_options):
            emit(build_status(
                "SenseVoice 识别中",
                available=True,
                running=True,
                input_mode=input_mode,
                input_device_index=selected_device_index,
                input_device_name=input_device_name,
                stage="ready",
                status="ready",
                starting=False
            ))

            has_announced_recognizing = False

            while True:
                while True:
                    try:
                        command = command_queue.get_nowait()
                    except queue.Empty:
                        break

                    if command.get("type") == "updateGrammar":
                        current_hotwords = normalize_hotwords(command.get("grammar"))
                        current_song_title = str(command.get("songTitle") or "").strip()
                        emit(build_status(
                            "SenseVoice 已更新当前歌曲上下文",
                            available=True,
                            running=True,
                            input_mode=input_mode,
                            input_device_index=selected_device_index,
                            input_device_name=input_device_name,
                            stage="recognizing" if has_announced_recognizing else "ready",
                            status="running" if has_announced_recognizing else "ready",
                            starting=False
                        ) | {
                            "grammarSize": len(current_hotwords),
                            "songTitle": current_song_title
                        })

                try:
                    chunk = audio_queue.get(timeout=0.1)
                except queue.Empty:
                    continue

                rms = float(np.sqrt(np.mean(chunk.astype("float32") ** 2))) if chunk.size else 0.0
                completed_segments = segmenter.push(chunk, len(chunk), rms)
                for segment_chunks in completed_segments:
                    audio = np.concatenate(segment_chunks, axis=0)
                    audio_for_model = audio.astype("float32") / 32768.0
                    generate_options = {
                        "input": audio_for_model,
                        "language": "zh",
                        "use_itn": True,
                        "batch_size_s": 60,
                        "merge_vad": True
                    }
                    if current_hotwords and hotword_supported:
                        generate_options["hotword"] = " ".join(current_hotwords)

                    try:
                        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                            result = model.generate(**generate_options)
                    except Exception as exc:
                        if "hotword" in generate_options and is_hotword_compatibility_error(exc):
                            hotword_supported = False
                            generate_options.pop("hotword", None)
                            if not hotword_warning_emitted:
                                print(
                                    f"SenseVoice hotword unsupported; continuing without context: {exc}",
                                    file=sys.stderr,
                                    flush=True
                                )
                                hotword_warning_emitted = True
                            try:
                                with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                                    result = model.generate(**generate_options)
                            except Exception as retry_exc:
                                print(
                                    f"SenseVoice segment recognition failed: {retry_exc}",
                                    file=sys.stderr,
                                    flush=True
                                )
                                continue
                        else:
                            print(f"SenseVoice segment recognition failed: {exc}", file=sys.stderr, flush=True)
                            continue

                    text_parts = extract_texts(result, rich_transcription_postprocess)
                    text = "".join(text_parts).strip()
                    if not text:
                        continue

                    if not has_announced_recognizing:
                        emit(build_status(
                            "SenseVoice 识别中",
                            available=True,
                            running=True,
                            input_mode=input_mode,
                            input_device_index=selected_device_index,
                            input_device_name=input_device_name,
                            stage="recognizing",
                            status="running",
                            starting=False
                        ))
                        has_announced_recognizing = True

                    emit({
                        "type": "result",
                        "text": text,
                        "isFinal": True
                    })
    except KeyboardInterrupt:
        return 0
    except Exception as exc:
        print(str(exc), file=sys.stderr, flush=True)
        emit(build_status(
            f"SenseVoice 启动失败，请确认已安装依赖并下载模型：{exc}",
            available=False,
            running=False,
            input_mode=input_mode,
            input_device_index=selected_device_index,
            input_device_name=input_device_name,
            stage="error",
            status="error",
            starting=False
        ))
        return 1


if __name__ == "__main__":
    sys.exit(main())
