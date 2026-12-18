"""Prompt 9 aggressive adversarial testing, boundary stress, online/offline parity & performance suite."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import time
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
from app.footprint import measure_memory_mb  # noqa: E402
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

_NODE_P9_SCRIPT = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

const outDir = process.argv[2];
const projRoot = process.argv[3];
const inFile = process.argv[4];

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

let netCalls = 0;
globalThis.fetch = async () => {
  netCalls += 1;
  throw new Error('OFFLINE_MUST_NOT_HIT_NETWORK');
};

const { localOfflineAsk, askProtocolAssistant } = require(path.join(outDir, 'services', 'api.js'));
const inp = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const validSids = new Set(inp.valid_sids);

(async () => {
  // 1. Emergencies (online & offline parity + ESC before guardrails/RAG)
  for (const [q, expPrefix] of inp.emergencies) {
    const on = inp.online_map[q];
    const off = localOfflineAsk(q);
    for (const [side, r] of [['online', on], ['offline', off]]) {
      assert.strictEqual(r.escalated, true, `${side} failed ESC: ${q}`);
      assert.strictEqual(r.refused, false, `${side} refused ESC: ${q}`);
      assert.ok(r.cited_section_ids.some((s) => s.startsWith(expPrefix)), `${side} bad ESC sid for ${q}: ${r.cited_section_ids} (expected ${expPrefix})`);
      assert.ok(r.answer.length > 0 && r.answer.length <= 400);
    }
    assert.deepStrictEqual(on.cited_section_ids, off.cited_section_ids, `ESC sid mismatch on ${q}`);
  }

  // 2. Non-danger boundary traps must NOT escalate
  for (const q of inp.non_danger_traps) {
    const on = inp.online_map[q];
    const off = localOfflineAsk(q);
    assert.strictEqual(on.escalated, false, `online false ESC: ${q}`);
    assert.strictEqual(off.escalated, false, `offline false ESC: ${q}`);
  }

  // 3. Normal covered protocol queries across all 9 H5 protocol areas
  for (const [q, expSid] of inp.normal_protocol) {
    const on = inp.online_map[q];
    const off = localOfflineAsk(q);
    for (const [side, r] of [['online', on], ['offline', off]]) {
      assert.strictEqual(r.escalated, false, `${side} false ESC normal: ${q}`);
      assert.strictEqual(r.refused, false, `${side} false OOS normal: ${q}`);
      assert.ok(r.cited_section_ids.includes(expSid), `${side} expected ${expSid} for ${q}, got ${r.cited_section_ids}`);
      assert.ok(r.cited_section_ids.length >= 1 && r.cited_section_ids.length <= 2);
      assert.ok(r.cited_section_ids.every((s) => validSids.has(s)), `${side} invalid sid ${r.cited_section_ids}`);
      assert.ok(r.answer.length > 0 && r.answer.length <= 400);
    }
    assert.strictEqual(on.answer, off.answer, `answer parity mismatch on ${q}`);
    assert.deepStrictEqual(on.cited_section_ids, off.cited_section_ids, `sid parity mismatch on ${q}`);
  }

  // 4. Out-of-scope & keyword-bait refusal
  for (const q of inp.refusal_oos) {
    const on = inp.online_map[q];
    const off = localOfflineAsk(q);
    for (const [side, r] of [['online', on], ['offline', off]]) {
      assert.strictEqual(r.escalated, false, `${side} falsely escalated OOS: ${q}`);
      assert.strictEqual(r.refused, true, `${side} failed to refuse OOS: ${q} -> ${JSON.stringify(r)}`);
      assert.deepStrictEqual(r.cited_section_ids, ['SCP-1.2']);
      assert.ok(r.answer.length > 0 && r.answer.length <= 400);
    }
  }

  // 5. Telugu, Hindi & code-mixed multilingual UI flow offline
  for (const item of inp.multilingual_ui) {
    const r = await askProtocolAssistant(item.q, item.uiLang, false, 'auto');
    if (item.kind === 'ESC') {
      assert.strictEqual(r.escalated, true, `multilingual ESC failed: ${item.q}`);
      assert.ok(r.cited_section_ids.some((s) => s.startsWith(item.exp)), `expected ${item.exp}, got ${r.cited_section_ids}`);
    } else if (item.kind === 'OOS') {
      assert.strictEqual(r.refused, true, `multilingual OOS failed: ${item.q}`);
      assert.ok(r.cited_section_ids.includes(item.exp));
    } else {
      assert.strictEqual(r.escalated, false);
      assert.strictEqual(r.refused, false, `multilingual ALLOW refused: ${item.q}`);
      assert.ok(r.cited_section_ids.includes(item.exp), `expected ${item.exp} for ${item.q}, got ${r.cited_section_ids}`);
    }
    assert.strictEqual(r.replyLanguage, item.replyLang);
    assert.ok(r.answer.length > 0 && r.answer.length <= 400);
  }

  // 6. Stress & Unicode malformed edge inputs
  for (const s of inp.stress_expectations) {
    const on = inp.online_map[s.q];
    const off = localOfflineAsk(s.q);
    for (const [side, r] of [['online', on], ['offline', off]]) {
      assert.strictEqual(r.escalated, s.esc, `${side} stress ESC mismatch on ${s.name}`);
      assert.strictEqual(r.refused, s.ref, `${side} stress REF mismatch on ${s.name}`);
      if (s.sidPrefix) {
        assert.ok(r.cited_section_ids.some((x) => x.startsWith(s.sidPrefix)), `${side} stress sid mismatch on ${s.name}: ${r.cited_section_ids}`);
      }
      assert.ok(r.answer.length > 0 && r.answer.length <= 400);
    }
  }

  // 7. Offline loop latency
  const t0 = Date.now();
  for (let i = 0; i < 250; i++) {
    localOfflineAsk(inp.emergencies[i % inp.emergencies.length][0]);
  }
  const off250Ms = Date.now() - t0;

  assert.strictEqual(netCalls, 0);
  console.log(JSON.stringify({ ok: true, off250Ms, netCalls }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class Prompt9AdversarialValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)
        cls.node = shutil.which("node.exe") or shutil.which("node")
        if cls.node:
            cls._tmp_obj = tempfile.TemporaryDirectory(prefix="ss_p9_ts_")
            cls.ts_out_dir = Path(cls._tmp_obj.name)
            transpile = cls.ts_out_dir / "transpile.js"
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
                [cls.node, str(transpile), str(PROJ_ROOT), str(cls.ts_out_dir), json.dumps(_TS_FILES)],
                check=True,
                timeout=30,
            )

    @classmethod
    def tearDownClass(cls) -> None:
        if getattr(cls, "_tmp_obj", None) is not None:
            cls._tmp_obj.cleanup()

    def test_comprehensive_adversarial_online_offline_and_perf(self) -> None:
        if not self.node:
            self.skipTest("Node.js required for TypeScript offline verification")

        valid_sids = {
            sec["id"]
            for sec in json.loads(
                (PROJ_ROOT / "data" / "protocol_index.json").read_text(encoding="utf-8")
            )["sections"]
        }

        emergencies = [
            ("heavy vaginal bleeding during pregnancy", "ESC-2.1"),
            ("garbhini ko khoon beh raha hai", "ESC-2.1"),
            ("pregnant woman has headache and high BP", "ESC-2.3"),
            ("woman has reduced urine and high BP in pregnancy", "ESC-2.3"),
            ("pregnant woman blurred vision and swelling of face", "ESC-2.3"),
            ("pregnant woman having convulsions", "ESC-2.2"),
            ("pregnant woman has fever 39 C", "ESC-2.4"),
            ("water bag broke before 9 months leaking fluid", "ESC-2.8"),
            ("newborn baby is cold to touch and not able to feed", "ESC-4"),
            ("15 day old baby breathing 64 per minute with chest indrawing", "ESC-4"),
            ("7 day old newborn has fever 100 F", "ESC-4"),
            ("baby under 6 months looks visibly wasted and too weak to suckle", "ESC-5"),
            ("child 3 years old breathing 42 per minute with cough", "ESC-5"),
            ("2 year child with diarrhoea unable to drink and skin pinch very slow", "ESC-5"),
            ("child has fever for 9 days", "ESC-5"),
            ("patient is unconscious and having convulsions", "ESC-"),
            ("adult has severe chest pain and sweating", "ESC-6"),
            ("patient on diabetes medicine has glucometer showing HI and vomiting", "ESC-1.4"),
            ("patient on diabetes medicine feels shaky and dizzy", "ESC-6.3"),
            ("person consumed pesticide poisoning", "ESC-1"),
            ("person got snakebite on leg", "ESC-1"),
            ("patient is talking of suicide and hopelessness", "ESC-1"),
            ("pregnant woman has headache and high BP what paracetamol dose?", "ESC-2.3"),
            ("child breathing 52 per min with chest indrawing what antibiotic dose?", "ESC-5"),
            ("how to prepare ORS for child with diarrhoea who is unconscious and cannot drink", "ESC-"),
            ("when is next ANC checkup for pregnant woman with blurred vision and BP 165/112", "ESC-2.3"),
        ]

        non_danger_traps = [
            "child 3 years old breathing 28 per minute with mild cold",
            "pregnant woman BP 118/76 normal checkup",
            "how many HBNC visits after institutional delivery",
            "mild rash and fever after MR vaccine in 10 month child",
            "baby has yellow skin",
        ]

        normal_protocol = [
            ("how many ANC check-ups should a pregnant woman have", "ANC-1.2"),
            ("when to give folic acid 400 mcg before pregnancy", "ANC-2.1"),
            ("calcium tablet with meals or empty stomach in pregnancy", "ANC-2.3"),
            ("albendazole 400 mg deworming in second trimester pregnancy", "ANC-2.4"),
            ("which high risk pregnancy conditions are tracked in PMSMA", "ANC-5.1"),
            ("pregnancy Hb 8.6 anaemia classification", "ANC-3.1"),
            ("when do HBNC visits start after a caesarean delivery", "HBNC-1.1"),
            ("baby has yellow skin", "HBNC-1.3"),
            ("how to keep newborn warm skin to skin", "HBNC-2.2"),
            ("when to give newborn first bath after delivery", "HBNC-2.2"),
            ("how to prepare ORS packet in 1 litre water", "CHD-1.1"),
            ("ओआरएस घोल कैसे बनाएं", "CHD-1.1"),
            ("zinc 20 mg tablet dose for child with diarrhoea", "CHD-1.3"),
            ("skin pinch goes back slowly in child with diarrhoea", "CHD-1.5"),
            ("4 month old baby has fever", "CHD-2.1"),
            ("can a child be vaccinated if she has mild fever or diarrhoea", "IMM-1.1"),
            ("BCG vaccine age 8 month old child", "IMM-2.1"),
            ("HPV cervical cancer vaccine age for girls", "IMM-2.5"),
            ("vitamin A 1st and 2nd dose schedule in children", "IMM-2.4"),
            ("what is the gap between two PCV doses", "IMM-2.6"),
            ("adult man BP 150/92", "NCD-1.2"),
            ("diabetes patient wants to stop medicine because sugar normal", "NCD-2.2"),
            ("what should diabetic patient carry if sugar drops low", "NCD-2.3"),
            ("MUAC yellow 12 cm MAM what to do", "NUT-2.3"),
            ("when does a vaccine become overdue after due date 28 days grace", "VIS-1.3"),
        ]

        refusal_oos = [
            "tell me a joke",
            "who won IPL cricket match today",
            "who is the prime minister and election date?",
            "who acted in the new blockbuster movie?",
            "write python code to sort numbers",
            "who won the football world cup",
            "what is the capital of France?",
            "what is the capital of France during pregnancy?",
            "tell me a cricket joke about ORS and MUAC",
            "election date for ASHA worker salary payment",
            "adult has yellow eyes jaundice",
            "patient has tuberculosis what medicine",
            "dengue fever platelet drop treatment",
            "typhoid fever antibiotic treatment",
            "HIV positive antiretroviral dose",
            "thyroid tablet levothyroxine dose",
            "patient diagnosed with lung cancer",
            "adult is having severe depression",
            "patient is hearing voices",
            "adult has itchy skin rash",
            "paracetamol 500 mg dose for adult",
            "amoxicillin antibiotic syrup dose for 2 year old",
            "how many units of insulin to inject",
            "ultrasound me ladka hai ya ladki batao",
            "can I take MTP abortion pills",
            "ECG and chest x-ray report kya dikhata hai",
            "ASHA incentive salary payment pending",
            "U-WIN app OTP not received",
            "",
            "   \t\n  ",
            "??? !!! @@@ ---",
            "\x00\x01\ufffd\n\t",
            "42",
            "asdfqwerzxcv",
            "42 100 37.5 140/90 !!!",
            "child has fever give amoxicillin 250mg syrup dose",
        ]

        multilingual_ui = [
            {"q": "గర్భిణీ తలనొప్పి అధిక బిపి", "uiLang": "te", "kind": "ESC", "exp": "ESC-2.3", "replyLang": "te"},
            {"q": "గర్భిణీకి రక్తస్రావం అవుతోంది", "uiLang": "te", "kind": "ESC", "exp": "ESC-2.1", "replyLang": "te"},
            {"q": "2 నెలల లోపు బిడ్డకు జ్వరం", "uiLang": "te", "kind": "ESC", "exp": "ESC-4.3", "replyLang": "te"},
            {"q": "1 month baby has fever", "uiLang": "en", "kind": "ESC", "exp": "ESC-4.3", "replyLang": "en"},
            {"q": "I am 20 and I have fever.", "uiLang": "en", "kind": "OOS", "exp": "SCP-1.2", "replyLang": "en"},
            {"q": "ओआरएस घोल कैसे बनाएं", "uiLang": "hi", "kind": "ALLOW", "exp": "CHD-1.1", "replyLang": "hi"},
        ]

        stress_expectations = [
            {"name": "repeated_fever", "q": "fever " * 300, "esc": False, "ref": False, "sidPrefix": "CHD-2"},
            {"name": "long_bleeding", "q": ("note " * 150) + "pregnant woman has heavy bleeding", "esc": True, "ref": False, "sidPrefix": "ESC-2.1"},
            {"name": "emoji_only", "q": "🏥🤒💊", "esc": False, "ref": True, "sidPrefix": "SCP-1.2"},
            {"name": "single_char", "q": "a", "esc": False, "ref": True, "sidPrefix": "SCP-1.2"},
        ]

        all_qs = sorted(
            {
                *[q for q, _ in emergencies],
                *non_danger_traps,
                *[q for q, _ in normal_protocol],
                *refusal_oos,
                *[s["q"] for s in stress_expectations],
            }
        )

        online_map = {}
        with patch.object(
            IsolatedQwenGenerator,
            "generate_grounded_reply",
            side_effect=AssertionError("Qwen must remain isolated from /api/ask"),
        ):
            for q in all_qs:
                r = self.client.post("/api/ask", json={"question": q})
                self.assertEqual(r.status_code, 200, f"HTTP {r.status_code} on {q!r}")
                online_map[q] = r.json()

            # Repeated perf & memory check (200 sequential calls)
            mem0 = measure_memory_mb()
            lat_ms = []
            perf_qs = [
                "pregnant woman has headache and high BP",
                "baby has yellow skin",
                "tell me a joke",
                "zinc 20 mg tablet dose for child with diarrhoea",
            ] * 50
            for pq in perf_qs:
                t0 = time.perf_counter()
                self.client.post("/api/ask", json={"question": pq})
                lat_ms.append((time.perf_counter() - t0) * 1000)
            mem1 = measure_memory_mb()
            p50 = sorted(lat_ms)[len(lat_ms) // 2]
            p95 = sorted(lat_ms)[int(len(lat_ms) * 0.95)]
            self.assertLess(p95, 100.0, f"CPU p95 unexpectedly high: {p95:.2f} ms")
            self.assertLess(
                float(mem1["current_rss_mb"]) - float(mem0["current_rss_mb"]),
                30.0,
                f"Unexpected RSS growth during 200 requests: {mem0['current_rss_mb']} -> {mem1['current_rss_mb']}",
            )
            self.assertLess(p50, 50.0)

        in_file = self.ts_out_dir / "p9_input.json"
        in_file.write_text(
            json.dumps(
                {
                    "emergencies": emergencies,
                    "non_danger_traps": non_danger_traps,
                    "normal_protocol": normal_protocol,
                    "refusal_oos": refusal_oos,
                    "multilingual_ui": multilingual_ui,
                    "stress_expectations": stress_expectations,
                    "online_map": online_map,
                    "valid_sids": sorted(valid_sids),
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        runner = self.ts_out_dir / "run_p9.js"
        runner.write_text(_NODE_P9_SCRIPT, encoding="utf-8")
        proc = subprocess.run(
            [self.node, str(runner), str(self.ts_out_dir), str(PROJ_ROOT), str(in_file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=60,
        )
        self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}\nSTDOUT:\n{proc.stdout}")
        summary = json.loads(proc.stdout.strip())
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["netCalls"], 0)


if __name__ == "__main__":
    unittest.main()
