import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
LOCAL_MODEL_DIR = ROOT / "models" / "SenseVoiceSmall"
LOCAL_MODEL_SENTINEL = LOCAL_MODEL_DIR / "model.pt"
HF_MODEL_NAME = "FunAudioLLM/SenseVoiceSmall"


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)


def has_local_model(local_model_dir):
    return local_model_dir.exists() and LOCAL_MODEL_SENTINEL.exists()


def extract_texts(result, postprocess):
    if isinstance(result, dict):
        items = [result]
    elif isinstance(result, list):
        items = result
    else:
        items = []

    text_parts = []
    for item in items:
        if not isinstance(item, dict):
            continue
        text = item.get("text", "")
        if text:
            text_parts.append(postprocess(text))
    return text_parts


def main():
    if len(sys.argv) < 2:
        print("Usage: python scripts/test_sensevoice_file.py <audio-file>")
        sys.exit(1)

    audio_path = Path(sys.argv[1]).expanduser().resolve()
    if not audio_path.exists():
        fail(f"Audio file not found: {audio_path}")

    try:
        from funasr import AutoModel
        from funasr.utils.postprocess_utils import rich_transcription_postprocess
    except Exception as exc:
        fail(f"Failed to import SenseVoice dependencies: {exc}")

    if has_local_model(LOCAL_MODEL_DIR):
        model_name = str(LOCAL_MODEL_DIR)
        print(f"Using local SenseVoice model: {LOCAL_MODEL_DIR}")
    else:
        model_name = HF_MODEL_NAME
        print("Local SenseVoice model not found.")
        print(f"Trying Hugging Face model source: {HF_MODEL_NAME}")

    print("Loading SenseVoice-Small model...")
    try:
        model = AutoModel(
            model=model_name,
            vad_model="fsmn-vad",
            vad_kwargs={"max_single_segment_time": 30000},
            trust_remote_code=True,
            disable_update=True,
            device="cpu",
        )
    except Exception as exc:
        fail(
            "SenseVoice 模型加载失败。\n"
            "建议先运行：\n"
            "source .venv-sensevoice/bin/activate\n"
            "python scripts/download_sensevoice_hf.py\n"
            f"原始错误：{exc}"
        )

    print(f"Recognizing: {audio_path}")
    try:
        result = model.generate(
            input=str(audio_path),
            language="zh",
            use_itn=True,
            batch_size_s=60,
            merge_vad=True,
        )
    except Exception as exc:
        fail(f"Failed to recognize audio file: {exc}")

    print("Raw result:")
    print(result)

    text_parts = extract_texts(result, rich_transcription_postprocess)
    print("Recognized text:")
    print("".join(text_parts))


if __name__ == "__main__":
    main()
