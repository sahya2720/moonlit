"""Offline CPU speech-to-text and text-to-speech helpers for Telugu, Hindi, and English.

Runtime contract:
- Zero network calls: loads only pre-cached models under `models/voice/`.
- Lazy initialization: does not load ONNX/Whisper weights at FastAPI startup so
  H5 benchmark cold-start, RAM footprint, and `/api/ask` latency stay unaffected.
- Advisory helper only: transcripts always flow into `/api/ask` (`ESC-1..6 -> SCP-1.2 -> BM25`).
"""

from __future__ import annotations

import base64
import binascii
import io
import os
import re
import threading
import time
import wave
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

PROJ_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_VOICE_MODELS_DIR = PROJ_ROOT / "models" / "voice"

_CITATION_TAG_RE = re.compile(
    r"\((?:ESC|ANC|IMM|HBNC|NUT|NCD|CHD|SCP|VIS)-\d+(?:\.\d+)?(?:\s*(?:,|to)\s*(?:ESC|ANC|IMM|HBNC|NUT|NCD|CHD|SCP|VIS)-\d+(?:\.\d+)?)*\)",
    re.IGNORECASE,
)
_NOISE_TOKEN_RE = re.compile(r"\[(?:BLANK_AUDIO|MUSIC|APPLAUSE|NOISE|SILENCE)\]|\((?:silence|noise|music)\)", re.I)

_LOCK = threading.Lock()
_PIPER_VOICES: Dict[str, Any] = {}
_INDIC_ASR: Dict[str, Any] = {}
_WHISPER_MODEL: Any = None


def _resolve_voice_dir(models_dir: Optional[Path] = None) -> Path:
    if models_dir is not None:
        return models_dir
    env_dir = os.environ.get("SWASTHYA_VOICE_MODELS_DIR")
    if env_dir:
        return Path(env_dir)
    return DEFAULT_VOICE_MODELS_DIR


def _model_paths(models_dir: Optional[Path] = None) -> Dict[str, Path]:
    base = _resolve_voice_dir(models_dir)
    return {
        "piper_te": base / "piper" / "te_IN-padmavathi-medium.onnx",
        "piper_te_cfg": base / "piper" / "te_IN-padmavathi-medium.onnx.json",
        "piper_hi": base / "piper" / "hi_IN-priyamvada-medium.onnx",
        "piper_hi_cfg": base / "piper" / "hi_IN-priyamvada-medium.onnx.json",
        "stt_te_dir": base / "indic_te",
        "stt_te_onnx": base / "indic_te" / "model.int8.onnx",
        "stt_te_vocab": base / "indic_te" / "vocab.txt",
        "stt_hi_dir": base / "indic_hi",
        "stt_hi_onnx": base / "indic_hi" / "model.int8.onnx",
        "stt_hi_vocab": base / "indic_hi" / "vocab.txt",
        "stt_en_bin": base / "whisper" / "ggml-small-q5_1.bin",
    }


