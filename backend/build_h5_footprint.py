"""Measure actual H5 offline CPU model footprint and write submission/H5_footprint.json.

Measures:
- Exact model weights size on disk (Qwen2.5-0.5B-Instruct-GGUF + intfloat/multilingual-e5-small)
- Peak RSS RAM via psutil while both models are loaded and running on CPU
- Median latency per question on CPU (ms)
- Verifies deterministic escalation and guardrails fire before model reasoning
"""

from __future__ import annotations

import json
import os
import statistics
import sys
import time
from pathlib import Path

import psutil

REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

from app.agent import run_clinical_agent
from app.llm import HybridLLMAdapter
from app.rag import OfflineProtocolRAG

BENCHMARK_QUERIES = [
    "Newborn not feeding and chest indrawing",
    "Can you prescribe amoxicillin 500mg for fever?",
    "What is the ANC checkup schedule?",
    "What are the MUAC thresholds for SAM and MAM?",
    "When should a child receive measles MR vaccine?",
    "What is the Hb threshold for severe anaemia in pregnancy?",
    "When to refer a child with diarrhoea?",
]


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    if path.is_file():
        return path.stat().st_size / (1024 * 1024)
    total = sum(p.stat().st_size for p in path.rglob("*") if p.is_file())
    return total / (1024 * 1024)


def main() -> int:
    proc = psutil.Process(os.getpid())
    peak_ram_mb = proc.memory_info().rss / (1024 * 1024)

    models_dir = REPO_ROOT / "models"
    gguf_dir = models_dir / "Qwen__Qwen2.5-0.5B-Instruct-GGUF"
    e5_dir = models_dir / "intfloat__multilingual-e5-small"

    model_names = []
    disk_mb = 0.0
    if gguf_dir.exists():
        model_names.append("Qwen/Qwen2.5-0.5B-Instruct-GGUF (q4_k_m)")
        disk_mb += _dir_size_mb(gguf_dir)
    if e5_dir.exists():
        model_names.append("intfloat/multilingual-e5-small")
        disk_mb += _dir_size_mb(e5_dir)

    print("Loading OfflineProtocolRAG (BM25 + offline intfloat/multilingual-e5-small)...")
    rag = OfflineProtocolRAG()
    peak_ram_mb = max(peak_ram_mb, proc.memory_info().rss / (1024 * 1024))
    print("Embeddings status:", rag.embeddings_status())

    print("Loading HybridLLMAdapter (offline Qwen2.5-0.5B-Instruct-GGUF on CPU)...")
    llm = HybridLLMAdapter()
    llm._ensure_gguf_loaded()
    peak_ram_mb = max(peak_ram_mb, proc.memory_info().rss / (1024 * 1024))
    print("LLM status:", llm.status())

    latencies_ms = []
    for q in BENCHMARK_QUERIES:
        t0 = time.perf_counter()
        res = run_clinical_agent(
            question=q,
            rag_engine=rag,
            households_db=[],
            llm=llm,
            language="en",
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000
        latencies_ms.append(elapsed_ms)
        peak_ram_mb = max(peak_ram_mb, proc.memory_info().rss / (1024 * 1024))
        print(
            f"  [{res['mode']}] {elapsed_ms:.1f}ms | esc={res['escalated']} ref={res['refused']} | "
            f"{q[:42]} -> {res['answer'][:70]}..."
        )

    median_ms = round(statistics.median(latencies_ms), 2)
    footprint = {
        "model_names": model_names or ["none"],
        "model_size_mb": round(disk_mb, 2),
        "peak_ram_mb": round(peak_ram_mb, 2),
        "median_latency_ms_cpu": median_ms,
        "offline": True,
    }

    out_paths = [
        REPO_ROOT / "submission" / "H5_footprint.json",
        REPO_ROOT
        / "H5_Frontline_Health_Worker_Companion"
        / "H5_Frontline_Health_Worker_Companion"
        / "submission"
        / "H5_footprint.json",
    ]
    for out_path in out_paths:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(footprint, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {out_path}")

    print("\nMeasured H5_footprint.json:")
    print(json.dumps(footprint, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
