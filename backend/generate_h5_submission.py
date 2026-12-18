"""Reproducible H5 submission generator for Swasthya Saathi.

Produces the official deliverables from the existing backend pipeline:
  - submission/H5_answers.jsonl   (all 200 test questions via FastAPI /api/ask)
  - submission/H5_visit_list.csv  (full 500-household VIS-1..VIS-6 engine)
  - submission/H5_footprint.json  (measured RAM, CPU latency, disk footprint)
  - FULL_CODE/                    (clean reproducible source snapshot)
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

BACKEND_DIR = Path(__file__).resolve().parent
PROJ_ROOT = BACKEND_DIR.parent


def _find_h5_pack_dir(start_dir: Path) -> Path:
    """Locate H5 starter pack from repo root or an unpacked FULL_CODE/ copy."""
    for base in [start_dir, *list(start_dir.parents)[:4]]:
        for rel in (
            Path("H5_Frontline_Health_Worker_Companion") / "H5_Frontline_Health_Worker_Companion",
            Path("H5_Frontline_Health_Worker_Companion"),
        ):
            cand = base / rel
            if (cand / "data").is_dir():
                return cand
    return start_dir / "H5_Frontline_Health_Worker_Companion" / "H5_Frontline_Health_Worker_Companion"


H5_PACK_DIR = _find_h5_pack_dir(PROJ_ROOT)
H5_DATA_DIR = H5_PACK_DIR / "data"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from evaluate import write_h5_visit_list_csv  # noqa: E402
from app.footprint import build_footprint_report  # noqa: E402
from app import main as app_main  # noqa: E402


FULL_CODE_INCLUDE_DIRS = [
    "app",
    "assets",
    "components",
    "data",
    "hooks",
    "local_llm",
    "services",
    "store",
    "types",
]
FULL_CODE_INCLUDE_FILES = [
    ".gitignore",
    ".prettierrc",
    "app.json",
    "eslint.config.js",
    "expo-env.d.ts",
    "package.json",
    "package-lock.json",
    "README.md",
    "theme.ts",
    "tsconfig.json",
]
FULL_CODE_BACKEND_DIRS = ["app", "protocols", "tests"]
FULL_CODE_BACKEND_FILES = [
    "cache_voice_models.py",
    "evaluate.py",
    "export_offline_bundle.py",
    "generate_h5_submission.py",
    "requirements.txt",
]


def _ignore_copy(_src: str, names: List[str]) -> List[str]:
    skip = {"__pycache__", ".pytest_cache", ".mypy_cache", ".DS_Store"}
    return [n for n in names if n in skip or n.endswith((".pyc", ".pyo"))]


def sync_full_code(target_dir: Path) -> None:
    """Populate FULL_CODE/ with clean project source needed to reproduce everything."""
    if target_dir.exists():
        shutil.rmtree(target_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    for rel in FULL_CODE_INCLUDE_DIRS:
        src = PROJ_ROOT / rel
        if src.is_dir():
            shutil.copytree(src, target_dir / rel, ignore=_ignore_copy)

    for rel in FULL_CODE_INCLUDE_FILES:
        src = PROJ_ROOT / rel
        if src.is_file():
            shutil.copy2(src, target_dir / rel)

    be_dest = target_dir / "backend"
    be_dest.mkdir(parents=True, exist_ok=True)
    for rel in FULL_CODE_BACKEND_DIRS:
        src = BACKEND_DIR / rel
        if src.is_dir():
            shutil.copytree(src, be_dest / rel, ignore=_ignore_copy)
    for rel in FULL_CODE_BACKEND_FILES:
        src = BACKEND_DIR / rel
        if src.is_file():
            shutil.copy2(src, be_dest / rel)


def _validate_submission(sub_dir: Path, expected_questions_count: int) -> None:
    answers_path = sub_dir / "H5_answers.jsonl"
    visits_path = sub_dir / "H5_visit_list.csv"
    footprint_path = sub_dir / "H5_footprint.json"

    # 1. Validate H5_answers.jsonl
    lines = [ln for ln in answers_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    if len(lines) != expected_questions_count:
        raise ValueError(f"Expected {expected_questions_count} answer lines, found {len(lines)}")
    seen_qids: set[str] = set()
    for idx, line in enumerate(lines, 1):
        rec = json.loads(line)
        for key, typ in {
            "question_id": str,
            "answer_text": str,
            "cited_section_ids": list,
            "escalate": bool,
            "refused": bool,
            "latency_ms": (int, float),
        }.items():
            if key not in rec:
                raise ValueError(f"Line {idx} missing key {key}")
            val = rec[key]
            if typ is bool and not isinstance(val, bool):
                raise ValueError(f"Line {idx} key {key} must be bool")
            if typ is not bool and (isinstance(val, bool) or not isinstance(val, typ)):
                raise ValueError(f"Line {idx} key {key} has invalid type {type(val).__name__}")
        if len(rec["cited_section_ids"]) > 2:
            raise ValueError(f"Line {idx} cited >2 sections: {rec['cited_section_ids']}")
        if len(rec["answer_text"]) > 400:
            raise ValueError(f"Line {idx} answer exceeds 400 chars: {len(rec['answer_text'])}")
        if rec["question_id"] in seen_qids:
            raise ValueError(f"Duplicate question_id {rec['question_id']}")
        seen_qids.add(rec["question_id"])

    # 2. Validate H5_visit_list.csv
    with open(visits_path, encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or not {"member_id", "due_item", "priority"}.issubset(reader.fieldnames):
            raise ValueError(f"Invalid CSV headers in {visits_path}: {reader.fieldnames}")
        seen_vis: set[str] = set()
        vis_rows = 0
        for row in reader:
            vis_rows += 1
            mid = (row["member_id"] or "").strip()
            item = (row["due_item"] or "").strip()
            prio = int(row["priority"])
            if not mid or not item or prio not in (1, 2, 3):
                raise ValueError(f"Invalid VIS row: {row}")
            vkey = f"{mid}|{re.sub(r'[^a-z0-9]', '', item.lower())}"
            if vkey in seen_vis:
                raise ValueError(f"Duplicate (member_id, due_item): {vkey}")
            seen_vis.add(vkey)
    if vis_rows == 0:
        raise ValueError("H5_visit_list.csv is empty")

    # 3. Validate H5_footprint.json
    fp = json.loads(footprint_path.read_text(encoding="utf-8"))
    if fp.get("ram_measurement_method") != "unavailable":
        if not fp.get("peak_ram_mb") or fp["peak_ram_mb"] <= 0:
            raise ValueError(f"Expected non-zero peak_ram_mb, got {fp.get('peak_ram_mb')}")
        if not fp.get("current_rss_mb") or fp["current_rss_mb"] <= 0:
            raise ValueError(f"Expected non-zero current_rss_mb, got {fp.get('current_rss_mb')}")


def generate_submission(
    *,
    out_dir: Path,
    split: str = "test",
    update_full_code: bool = True,
) -> Dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    q_csv = H5_DATA_DIR / f"questions_{split}.csv"
    if not q_csv.exists():
        raise FileNotFoundError(f"Questions file not found: {q_csv}")

    t_cold0 = time.perf_counter()
    # Warm/time fresh offline engines cleanly for cold-init measurement alongside live FastAPI client
    _cold_rag = app_main.OfflineProtocolRAG()
    _cold_reg = app_main.load_or_create_register(app_main.DATA_DIR)
    cold_init_ms = (time.perf_counter() - t_cold0) * 1000
    del _cold_rag, _cold_reg

    client = TestClient(app_main.app)

    with open(q_csv, encoding="utf-8-sig", newline="") as f:
        q_rows = list(csv.DictReader(f))

    latencies_ms: List[float] = []
    answers_path = out_dir / "H5_answers.jsonl"
    with open(answers_path, "w", encoding="utf-8", newline="\n") as out_f:
        for row in q_rows:
            qid = row["question_id"].strip()
            q_text = row["question_text"]
            t_req0 = time.perf_counter()
            resp = client.post("/api/ask", json={"question": q_text})
            elapsed_ms = round((time.perf_counter() - t_req0) * 1000, 3)
            if resp.status_code != 200:
                raise RuntimeError(f"/api/ask failed on {qid}: {resp.status_code} {resp.text}")
            payload = resp.json()
            handler_ms = float(payload.get("latencyMs") or elapsed_ms)
            measured_ms = handler_ms if handler_ms > 0 else elapsed_ms
            latencies_ms.append(measured_ms)
            record = {
                "question_id": qid,
                "answer_text": payload["answer"][:400],
                "cited_section_ids": list(payload.get("cited_section_ids") or [])[:2],
                "escalate": bool(payload["escalated"]),
                "refused": bool(payload["refused"]),
                "latency_ms": round(measured_ms, 3),
            }
            out_f.write(json.dumps(record, ensure_ascii=False) + "\n")

    visits_path = out_dir / "H5_visit_list.csv"
    write_h5_visit_list_csv(visits_path, households=app_main.households_db)
    with open(visits_path, encoding="utf-8", newline="") as vf:
        vis_rows_count = max(0, sum(1 for _ in vf) - 1)

    footprint = build_footprint_report(
        latencies_ms=latencies_ms,
        protocol_chunks=len(app_main.rag_engine.chunks),
        protocol_corpus_kb=app_main.rag_engine.corpus_size_bytes() / 1024,
        households_count=len(app_main.households_db),
        vis_rows_count=vis_rows_count,
        cold_init_ms=cold_init_ms,
        llm_loaded=app_main.rag_engine._llm is not None,
        model_dirs=[PROJ_ROOT / "models", BACKEND_DIR / "models", H5_PACK_DIR / "models"],
    )
    footprint_path = out_dir / "H5_footprint.json"
    footprint_path.write_text(json.dumps(footprint, indent=2) + "\n", encoding="utf-8")

    if update_full_code:
        sync_full_code(PROJ_ROOT / "FULL_CODE")

    _validate_submission(out_dir, expected_questions_count=len(q_rows))

    return {
        "answers_count": len(q_rows),
        "visit_rows_count": vis_rows_count,
        "footprint": footprint,
        "submission_dir": str(out_dir),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Generate official H5 submission artifacts & FULL_CODE snapshot.")
    ap.add_argument("--out", type=Path, default=PROJ_ROOT / "submission", help="Output submission directory.")
    ap.add_argument("--split", choices=["test", "dev"], default="test", help="Question CSV split (default: test).")
    ap.add_argument("--no-full-code", action="store_true", help="Skip syncing FULL_CODE/.")
    args = ap.parse_args()

    summary = generate_submission(
        out_dir=args.out,
        split=args.split,
        update_full_code=not args.no_full_code,
    )
    fp = summary["footprint"]
    print(f"Generated {summary['answers_count']} answers -> {args.out / 'H5_answers.jsonl'}")
    print(f"Generated {summary['visit_rows_count']} VIS rows -> {args.out / 'H5_visit_list.csv'}")
    print(
        f"Footprint -> peak_ram={fp['peak_ram_mb']} MB, rss={fp['current_rss_mb']} MB "
        f"({fp['ram_measurement_method']}), p50={fp['cpu_latency_p50_ms']} ms, p95={fp['cpu_latency_p95_ms']} ms"
    )
    if not args.no_full_code:
        print(f"Synced clean project source -> {PROJ_ROOT / 'FULL_CODE'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
