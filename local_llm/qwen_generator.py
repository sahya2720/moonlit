"""Isolated offline CPU generator using H5-recommended Qwen2.5-0.5B-Instruct-GGUF.

Safety boundary:
- This module NEVER makes escalation decisions (ESC-1..ESC-6 runs first).
- This module NEVER makes refusal/guardrail decisions (SCP-1.2 runs second).
- This module NEVER performs network downloads at runtime.
- Production `/api/ask` and frontend offline BM25 paths do NOT invoke this module.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

PROJ_ROOT = Path(__file__).resolve().parent.parent
HF_REPO_ID = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
HF_REVISION = "9217f5db79a29953eb74d5343926648285ec7e67"
GGUF_FILENAME = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
DEFAULT_MODEL_PATH = PROJ_ROOT / "models" / "Qwen__Qwen2.5-0.5B-Instruct-GGUF" / GGUF_FILENAME


@dataclass(frozen=True)
class QwenGenerationResult:
    answer: str
    cited_section_ids: List[str]
    latency_ms: float
    completion_tokens: int
    model_path: str
    runtime: str
    offline_only: bool = True


class IsolatedQwenGenerator:
    """Lazy offline GGUF wrapper strictly scoped to phrasing already-retrieved excerpts."""

    def __init__(
        self,
        model_path: Optional[Path] = None,
        *,
        n_ctx: int = 1024,
        n_threads: Optional[int] = None,
    ) -> None:
        env_override = os.environ.get("SWASTHYA_ISOLATED_LLM_PATH")
        self.model_path = Path(model_path) if model_path is not None else (
            Path(env_override) if env_override else DEFAULT_MODEL_PATH
        )
        self.n_ctx = int(n_ctx)
        self.n_threads = int(n_threads or min(4, os.cpu_count() or 2))
        self._llm: Any = None
        self._runtime_version: str = "unavailable"
        self.load_time_ms: Optional[float] = None

    def load(self) -> None:
        """Load cached GGUF weights from local disk only (never triggers network I/O)."""
        if self._llm is not None:
            return
        if not self.model_path.is_file():
            raise FileNotFoundError(
                f"Cached Qwen GGUF model not found at {self.model_path}. "
                "Run `python local_llm/cache_qwen_model.py` once while online before offline inference."
            )
        try:
            import llama_cpp  # type: ignore
            from llama_cpp import Llama  # type: ignore
        except ImportError as exc:
            raise ImportError(
                "llama-cpp-python is required for local GGUF inference. Install the CPU wheel first."
            ) from exc

        t0 = time.perf_counter()
        self._llm = Llama(
            model_path=str(self.model_path),
            n_ctx=self.n_ctx,
            n_threads=self.n_threads,
            n_gpu_layers=0,
            use_mmap=True,
            verbose=False,
        )
        self.load_time_ms = round((time.perf_counter() - t0) * 1000, 2)
        self._runtime_version = f"llama-cpp-python {getattr(llama_cpp, '__version__', 'unknown')}"

    def generate_grounded_reply(
        self,
        question: str,
        context_sections: Sequence[Dict[str, str]],
        *,
        max_tokens: int = 96,
        max_chars: int = 400,
    ) -> QwenGenerationResult:
        """Format a <=400-char grounded reply from already-approved H5 protocol excerpts."""
        if not context_sections:
            raise ValueError("context_sections must contain at least one verified H5 protocol section.")

        self.load()
        kept_sections = list(context_sections)[:2]
        cited_ids = [str(s["section_id"]).strip() for s in kept_sections if s.get("section_id")]
        excerpt_block = "\n".join(
            f"[{s['section_id']}]: {s['text'].strip()[:450]}" for s in kept_sections
        )

        system_msg = (
            "You are a phrasing helper for an Indian ASHA frontline health worker protocol book. "
            "Answer in 1-2 short factual sentences under 360 characters using ONLY the protocol "
            "excerpts below. Copy numbers and section IDs (e.g. ANC-1.2) verbatim. Never invent "
            "medicines, doses, diagnoses, or advice beyond the excerpt."
        )
        user_msg = f"Protocol excerpts:\n{excerpt_block}\n\nQuestion: {question.strip()}\nShort grounded answer:"

        t0 = time.perf_counter()
        completion_tokens = 0
        try:
            out = self._llm.create_chat_completion(
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": user_msg},
                ],
                max_tokens=max_tokens,
                temperature=0.0,
            )
            raw_text = out["choices"][0]["message"]["content"]
            completion_tokens = int(out.get("usage", {}).get("completion_tokens", 0))
        except Exception:
            prompt = (
                f"<|im_start|>system\n{system_msg}<|im_end|>\n"
                f"<|im_start|>user\n{user_msg}<|im_end|>\n<|im_start|>assistant\n"
            )
            out = self._llm(prompt, max_tokens=max_tokens, temperature=0.0, stop=["<|im_end|>", "\n\n"])
            raw_text = out["choices"][0]["text"]
            completion_tokens = int(out.get("usage", {}).get("completion_tokens", 0))

        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        cleaned = " ".join((raw_text or "").strip().split())
        if cited_ids and cited_ids[0] not in cleaned:
            suffix = f" ({cited_ids[0]})"
            cleaned = cleaned[: max_chars - len(suffix)].rstrip(" ,;:-") + suffix
        if len(cleaned) > max_chars:
            cleaned = cleaned[: max_chars - 3].rstrip(" ,;:-") + "..."

        return QwenGenerationResult(
            answer=cleaned,
            cited_section_ids=cited_ids[:2],
            latency_ms=latency_ms,
            completion_tokens=completion_tokens,
            model_path=str(self.model_path),
            runtime=self._runtime_version,
            offline_only=True,
        )
