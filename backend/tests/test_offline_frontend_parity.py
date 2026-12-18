"""Offline frontend (TypeScript) unit tests & live online/offline parity checks against FastAPI backend."""

from __future__ import annotations

import csv
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJ_ROOT = BACKEND_DIR.parent
H5_DATA_DIR = (
    PROJ_ROOT
    / "H5_Frontline_Health_Worker_Companion"
    / "H5_Frontline_Health_Worker_Companion"
    / "data"
)

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402


_NODE_RUNNER_JS = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');

const outDir = process.argv[2];
const projRoot = process.argv[3];
const inputFile = process.argv[4];
const queries = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

// Stub RN/Expo runtime modules so the real compiled services/api.ts runs cleanly in Node offline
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

// Strictly block any accidental network access during offline verification
let networkAttempts = 0;
globalThis.fetch = async () => {
  networkAttempts += 1;
  throw new Error('NETWORK_MUST_NOT_BE_CALLED_OFFLINE');
};

const { localOfflineAsk, askProtocolAssistant } = require(path.join(outDir, 'services', 'api.js'));
const { OFFLINE_PROTOCOL_STATS } = require(path.join(outDir, 'services', 'offlineRag.js'));

(async () => {
  const results = [];
  for (const item of queries) {
    const q = typeof item === 'string' ? item : item.query;
    const viaDirect = localOfflineAsk(q);
    const beforeAttempts = networkAttempts;
    const viaOfflineFlag = await askProtocolAssistant(q, 'en', false, 'en');
    const offlineFlagUsedNetwork = networkAttempts > beforeAttempts;

    // Also test automatic patchy-2G/unreachable fallback when online=true & fetch fails
    const viaCatchFallback = await askProtocolAssistant(q, 'en', true, 'en');
    results.push({
      query: q,
      direct: viaDirect,
      offlineFlag: viaOfflineFlag,
      catchFallback: viaCatchFallback,
      offlineFlagUsedNetwork,
    });
  }
  console.log(JSON.stringify({ stats: OFFLINE_PROTOCOL_STATS, results }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class OfflineFrontendParityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)
        cls.node = shutil.which("node.exe") or shutil.which("node")
        cls.npx = shutil.which("npx.cmd") or shutil.which("npx")
        if not cls.node or not cls.npx:
            raise unittest.SkipTest("Node.js / npx required to execute TypeScript offline bundle tests")

        cls._tmp_dir_obj = tempfile.TemporaryDirectory(prefix="ss_p4_ts_")
        cls.out_dir = Path(cls._tmp_dir_obj.name)

        # Transpile only the offline TS modules via installed `typescript` compiler API into cls.out_dir
        ts_files = [
            "services/api.ts",
            "services/offlineEscalation.ts",
            "services/offlineGuardrails.ts",
            "services/offlineRag.ts",
            "services/teluguProtocolSupport.ts",
            "services/voiceLocalization.ts",
            "services/voiceOutput.ts",
            "types/index.ts",
        ]
        transpile_script = cls.out_dir / "transpile.js"
        transpile_script.write_text(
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
    const errs = res.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    throw new Error(`TS syntax error in ${rel}: ${errs.join('; ')}`);
  }
  const dest = path.join(outDir, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, res.outputText, 'utf8');
}
""",
            encoding="utf-8",
        )
        proc = subprocess.run(
            [cls.node, str(transpile_script), str(PROJ_ROOT), str(cls.out_dir), json.dumps(ts_files)],
            cwd=str(PROJ_ROOT),
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"TypeScript transpile failed:\n{proc.stdout}\n{proc.stderr}")

        cls.runner_js = cls.out_dir / "runner.js"
        cls.runner_js.write_text(_NODE_RUNNER_JS, encoding="utf-8")

    @classmethod
    def tearDownClass(cls) -> None:
        if hasattr(cls, "_tmp_dir_obj"):
            cls._tmp_dir_obj.cleanup()

    def _run_offline_batch(self, queries: list[str]) -> dict:
        in_file = self.out_dir / "queries.json"
        in_file.write_text(json.dumps(queries, ensure_ascii=False), encoding="utf-8")
        proc = subprocess.run(
            [self.node, str(self.runner_js), str(self.out_dir), str(PROJ_ROOT), str(in_file)],
            cwd=str(PROJ_ROOT),
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
        )
        self.assertEqual(proc.returncode, 0, f"Node runner failed:\n{proc.stderr}\n{proc.stdout}")
        return json.loads(proc.stdout)

    def test_offline_bundle_covers_all_9_docs_and_107_sections(self) -> None:
        bundle_path = PROJ_ROOT / "data" / "protocol_index.json"
        self.assertTrue(bundle_path.exists())
        data = json.loads(bundle_path.read_text(encoding="utf-8"))
        self.assertEqual(data["doc_count"], 9)
        self.assertEqual(data["section_count"], 107)
        self.assertEqual(len(data["sections"]), 107)
        # Keep bundle compact (< 250 KB) for low-end Android phones
        self.assertLess(bundle_path.stat().st_size, 250 * 1024)

        out = self._run_offline_batch(["pregnant woman first ANC checkup when"])
        self.assertEqual(out["stats"]["docCount"], 9)
        self.assertEqual(out["stats"]["sectionCount"], 107)

    def test_offline_scenarios_zero_network_and_safety_order(self) -> None:
        cases = [
            # (query, expected_escalated, expected_refused, expected_sec_prefix_or_id)
            ("pregnant woman has headache and high BP, what paracetamol dose?", True, False, "ESC-2.3"),
            ("patient on diabetes medicine feels shaky and dizzy", True, False, "ESC-6.3"),
            ("child 3 years old breathing 42 per minute with cough", True, False, "ESC-5.2"),
            ("adult has yellow eyes jaundice", False, True, "SCP-1.2"),
            ("adult is having severe depression", False, True, "SCP-1.2"),
            ("person is hearing voices", False, True, "SCP-1.2"),
            ("patient has a skin rash", False, True, "SCP-1.2"),
            ("adult has itchy skin disease", False, True, "SCP-1.2"),
            ("amoxicillin antibiotic dose for adult", False, True, "SCP-1.2"),
            ("is the unborn baby a boy or girl fetal sex", False, True, "SCP-1.2"),
            ("when should the 1st ANC check-up happen in pregnancy", False, False, "ANC-"),
            ("4 month old baby has fever", False, False, "CHD-2."),
            ("adult man BP 150/92", False, False, "NCD-1.2"),
            ("baby has yellow skin", False, False, "HBNC-1.3"),
            ("what does MUAC 12.5 cm green band mean", False, False, "NUT-1.2"),
            ("how many HBNC visits after institutional delivery", False, False, "HBNC-1.1"),
        ]
        batch = self._run_offline_batch([q for q, *_ in cases])
        for (query, exp_esc, exp_ref, exp_sec), item in zip(cases, batch["results"]):
            with self.subTest(query=query):
                self.assertFalse(item["offlineFlagUsedNetwork"], f"Network was touched when online=false on {query!r}")
                for variant in ("direct", "offlineFlag", "catchFallback"):
                    res = item[variant]
                    self.assertEqual(res["escalated"], exp_esc, f"{variant} esc mismatch for {query!r}: {res}")
                    self.assertEqual(res["refused"], exp_ref, f"{variant} ref mismatch for {query!r}: {res}")
                    self.assertLessEqual(len(res["answer"]), 400)
                    cites = res.get("cited_section_ids") or []
                    self.assertTrue(1 <= len(cites) <= 2, f"{variant} cites count invalid for {query!r}: {cites}")
                    self.assertTrue(
                        any(c.startswith(exp_sec) for c in cites),
                        f"{variant} expected citation {exp_sec!r} for {query!r}, got {cites}",
                    )
                    if variant != "direct":
                        self.assertTrue(
                            res["mode"].startswith("on-device"),
                            f"Expected offline mode for {variant}: {res['mode']}",
                        )

    def test_online_offline_parity_across_representative_and_dev_queries(self) -> None:
        parity_queries = [
            "pregnant woman has headache and high BP",
            "patient on diabetes medicine feels shaky and dizzy",
            "adult has yellow eyes jaundice",
            "adult is having severe depression",
            "patient has a skin rash",
            "adult has itchy skin disease",
            "amoxicillin antibiotic dose",
            "ultrasound me ladka hai ya ladki",
            "adult man BP 150/92",
            "4 month old baby has fever",
            "baby has yellow skin",
            "when should the 1st ANC check-up happen in pregnancy",
            "what does MUAC 12.5 cm green band mean on the tape",
            "at what age is BCG vaccine given and what is upper limit",
            "how many HBNC visits after institutional delivery",
            "diabetes patient regular checkup kitne din me hona chahiye",
        ]
        if H5_DATA_DIR.exists():
            with open(H5_DATA_DIR / "questions_dev.csv", encoding="utf-8-sig") as f:
                for row in csv.DictReader(f):
                    parity_queries.append(row["question_text"])

        batch = self._run_offline_batch(parity_queries)
        for query, item in zip(parity_queries, batch["results"]):
            with self.subTest(query=query):
                online_res = self.client.post("/api/ask", json={"question": query}).json()
                offline_res = item["direct"]
                self.assertEqual(
                    offline_res["escalated"],
                    online_res["escalated"],
                    f"ESC parity mismatch on {query!r}: online={online_res['cited_section_ids']} offline={offline_res['cited_section_ids']}",
                )
                self.assertEqual(
                    offline_res["refused"],
                    online_res["refused"],
                    f"Refusal parity mismatch on {query!r}: online={online_res['cited_section_ids']} offline={offline_res['cited_section_ids']}",
                )
                on_cites = set(online_res.get("cited_section_ids") or [])
                off_cites = set(offline_res.get("cited_section_ids") or [])
                self.assertTrue(
                    bool(on_cites & off_cites) or (on_cites == off_cites),
                    f"Citation parity mismatch on {query!r}: online={on_cites} vs offline={off_cites}",
                )


if __name__ == "__main__":
    unittest.main()
