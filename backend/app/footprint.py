"""Real offline CPU, memory (RSS / Peak RAM), and model-size footprint instrumentation."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import os
import platform
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional


def measure_memory_mb() -> Dict[str, Any]:
    """Measure live process RSS and Peak RAM in MB using psutil or native OS APIs.

    Never returns fake zeros: if no OS memory backend is accessible, `method` is
    marked `'unavailable'` and values are `None`.
    """
    # 1. Prefer psutil when installed
    try:
        import psutil  # type: ignore

        mem = psutil.Process(os.getpid()).memory_info()
        rss_mb = round(mem.rss / (1024 * 1024), 2)
        peak_raw = getattr(mem, "peak_wset", None)
        if peak_raw is None:
            try:
                import resource  # type: ignore

                ru_max = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                peak_raw = ru_max if sys.platform == "darwin" else ru_max * 1024
            except Exception:
                peak_raw = mem.rss
        peak_mb = round(peak_raw / (1024 * 1024), 2)
        return {
            "current_rss_mb": rss_mb,
            "peak_ram_mb": peak_mb,
            "ram_measurement_method": "psutil",
        }
    except ImportError:
        pass
    except Exception:
        pass

    # 2. Windows native psapi.GetProcessMemoryInfo via ctypes
    if os.name == "nt":
        try:
            class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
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
            psapi.GetProcessMemoryInfo.argtypes = [
                ctypes.wintypes.HANDLE,
                ctypes.POINTER(PROCESS_MEMORY_COUNTERS),
                ctypes.wintypes.DWORD,
            ]
            psapi.GetProcessMemoryInfo.restype = ctypes.wintypes.BOOL

            pmc = PROCESS_MEMORY_COUNTERS()
            pmc.cb = ctypes.sizeof(pmc)
            if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
                return {
                    "current_rss_mb": round(pmc.WorkingSetSize / (1024 * 1024), 2),
                    "peak_ram_mb": round(pmc.PeakWorkingSetSize / (1024 * 1024), 2),
                    "ram_measurement_method": "win32-psapi-GetProcessMemoryInfo",
                }
        except Exception:
            pass

    # 3. POSIX resource.getrusage + /proc/self/status
    try:
        import resource  # type: ignore

        ru_max = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        peak_bytes = ru_max if sys.platform == "darwin" else ru_max * 1024
        peak_mb = round(peak_bytes / (1024 * 1024), 2)
        rss_mb = peak_mb
        proc_status = Path("/proc/self/status")
        if proc_status.exists():
            for line in proc_status.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith("VmRSS:"):
                    parts = line.split()
                    if len(parts) >= 2 and parts[1].isdigit():
                        rss_mb = round(int(parts[1]) / 1024, 2)
                elif line.startswith("VmHWM:"):
                    parts = line.split()
                    if len(parts) >= 2 and parts[1].isdigit():
                        peak_mb = round(int(parts[1]) / 1024, 2)
        return {
            "current_rss_mb": rss_mb,
            "peak_ram_mb": peak_mb,
            "ram_measurement_method": "posix-resource-getrusage",
        }
    except Exception:
        pass

    return {
        "current_rss_mb": None,
        "peak_ram_mb": None,
        "ram_measurement_method": "unavailable",
    }


def measure_model_size_mb(llm_loaded: bool = False, extra_paths: Optional[Iterable[Path]] = None) -> float:
    """Measure actual size on disk of any cached neural model weights in MB."""
    total_bytes = 0
    seen: set[Path] = set()
    weight_exts = {".gguf", ".onnx", ".safetensors", ".bin", ".pt", ".pth"}

    llm_env = os.environ.get("SWASTHYA_LLM_PATH")
    if llm_env and llm_loaded:
        p = Path(llm_env)
        if p.is_file():
            resolved = p.resolve()
            seen.add(resolved)
            total_bytes += resolved.stat().st_size

    for cand_dir in extra_paths or ():
        if cand_dir.is_dir():
            for f in cand_dir.rglob("*"):
                if f.is_file() and f.suffix.lower() in weight_exts:
                    resolved = f.resolve()
                    if resolved not in seen:
                        seen.add(resolved)
                        total_bytes += resolved.stat().st_size

    return round(total_bytes / (1024 * 1024), 3)


def compute_latency_stats_ms(latencies_ms: List[float]) -> Dict[str, float]:
    """Compute real p50 (median) and p95 latencies from per-question CPU timings."""
    if not latencies_ms:
        return {"p50_ms": 0.0, "p95_ms": 0.0}
    ordered = sorted(float(x) for x in latencies_ms)
    p50 = round(statistics.median(ordered), 3)
    p95_idx = min(len(ordered) - 1, max(0, int(len(ordered) * 0.95) - 1))
    p95 = round(ordered[p95_idx], 3)
    return {"p50_ms": p50, "p95_ms": p95}


def build_footprint_report(
    *,
    latencies_ms: List[float],
    protocol_chunks: int,
    protocol_corpus_kb: float,
    households_count: int,
    vis_rows_count: int,
    cold_init_ms: float,
    llm_loaded: bool = False,
    model_dirs: Optional[Iterable[Path]] = None,
) -> Dict[str, Any]:
    """Assemble the official H5_footprint.json report from measured runtime values."""
    mem = measure_memory_mb()
    lat = compute_latency_stats_ms(latencies_ms)
    model_size_mb = measure_model_size_mb(llm_loaded=llm_loaded, extra_paths=model_dirs)
    if llm_loaded:
        model_names = ["local-llm", "BM25-keyword-retriever + ESC-1..6 + SCP-1.2"]
    elif model_size_mb > 0:
        has_voice = any(
            d.is_dir() and ((d / "voice" / "piper").is_dir() or (d / "voice" / "indic_te").is_dir())
            for d in (model_dirs or ())
        )
        if has_voice:
            model_names = [
                "bm25-protocol-retriever + ESC-1..6 + SCP-1.2 (live /api/ask text path uses 0 MB neural weights; cached offline Qwen2.5-0.5B GGUF isolated in local_llm/ + Piper TE/HI TTS & IndicConformer/Whisper STT in models/voice/)"
            ]
        else:
            model_names = [
                "bm25-protocol-retriever + ESC-1..6 + SCP-1.2 (live path uses 0 MB neural weights; cached offline Qwen2.5-0.5B-Instruct Q4_K_M GGUF isolated in local_llm/)"
            ]
    else:
        model_names = ["bm25-protocol-retriever (no neural LLM/embedding model; deterministic ESC-1..6 & SCP-1.2)"]
    return {
        "model_names": model_names,
        "neural_llm_in_live_path": bool(llm_loaded),
        "model_size_mb": model_size_mb,
        "peak_ram_mb": mem["peak_ram_mb"],
        "current_rss_mb": mem["current_rss_mb"],
        "ram_measurement_method": mem["ram_measurement_method"],
        "median_latency_ms_cpu": lat["p50_ms"],
        "cpu_latency_p50_ms": lat["p50_ms"],
        "cpu_latency_p95_ms": lat["p95_ms"],
        "cold_init_ms": round(cold_init_ms, 2),
        "offline": True,
        "protocol_chunks": int(protocol_chunks),
        "protocol_corpus_kb": round(protocol_corpus_kb, 2),
        "households_count": int(households_count),
        "vis_rows_count": int(vis_rows_count),
        "backend": "FastAPI offline CPU pipeline (ESC-1..6 -> SCP-1.2 -> BM25 RAG + VIS-1..6)",
        "measurement_environment": {
            "os": platform.platform(),
            "python_version": platform.python_version(),
            "machine": platform.machine(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
        },
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
    }
