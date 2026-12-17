"""Pluggable Hybrid LLM adapter supporting:
1. Local offline CPU GGUF via llama-cpp-python (Qwen/Qwen2.5-0.5B-Instruct-GGUF)
2. Local Ollama / OpenAI-compatible HTTP endpoint
3. Instant offline CPU BM25 extractive fallback

Safety guarantee: deterministic ESC danger-sign escalation and SCP-1.2 scope
guardrails ALWAYS execute before this adapter is ever called.
"""

from __future__ import annotations

import json
import os
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_GGUF_PATH = (
    REPO_ROOT
    / "models"
    / "Qwen__Qwen2.5-0.5B-Instruct-GGUF"
    / "qwen2.5-0.5b-instruct-q4_k_m.gguf"
)


class HybridLLMAdapter:
    def __init__(self) -> None:
        self.provider = os.getenv("LLM_PROVIDER", "auto").strip().lower()
        self.base_url = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1").rstrip("/")
        self.api_key = os.getenv("LLM_API_KEY", "").strip()
        self.model = os.getenv("LLM_MODEL", "llama3.2:3b").strip()
        self.timeout_sec = float(os.getenv("LLM_TIMEOUT_SEC", "8.0"))
        env_gguf = os.getenv("SWASTHYA_LLM_PATH", "").strip()
        self.gguf_path = Path(env_gguf) if env_gguf else DEFAULT_GGUF_PATH
        self._gguf_llm: Any = None
        self._gguf_lock = threading.Lock()
        self._gguf_load_attempted = False

    def _use_local_gguf(self) -> bool:
        if self.provider in ("none", "off", "disabled"):
            return False
        if self.provider in ("gguf", "local", "auto") and self.gguf_path.exists():
            return True
        return False

    def _ensure_gguf_loaded(self) -> bool:
        if self._gguf_llm is not None:
            return True
        if self._gguf_load_attempted or not self._use_local_gguf():
            return False
        with self._gguf_lock:
            if self._gguf_llm is not None:
                return True
            self._gguf_load_attempted = True
            try:
                from llama_cpp import Llama

                self._gguf_llm = Llama(
                    model_path=str(self.gguf_path),
                    n_ctx=1024,
                    n_threads=min(4, os.cpu_count() or 4),
                    verbose=False,
                )
                return True
            except Exception:
                self._gguf_llm = None
                return False

    @property
    def configured(self) -> bool:
        if self.provider in ("", "none", "off", "disabled"):
            return False
        if self._use_local_gguf():
            return True
        if self.provider == "auto":
            return False
        if self.provider == "openai_compat" and not self.api_key and "localhost" not in self.base_url:
            return False
        return bool(self.base_url and self.model)

    def status(self) -> Dict[str, Any]:
        if self._use_local_gguf():
            return {
                "configured": True,
                "provider": "local-gguf-cpu",
                "model": "Qwen/Qwen2.5-0.5B-Instruct-GGUF (q4_k_m)",
                "modelPath": str(self.gguf_path),
                "loaded": self._gguf_llm is not None,
                "offline": True,
                "baseUrl": None,
            }
        return {
            "configured": self.configured,
            "provider": self.provider if self.configured else "offline-cpu",
            "model": self.model if self.configured else "bm25-extractive-v1",
            "offline": not self.configured,
            "baseUrl": self.base_url if self.configured else None,
        }

    def _chat_completion(self, system_prompt: str, user_prompt: str, max_tokens: int = 120) -> Optional[str]:
        if not self.configured:
            return None

        if self._use_local_gguf():
            if not self._ensure_gguf_loaded():
                return None
            try:
                with self._gguf_lock:
                    resp = self._gguf_llm.create_chat_completion(
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        max_tokens=max_tokens,
                        temperature=0.1,
                        top_p=0.9,
                    )
                choices = resp.get("choices") or []
                if not choices:
                    return None
                content = (choices[0].get("message") or {}).get("content", "").strip()
                return content or None
            except Exception:
                return None

        url = f"{self.base_url}/chat/completions"
        payload = {
            "model": self.model,
            "temperature": 0.1,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_sec) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                choices = body.get("choices") or []
                if not choices:
                    return None
                content = (choices[0].get("message") or {}).get("content", "").strip()
                return content or None
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
            return None

    def synthesize_grounded_answer(
        self,
        question: str,
        excerpts: List[Dict[str, str]],
        language: str = "en",
        household_context: Optional[str] = None,
    ) -> Optional[str]:
        if not self.configured or not excerpts:
            return None

        lang_hint = {"hi": "Hindi", "te": "Telugu"}.get(language, "simple English")
        context_block = "\n".join(
            f"- [{e.get('section_id', 'DOC')}] {e.get('title', '')}: {e.get('text', '')[:320]}"
            for e in excerpts[:2]
        )
        patient_block = f"\nHousehold context: {household_context}" if household_context else ""

        system_prompt = (
            "You are Swasthya Saathi, an offline ASHA community health worker protocol assistant. "
            "Answer ONLY from the provided NHM/WHO protocol excerpts. "
            "Copy exact numbers, thresholds, and section IDs from the excerpts. "
            "Never prescribe medicines or invent doses. "
            f"Respond in {lang_hint} in <=340 characters, concise and action-oriented."
        )
        user_prompt = (
            f"Question: {question}{patient_block}\n\n"
            f"Protocol excerpts:\n{context_block}\n\n"
            "Grounded <=340 char answer with section ID:"
        )
        out = self._chat_completion(system_prompt, user_prompt, max_tokens=110)
        if not out:
            return None
        cleaned = " ".join(out.split())
        if len(cleaned) < 28:
            return None
        return cleaned[:400]

    def synthesize_shift_briefing(self, stats_summary: str, language: str = "en") -> Optional[str]:
        if not self.configured:
            return None
        lang_hint = {"hi": "Hindi", "te": "Telugu"}.get(language, "clear English")
        system_prompt = (
            "You are an ASHA field supervisor assistant. Summarize today's shift priorities "
            f"in 2 short, practical sentences in {lang_hint} (max 240 characters). Use only the facts given."
        )
        out = self._chat_completion(system_prompt, stats_summary, max_tokens=90)
        if not out:
            return None
        return " ".join(out.split())[:260]
