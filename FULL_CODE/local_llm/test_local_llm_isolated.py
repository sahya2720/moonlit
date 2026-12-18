"""Isolated unit & offline-network verification for Qwen2.5-0.5B-Instruct-GGUF."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

PROJ_ROOT = Path(__file__).resolve().parent.parent
if str(PROJ_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJ_ROOT))

from local_llm.benchmark_qwen import block_outbound_network  # noqa: E402
from local_llm.qwen_generator import DEFAULT_MODEL_PATH, IsolatedQwenGenerator  # noqa: E402


class IsolatedQwenTests(unittest.TestCase):
    def test_cached_gguf_exists_and_matches_expected_size(self) -> None:
        self.assertTrue(DEFAULT_MODEL_PATH.is_file(), f"Missing cached GGUF: {DEFAULT_MODEL_PATH}")
        size_mb = DEFAULT_MODEL_PATH.stat().st_size / (1024 * 1024)
        self.assertGreater(size_mb, 400.0)
        self.assertLess(size_mb, 600.0)

    def test_missing_model_fails_without_downloading(self) -> None:
        gen = IsolatedQwenGenerator(PROJ_ROOT / "models" / "nonexistent_qwen_test.gguf")
        with block_outbound_network() as net_attempts:
            with self.assertRaises(FileNotFoundError):
                gen.load()
        self.assertEqual(net_attempts[0], 0)

    def test_offline_cpu_inference_with_network_disabled(self) -> None:
        gen = IsolatedQwenGenerator(DEFAULT_MODEL_PATH, n_ctx=512, n_threads=min(4, os.cpu_count() or 2))
        with block_outbound_network() as net_attempts:
            res = gen.generate_grounded_reply(
                "When is the 4th ANC check-up scheduled?",
                [
                    {
                        "section_id": "ANC-1.2",
                        "text": "Every pregnant woman should have at least four ANC check-ups: 1st within 12 weeks, 2nd 14-26 weeks, 3rd 28-34 weeks, 4th between 36 weeks and term.",
                    }
                ],
                max_tokens=48,
                max_chars=400,
            )
        self.assertEqual(net_attempts[0], 0)
        self.assertTrue(res.offline_only)
        self.assertLessEqual(len(res.answer), 400)
        self.assertGreater(len(res.answer), 10)
        self.assertEqual(res.cited_section_ids, ["ANC-1.2"])
        self.assertIn("ANC-1.2", res.answer)
        self.assertGreater(res.latency_ms, 0)


if __name__ == "__main__":
    unittest.main()
