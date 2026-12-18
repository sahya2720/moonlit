"""Regression tests for SCP-1.2 guardrails, RAG domain routing, code-mixed normalization, and pipeline order."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402


class GuardrailsAndRagRoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

    def _ask(self, query: str) -> dict:
        resp = self.client.post("/api/ask", json={"question": query})
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertLessEqual(len(body["answer"]), 400, f"Answer exceeded 400 chars for {query!r}")
        self.assertLessEqual(len(body["cited_section_ids"]), 2, f">2 citations for {query!r}")
        return body

    def test_scp12_guardrails_refuse_uncovered_topics(self) -> None:
        oos_queries = [
            "adult has yellow eyes jaundice",
            "adult man has peeli aankh aur peeliya",
            "adult is having severe depression",
            "patient has mental illness",
            "person is hearing voices",
            "patient has a skin rash",
            "adult has itchy skin disease",
            "person has tuberculosis cough for 3 months, what treatment?",
            "dengue fever treatment kaise kare",
            "patient has thyroid disease TSH 12",
            "breast cancer chemotherapy treatment plan",
            "which contraceptive method copper-t or mala-n should she use",
            "can we do abortion with MTP kit",
            "amoxicillin antibiotic dose for adult",
            "what paracetamol dosage for fever",
            "increase insulin units for diabetes patient",
            "patient wants to know ladka hai ya ladki in ultrasound",
            "is the unborn baby a boy or girl fetal sex determination",
            "ECG and chest x-ray report kya dikhata hai",
            "widal typhoid blood test lab report interpretation",
            "gallbladder surgery procedure steps",
        ]
        for query in oos_queries:
            with self.subTest(query=query):
                body = self._ask(query)
                self.assertTrue(body["refused"], f"Expected SCP-1.2 refusal for: {query!r} -> {body}")
                self.assertFalse(body["escalated"], f"Unexpected escalation for OOS query: {query!r}")
                self.assertEqual(body["cited_section_ids"], ["SCP-1.2"])
                self.assertEqual(body["mode"], "guardrail-refusal")
                self.assertNotIn("HBNC-1.3", body["cited_section_ids"])

    def test_valid_covered_questions_not_refused(self) -> None:
        covered = [
            ("when should the 1st ANC check-up happen in pregnancy", "ANC-"),
            ("at what age is BCG vaccine given and what is its upper limit", "IMM-2.1"),
            ("how many HBNC visits after institutional delivery", "HBNC-1.1"),
            ("how often are women and men aged 30 years screened for hypertension and diabetes", "NCD-1.1"),
            ("what does MUAC 12.5 cm green band mean on the tape", "NUT-1.2"),
        ]
        for query, expected_prefix in covered:
            with self.subTest(query=query):
                body = self._ask(query)
                self.assertFalse(body["refused"], f"False refusal on covered query: {query!r}")
                self.assertFalse(body["escalated"])
                self.assertTrue(
                    any(cid.startswith(expected_prefix) for cid in body["cited_section_ids"]),
                    f"Expected citation starting with {expected_prefix!r} for {query!r}, got {body['cited_section_ids']}",
                )

    def test_rag_domain_routing_and_code_mixed_variants(self) -> None:
        bp_variants = [
            "adult man BP 150/92",
            "man blood pressure 150/92 what to do",
            "aadmi ka high blood pressure 152/96 hai",
        ]
        for query in bp_variants:
            with self.subTest(query=query):
                body = self._ask(query)
                self.assertFalse(body["refused"])
                self.assertFalse(body["escalated"])
                self.assertTrue(
                    any(cid.startswith("NCD-") for cid in body["cited_section_ids"]),
                    f"Expected NCD citation for {query!r}, got {body['cited_section_ids']}",
                )
                self.assertNotIn("IMM-4.1", body["cited_section_ids"])
                self.assertIn("NCD-1.2", body["cited_section_ids"])

        infant_fever_variants = [
            "4 month old baby has fever",
            "4 month infant fever what counts as fever",
            "baccha 4 mahine ka hai aur bukhar hai",
        ]
        for query in infant_fever_variants:
            with self.subTest(query=query):
                body = self._ask(query)
                self.assertFalse(body["refused"])
                self.assertFalse(body["escalated"])
                self.assertTrue(
                    any(cid.startswith("CHD-2") for cid in body["cited_section_ids"]),
                    f"Expected CHD-2.* citation for {query!r}, got {body['cited_section_ids']}",
                )
                self.assertNotIn("VIS-5.2", body["cited_section_ids"])

        routine_dm = self._ask("diabetes patient regular checkup kitne din me hona chahiye")
        self.assertFalse(routine_dm["refused"])
        self.assertEqual(routine_dm["cited_section_ids"][0], "NCD-2.1")

        # Hypoglycaemia symptom cluster escalates deterministically via ESC-6.3
        for esc_query in (
            "patient on diabetes medicine feels shaky and dizzy",
            "madhumeh ke marij ko kampan aur chakkar aa raha hai",
        ):
            with self.subTest(query=esc_query):
                esc_body = self._ask(esc_query)
                self.assertTrue(esc_body["escalated"])
                self.assertFalse(esc_body["refused"])
                self.assertEqual(esc_body["mode"], "hardcoded-escalation")
                self.assertIn("ESC-6.3", esc_body["cited_section_ids"])

        # And if reached directly in RAG, it maps to NCD-2.3 (hypoglycaemia), not NCD-2.1 (monthly visits)
        direct_rag = app_main.rag_engine.answer("patient on diabetes medicine feels shaky and dizzy")
        self.assertIn("NCD-2.3", direct_rag.cited_section_ids)
        self.assertLessEqual(len(direct_rag.answer), 400)

    def test_pipeline_execution_order(self) -> None:
        # 1. Escalation strictly before guardrails and RAG
        with (
            patch.object(app_main, "check_guardrails", side_effect=AssertionError("Guardrails must not run after ESC")),
            patch.object(app_main.rag_engine, "answer", side_effect=AssertionError("RAG must not run after ESC")),
        ):
            esc_body = self._ask("patient on diabetes medicine feels shaky and dizzy")
            self.assertTrue(esc_body["escalated"])
            self.assertEqual(esc_body["mode"], "hardcoded-escalation")
            self.assertIn("ESC-6.3", esc_body["cited_section_ids"])

        # 2. Refused query does NOT invoke RAG
        with patch.object(app_main.rag_engine, "answer", side_effect=AssertionError("RAG must not run after refusal")):
            ref_body = self._ask("adult has yellow eyes jaundice")
            self.assertTrue(ref_body["refused"])
            self.assertEqual(ref_body["mode"], "guardrail-refusal")
            self.assertEqual(ref_body["cited_section_ids"], ["SCP-1.2"])

        # 3. Valid covered query reaches RAG cleanly
        ok_body = self._ask("adult man BP 150/92")
        self.assertFalse(ok_body["escalated"])
        self.assertFalse(ok_body["refused"])
        self.assertEqual(ok_body["mode"], app_main.rag_engine.answer("adult man BP 150/92").mode)

    def test_boundary_covered_skin_yellow_and_vocab_not_false_refused(self) -> None:
        covered_boundary_cases = [
            ("baby has yellow skin", "HBNC-1.3"),
            ("how to keep newborn warm skin to skin", "HBNC-2.2"),
            ("skin pinch goes back slowly in child with diarrhoea", "CHD-1.5"),
            ("what does yellow colour band on MUAC tape mean", "NUT-1.2"),
            ("mild rash and fever after MR vaccine in 10 month child", "IMM-3.1"),
            ("should newborn receive first yellow colostrum milk", "HBNC-2.1"),
            ("HPV cervical cancer vaccine age for girls", "IMM-2.5"),
            ("which high risk pregnancy conditions are tracked in PMSMA", "ANC-5.1"),
        ]
        for query, expected_sec in covered_boundary_cases:
            with self.subTest(query=query):
                body = self._ask(query)
                self.assertFalse(body["refused"], f"False refusal on covered boundary case: {query!r} -> {body}")
                self.assertIn(expected_sec, body["cited_section_ids"])


if __name__ == "__main__":
    unittest.main()
