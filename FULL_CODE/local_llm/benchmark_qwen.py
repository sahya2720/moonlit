"""Offline CPU footprint & latency benchmark for the isolated Qwen2.5-0.5B-Instruct-GGUF model."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import json
import os
import platform
import socket
import statistics
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

PROJ_ROOT = Path(__file__).resolve().parent.parent
if str(PROJ_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJ_ROOT))

from local_llm.qwen_generator import DEFAULT_MODEL_PATH, HF_REPO_ID, HF_REVISION, IsolatedQwenGenerator  # noqa: E402


def _measure_ram_mb() -> Dict[str, Any]:
    if os.name == "nt":
        class PMC(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.wintypes.DWORD),
                ("PageFaultCount", ctypes.wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = ctypes.wintypes.HANDLE
        psapi = ctypes.windll.psapi
        psapi.GetProcessMemoryInfo.argtypes = [ctypes.wintypes.HANDLE, ctypes.POINTER(PMC), ctypes.wintypes.DWORD]
        psapi.GetProcessMemoryInfo.restype = ctypes.wintypes.BOOL
        pmc = PMC()
        pmc.cb = ctypes.sizeof(pmc)
        if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
            return {
                "current_rss_mb": round(pmc.WorkingSetSize / (1024 * 1024), 2),
                "peak_ram_mb": round(pmc.PeakWorkingSetSize / (1024 * 1024), 2),
                "method": "win32-psapi-GetProcessMemoryInfo",
            }
    try:
        import resource  # type: ignore

        ru = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        peak = round((ru if sys.platform == "darwin" else ru * 1024) / (1024 * 1024), 2)
        return {"current_rss_mb": peak, "peak_ram_mb": peak, "method": "posix-resource-getrusage"}
    except Exception:
        return {"current_rss_mb": None, "peak_ram_mb": None, "method": "unavailable"}


@contextmanager
def block_outbound_network():
    attempts = [0]
    orig_create = socket.create_connection
    orig_connect = socket.socket.connect

    def _blocked_create(*args, **kwargs):
        attempts[0] += 1
        raise OSError("Network disabled during offline LLM benchmark")

    def _blocked_connect(self, address):
        attempts[0] += 1
        raise OSError(f"Network disabled during offline LLM benchmark ({address})")

    socket.create_connection = _blocked_create  # type: ignore[assignment]
    socket.socket.connect = _blocked_connect  # type: ignore[method-assign]
    try:
        yield attempts
    finally:
        socket.create_connection = orig_create  # type: ignore[assignment]
        socket.socket.connect = orig_connect  # type: ignore[method-assign]


SAMPLE_CASES = [
    (
        "When should the 4th ANC check-up be done?",
        [{"section_id": "ANC-1.2", "text": "Every pregnant woman should have at least four ANC check-ups: 1st within 12 weeks, 2nd 14-26 weeks, 3rd 28-34 weeks, 4th between 36 weeks and term."}],
    ),
    (
        "What counts as fever in a child and what temperature triggers newborn referral?",
        [{"section_id": "CHD-2.1", "text": "Fever = the child feels hot (or has fever by history), or temperature 37.5 C (99.5 F) or above. Look for danger signs first (ESC-5.1, ESC-5.4); in a baby under 2 months see ESC-4.3."}],
    ),
    (
        "What is the BP threshold for referring an adult to the Medical Officer?",
        [{"section_id": "NCD-1.2", "text": "Hypertension = systolic BP 140 mmHg or more and/or diastolic BP 90 mmHg or more on two different occasions. A person whose screening BP is 140/90 or more is referred to the Medical Officer (unless >= 180/110 ESC-6.4)."}],
    ),
]


def run_benchmark(out_path: Path | None = None) -> Dict[str, Any]:
    if not DEFAULT_MODEL_PATH.is_file():
        raise FileNotFoundError(f"Cached model missing: {DEFAULT_MODEL_PATH}")

    size_bytes = DEFAULT_MODEL_PATH.stat().st_size
    baseline_mem = _measure_ram_mb()

    gen = IsolatedQwenGenerator(DEFAULT_MODEL_PATH)
    latencies: List[float] = []
    tps_list: List[float] = []
    samples_out = []

    with block_outbound_network() as net_attempts:
        gen.load()
        for q, ctx in SAMPLE_CASES:
            res = gen.generate_grounded_reply(q, ctx, max_tokens=72)
            latencies.append(res.latency_ms)
            if res.latency_ms > 0 and res.completion_tokens > 0:
                tps_list.append(round(res.completion_tokens / (res.latency_ms / 1000.0), 2))
            samples_out.append(
                {
                    "question": q,
                    "answer": res.answer,
                    "cited_section_ids": res.cited_section_ids,
                    "latency_ms": res.latency_ms,
                    "completion_tokens": res.completion_tokens,
                }
            )
        network_attempts = net_attempts[0]

    peak_mem = _measure_ram_mb()
    ordered_lat = sorted(latencies)
    p50 = round(statistics.median(ordered_lat), 2)
    p95 = round(ordered_lat[min(len(ordered_lat) - 1, max(0, int(len(ordered_lat) * 0.95) - 1))], 2)

    report = {
        "status": "isolated-experimental (not connected to production /api/ask or frontend)",
        "hf_repo_id": HF_REPO_ID,
        "hf_revision": HF_REVISION,
        "model_file": str(DEFAULT_MODEL_PATH.relative_to(PROJ_ROOT)).replace("\\", "/"),
        "model_size_bytes": size_bytes,
        "model_size_mb": round(size_bytes / (1024 * 1024), 2),
        "runtime": gen._runtime_version,
        "n_ctx": gen.n_ctx,
        "n_threads": gen.n_threads,
        "load_time_ms": gen.load_time_ms,
        "baseline_ram_mb": baseline_mem["current_rss_mb"],
        "peak_ram_mb": peak_mem["peak_ram_mb"],
        "current_rss_mb": peak_mem["current_rss_mb"],
        "ram_measurement_method": peak_mem["method"],
        "cpu_latency_p50_ms": p50,
        "cpu_latency_p95_ms": p95,
        "cpu_latencies_ms": latencies,
        "mean_tokens_per_sec": round(statistics.mean(tps_list), 2) if tps_list else None,
        "network_requests_during_inference": network_attempts,
        "samples": samples_out,
        "environment": {
            "os": platform.platform(),
            "python_version": platform.python_version(),
            "machine": platform.machine(),
            "cpu_count": os.cpu_count(),
        },
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
    }
    target = out_path or (PROJ_ROOT / "local_llm" / "qwen_footprint.json")
    target.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    data = run_benchmark()
    print(json.dumps(data, indent=2, ensure_ascii=False))
