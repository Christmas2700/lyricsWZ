import json
import os
import pathlib
import queue
import sys
import threading


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def normalize_language(language):
    return "en" if str(language or "").strip().lower() == "en" else "zh"


def normalize_device_index(value):
    if value in (None, "", "default", "none", "null"):
        return None

    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def get_model_relative_path(language):
    return pathlib.Path(
        "user-data"
    ) / "models" / (
        "vosk-model-small-en-us-0.15" if language == "en" else "vosk-model-small-cn-0.22"
    )


def get_model_running_status(language):
    return "英文识别模型运行中" if language == "en" else "中文识别模型运行中"


def get_model_missing_status(language):
    return "未找到英文离线语音识别模型" if language == "en" else "未找到中文离线语音识别模型"


def list_input_devices():
    try:
        import sounddevice as sd
    except Exception as exc:
        emit({
            "ok": False,
            "message": f"读取音频输入设备失败：{exc}",
            "devices": []
        })
        return 1

    try:
        raw_devices = sd.query_devices()
        hostapis = sd.query_hostapis()
        default_input_index = normalize_device_index((sd.default.device or [None, None])[0])
        devices = []

        for index, raw_device in enumerate(raw_devices):
            max_input_channels = int(raw_device.get("max_input_channels", 0) or 0)
            if max_input_channels <= 0:
                continue

            hostapi_index = raw_device.get("hostapi")
            hostapi_name = ""
            if isinstance(hostapi_index, int) and 0 <= hostapi_index < len(hostapis):
                hostapi_name = str(hostapis[hostapi_index].get("name") or "").strip()

            devices.append({
                "index": index,
                "name": str(raw_device.get("name") or f"输入设备 {index}").strip() or f"输入设备 {index}",
                "maxInputChannels": max_input_channels,
                "isDefault": index == default_input_index,
                "hostapi": hostapi_name
            })

        emit({
            "ok": True,
            "devices": devices,
            "defaultInputDeviceIndex": default_input_index
        })
        return 0
    except Exception as exc:
        emit({
            "ok": False,
            "message": f"读取音频输入设备失败：{exc}",
            "devices": []
        })
        return 1


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--list-devices":
        return list_input_devices()

    project_root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else os.getcwd()).resolve()
    try:
        blocksize = int(sys.argv[2]) if len(sys.argv) > 2 else 2000
    except ValueError:
        blocksize = 2000
    if blocksize not in (1600, 2000, 4000):
        blocksize = 2000
    current_language = normalize_language(sys.argv[3] if len(sys.argv) > 3 else "zh")
    selected_device_index = normalize_device_index(sys.argv[4] if len(sys.argv) > 4 else None)
    model_relative_path = get_model_relative_path(current_language)
    model_path = project_root / model_relative_path

    if not model_path.exists():
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": get_model_missing_status(current_language),
            "modelStatus": get_model_missing_status(current_language),
            "language": current_language,
            "modelPath": model_relative_path.as_posix()
        })
        return 1

    try:
        from vosk import KaldiRecognizer, Model
        import sounddevice as sd
    except Exception as exc:
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": f"离线语音识别依赖不可用：{exc}",
            "modelStatus": f"离线语音识别依赖不可用：{exc}",
            "language": current_language,
            "modelPath": model_relative_path.as_posix()
        })
        return 1

    samplerate = 16000
    audio_queue = queue.Queue()
    command_queue = queue.Queue()
    current_song_title = ""
    current_grammar = ["[unk]"]
    input_mode = "mixer" if selected_device_index is not None else "computer"
    input_device_name = "电脑默认输入设备"

    try:
        if selected_device_index is not None:
            device_info = sd.query_devices(selected_device_index, "input")
            input_device_name = str(device_info.get("name") or f"输入设备 {selected_device_index}").strip() or f"输入设备 {selected_device_index}"
    except Exception:
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": "当前调音台输入设备不可用，请重新选择设备",
            "modelStatus": "当前调音台输入设备不可用，请重新选择设备",
            "language": current_language,
            "modelPath": model_relative_path.as_posix(),
            "inputMode": input_mode,
            "inputDeviceIndex": selected_device_index
        })
        return 1

    try:
        model = Model(str(model_path))
    except Exception as exc:
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": f"加载离线语音识别模型失败：{exc}",
            "modelStatus": f"加载离线语音识别模型失败：{exc}",
            "language": current_language,
            "modelPath": model_relative_path.as_posix()
        })
        return 1

    def create_recognizer(grammar=None):
        safe_grammar = [str(item).strip() for item in (grammar or []) if str(item).strip()]
        use_grammar = bool(safe_grammar) and safe_grammar != ["[unk]"]
        if use_grammar and "[unk]" not in safe_grammar:
            safe_grammar.append("[unk]")
        if use_grammar:
            return KaldiRecognizer(model, samplerate, json.dumps(safe_grammar[:800], ensure_ascii=False))
        return KaldiRecognizer(model, samplerate)

    try:
        recognizer = create_recognizer()
    except Exception as exc:
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": f"创建离线语音识别器失败：{exc}",
            "modelStatus": f"创建离线语音识别器失败：{exc}",
            "language": current_language,
            "modelPath": model_relative_path.as_posix()
        })
        return 1

    def reload_model_and_recognizer(language, grammar=None):
        nonlocal current_language, model_relative_path, model_path, model, recognizer

        next_language = normalize_language(language)
        next_model_relative_path = get_model_relative_path(next_language)
        next_model_path = project_root / next_model_relative_path
        if not next_model_path.exists():
            current_language = next_language
            model_relative_path = next_model_relative_path
            model_path = next_model_path
            return False, get_model_missing_status(next_language), next_model_relative_path.as_posix()

        model = Model(str(next_model_path))
        recognizer = create_recognizer(grammar)
        current_language = next_language
        model_relative_path = next_model_relative_path
        model_path = next_model_path
        return True, get_model_running_status(next_language), next_model_relative_path.as_posix()

    def stdin_reader():
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                command_queue.put(json.loads(line))
            except Exception as exc:
                emit({
                    "type": "status",
                    "available": True,
                    "running": True,
                    "mode": "offline",
                    "reason": f"语音识别命令解析失败：{exc}"
                })

    def audio_callback(indata, frames, time_info, status):
        if status:
            print(str(status), file=sys.stderr, flush=True)
        audio_queue.put(bytes(indata))

    try:
        threading.Thread(target=stdin_reader, daemon=True).start()

        stream_options = {
            "samplerate": samplerate,
            "blocksize": blocksize,
            "dtype": "int16",
            "channels": 1,
            "callback": audio_callback
        }
        if selected_device_index is not None:
            stream_options["device"] = selected_device_index

        with sd.RawInputStream(
            **stream_options
        ):
            emit({
                "type": "status",
                "available": True,
                "running": True,
                "mode": "offline",
                "reason": get_model_running_status(current_language),
                "modelStatus": get_model_running_status(current_language),
                "language": current_language,
                "modelPath": model_relative_path.as_posix(),
                "blockSize": blocksize,
                "grammarSize": len(current_grammar),
                "songTitle": current_song_title,
                "inputMode": input_mode,
                "inputDeviceIndex": selected_device_index,
                "inputDeviceName": input_device_name
            })

            last_partial = ""
            while True:
                while True:
                    try:
                        command = command_queue.get_nowait()
                    except queue.Empty:
                        break

                    if command.get("type") == "updateGrammar":
                        grammar = command.get("grammar") or []
                        song_title = command.get("songTitle") or ""
                        requested_language = normalize_language(command.get("language") or current_language)
                        try:
                            if requested_language != current_language or recognizer is None:
                                ok, model_status, current_model_path = reload_model_and_recognizer(
                                    requested_language,
                                    grammar
                                )
                                if not ok:
                                    recognizer = None
                                    current_grammar = grammar
                                    current_song_title = song_title
                                    last_partial = ""
                                    emit({
                                        "type": "status",
                                        "available": False,
                                        "running": False,
                                        "mode": "offline",
                                        "reason": model_status,
                                        "modelStatus": model_status,
                                        "language": requested_language,
                                        "modelPath": current_model_path,
                                        "grammarSize": len(grammar),
                                        "songTitle": song_title
                                    })
                                    continue
                            else:
                                recognizer = create_recognizer(grammar)

                            current_grammar = grammar
                            current_song_title = song_title
                            last_partial = ""
                            emit({
                                "type": "status",
                                "available": True,
                                "running": True,
                                "mode": "offline",
                                "reason": "已更新当前歌曲限定词库" if len(grammar) > 1 else "已切换为普通识别模式",
                                "modelStatus": get_model_running_status(current_language),
                                "language": current_language,
                                "modelPath": model_relative_path.as_posix(),
                                "grammarSize": len(grammar),
                                "songTitle": song_title
                            })
                        except Exception as exc:
                            recognizer = create_recognizer()
                            current_grammar = ["[unk]"]
                            current_song_title = song_title
                            last_partial = ""
                            emit({
                                "type": "status",
                                "available": True,
                                "running": True,
                                "mode": "offline",
                                "reason": f"限定词库更新失败，已继续使用普通识别：{exc}",
                                "modelStatus": get_model_running_status(current_language),
                                "language": current_language,
                                "modelPath": model_relative_path.as_posix(),
                                "grammarSize": 0,
                                "songTitle": song_title
                            })

                try:
                    data = audio_queue.get(timeout=0.05)
                except queue.Empty:
                    continue

                if recognizer is None:
                    continue

                if recognizer.AcceptWaveform(data):
                    result = json.loads(recognizer.Result() or "{}")
                    text = (result.get("text") or "").replace(" ", "")
                    if text:
                        emit({
                            "type": "result",
                            "text": text,
                            "isFinal": True
                        })
                        last_partial = ""
                else:
                    partial = json.loads(recognizer.PartialResult() or "{}")
                    text = (partial.get("partial") or "").replace(" ", "")
                    if text and text != last_partial:
                        emit({
                            "type": "partial",
                            "text": text,
                            "isFinal": False
                        })
                        last_partial = text
    except KeyboardInterrupt:
        return 0
    except Exception as exc:
        print(str(exc), file=sys.stderr, flush=True)
        emit({
            "type": "status",
            "available": False,
            "running": False,
            "mode": "offline",
            "reason": (
                "当前调音台输入设备不可用，请重新选择设备"
                if selected_device_index is not None
                else "麦克风不可用或没有权限"
            ),
            "modelStatus": (
                "当前调音台输入设备不可用，请重新选择设备"
                if selected_device_index is not None
                else "麦克风不可用或没有权限"
            ),
            "language": current_language,
            "modelPath": model_relative_path.as_posix(),
            "inputMode": input_mode,
            "inputDeviceIndex": selected_device_index,
            "inputDeviceName": input_device_name
        })
        return 1


if __name__ == "__main__":
    sys.exit(main())
