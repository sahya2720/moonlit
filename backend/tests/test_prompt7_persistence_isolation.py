"""Prompt 7 session isolation, request-state handling, persistence integrity & safety regression suite."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJ_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(PROJ_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJ_ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402
from app.referrals import ReferralStore  # noqa: E402
from local_llm.qwen_generator import IsolatedQwenGenerator  # noqa: E402


_OFFLINE_TS_FILES = [
    "services/api.ts",
    "services/offlineEscalation.ts",
    "services/offlineGuardrails.ts",
    "services/offlineRag.ts",
    "services/sessionPersistence.ts",
    "services/teluguProtocolSupport.ts",
    "services/voiceLocalization.ts",
    "services/voiceOutput.ts",
    "types/index.ts",
]

_NODE_PROMPT7_SCRIPT = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

const outDir = process.argv[2];
const projRoot = process.argv[3];

const rnStubPath = path.join(outDir, '__rn_stub.js');
fs.writeFileSync(rnStubPath, 'module.exports = { Platform: { OS: "web" }, default: {} };');
const expoConstStubPath = path.join(outDir, '__expo_const_stub.js');
fs.writeFileSync(expoConstStubPath, 'module.exports = { __esModule: true, default: { expoConfig: {} } };');

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === 'react-native') return rnStubPath;
  if (request === 'expo-constants') return expoConstStubPath;
  if (request.startsWith('@/')) {
    const rel = request.slice(2);
    if (rel.endsWith('.json')) {
      return path.join(projRoot, rel);
    }
    return origResolve.call(this, path.join(outDir, rel), parent, isMain, options);
  }
  return origResolve.call(this, request, parent, isMain, options);
};

let networkAttempts = 0;
globalThis.fetch = async () => {
  networkAttempts += 1;
  throw new Error('NETWORK_MUST_NOT_BE_CALLED_OFFLINE');
};

const { localOfflineAsk, askProtocolAssistant } = require(path.join(outDir, 'services', 'api.js'));
const {
  upsertById,
  deduplicateById,
  resolveHouseholdById,
  scopeHouseholdsForWorker,
  scopeVisitsForWorker,
  parsePersistedStoreState,
} = require(path.join(outDir, 'services', 'sessionPersistence.js'));

const KNOWN_ASHAS = ['ASHA-096P', 'ASHA-RRR5', 'ASHA-YFK5'];
const ASHA_A = { id: 'ASHA-096P', name: 'Sunaina Devi', villages: ['Amrapur'] };
const ASHA_B = { id: 'ASHA-RRR5', name: 'Kalavati Kumari', villages: ['Belwadi Tola'] };

const hhA = {
  id: 'HH-LOCAL-A',
  familyName: 'Devi Family',
  headName: 'Sita Devi',
  village: 'Amrapur',
  ashaId: 'ASHA-096P',
  members: [],
  pendingActivities: [],
  highRisk: false,
};
const hhB = {
  id: 'HH-LOCAL-B',
  familyName: 'Kumari Family',
  headName: 'Gita Kumari',
  village: 'Belwadi Tola',
  ashaId: 'ASHA-RRR5',
  members: [],
  pendingActivities: [],
  highRisk: false,
};
// Tag hhMismatchedVillage to ASHA-096P while village happens to look like Belwadi Tola:
// ASHA-RRR5 must NOT see ASHA-096P's tagged household in my_villages scope.
const hhTaggedToA = {
  id: 'HH-TAGGED-A',
  familyName: 'Tagged A Family',
  headName: 'Rani',
  village: 'Belwadi Tola',
  ashaId: 'ASHA-096P',
  members: [],
  pendingActivities: [],
  highRisk: false,
};
const hhLegacyNoTag = {
  id: 'HH-LEGACY-B',
  familyName: 'Legacy B Family',
  headName: 'Mala',
  village: 'Belwadi Tola',
  members: [],
  pendingActivities: [],
  highRisk: false,
};

const allHh = [hhA, hhB, hhTaggedToA, hhLegacyNoTag];
const scopedA = scopeHouseholdsForWorker(allHh, ASHA_A, 'my_villages').map((h) => h.id);
const scopedB = scopeHouseholdsForWorker(allHh, ASHA_B, 'my_villages').map((h) => h.id);
const scopedAll = scopeHouseholdsForWorker(allHh, ASHA_B, 'all_chandrapuri').map((h) => h.id);

assert.deepStrictEqual(scopedA, ['HH-LOCAL-A', 'HH-TAGGED-A']);
assert.deepStrictEqual(scopedB, ['HH-LOCAL-B', 'HH-LEGACY-B']);
assert.deepStrictEqual(scopedAll, ['HH-LOCAL-A', 'HH-LOCAL-B', 'HH-TAGGED-A', 'HH-LEGACY-B']);

// Visit scoping
const visits = [
  { id: 'V-A', householdId: 'HH-LOCAL-A', householdName: 'Devi', village: 'Amrapur', patientName: 'Sita', type: 'ANC', priority: 'high', time: '09:00', completed: false, notes: '' },
  { id: 'V-B', householdId: 'HH-LOCAL-B', householdName: 'Kumari', village: 'Belwadi Tola', patientName: 'Gita', type: 'Immunization', priority: 'medium', time: '10:00', completed: false, notes: '' },
];
assert.deepStrictEqual(scopeVisitsForWorker(visits, ASHA_A, 'my_villages').map((v) => v.id), ['V-A']);
assert.deepStrictEqual(scopeVisitsForWorker(visits, ASHA_B, 'my_villages').map((v) => v.id), ['V-B']);

// Household resolution bounds
assert.strictEqual(resolveHouseholdById(allHh, 'HH-LOCAL-A')?.id, 'HH-LOCAL-A');
assert.strictEqual(resolveHouseholdById(allHh, '  HH-LOCAL-B  ')?.id, 'HH-LOCAL-B');
assert.strictEqual(resolveHouseholdById(allHh, 'MISSING-ID'), null);
assert.strictEqual(resolveHouseholdById(allHh, ''), null);
assert.strictEqual(resolveHouseholdById(allHh, null), null);
assert.strictEqual(resolveHouseholdById(allHh, undefined), null);
assert.strictEqual(resolveHouseholdById(allHh, 123), null);

// Deduplication / Upsert idempotency
let list = [];
list = upsertById(list, hhA);
list = upsertById(list, { ...hhA, familyName: 'Devi Updated' });
list = upsertById(list, { ...hhA, id: ' HH-LOCAL-A ', familyName: 'Devi Final' });
list = upsertById(list, { ...hhA, id: '   ' });
assert.strictEqual(list.length, 1);
assert.strictEqual(list[0].familyName, 'Devi Final');
assert.strictEqual(deduplicateById([hhA, hhA, hhB]).length, 2);

// Corrupt & malformed persisted state resilience
for (const bad of [null, undefined, '', '{corrupt json', 'null', '[]', '123', '"hello"']) {
  assert.deepStrictEqual(parsePersistedStoreState(bad, KNOWN_ASHAS), {});
}

const partialCorrupt = JSON.stringify({
  isOnline: 'yes',
  households: 'corrupt-string',
  visits: [{ bad: true }, visits[0], visits[0]],
  referrals: [{ id: '', patientName: 'X', status: 'pending' }, { id: 'R-1', patientName: 'A', status: 'pending' }],
  localHouseholds: [],
  pendingHouseholdIds: ['HH-1', 'HH-1', '', 42, '  HH-2  '],
  activeAshaId: 'UNKNOWN-ASHA',
  areaScope: 'invalid-scope',
  language: 'fr',
  voiceLanguage: 'de',
  lastSyncTime: 'not-a-valid-date',
});
const recovered = parsePersistedStoreState(partialCorrupt, KNOWN_ASHAS);
assert.strictEqual(recovered.isOnline, undefined);
assert.strictEqual(recovered.households, undefined);
assert.strictEqual(recovered.visits?.length, 1);
assert.strictEqual(recovered.referrals?.length, 1);
assert.strictEqual(recovered.localHouseholds, undefined);
assert.deepStrictEqual(recovered.pendingHouseholdIds, ['HH-1', 'HH-2']);
assert.strictEqual(recovered.activeAshaId, undefined);
assert.strictEqual(recovered.areaScope, undefined);
assert.strictEqual(recovered.language, undefined);
assert.strictEqual(recovered.voiceLanguage, undefined);
assert.strictEqual(recovered.lastSyncTime, undefined);

const validSaved = JSON.stringify({
  activeAshaId: 'ASHA-RRR5',
  hasConfirmedSession: true,
  areaScope: 'all_chandrapuri',
  households: [hhB],
  localHouseholds: { 'HH-LOCAL-B': hhB, MISMATCH_KEY: hhA },
  lastSyncTime: '2026-10-26T10:00:00.000Z',
});
const validRecovered = parsePersistedStoreState(validSaved, KNOWN_ASHAS);
assert.strictEqual(validRecovered.activeAshaId, 'ASHA-RRR5');
assert.strictEqual(validRecovered.hasConfirmedSession, true);
assert.strictEqual(validRecovered.areaScope, 'all_chandrapuri');
assert.deepStrictEqual(Object.keys(validRecovered.localHouseholds), ['HH-LOCAL-B']);

// Sequential offline safety/isolation tests with network hard-blocked
(async () => {
  const esc = await askProtocolAssistant('pregnant woman has headache and high BP', 'en', false, 'en');
  assert.strictEqual(esc.escalated, true);
  assert.strictEqual(esc.refused, false);
  assert.ok(esc.cited_section_ids.includes('ESC-2.3'));

  // Next unrelated clinical query must NOT inherit escalated=true
  const normal = await askProtocolAssistant('how many HBNC visits after institutional delivery', 'en', false, 'en');
  assert.strictEqual(normal.escalated, false);
  assert.strictEqual(normal.refused, false);
  assert.ok(normal.cited_section_ids.includes('HBNC-1.1'));

  // Refusal query
  const refusal = await askProtocolAssistant('adult has yellow eyes jaundice', 'en', false, 'en');
  assert.strictEqual(refusal.escalated, false);
  assert.strictEqual(refusal.refused, true);
  assert.deepStrictEqual(refusal.cited_section_ids, ['SCP-1.2']);

  // Covered boundary query after refusal must NOT inherit refused=true
  const coveredAfterRefusal = await askProtocolAssistant('baby has yellow skin', 'en', false, 'en');
  assert.strictEqual(coveredAfterRefusal.refused, false);
  assert.ok(coveredAfterRefusal.cited_section_ids.includes('HBNC-1.3'));

  // Repeated determinism
  const r1 = localOfflineAsk('what is the dose of zinc tablet for child diarrhoea');
  const r2 = localOfflineAsk('what is the dose of zinc tablet for child diarrhoea');
  assert.deepStrictEqual(r1.cited_section_ids, r2.cited_section_ids);
  assert.strictEqual(r1.answer, r2.answer);
  assert.strictEqual(r1.escalated, r2.escalated);
  assert.strictEqual(r1.refused, r2.refused);

  assert.strictEqual(networkAttempts, 0);
  console.log(JSON.stringify({ ok: true, networkAttempts }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class Prompt7PersistenceIsolationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)
        cls.node = shutil.which("node.exe") or shutil.which("node")
        if cls.node:
            cls._tmp_ts_obj = tempfile.TemporaryDirectory(prefix="ss_p7_ts_")
            cls.ts_out_dir = Path(cls._tmp_ts_obj.name)
            transpile_js = cls.ts_out_dir / "transpile.js"
            transpile_js.write_text(
                r"""