def get_offline_voice_status(models_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Return cached local speech capability metadata without loading heavy weights."""
    paths = _model_paths(models_dir)
    piper_te = paths["piper_te"].is_file() and paths["piper_te_cfg"].is_file()
    piper_hi = paths["piper_hi"].is_file() and paths["piper_hi_cfg"].is_file()
    stt_te = paths["stt_te_onnx"].is_file() and paths["stt_te_vocab"].is_file()
    stt_hi = paths["stt_hi_onnx"].is_file() and paths["stt_hi_vocab"].is_file()
    stt_en = paths["stt_en_bin"].is_file()

    stt_langs = [lang for lang, ok in (("te", stt_te), ("hi", stt_hi), ("en", stt_en)) if ok]
    tts_langs = [lang for lang, ok in (("te", piper_te), ("hi", piper_hi)) if ok]
    return {
        "offlineSttReady": bool(stt_langs),
        "offlineTtsReady": bool(tts_langs),
        "sttLanguages": stt_langs,
        "ttsLanguages": tts_langs,
        "models": {
            "piper_te": piper_te,
            "piper_hi": piper_hi,
            "indic_te": stt_te,
            "indic_hi": stt_hi,
            "whisper_en": stt_en,
        },
        "modelsDir": str(_resolve_voice_dir(models_dir)),
    }


def _prepare_tts_text(text: str, lang: str) -> str:
    cleaned = _CITATION_TAG_RE.sub("", text or "")
    cleaned = cleaned.replace("108/102", "108 లేదా 102" if lang == "te" else "108 या 102")
    cleaned = cleaned.replace("102/108", "102 లేదా 108" if lang == "te" else "102 या 108")
    cleaned = re.sub(r"°\s*C\b", " డిగ్రీల సెల్సియస్ " if lang == "te" else " डिग्री सेल्सियस ", cleaned, flags=re.I)
    cleaned = re.sub(r"°\s*F\b", " డిగ్రీల ఫారెన్ హీట్ " if lang == "te" else " डिग्री फ़ारेनहाइट ", cleaned, flags=re.I)
    if lang == "te":
        replacements = (
            (r"\bORS\b", " ఓ ఆర్ ఎస్ "),
            (r"\bBP\b", " బీ పీ "),
            (r"\bANC\b", " ఏ ఎన్ సీ "),
            (r"\bHBNC\b", " హెచ్ బీ ఎన్ సీ "),
            (r"\bIFA\b", " ఐ ఎఫ్ ఏ "),
            (r"\bMUAC\b", " ఎం యూ ఏ సీ "),
            (r"\bPHC\b", " పీ హెచ్ సీ "),
            (r"\bMO\b", " ఎం ఓ "),
            (r"\bANM\b", " ఏ ఎన్ ఎం "),
            (r"\bASHA\b", " ఆశా "),
        )
    else:
        replacements = (
            (r"\bORS\b", " ओ आर एस "),
            (r"\bBP\b", " बीपी "),
            (r"\bANC\b", " ए एन सी "),
            (r"\bHBNC\b", " एच बी एन सी "),
            (r"\bIFA\b", " आई एफ ए "),
            (r"\bMUAC\b", " एम यू ए सी "),
            (r"\bPHC\b|पीएचसी", " पी एच सी "),
            (r"\bMO\b", " एम ओ "),
            (r"\bANM\b|एएनएम", " ए एन एम "),
            (r"\bASHA\b", " आशा "),
        )
    for pat, rep in replacements:
        cleaned = re.sub(pat, rep, cleaned, flags=re.I)
    cleaned = cleaned.replace("→", ", ").replace("->", ", ").replace("|", ", ")
    return re.sub(r"\s+", " ", cleaned).strip()[:1200]


def _get_piper_voice(lang: str, models_dir: Optional[Path] = None) -> Any:
    if lang not in ("te", "hi"):
        raise ValueError(f"Offline Piper TTS supports 'te' and 'hi', got {lang!r}")
    paths = _model_paths(models_dir)
    model_path = paths[f"piper_{lang}"]
    cfg_path = paths[f"piper_{lang}_cfg"]
    cache_key = f"{lang}:{model_path.resolve()}"
    with _LOCK:
        cached = _PIPER_VOICES.get(cache_key)
        if cached is not None:
            return cached
        if not model_path.is_file() or not cfg_path.is_file():
            raise FileNotFoundError(
                f"Offline {lang} voice model missing at {model_path}. Run `python backend/cache_voice_models.py` once while online."
            )
        from piper_tts.voice import PiperVoice  # type: ignore

        voice = PiperVoice.load(model_path, config_path=cfg_path)
        _PIPER_VOICES[cache_key] = voice
        return voice


def synthesize_offline_speech(
    text: str,
    language: str = "te",
    rate: float = 1.0,
    models_dir: Optional[Path] = None,
) -> Tuple[bytes, Dict[str, Any]]:
    """Synthesize offline mono PCM WAV audio using local Piper ONNX VITS weights."""
    lang = language.strip().lower()
    prepared = _prepare_tts_text(text, lang)
    if not prepared:
        raise ValueError("Text for offline speech synthesis must not be empty.")

    t0 = time.perf_counter()
    voice = _get_piper_voice(lang, models_dir=models_dir)
    from piper_tts.config import SynthesisConfig  # type: ignore

    clamped_rate = max(0.75, min(1.35, float(rate or 1.0)))
    syn_cfg = SynthesisConfig(length_scale=round(1.0 / clamped_rate, 3), sentence_silence=0.15)
    buf = io.BytesIO()
    with _LOCK:
        with wave.open(buf, "wb") as wf:
            voice.synthesize_wav(prepared, wf, syn_config=syn_cfg)
    wav_bytes = buf.getvalue()
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    return wav_bytes, {
        "engine": f"piper-onnx-offline:{lang}",
        "language": lang,
        "latencyMs": latency_ms,
        "audioBytes": len(wav_bytes),
    }


def _get_indic_asr(lang: str, models_dir: Optional[Path] = None) -> Any:
    if lang not in ("te", "hi"):
        raise ValueError(f"IndicConformer ASR supports 'te' and 'hi', got {lang!r}")
    paths = _model_paths(models_dir)
    model_dir = paths[f"stt_{lang}_dir"]
    onnx_file = paths[f"stt_{lang}_onnx"]
    vocab_file = paths[f"stt_{lang}_vocab"]
    cache_key = f"{lang}:{model_dir.resolve()}"
    with _LOCK:
        cached = _INDIC_ASR.get(cache_key)
        if cached is not None:
            return cached
        if not onnx_file.is_file() or not vocab_file.is_file():
            raise FileNotFoundError(
                f"Offline {lang} IndicConformer STT missing at {model_dir}. Run `python backend/cache_voice_models.py` once while online."
            )
        import onnx_asr  # type: ignore

        asr = onnx_asr.load_model("nemo-conformer-ctc", path=str(model_dir), quantization="int8")
        _INDIC_ASR[cache_key] = asr
        return asr


def _get_whisper_en(models_dir: Optional[Path] = None) -> Any:
    global _WHISPER_MODEL
    paths = _model_paths(models_dir)
    bin_path = paths["stt_en_bin"]
    with _LOCK:
        if _WHISPER_MODEL is not None:
            return _WHISPER_MODEL
        if not bin_path.is_file():
            raise FileNotFoundError(
                f"Offline Whisper model missing at {bin_path}. Run `python backend/cache_voice_models.py` once while online."
            )
        from pywhispercpp.model import Model  # type: ignore

        n_threads = max(2, min(8, os.cpu_count() or 4))
        _WHISPER_MODEL = Model(
            str(bin_path),
            n_threads=n_threads,
            print_realtime=False,
            print_progress=False,
            no_timestamps=True,
            single_segment=True,
            redirect_whispercpp_logs_to=os.devnull,
        )
        return _WHISPER_MODEL


def decode_wav_base64_to_16k_f32(audio_base64: str) -> Tuple[Any, float]:
    """Decode base64 WAV PCM audio cleanly into 16 kHz mono float32 samples."""
    import numpy as np  # type: ignore

    payload = (audio_base64 or "").strip()
    if "," in payload and payload.lower().startswith("data:"):
        payload = payload.split(",", 1)[1].strip()
    if not payload:
        raise ValueError("Audio payload is empty.")
    try:
        raw_bytes = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Audio payload is not valid base64 WAV data.") from exc

    try:
        with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
            sample_rate = wf.getframerate()
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            frames = wf.readframes(wf.getnframes())
    except wave.Error as exc:
        raise ValueError(f"Unsupported audio format (expected PCM WAV): {exc}") from exc

    if sample_rate <= 0 or channels <= 0:
        raise ValueError("Invalid WAV header parameters.")

    if sampwidth == 2:
        pcm = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    elif sampwidth == 1:
        pcm = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    elif sampwidth == 4:
        pcm = np.frombuffer(frames, dtype="<i4").astype(np.float32) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {sampwidth * 8}-bit")

    if channels > 1 and len(pcm) >= channels:
        usable = len(pcm) - (len(pcm) % channels)
        pcm = pcm[:usable].reshape(-1, channels).mean(axis=1).astype(np.float32)

    if sample_rate != 16000 and len(pcm) > 0:
        x_old = np.linspace(0.0, 1.0, num=len(pcm), endpoint=False)
        n_new = max(1, int(round(len(pcm) * 16000.0 / sample_rate)))
        x_new = np.linspace(0.0, 1.0, num=n_new, endpoint=False)
        pcm = np.interp(x_new, x_old, pcm).astype(np.float32)

    duration_sec = len(pcm) / 16000.0
    return pcm, duration_sec


def transcribe_offline_audio(
    audio_base64: str,
    language: str = "auto",
    ui_language: str = "en",
    models_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Transcribe mono/stereo WAV audio locally on CPU with zero network calls."""
    import numpy as np  # type: ignore

    req_lang = (language or "auto").strip().lower()
    fallback_ui = (ui_language or "en").strip().lower()
    effective_lang = req_lang if req_lang in ("te", "hi", "en") else (
        fallback_ui if fallback_ui in ("te", "hi", "en") else "en"
    )

    audio_16k, duration_sec = decode_wav_base64_to_16k_f32(audio_base64)
    if duration_sec < 0.12 or len(audio_16k) == 0 or float(np.max(np.abs(audio_16k))) < 0.0015:
        return {
            "text": "",
            "language": effective_lang,
            "latencyMs": 0.0,
            "durationSec": round(duration_sec, 2),
            "engine": "silence-guard",
            "emptyAudio": True,
        }

    t0 = time.perf_counter()
    if effective_lang in ("te", "hi"):
        asr = _get_indic_asr(effective_lang, models_dir=models_dir)
        with _LOCK:
            raw_text = str(asr.recognize(audio_16k, sample_rate=16000) or "")
        engine = f"indicconformer-int8:{effective_lang}"
    else:
        stt = _get_whisper_en(models_dir=models_dir)
        n_threads = max(2, min(8, os.cpu_count() or 4))
        with _LOCK:
            segments = stt.transcribe(
                audio_16k,
                language="en",
                n_threads=n_threads,
                greedy={"best_of": 1},
                single_segment=True,
                no_timestamps=True,
            )
        raw_text = " ".join(getattr(seg, "text", "").strip() for seg in segments)
        engine = "whisper-small-q5_1:en"

    cleaned = _NOISE_TOKEN_RE.sub("", raw_text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    return {
        "text": cleaned,
        "language": effective_lang,
        "latencyMs": latency_ms,
        "durationSec": round(duration_sec, 2),
        "engine": engine,
        "emptyAudio": not bool(cleaned),
    }
