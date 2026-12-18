"""One-time offline cache script for Telugu & Hindi Piper TTS and Whisper STT models.

Run manually while online. Never imported or invoked during offline runtime.
"""

from __future__ import annotations

import argparse
import shutil
import urllib.request
from pathlib import Path
from typing import Tuple

PROJ_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_VOICE_MODELS_DIR = PROJ_ROOT / "models" / "voice"

VOICE_MODEL_FILES: Tuple[Tuple[str, str], ...] = (
    # Offline Telugu neural TTS (Piper VITS, 60.6 MB - unclipped initial syllables)
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx",
        "piper/te_IN-padmavathi-medium.onnx",
    ),
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx.json",
        "piper/te_IN-padmavathi-medium.onnx.json",
    ),
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/te/te_IN/padmavathi/medium/MODEL_CARD",
        "piper/te_IN-padmavathi-medium.MODEL_CARD.md",
    ),
    # Offline Hindi neural TTS (Piper VITS, 60.6 MB)
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx",
        "piper/hi_IN-priyamvada-medium.onnx",
    ),
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx.json",
        "piper/hi_IN-priyamvada-medium.onnx.json",
    ),
    (
        "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/MODEL_CARD",
        "piper/hi_IN-priyamvada-medium.MODEL_CARD.md",
    ),
    # Offline Multilingual Whisper STT (English & fallback - 181.3 MB quantized)
    (
        "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
        "whisper/ggml-small-q5_1.bin",
    ),
    # Offline AI4Bharat IndicConformer INT8 ONNX STT for Telugu (131.3 MB)
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-te-onnx/resolve/main/config.json",
        "indic_te/config.json",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-te-onnx/resolve/main/vocab.txt",
        "indic_te/vocab.txt",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-te-onnx/resolve/main/README.md",
        "indic_te/README.md",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-te-onnx/resolve/main/model.int8.onnx",
        "indic_te/model.int8.onnx",
    ),
    # Offline AI4Bharat IndicConformer INT8 ONNX STT for Hindi (131.3 MB)
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-hi-onnx/resolve/main/config.json",
        "indic_hi/config.json",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-hi-onnx/resolve/main/vocab.txt",
        "indic_hi/vocab.txt",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-hi-onnx/resolve/main/README.md",
        "indic_hi/README.md",
    ),
    (
        "https://huggingface.co/OpenVoiceOS-Model-Exports/ai4bharat-indicconformer-hi-onnx/resolve/main/model.int8.onnx",
        "indic_hi/model.int8.onnx",
    ),
)


def download_with_resume_check(url: str, target: Path) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    head_req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "SwasthyaSaathi-H5/1.0"})
    expected_len = None
    with urllib.request.urlopen(head_req, timeout=20) as resp:
        cl = resp.headers.get("Content-Length")
        if cl and cl.isdigit():
            expected_len = int(cl)

    if target.is_file() and (expected_len is None or target.stat().st_size == expected_len):
        print(f"Already cached: {target} ({target.stat().st_size:,} bytes)")
        return target

    part = target.with_suffix(target.suffix + ".part")
    print(f"Downloading {url} -> {target} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "SwasthyaSaathi-H5/1.0"})
    with urllib.request.urlopen(req, timeout=300) as resp, open(part, "wb") as out_f:
        shutil.copyfileobj(resp, out_f, length=1024 * 1024)

    actual_len = part.stat().st_size
    if expected_len is not None and actual_len != expected_len:
        part.unlink(missing_ok=True)
        raise RuntimeError(f"Size mismatch for {target.name}: got {actual_len}, expected {expected_len}")

    part.replace(target)
    print(f"Cached: {target} ({actual_len:,} bytes)")
    return target


def main() -> int:
    ap = argparse.ArgumentParser(description="Cache offline Telugu/Hindi TTS & multilingual Whisper STT models.")
    ap.add_argument("--dir", type=Path, default=DEFAULT_VOICE_MODELS_DIR)
    args = ap.parse_args()

    for url, rel in VOICE_MODEL_FILES:
        download_with_resume_check(url, args.dir / rel)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
