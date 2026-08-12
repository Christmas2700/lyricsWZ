from pathlib import Path

from huggingface_hub import snapshot_download


ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "models" / "SenseVoiceSmall"
MODEL_SENTINEL = TARGET / "model.pt"


def main():
    if MODEL_SENTINEL.exists():
        print(f"SenseVoiceSmall already exists at: {TARGET}")
        return

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading SenseVoiceSmall to: {TARGET}")
    snapshot_download(
        repo_id="FunAudioLLM/SenseVoiceSmall",
        local_dir=str(TARGET),
        local_dir_use_symlinks=False,
    )
    print("Done.")


if __name__ == "__main__":
    main()
