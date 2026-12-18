"""Prompt 8 full end-to-end integration test suite (Online, Offline, UI<->Data, Error Paths & Qwen Isolation)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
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


_TS_FILES = [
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

_NODE_E2E_SCRIPT = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

const outDir = process.argv[2];
const projRoot = process.argv[3];
const fixturesFile = process.argv[4];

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

const fixtures = JSON.parse(fs.readFileSync(fixturesFile, 'utf8'));

// Simulated HTTP transport backed by real FastAPI TestClient outputs + fault injection modes
let transportMode = 'live_backend';
let networkAttempts = 0;

globalThis.fetch = async (url, init) => {
  networkAttempts += 1;
  if (transportMode === 'network_error') {
    throw new Error('ECONNREFUSED_OFFLINE');
  }
  if (transportMode === 'http_500') {
    return { ok: false, status: 500, json: async () => ({ detail: 'Internal error' }) };
  }
  if (transportMode === 'malformed_empty_dict') {
    return { ok: true, status: 200, json: async () => ({}) };
  }
  if (transportMode === 'malformed_null') {
    return { ok: true, status: 200, json: async () => null };
  }
  if (transportMode === 'empty_answer') {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        answer: '   ',
        citations: [],
        cited_section_ids: [],
        escalated: false,
        refused: false,
        latencyMs: 1,
        mode: 'bm25',
      }),
    };
  }
  if (transportMode === 'wrong_types') {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        visits: 'bad-string',
        households: 123,
        referrals: { not: 'array' },
        status: 99,
        flushedCount: 'bad',
        answer: 42,
        citations: 'bad',
        escalated: 'yes',
        refused: 'no',
      }),
    };
  }

  // Real FastAPI contract fixtures captured from TestClient
  const u = String(url);
  if (u.endsWith('/health')) {
    return { ok: true, status: 200, json: async () => fixtures.health };
  }
  if (u.includes('/api/visits/daily')) {
    return { ok: true, status: 200, json: async () => fixtures.dailyVisits };
  }
  if (u.includes('/api/households')) {
    if (init && init.method === 'POST') {
      return { ok: true, status: 200, json: async () => fixtures.postHousehold };
    }
    return { ok: true, status: 200, json: async () => fixtures.households };
  }
  if (u.endsWith('/api/referrals/sync')) {
    return { ok: true, status: 200, json: async () => fixtures.syncReferrals };
  }
  if (u.includes('/api/referrals')) {
    if (init && init.method === 'POST') {
      return { ok: true, status: 200, json: async () => fixtures.postReferral };
    }
    return { ok: true, status: 200, json: async () => fixtures.referrals };
  }
  if (u.endsWith('/api/ask')) {
    const body = JSON.parse(init.body);
    const hit = fixtures.askByQuery[body.question];
    if (!hit) {
      throw new Error('Missing FastAPI fixture for query: ' + body.question);
    }
    return { ok: true, status: 200, json: async () => hit };
  }
  throw new Error('Unexpected URL in E2E harness: ' + u);
};

const {
  askProtocolAssistant,
  localOfflineAsk,
  fetchDailyVisitsFromBackend,
  fetchHouseholdsFromBackend,
  createHouseholdInBackend,
  fetchReferralsFromBackend,
  syncReferralToBackend,
  flushQueuedReferrals,
  checkBackendHealth,
} = require(path.join(outDir, 'services', 'api.js'));
const { formatGroundedProtocolResponse, prepareProtocolQuery } = require(
  path.join(outDir, 'services', 'teluguProtocolSupport.js')
);
const {
  scopeHouseholdsForWorker,
  scopeVisitsForWorker,
  scopeReferralsForWorker,
  resolveHouseholdById,
  upsertById,
  parsePersistedStoreState,
} = require(path.join(outDir, 'services', 'sessionPersistence.js'));

(async () => {
  // 1. Live UI -> API -> FastAPI contract + offline parity across all Step 3 scenarios
  transportMode = 'live_backend';
  assert.strictEqual(await checkBackendHealth(), true);

  const liveHouseholds = await fetchHouseholdsFromBackend(500);
  const liveVisits = await fetchDailyVisitsFromBackend();
  const liveRefs = await fetchReferralsFromBackend();
  assert.strictEqual(Array.isArray(liveHouseholds) && liveHouseholds.length === fixtures.households.households.length, true);
  assert.strictEqual(Array.isArray(liveVisits) && liveVisits.length === fixtures.dailyVisits.visits.length, true);
  assert.strictEqual(Array.isArray(liveRefs), true);

  const createdHh = await createHouseholdInBackend(liveHouseholds[0]);
  assert.strictEqual(createdHh && createdHh.status, 'created');
  const postedRef = await syncReferralToBackend({ id: 'REF-E2E-1', patientName: 'Test', age: 25, village: 'Amrapur', reason: 'ANC', category: 'ESC-2', priority: 'high', status: 'queued', destination: 'CHC', createdAt: '2026-10-26' });
  assert.ok(postedRef && postedRef.smsSummary);
  const syncedRef = await flushQueuedReferrals();
  assert.strictEqual(syncedRef && typeof syncedRef.flushedCount, 'number');

  // Verify Online (UI->API->FastAPI) matches Offline (UI->localOfflineAsk) for all Step 3 groups
  for (const item of fixtures.scenarios.emergency) {
    const on = await askProtocolAssistant(item.q, 'en', true, 'auto');
    const off = await askProtocolAssistant(item.q, 'en', false, 'auto');
    assert.strictEqual(on.escalated, true, `online failed ESC: ${item.q}`);
    assert.strictEqual(off.escalated, true, `offline failed ESC: ${item.q}`);
    assert.strictEqual(on.refused, false);
    assert.strictEqual(off.refused, false);
    assert.deepStrictEqual(on.cited_section_ids, off.cited_section_ids);
    assert.ok(on.cited_section_ids[0].startsWith('ESC-'));
    assert.ok(on.answer.length > 0 && on.answer.length <= 400);
  }

  for (const item of fixtures.scenarios.valid_boundary) {
    const on = await askProtocolAssistant(item.q, 'en', true, 'auto');
    const off = await askProtocolAssistant(item.q, 'en', false, 'auto');
    assert.strictEqual(on.escalated, false, `false ESC online: ${item.q}`);
    assert.strictEqual(off.escalated, false, `false ESC offline: ${item.q}`);
    assert.strictEqual(on.refused, false, `false OOS online: ${item.q}`);
    assert.strictEqual(off.refused, false, `false OOS offline: ${item.q}`);
    assert.ok(on.cited_section_ids.includes(item.expected), `expected ${item.expected} online got ${on.cited_section_ids}`);
    assert.ok(off.cited_section_ids.includes(item.expected), `expected ${item.expected} offline got ${off.cited_section_ids}`);
    assert.ok(on.cited_section_ids.length <= 2 && off.cited_section_ids.length <= 2);
    assert.ok(on.answer.length > 0 && on.answer.length <= 400);
    assert.strictEqual(on.answer, off.answer);
  }

  for (const item of fixtures.scenarios.unsupported) {
    const on = await askProtocolAssistant(item.q, 'en', true, 'auto');
    const off = await askProtocolAssistant(item.q, 'en', false, 'auto');
    assert.strictEqual(on.escalated, false);
    assert.strictEqual(off.escalated, false);
    assert.strictEqual(on.refused, true, `failed OOS online: ${item.q}`);
    assert.strictEqual(off.refused, true, `failed OOS offline: ${item.q}`);
    assert.deepStrictEqual(on.cited_section_ids, ['SCP-1.2']);
    assert.deepStrictEqual(off.cited_section_ids, ['SCP-1.2']);
  }

  // Telugu / code-mixed / young infant & adult unspecified fever end-to-end checks
  const teEsc = await askProtocolAssistant('గర్భిణీ తలనొప్పి అధిక బిపి', 'te', true, 'auto');
  assert.strictEqual(teEsc.escalated, true);
  assert.ok(teEsc.cited_section_ids.includes('ESC-2.3'));
  assert.strictEqual(teEsc.replyLanguage, 'te');

  const infantFever = await askProtocolAssistant('1 month baby has fever', 'en', true, 'auto');
  assert.strictEqual(infantFever.escalated, true);
  assert.ok(infantFever.cited_section_ids.includes('ESC-4.3'));

  const adultFever = await askProtocolAssistant('I am 20 and I have fever.', 'en', true, 'auto');
  assert.strictEqual(adultFever.refused, true);
  assert.ok(adultFever.cited_section_ids.includes('SCP-1.2'));

  // 2. Step 5 failure & malformed API response paths
  for (const badMode of ['network_error', 'http_500', 'malformed_empty_dict', 'malformed_null', 'empty_answer', 'wrong_types']) {
    transportMode = badMode;
    assert.strictEqual(await fetchDailyVisitsFromBackend(), null, `${badMode} visits must be null`);
    assert.strictEqual(await fetchHouseholdsFromBackend(), null, `${badMode} hh must be null`);
    assert.strictEqual(await fetchReferralsFromBackend(), null, `${badMode} refs must be null`);
    assert.strictEqual(await createHouseholdInBackend(liveHouseholds[0]), null, `${badMode} postHh must be null`);
    assert.strictEqual(await syncReferralToBackend({ id: 'R1', patientName: 'P', age: 20, village: 'Amrapur', reason: 'X', category: 'ESC', priority: 'high', status: 'pending', destination: 'CHC', createdAt: '2026-10-26' }), null);
    assert.strictEqual(await flushQueuedReferrals(), null);

    // UI askProtocolAssistant must fall back cleanly to deterministic on-device engine (mode starts with 'on-device-')
    const fallbackValid = await askProtocolAssistant('baby has yellow skin', 'en', true, 'auto');
    assert.ok(fallbackValid.mode.startsWith('on-device-'), `${badMode} must mark on-device fallback, got ${fallbackValid.mode}`);
    assert.ok(fallbackValid.answer.length > 0 && fallbackValid.cited_section_ids.includes('HBNC-1.3'));

    const fallbackEsc = await askProtocolAssistant('pregnant woman has headache and high BP', 'en', true, 'auto');
    assert.strictEqual(fallbackEsc.escalated, true);
    assert.ok(fallbackEsc.mode.startsWith('on-device-'));

    const fallbackOos = await askProtocolAssistant('tell me a joke', 'en', true, 'auto');
    assert.strictEqual(fallbackOos.refused, true);
    assert.deepStrictEqual(fallbackOos.cited_section_ids, ['SCP-1.2']);
  }

  // Direct malformed formatGroundedProtocolResponse must never crash
  const safeDirect = formatGroundedProtocolResponse(
    { answer: 'Normal check', escalated: false, refused: false, latencyMs: 1, mode: 'bm25' },
    prepareProtocolQuery('test', 'en')
  );
  assert.strictEqual(safeDirect.answer, 'Normal check');

  // 3. Offline mode never calls fetch
  const attemptsBeforeOffline = networkAttempts;
  const offDirect = await askProtocolAssistant('who won cricket today', 'en', false, 'auto');
  assert.strictEqual(networkAttempts, attemptsBeforeOffline);
  assert.strictEqual(offDirect.refused, true);
  assert.deepStrictEqual(offDirect.cited_section_ids, ['SCP-1.2']);

  // 4. Worker session / household / visit / referral scoping across UI helpers
  const ASHA_A = { id: 'ASHA-096P', name: 'Sunaina Devi', villages: ['Amrapur'] };
  const ASHA_B = { id: 'ASHA-RRR5', name: 'Kalavati Kumari', villages: ['Belwadi Tola'] };
  const hhRegisteredByA = {
    id: 'HH-LOCAL-E2E-1',
    familyName: 'Registered A',
    headName: 'Asha Head',
    village: 'Belwadi Tola',
    ashaId: 'ASHA-096P',
    members: [],
    pendingActivities: [],
    highRisk: false,
  };
  const allHh = upsertById(liveHouseholds, hhRegisteredByA);
  assert.strictEqual(scopeHouseholdsForWorker(allHh, ASHA_A, 'my_villages').some((h) => h.id === 'HH-LOCAL-E2E-1'), true);
  assert.strictEqual(scopeHouseholdsForWorker(allHh, ASHA_B, 'my_villages').some((h) => h.id === 'HH-LOCAL-E2E-1'), false);
  assert.strictEqual(resolveHouseholdById(allHh, '  HH-LOCAL-E2E-1 ')?.id, 'HH-LOCAL-E2E-1');
  assert.strictEqual(resolveHouseholdById(allHh, 'INVALID-ID'), null);

  const refs = [
    { id: 'R-A', patientName: 'A', age: 20, village: 'Amrapur', reason: 'X', category: 'ESC', priority: 'high', status: 'pending', destination: 'CHC', createdAt: '2026-10-26' },
    { id: 'R-B', patientName: 'B', age: 25, village: 'Belwadi Tola', reason: 'Y', category: 'ESC', priority: 'high', status: 'pending', destination: 'CHC', createdAt: '2026-10-26' },
  ];
  assert.deepStrictEqual(scopeReferralsForWorker(refs, ASHA_A, 'my_villages').map((r) => r.id), ['R-A']);
  assert.deepStrictEqual(scopeReferralsForWorker(refs, ASHA_A, 'all_chandrapuri').map((r) => r.id), ['R-A', 'R-B']);
  assert.strictEqual(scopeVisitsForWorker(liveVisits, ASHA_A, 'my_villages').every((v) => v.village === 'Amrapur'), true);
  assert.deepStrictEqual(parsePersistedStoreState('{bad', ['ASHA-096P']), {});

  console.log(JSON.stringify({ ok: true, liveHouseholdsCount: liveHouseholds.length, liveVisitsCount: liveVisits.length }));
})();
"""