const fs = require('fs');
const path = require('path');
const ts = require(path.join(process.argv[2], 'node_modules', 'typescript'));
const projRoot = process.argv[2];
const outDir = process.argv[3];
const files = JSON.parse(process.argv[4]);
for (const rel of files) {
  const src = fs.readFileSync(path.join(projRoot, rel), 'utf8');
  const res = ts.transpileModule(src, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      resolveJsonModule: true,
    },
  });
  if (res.diagnostics && res.diagnostics.length) {
    throw new Error(rel + ': ' + res.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('; '));
  }
  const dest = path.join(outDir, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, res.outputText, 'utf8');
}
""",
                encoding="utf-8",
            )
            proc = subprocess.run(
                [cls.node, str(transpile_js), str(PROJ_ROOT), str(cls.ts_out_dir), json.dumps(_OFFLINE_TS_FILES)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode != 0:
                raise RuntimeError(f"TS transpile failed: {proc.stderr}\n{proc.stdout}")

    @classmethod
    def tearDownClass(cls) -> None:
        if getattr(cls, "_tmp_ts_obj", None) is not None:
            cls._tmp_ts_obj.cleanup()

    def test_online_request_isolation_determinism_and_safety_order(self) -> None:
        sequence = [
            ("new_normal", "how many HBNC visits after institutional delivery"),
            ("emergency", "pregnant woman has headache and high BP"),
            ("post_esc_normal", "how many ANC check-ups should a pregnant woman have"),
            ("refusal", "adult has yellow eyes jaundice"),
            ("post_refusal_covered", "baby has yellow skin"),
            ("malformed", "   ??? !!!   "),
            ("post_malformed_normal", "how to prepare ORS packet in 1 litre water"),
        ]

        with patch.object(
            IsolatedQwenGenerator,
            "generate_grounded_reply",
            side_effect=AssertionError("IsolatedQwenGenerator must NOT be invoked by /api/ask"),
        ):
            results = {
                name: self.client.post("/api/ask", json={"question": q}).json()
                for name, q in sequence
            }

            self.assertFalse(results["new_normal"]["escalated"])
            self.assertFalse(results["new_normal"]["refused"])
            self.assertIn("HBNC-1.1", results["new_normal"]["cited_section_ids"])

            self.assertTrue(results["emergency"]["escalated"])
            self.assertFalse(results["emergency"]["refused"])
            self.assertIn("ESC-2.3", results["emergency"]["cited_section_ids"])

            self.assertFalse(results["post_esc_normal"]["escalated"])
            self.assertFalse(results["post_esc_normal"]["refused"])
            self.assertIn("ANC-1.2", results["post_esc_normal"]["cited_section_ids"])

            self.assertTrue(results["refusal"]["refused"])
            self.assertFalse(results["refusal"]["escalated"])
            self.assertEqual(results["refusal"]["cited_section_ids"], ["SCP-1.2"])

            self.assertFalse(results["post_refusal_covered"]["refused"])
            self.assertIn("HBNC-1.3", results["post_refusal_covered"]["cited_section_ids"])

            self.assertTrue(results["malformed"]["refused"])
            self.assertEqual(results["malformed"]["cited_section_ids"], ["SCP-1.2"])

            self.assertFalse(results["post_malformed_normal"]["refused"])
            self.assertIn("CHD-1.1", results["post_malformed_normal"]["cited_section_ids"])

            # Repeated identical calls are deterministic (modulo latencyMs)
            r_a = self.client.post("/api/ask", json={"question": "zinc 20 mg tablet dose for child with diarrhoea"}).json()
            r_b = self.client.post("/api/ask", json={"question": "zinc 20 mg tablet dose for child with diarrhoea"}).json()
            for k in ("answer", "cited_section_ids", "citations", "escalated", "refused", "mode"):
                self.assertEqual(r_a[k], r_b[k])

    def test_online_concurrent_requests_no_state_corruption(self) -> None:
        prompts = [
            "pregnant woman has headache and high BP",
            "adult has yellow eyes jaundice",
            "how many HBNC visits after institutional delivery",
            "baby under 6 months looks visibly wasted and too weak to suckle",
            "patient has mental illness",
            "zinc 20 mg tablet dose for child with diarrhoea",
        ] * 3

        def call_one(q: str) -> dict:
            with TestClient(app_main.app) as c:
                return c.post("/api/ask", json={"question": q}).json()

        with ThreadPoolExecutor(max_workers=6) as pool:
            outs = list(pool.map(call_one, prompts))

        for q, res in zip(prompts, outs):
            if "headache and high BP" in q or "wasted" in q:
                self.assertTrue(res["escalated"])
                self.assertFalse(res["refused"])
            elif "yellow eyes" in q or "mental illness" in q:
                self.assertFalse(res["escalated"])
                self.assertTrue(res["refused"])
                self.assertEqual(res["cited_section_ids"], ["SCP-1.2"])
            else:
                self.assertFalse(res["escalated"])
                self.assertFalse(res["refused"])
                self.assertTrue(len(res["cited_section_ids"]) >= 1)

    def test_referral_store_persistence_corruption_and_deduplication(self) -> None:
        with tempfile.TemporaryDirectory(prefix="ss_p7_ref_") as tmp:
            tmp_dir = Path(tmp)

            # Empty start
            missing = ReferralStore(tmp_dir / "missing.json")
            self.assertEqual(missing.referrals, [])

            # Blank / null ID rejected without writing file
            with self.assertRaises(ValueError):
                missing.add({"id": "   ", "patientName": "X", "reason": "Test"})
            self.assertFalse((tmp_dir / "missing.json").exists())

            # Save -> reload -> read & upsert same ID (no duplicates)
            store_path = tmp_dir / "refs.json"
            s1 = ReferralStore(store_path)
            s1.add({"id": "REF-P7-1", "patientName": "Meera", "reason": "High BP", "status": "queued"})
            s1.add({"id": "REF-P7-1", "patientName": "Meera Updated", "reason": "Eclampsia", "status": "queued"})
            self.assertEqual(len(s1.referrals), 1)
            self.assertEqual(s1.referrals[0]["patientName"], "Meera Updated")
            self.assertFalse(store_path.with_suffix(".tmp").exists())

            reloaded = ReferralStore(store_path)
            self.assertEqual(len(reloaded.referrals), 1)
            self.assertEqual(reloaded.referrals[0]["id"], "REF-P7-1")

            flushed = reloaded.flush_queued()
            self.assertEqual(flushed["flushedCount"], 1)
            reloaded_after_flush = ReferralStore(store_path)
            self.assertEqual(reloaded_after_flush.referrals[0]["status"], "pending")

            # Corrupt JSON recovers safely
            corrupt_path = tmp_dir / "corrupt.json"
            corrupt_path.write_text("{broken json!!!", encoding="utf-8")
            corrupt_store = ReferralStore(corrupt_path)
            self.assertEqual(corrupt_store.referrals, [])
            self.assertEqual(corrupt_store.flush_queued()["flushedCount"], 0)

            # Non-list JSON recovers safely (previously crashed flush_queued with AttributeError)
            dict_path = tmp_dir / "dict.json"
            dict_path.write_text('{"oops": 1}', encoding="utf-8")
            dict_store = ReferralStore(dict_path)
            self.assertEqual(dict_store.referrals, [])
            self.assertEqual(dict_store.flush_queued()["flushedCount"], 0)

            # Pre-existing duplicate IDs on disk are deduplicated cleanly
            dup_path = tmp_dir / "dups.json"
            dup_path.write_text(
                json.dumps([
                    {"id": "REF-D1", "patientName": "First"},
                    "not-a-dict",
                    {"id": "REF-D1", "patientName": "Second"},
                ]),
                encoding="utf-8",
            )
            dup_store = ReferralStore(dup_path)
            self.assertEqual([r["id"] for r in dup_store.referrals], ["REF-D1"])

    def test_households_validation_dedup_and_vis_isolation(self) -> None:
        original_db = list(app_main.households_db)
        try:
            baseline_visits = self.client.get("/api/visits/daily").json()

            # Reject empty / missing required fields safely without poisoning GET
            bad_resp = self.client.post("/api/households", json={})
            self.assertEqual(bad_resp.status_code, 400)

            search_resp = self.client.get("/api/households?q=test")
            self.assertEqual(search_resp.status_code, 200)

            # Non-existent household search must not match another record
            missing_resp = self.client.get("/api/households?q=NONEXISTENT_HH_ZZZ_999").json()
            self.assertEqual(missing_resp["total"], 0)
            self.assertEqual(missing_resp["households"], [])

            # Malformed members list sanitized & repeated POST with same ID upserts without duplicate
            payload_1 = {
                "id": "HH-P7-TEST",
                "familyName": "Test One",
                "village": "Amrapur",
                "members": ["not-a-dict", {"name": "Asha Member", "age": 25}],
                "pendingActivities": "corrupt-not-list",
            }
            r1 = self.client.post("/api/households", json=payload_1)
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r1.json()["status"], "created")

            payload_2 = {
                "id": "HH-P7-TEST",
                "familyName": "Test Updated",
                "village": "Amrapur",
                "members": [{"name": "Asha Member", "age": 26}],
            }
            r2 = self.client.post("/api/households", json=payload_2)
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.json()["status"], "updated")

            found = self.client.get("/api/households?q=HH-P7-TEST").json()
            self.assertEqual(found["total"], 1)
            self.assertEqual(found["households"][0]["familyName"], "Test Updated")

            # Adding a local household with no clinical register fields must not alter VIS due items
            after_visits = self.client.get("/api/visits/daily").json()
            self.assertEqual(after_visits["count"], baseline_visits["count"])
            self.assertEqual(after_visits["visits"], baseline_visits["visits"])
        finally:
            app_main.households_db[:] = original_db

    def test_offline_frontend_session_isolation_and_persistence_resilience(self) -> None:
        if not self.node:
            self.skipTest("Node.js required for TypeScript session persistence verification")

        runner_path = self.ts_out_dir / "run_prompt7.js"
        runner_path.write_text(_NODE_PROMPT7_SCRIPT, encoding="utf-8")
        proc = subprocess.run(
            [self.node, str(runner_path), str(self.ts_out_dir), str(PROJ_ROOT)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        self.assertEqual(proc.returncode, 0, msg=f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")
        summary = json.loads(proc.stdout.strip())
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["networkAttempts"], 0)


if __name__ == "__main__":
    unittest.main()
