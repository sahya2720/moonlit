"""Export the complete 9-document / 107-section H5 protocol index for offline frontend use."""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
PROJ_ROOT = BACKEND_DIR.parent

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.rag import CODE_MIXED_SYNONYMS, OfflineProtocolRAG, _STOPWORDS  # noqa: E402


def build_offline_protocol_bundle(out_path: Path | None = None) -> Path:
    rag = OfflineProtocolRAG()
    if len(rag.chunks) != 107:
        raise RuntimeError(
            f"Expected 107 official H5 leaf sections from 9 protocol docs, found {len(rag.chunks)} at {rag.protocols_path}"
        )

    sections = []
    for chunk in rag.chunks:
        tf = Counter(chunk.tokens)
        sections.append(
            {
                "id": chunk.doc_id,
                "title": chunk.title,
                "section": chunk.section,
                "cat": chunk.category,
                "content": chunk.content,
                "title_tokens": list(dict.fromkeys(chunk.title_tokens)),
                "dl": len(chunk.tokens),
                "tf": dict(tf),
            }
        )

    payload = {
        "version": "hc05-rag-107-v1",
        "doc_count": len({c.title for c in rag.chunks}),
        "section_count": len(sections),
        "avg_dl": round(rag.avg_dl, 4),
        "stopwords": sorted(_STOPWORDS),
        "synonyms": CODE_MIXED_SYNONYMS,
        "idf": {term: round(val, 4) for term, val in sorted(rag.idf.items())},
        "sections": sections,
    }

    target = out_path or (PROJ_ROOT / "data" / "protocol_index.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    # Compact separators keep low-end Android APK/web bundle footprint small while preserving all 107 sections verbatim
    target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return target


if __name__ == "__main__":
    dest = build_offline_protocol_bundle()
    size_kb = dest.stat().st_size / 1024
    print(f"Exported 107-section offline index -> {dest} ({size_kb:.2f} KB)")
