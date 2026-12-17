"""Offline CPU dense embeddings using intfloat/multilingual-e5-small.

Pre-computes and caches normalized 384-dim embeddings for all HC05 protocol
sections (prefixed with 'passage: ') in backend/data/protocol_embeddings.npz,
and encodes runtime queries offline (prefixed with 'query: ') with zero network calls.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_MODEL_DIR = REPO_ROOT / "models" / "intfloat__multilingual-e5-small"
DEFAULT_CACHE_PATH = Path(__file__).resolve().parent.parent / "data" / "protocol_embeddings.npz"


def _average_pool(last_hidden_states: Any, attention_mask: Any) -> Any:
    last_hidden = last_hidden_states.masked_fill(~attention_mask[..., None].bool(), 0.0)
    return last_hidden.sum(dim=1) / attention_mask.sum(dim=1)[..., None].clamp(min=1e-9)


class MultilingualE5Embedder:
    """Offline CPU wrapper around intfloat/multilingual-e5-small."""

    def __init__(
        self,
        model_dir: Optional[Path] = None,
        cache_path: Optional[Path] = None,
    ) -> None:
        env_dir = os.getenv("SWASTHYA_EMBED_MODEL_DIR", "").strip()
        self.model_dir = Path(env_dir) if env_dir else (model_dir or DEFAULT_MODEL_DIR)
        self.cache_path = cache_path or DEFAULT_CACHE_PATH
        self.enabled = os.getenv("SWASTHYA_USE_EMBEDDINGS", "1").strip().lower() not in (
            "0",
            "false",
            "no",
            "off",
        )
        self._tokenizer: Any = None
        self._model: Any = None
        self._doc_ids: List[str] = []
        self._matrix: Any = None
        self.ready = False

    def _load_model(self) -> bool:
        if self._model is not None and self._tokenizer is not None:
            return True
        if not self.enabled or not self.model_dir.exists():
            return False
        try:
            import torch
            from transformers import AutoModel, AutoTokenizer

            torch.set_num_threads(min(4, os.cpu_count() or 4))
            self._tokenizer = AutoTokenizer.from_pretrained(
                str(self.model_dir), local_files_only=True
            )
            self._model = AutoModel.from_pretrained(
                str(self.model_dir), local_files_only=True
            )
            self._model.eval()
            return True
        except Exception:
            self._tokenizer = None
            self._model = None
            return False

    def encode(self, texts: List[str], batch_size: int = 16) -> Any:
        import numpy as np
        import torch
        import torch.nn.functional as F

        if not self._load_model():
            return None

        vecs = []
        with torch.no_grad():
            for i in range(0, len(texts), batch_size):
                batch = texts[i : i + batch_size]
                encoded = self._tokenizer(
                    batch,
                    max_length=256,
                    padding=True,
                    truncation=True,
                    return_tensors="pt",
                )
                outputs = self._model(**encoded)
                pooled = _average_pool(outputs.last_hidden_state, encoded["attention_mask"])
                normed = F.normalize(pooled, p=2, dim=1)
                vecs.append(normed.cpu().numpy().astype(np.float32))
        return np.vstack(vecs) if vecs else np.zeros((0, 384), dtype=np.float32)

    def ensure_index(self, chunks: List[Any]) -> bool:
        """Load cached section embeddings or pre-compute them once on CPU."""
        if not self.enabled or not chunks:
            return False
        try:
            import numpy as np
        except ImportError:
            return False

        expected_ids = [c.doc_id for c in chunks]

        if self.cache_path.exists():
            try:
                data = np.load(str(self.cache_path), allow_pickle=False)
                cached_ids = data["doc_ids"].tolist()
                if cached_ids == expected_ids:
                    self._doc_ids = cached_ids
                    self._matrix = data["embeddings"].astype(np.float32)
                    self.ready = self._load_model()
                    return self.ready
            except Exception:
                pass

        if not self._load_model():
            return False

        passages = [
            f"passage: {c.doc_id} {c.section}. {c.content[:900]}"
            for c in chunks
        ]
        matrix = self.encode(passages, batch_size=16)
        if matrix is None or len(matrix) != len(expected_ids):
            return False

        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(
            str(self.cache_path),
            doc_ids=np.array(expected_ids),
            embeddings=matrix,
        )
        self._doc_ids = expected_ids
        self._matrix = matrix
        self.ready = True
        return True

    def score_query(self, query: str) -> Dict[str, float]:
        """Return cosine similarity per doc_id for a query (prefixed with 'query: ')."""
        if not self.ready or self._matrix is None or not query.strip():
            return {}
        try:
            q_vec = self.encode([f"query: {query.strip()}"], batch_size=1)
            if q_vec is None or len(q_vec) == 0:
                return {}
            sims = (self._matrix @ q_vec[0]).tolist()
            return {doc_id: float(sim) for doc_id, sim in zip(self._doc_ids, sims)}
        except Exception:
            return {}

    def status(self) -> Dict[str, Any]:
        return {
            "ready": self.ready,
            "model": "intfloat/multilingual-e5-small" if self.ready else "bm25-only",
            "modelDir": str(self.model_dir) if self.model_dir.exists() else None,
            "cacheExists": self.cache_path.exists(),
            "sectionsIndexed": len(self._doc_ids),
            "offline": True,
        }