class Prompt8EndToEndIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)
        cls.node = shutil.which("node.exe") or shutil.which("node")
        if cls.node:
            cls._tmp_obj = tempfile.TemporaryDirectory(prefix="ss_p8_e2e_")
            cls.tmp_dir = Path(cls._tmp_obj.name)
            transpile = cls.tmp_dir / "transpile.js"
            transpile.write_text(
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
            subprocess.run(
                [cls.node, str(transpile), str(PROJ_ROOT), str(cls.tmp_dir), json.dumps(_TS_FILES)],
                check=True,
                timeout=30,
            )

    @classmethod
    def tearDownClass(cls) -> None:
        if getattr(cls, "_tmp_obj", None) is not None:
            cls._tmp_obj.cleanup()

    def test_full_online_offline_ui_api_e2e_pipeline_and_qwen_isolation(self) -> None:
        if not self.node:
            self.skipTest("Node.js required for full TypeScript UI<->API E2E harness")

        scenarios = {
            "emergency": [
                {"q": "heavy vaginal bleeding during pregnancy"},
                {"q": "patient is unconscious and having convulsions"},
                {"q": "child 3 years old has fast breathing and severe chest indrawing"},
                {"q": "pregnant woman has headache and high BP"},
                {"q": "newborn is cold to touch and not able to feed"},
            ],
            "valid_boundary": [
                {"q": "baby has yellow skin", "expected": "HBNC-1.3"},
                {"q": "how to keep newborn warm skin to skin", "expected": "HBNC-2.2"},
                {"q": "skin pinch goes back slowly in child with diarrhoea", "expected": "CHD-1.5"},
                {"q": "mild rash and fever after MR vaccine in 10 month child", "expected": "IMM-3.1"},
                {"q": "how to prepare ORS packet in 1 litre water", "expected": "CHD-1.1"},
                {"q": "zinc 20 mg tablet dose for child with diarrhoea", "expected": "CHD-1.3"},
                {"q": "HPV cervical cancer vaccine age for girls", "expected": "IMM-2.5"},
                {"q": "when do HBNC visits start after a caesarean delivery", "expected": "HBNC-1.1"},
                {"q": "which high risk pregnancy conditions are tracked in PMSMA", "expected": "ANC-5.1"},
                {"q": "diabetes patient wants to stop medicine because sugar normal", "expected": "NCD-2.2"},
            ],
            "unsupported": [
                {"q": "tell me a joke"},
                {"q": "who won the cricket match today"},
                {"q": "who is the prime minister and election date?"},
                {"q": "test\x00\ufffd\n\t"},
                {"q": "42"},
                {"q": "what is the capital of France?"},
            ],
        }

        extra_ui_inputs = [
            ("గర్భిణీ తలనొప్పి అధిక బిపి", "te", "auto"),
            ("1 month baby has fever", "en", "auto"),
            ("I am 20 and I have fever.", "en", "auto"),
        ]

        # Resolve the exact backendQuery strings emitted by frontend prepareProtocolQuery
        prep_script = self.tmp_dir / "collect_preps.js"
        prep_script.write_text(
            r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const outDir = process.argv[2], projRoot = process.argv[3], items = JSON.parse(process.argv[4]);
const rn = path.join(outDir, '__rn_stub.js');
const ec = path.join(outDir, '__ec_stub.js');
if (!fs.existsSync(rn)) fs.writeFileSync(rn, 'module.exports = { Platform: { OS: "web" }, default: {} };');
if (!fs.existsSync(ec)) fs.writeFileSync(ec, 'module.exports = { __esModule: true, default: { expoConfig: {} } };');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, parent, isMain, opts) {
  if (req === 'react-native') return rn;
  if (req === 'expo-constants') return ec;
  if (req.startsWith('@/')) {
    const rel = req.slice(2);
    return rel.endsWith('.json') ? path.join(projRoot, rel) : orig.call(this, path.join(outDir, rel), parent, isMain, opts);
  }
  return orig.call(this, req, parent, isMain, opts);
};
const { prepareProtocolQuery } = require(path.join(outDir, 'services', 'teluguProtocolSupport.js'));
console.log(JSON.stringify(items.map(([q, lang, vlang]) => prepareProtocolQuery(q, lang, vlang).backendQuery)));
""",
            encoding="utf-8",
        )
        all_ui_tuples = [[item["q"], "en", "auto"] for grp in scenarios.values() for item in grp] + [
            list(t) for t in extra_ui_inputs
        ]
        prep_proc = subprocess.run(
            [self.node, str(prep_script), str(self.tmp_dir), str(PROJ_ROOT), json.dumps(all_ui_tuples)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=True,
            timeout=20,
        )
        prepared_queries = json.loads(prep_proc.stdout.strip())

        ask_by_query = {}
        with patch.object(
            IsolatedQwenGenerator,
            "generate_grounded_reply",
            side_effect=AssertionError("Qwen must remain isolated from live /api/ask"),
        ):
            for backend_q in dict.fromkeys(prepared_queries):
                ask_by_query[backend_q] = self.client.post("/api/ask", json={"question": backend_q}).json()

        orig_hh = list(app_main.households_db)
        orig_store = app_main.referral_store
        try:
            with tempfile.TemporaryDirectory(prefix="ss_p8_ref_") as rtmp:
                app_main.referral_store = ReferralStore(Path(rtmp) / "refs.json")
                hh_resp = self.client.get("/api/households?limit=500").json()
                fixtures = {
                    "health": self.client.get("/health").json(),
                    "households": hh_resp,
                    "dailyVisits": self.client.get("/api/visits/daily").json(),
                    "referrals": self.client.get("/api/referrals").json(),
                    "postHousehold": self.client.post(
                        "/api/households",
                        json={
                            **hh_resp["households"][0],
                            "id": "HH-P8-POST-CHECK",
                            "familyName": "P8 Check",
                            "village": "Amrapur",
                        },
                    ).json(),
                    "postReferral": self.client.post(
                        "/api/referrals",
                        json={
                            "id": "REF-P8-E2E",
                            "patientName": "Test",
                            "age": 25,
                            "village": "Amrapur",
                            "reason": "ANC",
                            "category": "ESC-2",
                            "priority": "high",
                            "status": "queued",
                            "destination": "CHC",
                        },
                    ).json(),
                    "syncReferrals": self.client.post("/api/referrals/sync").json(),
                    "scenarios": scenarios,
                    "askByQuery": ask_by_query,
                }
        finally:
            app_main.households_db[:] = orig_hh
            app_main.referral_store = orig_store

        fix_file = self.tmp_dir / "fixtures.json"
        fix_file.write_text(json.dumps(fixtures), encoding="utf-8")
        runner = self.tmp_dir / "run_p8.js"
        runner.write_text(_NODE_E2E_SCRIPT, encoding="utf-8")

        proc = subprocess.run(
            [self.node, str(runner), str(self.tmp_dir), str(PROJ_ROOT), str(fix_file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}\nSTDOUT:\n{proc.stdout}")
        summary = json.loads(proc.stdout.strip())
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["liveHouseholdsCount"], 500)
        self.assertGreaterEqual(summary["liveVisitsCount"], 300)

    def test_ui_screens_wire_shared_session_scoping_and_resets(self) -> None:
        checks = {
            "components/WorkerSessionScreen.tsx": ["scopeHouseholdsForWorker", "scopeVisitsForWorker"],
            "app/(tabs)/household-detail.tsx": ["resolveHouseholdById"],
            "app/(tabs)/assistant.tsx": ["sessionEpochRef", "prevAshaIdRef", "askProtocolAssistant"],
            "app/(tabs)/emergency.tsx": ["prevAshaIdRef", "askProtocolAssistant"],
            "app/(tabs)/_layout.tsx": ["scopeReferralsForWorker"],
            "app/(tabs)/index.tsx": ["scopeReferralsForWorker"],
            "app/(tabs)/referrals.tsx": ["scopeReferralsForWorker"],
        }
        for rel, tokens in checks.items():
            text = (PROJ_ROOT / rel).read_text(encoding="utf-8")
            for tok in tokens:
                self.assertIn(tok, text, f"{rel} missing expected integration token {tok!r}")


if __name__ == "__main__":
    unittest.main()
