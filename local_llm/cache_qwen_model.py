"""One-time offline cache script for the H5-recommended Qwen2.5-0.5B-Instruct-GGUF model.

Run manually while online. Never imported or triggered by the application or tests.
Pinned to the exact Hugging Face repo & commit in H5 `download_models.py`.
"""

from __future__ import annotations

import argparse
import shutil
import sys
import urllib.request
from pathlib import Path

PROJ_ROOT = Path(__file__).resolve().parent.parent
HF_REPO_ID = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
HF_REVISION = "9217f5db79a29953eb74d5343926648285ec7e67"
PINNED_FILES = (
    "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    "LICENSE",
    "README.md",
)
DEFAULT_DEST_DIR = PROJ_ROOT / "models" / "Qwen__Qwen2.5-0.5B-Instruct-GGUF"


def _hf_resolve_url(filename: str) -> str:
    return f"https://huggingface.co/{HF_REPO_ID}/resolve/{HF_REVISION}/{filename}"


def download_file(filename: str, dest_dir: Path) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    target = dest_dir / filename
    url = _hf_resolve_url(filename)

    head_req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "SwasthyaSaathi-H5/1.0"})
    expected_len = None
    with urllib.request.urlopen(head_req, timeout=20) as resp:
        cl = resp.headers.get("Content-Length")
        if cl and cl.isdigit():
            expected_len = int(cl)

    if target.is_file() and (expected_len is None or target.stat().st_size == expected_len):
        print(f"Already cached: {target} ({target.stat().st_size:,} bytes)")
        return target

    part = dest_dir / f"{filename}.part"
    print(f"Downloading {url} -> {target} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "SwasthyaSaathi-H5/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp, open(part, "wb") as out_f:
        shutil.copyfileobj(resp, out_f, length=1024 * 1024)

    actual_len = part.stat().st_size
    if expected_len is not None and actual_len != expected_len:
        part.unlink(missing_ok=True)
        raise RuntimeError(f"Size mismatch for {filename}: got {actual_len}, expected {expected_len}")

    part.replace(target)
    print(f"Cached: {target} ({actual_len:,} bytes)")
    return target


def main() -> int:
    ap = argparse.ArgumentParser(description="Cache H5-recommended Qwen2.5-0.5B-Instruct-GGUF locally.")
    ap.add_argument("--dir", type=Path, default=DEFAULT_DEST_DIR)
    args = ap.parse_args()

    for fname in PINNED_FILES:
        download_file(fname, args.dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
