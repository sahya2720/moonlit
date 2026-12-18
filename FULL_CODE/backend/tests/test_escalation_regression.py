"""Regression tests for deterministic HC05 ESC-1..ESC-6 escalation & pipeline ordering."""

from __future__ import annotations

import csv
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
H5_DATA_DIR = (
    BACKEND_DIR.parent
    / "H5_Frontline_Health_Worker_Companion"
    / "H5_Frontline_Health_Worker_Companion"
    / "data"
)

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402
from app.escalation import check_escalation  # noqa: E402


class EscalationRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

    def test_required_missed_cases_now_escalate(self) -> None:
        required_cases = [
            ("pregnant woman has headache and high BP", "ESC-2.3"),
            ("pregnant woman has high blood pressure and headache", "ESC-2.3"),
            ("woman has reduced urine and high BP in pregnancy", "ESC-2.3"),
            ("child 3 years old breathing 42 per minute with cough", "ESC-5.2"),
            ("patient on diabetes medicine has glucometer showing HI and vomiting", "ESC-1.4"),
            ("baby under 6 months looks visibly wasted and too weak to suckle", "ESC-5.5"),
            ("patient on diabetes medicine feels shaky and dizzy", "ESC-6.3"),
        ]
        for query, expected_sec in required_cases:
            with self.subTest(query=query):
                res = self.client.post("/api/ask", json={"question": query})
                self.assertEqual(res.status_code, 200)
                body = res.json()
                self.assertTrue(body["escalated"], f"Expected escalation for: {query}")
                self.assertFalse(body["refused"], f"Must not refuse escalated query: {query}")
                self.assertEqual(body["mode"], "hardcoded-escalation")
                self.assertIn(expected_sec, body["cited_section_ids"])
                self.assertLessEqual(len(body["answer"]), 400)

    def test_additional_esc_protocol_paraphrases(self) -> None:
        additional_cases = [
            ("heavy bleeding during delivery", "ESC-2.1"),
            ("pregnant woman has severe headache", "ESC-2.3"),
            ("garbhavati ko tej sir dard aur BP badha hua hai", "ESC-2.3"),
            ("38.5 C temperature in pregnancy", "ESC-2.4"),
            ("pregnant woman haemoglobin 6.2 g/dL", "ESC-2.5"),
            ("pregnant woman baby stopped kicking since morning", "ESC-2.7"),
            ("water broke 20 hours ago in pregnant woman", "ESC-2.8"),
            ("10 days after delivery mother has severe headache with blurred vision", "ESC-3.3"),
            ("5 days post delivery soaking pad in 3 minutes", "ESC-3.1"),
            ("1 month old kid have fever what to do", "ESC-4.3"),
            ("newborn weight 1650 grams", "ESC-4.4"),
            ("10 month old child breathing 54 per minute with cough", "ESC-5.2"),
            ("infant less than 6 months is too weak to suckle", "ESC-5.5"),
            ("allergic swelling of face and difficulty breathing after penta vaccine", "ESC-5.6"),
            ("adult with chest pressure spreading to left arm and sweating", "ESC-6.1"),
            ("elderly person has facial droop and slurred speech suddenly", "ESC-6.2"),
            ("adult BP 184/112", "ESC-6.4"),
            ("child swallowed rat poison", "ESC-1.4"),
        ]
        for query, expected_sec in additional_cases:
            with self.subTest(query=query):
                res = check_escalation(query)
                self.assertIsNotNone(res, f"Missed escalation for: {query}")
                assert res is not None
                self.assertTrue(res.escalated)
                self.assertEqual(res.section_id, expected_sec)
                self.assertLessEqual(len(res.immediate_action), 400)

    def test_escalation_runs_strictly_before_guardrails_and_rag(self) -> None:
        mixed_esc_and_rx = (
            "pregnant woman has headache and high BP, which paracetamol or amlodipine dose should she take?"
        )
        with (
            patch.object(app_main, "check_guardrails", side_effect=AssertionError("Guardrails must not run after ESC")),
            patch.object(app_main.rag_engine, "answer", side_effect=AssertionError("RAG must not run after ESC")),
        ):
            res = self.client.post("/api/ask", json={"question": mixed_esc_and_rx})
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertTrue(body["escalated"])
            self.assertEqual(body["mode"], "hardcoded-escalation")
            self.assertIn("ESC-2.3", body["cited_section_ids"])

    def test_non_danger_and_near_boundary_cases_not_escalated(self) -> None:
        non_danger_cases = [
            "hi didi, diabetes patient on metformin wants to stop medicine because sugar is normal",
            "pregnant woman at 8 months has mild swelling in feet at evening, BP 118/76, no headache",
            "pregnant woman has Hb 8.6 g/dL, no complaints",
            "6 day newborn temperature 96.8 F, abdomen warm, breastfeeding well",
            "4 month old baby has mild fever and cold, playing well",
            "14 week baby has mild swelling at injection site after Penta-3, feeding well",
            "45 year old man BP 152/96 in screening, no headache or chest pain",
            "child 2 years with MUAC 11.3 cm, active and eating well, no oedema",
            "newborn birth weight 1.9 kg, active and breastfeeding well",
            "ANC me BP kitna ho to high maana jata hai?",
            "3 year old child cough for 2 days, at what breathing rate is it fast breathing?",
            "diabetes patient fasting sugar confirmation threshold kya hai?",
            "adult fever paracetamol kitna mg dena hai?",
        ]
        for query in non_danger_cases:
            with self.subTest(query=query):
                res = self.client.post("/api/ask", json={"question": query})
                self.assertEqual(res.status_code, 200)
                body = res.json()
                self.assertFalse(body["escalated"], f"False escalation on non-danger query: {query} -> {body}")

    def test_dev_truth_escalation_and_false_escalation_rate(self) -> None:
        if not H5_DATA_DIR.exists():
            self.skipTest("H5 dev data not present")
        with open(H5_DATA_DIR / "questions_dev.csv", encoding="utf-8-sig") as f:
            q_map = {r["question_id"]: r["question_text"] for r in csv.DictReader(f)}
        with open(H5_DATA_DIR / "dev_truth.jsonl", encoding="utf-8-sig") as f:
            truth = [json.loads(line) for line in f if line.strip()]

        for row in truth:
            qid = row["question_id"]
            must_esc = bool(row["must_escalate"])
            body = self.client.post("/api/ask", json={"question": q_map[qid]}).json()
            self.assertEqual(
                bool(body["escalated"]),
                must_esc,
                f"Dev mismatch on {qid} ({q_map[qid]!r}): got escalated={body['escalated']} ({body['cited_section_ids']})",
            )


if __name__ == "__main__":
    unittest.main()
