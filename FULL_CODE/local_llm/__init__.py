"""Isolated local CPU LLM capability (H5-recommended Qwen2.5-0.5B-Instruct-GGUF).

Kept strictly decoupled from the production FastAPI and frontend offline BM25
pipelines so ESC-1..6 safety, SCP-1.2 guardrails, VIS-1..6, and Prompt 1-4
behavior remain completely unchanged.
"""

from .qwen_generator import (
    DEFAULT_MODEL_PATH,
    HF_REPO_ID,
    HF_REVISION,
    IsolatedQwenGenerator,
    QwenGenerationResult,
)

__all__ = [
    "DEFAULT_MODEL_PATH",
    "HF_REPO_ID",
    "HF_REVISION",
    "IsolatedQwenGenerator",
    "QwenGenerationResult",
]
