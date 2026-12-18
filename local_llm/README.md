# Isolated Local LLM Capability (`Qwen2.5-0.5B-Instruct-GGUF`)

This directory houses the isolated, offline CPU local LLM capability recommended by `MODELS.md` without altering any existing Prompt 1–4 production behavior.

## Why Kept Isolated

The production application currently achieves `PRIMARY SCORE = 1.0000` (100% escalation recall, 0% false escalation, 100% refusal accuracy, 100% citation accuracy, 100% key-fact coverage, `p50 < 10 ms`) using deterministic `ESC-1..6 -> SCP-1.2 -> 107-section BM25` offline retrieval across both backend and frontend. Connecting a 0.5B Q4 generative LLM directly into `/api/ask` without carefully re-validating quantitative H5 tables (`>= 140/90`, `36 weeks`, `9 doses`, etc.) could alter latency (~500–2500 ms per query on CPU) or drop exact key facts. Therefore this module stays decoupled.

## Model & Cache

- **Hugging Face Repo**: `Qwen/Qwen2.5-0.5B-Instruct-GGUF`
- **Pinned Revision**: `9217f5db79a29953eb74d5343926648285ec7e67`
- **File**: `qwen2.5-0.5b-instruct-q4_k_m.gguf`
- **Local Cache Location**: `models/Qwen__Qwen2.5-0.5B-Instruct-GGUF/qwen2.5-0.5b-instruct-q4_k_m.gguf` (gitignored)
- **Runtime**: `llama-cpp-python` (CPU-only, `n_gpu_layers=0`, `use_mmap=True`)

Populate the cache once while online:

```bash
python local_llm/cache_qwen_model.py
```

Run offline benchmark & unit tests (network sockets blocked in-process):

```bash
python local_llm/benchmark_qwen.py
python -m unittest local_llm/test_local_llm_isolated.py -v
```

## Exact Future Connection Point

If a future prompt connects the local LLM into the backend post-retrieval synthesis step:

1. Keep `backend/app/main.py` lines 105–151 (`check_escalation` -> `check_guardrails`) unchanged so **ESC-1..6** and **SCP-1.2** always execute strictly before any LLM call.
2. In `backend/app/rag.py`, `_maybe_load_local_llm()` (lines 575–584) and `OfflineProtocolRAG.answer()` (lines 859–879) already read `SWASTHYA_LLM_PATH` when set to the cached GGUF path:
   ```bash
   set SWASTHYA_LLM_PATH=models\Qwen__Qwen2.5-0.5B-Instruct-GGUF\qwen2.5-0.5b-instruct-q4_k_m.gguf
   ```
   or delegate lines 859–879 cleanly to `IsolatedQwenGenerator.generate_grounded_reply()`, then verify `backend/evaluate.py` and official `H5 evaluate.py` before switching production mode.
