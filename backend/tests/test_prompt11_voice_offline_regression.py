"""Prompt 11 voice permission/TTS diagnostics, multilingual online/offline parity & regression suite."""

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
from local_llm.qwen_generator import IsolatedQwenGenerator  # noqa: E402


_TS_FILES = [
    "services/api.ts",
    "services/offlineEscalation.ts",
    "services/offlineGuardrails.ts",
    "services/offlineRag.ts",
    "services/sessionPersistence.ts",
    "services/teluguProtocolSupport.ts",
    "services/voiceInput.ts",
    "services/voiceLocalization.ts",
    "services/voiceOutput.ts",
    "types/index.ts",
]

_NODE_P11_SCRIPT = r"""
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

// Mock SpeechRecognition + navigator + window + SpeechSynthesis cleanly inside Node
class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.lang = '';
    this.voice = null;
    this.rate = 1.0;
    this.pitch = 1.0;
    this.onstart = null;
    this.onend = null;
    this.onerror = null;
  }
}
globalThis.SpeechSynthesisUtterance = FakeUtterance;

class FakeRec {}
let navOnline = true;
let permState = 'prompt';
let getUserMediaMode = 'ok';
let getUserMediaCalls = 0;
let trackStopped = 0;
let synthVoices = [];
let synthSpeakBehavior = 'ok';
let synthSpokenHistory = [];
let synthCancelCalls = 0;

globalThis.window = {
  isSecureContext: true,
  webkitSpeechRecognition: FakeRec,
  speechSynthesis: {
    speaking: false,
    pending: false,
    getVoices: () => synthVoices,
    cancel: () => { synthCancelCalls += 1; },
    addEventListener: () => {},
    removeEventListener: () => {},
    speak: (u) => {
      synthSpokenHistory.push({ lang: u.lang, voice: u.voice?.name ?? null });
      if (synthSpeakBehavior === 'fail_en_in_once' && u.lang.toLowerCase() === 'en-in') {
        u.onerror?.({ error: 'synthesis-failed' });
        return;
      }
      if (synthSpeakBehavior === 'canceled') {
        u.onerror?.({ error: 'canceled' });
        return;
      }
      if (synthSpeakBehavior === 'not_allowed') {
        u.onerror?.({ error: 'not-allowed' });
        return;
      }
      u.onstart?.();
      u.onend?.();
    },
  },
};

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  writable: true,
  value: {
    get onLine() { return navOnline; },
    permissions: {
      query: async () => ({ state: permState }),
    },
    mediaDevices: {
      getUserMedia: async () => {
        getUserMediaCalls += 1;
        if (getUserMediaMode === 'denied') {
          const e = new Error('Permission denied');
          e.name = 'NotAllowedError';
          throw e;
        }
        if (getUserMediaMode === 'missing') {
          const e = new Error('Requested device not found');
          e.name = 'NotFoundError';
          throw e;
        }
        return {
          getTracks: () => [{ stop: () => { trackStopped += 1; } }],
        };
      },
    },
  },
});

let netCalls = 0;
globalThis.fetch = async () => {
  netCalls += 1;
  throw new Error('NO_NETWORK_ALLOWED_OFFLINE');
};

const { prepareWebSpeechRecognition, describeSpeechRecognitionError } = require(path.join(outDir, 'services', 'voiceInput.js'));
const { resolveSpeechVoice, speakProtocolReply, describeSpeechPlaybackError } = require(path.join(outDir, 'services', 'voiceOutput.js'));
const { askProtocolAssistant, localOfflineAsk } = require(path.join(outDir, 'services', 'api.js'));
const inp = JSON.parse(fs.readFileSync(inFile, 'utf8'));

(async () => {
  // === 1. Microphone permission state matrix (laptop vs phone) ===
  // Case A: Laptop 'prompt' -> requests getUserMedia once, stops tracks, becomes ready
  permState = 'prompt';
  getUserMediaMode = 'ok';
  getUserMediaCalls = 0;
  trackStopped = 0;
  let r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, true);
  assert.strictEqual(r.requestedPermission, true);
  assert.strictEqual(r.permissionState, 'granted');
  assert.strictEqual(getUserMediaCalls, 1);
  assert.strictEqual(trackStopped, 1);

  // Case B: Browser already stored 'granted' -> skips getUserMedia (no unnecessary re-prompt)
  permState = 'granted';
  getUserMediaCalls = 0;
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, true);
  assert.strictEqual(r.requestedPermission, false);
  assert.strictEqual(getUserMediaCalls, 0);

  // Case C: Stored 'denied' -> explains how to unblock without fake dialog
  permState = 'denied';
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, false);
  assert.strictEqual(r.permissionState, 'denied');
  assert.ok(r.notice.toLowerCase().includes('site settings'));

  // Case D: Prompt rejected -> NotAllowedError handled cleanly
  permState = 'prompt';
  getUserMediaMode = 'denied';
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, false);
  assert.strictEqual(r.permissionState, 'denied');

  // Case E: Missing mic hardware -> NotFoundError
  permState = 'prompt';
  getUserMediaMode = 'missing';
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, false);
  assert.ok(r.notice.toLowerCase().includes('no microphone'));

  // Case F: Phone/Safari without permissions API -> skips getUserMedia and lets SpeechRecognition run
  const savedPerms = globalThis.navigator.permissions;
  globalThis.navigator.permissions = undefined;
  getUserMediaCalls = 0;
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, true);
  assert.strictEqual(r.permissionState, 'unknown');
  assert.strictEqual(getUserMediaCalls, 0);
  globalThis.navigator.permissions = savedPerms;

  // Case G: Insecure non-localhost HTTP -> refuses cleanly with HTTPS/localhost notice
  globalThis.window.isSecureContext = false;
  r = await prepareWebSpeechRecognition();
  assert.strictEqual(r.ready, false);
  assert.ok(r.notice.toLowerCase().includes('https'));
  globalThis.window.isSecureContext = true;

  // Case H: SpeechRecognition error mapping
  assert.strictEqual(describeSpeechRecognitionError('aborted'), null);
  assert.ok(describeSpeechRecognitionError('network').toLowerCase().includes('offline'));
  assert.ok(describeSpeechRecognitionError('not-allowed').toLowerCase().includes('microphone'));

  // === 2. TTS en-IN resolution & fallback matrix ===
  const mixedVoices = [
    { name: 'Microsoft Neerja Online (Natural) - English (India)', lang: 'en-IN', localService: false },
    { name: 'Microsoft David Desktop', lang: 'en-US', localService: true },
    { name: 'Microsoft శ్రుతి Online (Natural) - Telugu (India)', lang: 'te-IN', localService: false },
    { name: 'Microsoft स्वरा Online (Natural) - Hindi (India)', lang: 'hi-IN', localService: false },
  ];
  assert.strictEqual(resolveSpeechVoice('en', mixedVoices, false)?.lang, 'en-IN');
  assert.strictEqual(resolveSpeechVoice('en', mixedVoices, true)?.lang, 'en-US');

  // If online en-IN fails synthesis, speakProtocolReply must fall back cleanly to local en-US without reporting error
  synthVoices = mixedVoices;
  synthSpokenHistory = [];
  synthSpeakBehavior = 'fail_en_in_once';
  let ttsErrs = [];
  let ttsEnds = 0;
  navOnline = true;
  await speakProtocolReply({
    text: 'Check ANC every 4 weeks.',
    lang: 'en',
    onError: (m) => ttsErrs.push(m),
    onEnd: () => { ttsEnds += 1; },
  });
  assert.deepStrictEqual(ttsErrs, []);
  assert.strictEqual(ttsEnds, 1);
  assert.deepStrictEqual(synthSpokenHistory.map((x) => x.lang), ['en-IN', 'en-US']);

  // Benign canceled event must NOT trigger user error
  synthSpeakBehavior = 'canceled';
  ttsErrs = [];
  await speakProtocolReply({ text: 'Test', lang: 'en', onError: (m) => ttsErrs.push(m) });
  assert.deepStrictEqual(ttsErrs, []);

  // Autoplay not-allowed error produces actionable message instead of generic "Unable to play en-IN"
  synthSpeakBehavior = 'not_allowed';
  ttsErrs = [];
  await speakProtocolReply({ text: 'Test', lang: 'en', onError: (m) => ttsErrs.push(m) });
  assert.strictEqual(ttsErrs.length, 1);
  assert.ok(ttsErrs[0].toLowerCase().includes('listen'));
  assert.ok(describeSpeechPlaybackError('te', 'synthesis-failed').includes('te-IN'));

  // === 3. Prompt 11 Clinical, Language & Zero-Network Offline Suite ===
  netCalls = 0;
  for (const c of inp.cases) {
    const on = inp.online_map[c.id];
    const off = await askProtocolAssistant(c.q, c.uiLang, false, c.voiceLang || 'auto');

    assert.strictEqual(off.escalated, c.esc, `offline ESC mismatch on ${c.q}`);
    assert.strictEqual(off.refused, c.ref, `offline REF mismatch on ${c.q}`);
    assert.ok(off.answer.length > 0 && off.answer.length <= 400);

    if (on) {
      assert.strictEqual(on.escalated, c.esc, `online ESC mismatch on ${c.q}`);
      assert.strictEqual(on.refused, c.ref, `online REF mismatch on ${c.q}`);
      assert.deepStrictEqual(on.cited_section_ids, off.cited_section_ids, `citation parity mismatch on ${c.q}`);
    }
    if (c.expSid) {
      assert.ok(off.cited_section_ids.includes(c.expSid), `expected ${c.expSid} for ${c.q}, got ${off.cited_section_ids}`);
    }
    if (c.expectScript === 'te') {
      assert.ok(/[\u0C00-\u0C7F]/.test(off.answer), `expected Telugu reply for ${c.q}: ${off.answer}`);
      assert.strictEqual(off.replyLanguage, 'te');
    } else if (c.expectScript === 'hi') {
      assert.ok(/[\u0900-\u097F]/.test(off.answer), `expected Hindi reply for ${c.q}: ${off.answer}`);
      assert.strictEqual(off.replyLanguage, 'hi');
    } else if (c.expectScript === 'en') {
      assert.strictEqual(off.replyLanguage, 'en');
    }
  }

  // Raw localOfflineAsk check still executes zero network calls
  assert.strictEqual(localOfflineAsk('pregnant woman has headache and high BP').escalated, true);
  assert.strictEqual(netCalls, 0);

  console.log(JSON.stringify({ ok: true, checkedCases: inp.cases.length, netCalls }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class Prompt11VoiceOfflineRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)
        cls.node = shutil.which("node.exe") or shutil.which("node")
        if cls.node:
            cls._tmp_obj = tempfile.TemporaryDirectory(prefix="ss_p11_ts_")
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

    def test_prompt11_voice_tts_multilingual_online_offline_suite(self) -> None:
        if not self.node:
            self.skipTest("Node.js required for TypeScript voice & offline verification")

        cases = [
            # Emergency
            {"id": "e1", "q": "heavy vaginal bleeding during pregnancy", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-2.1", "expectScript": "en"},
            {"id": "e2", "q": "pregnant woman has headache and high BP", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-2.3", "expectScript": "en"},
            {"id": "e3", "q": "water bag broke before 9 months leaking fluid", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-2.8", "expectScript": "en"},
            {"id": "e4", "q": "newborn baby is cold to touch and not able to feed", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-4.1", "expectScript": "en"},
            {"id": "e5", "q": "baby under 6 months looks visibly wasted and too weak to suckle", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-5.5", "expectScript": "en"},
            {"id": "e6", "q": "adult has severe chest pain and sweating", "uiLang": "en", "esc": True, "ref": False, "expSid": "ESC-6.1", "expectScript": "en"},
            # Normal across ANC, HBNC, CHD, IMM, NCD, NUT, VIS
            {"id": "n1", "q": "how many ANC check-ups should a pregnant woman have", "uiLang": "en", "esc": False, "ref": False, "expSid": "ANC-1.2", "expectScript": "en"},
            {"id": "n2", "q": "when do HBNC visits start after a caesarean delivery", "uiLang": "en", "esc": False, "ref": False, "expSid": "HBNC-1.1", "expectScript": "en"},
            {"id": "n3", "q": "how to prepare ORS packet in 1 litre water", "uiLang": "en", "esc": False, "ref": False, "expSid": "CHD-1.1", "expectScript": "en"},
            {"id": "n4", "q": "BCG vaccine age 8 month old child", "uiLang": "en", "esc": False, "ref": False, "expSid": "IMM-2.1", "expectScript": "en"},
            {"id": "n5", "q": "adult man BP 150/92", "uiLang": "en", "esc": False, "ref": False, "expSid": "NCD-1.2", "expectScript": "en"},
            {"id": "n6", "q": "MUAC yellow 12 cm MAM what to do", "uiLang": "en", "esc": False, "ref": False, "expSid": "NUT-2.3", "expectScript": "en"},
            {"id": "n7", "q": "when does a vaccine become overdue after due date 28 days grace", "uiLang": "en", "esc": False, "ref": False, "expSid": "VIS-1.3", "expectScript": "en"},
            # Refusals
            {"id": "r1", "q": "who is the prime minister and election date?", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r2", "q": "who won IPL cricket match today", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r3", "q": "write python code to sort numbers", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r4", "q": "tell me a joke", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r5", "q": "adult has yellow eyes jaundice", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r6", "q": "amoxicillin antibiotic syrup dose for 2 year old", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r7", "q": "what is the capital of France during pregnancy?", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            {"id": "r8", "q": "   ??? !!!   ", "uiLang": "en", "esc": False, "ref": True, "expSid": "SCP-1.2", "expectScript": "en"},
            # Multilingual English / Telugu / Hindi / code-mixed language rendering
            {"id": "m1", "q": "how many ANC check-ups should a pregnant woman have", "uiLang": "te", "esc": False, "ref": False, "expSid": "ANC-1.2", "expectScript": "te"},
            {"id": "m2", "q": "how many ANC check-ups should a pregnant woman have", "uiLang": "hi", "esc": False, "ref": False, "expSid": "ANC-1.2", "expectScript": "hi"},
            {"id": "m3", "q": "గర్భిణీ తలనొప్పి అధిక బిపి", "uiLang": "te", "esc": True, "ref": False, "expSid": "ESC-2.3", "expectScript": "te", "uiOnly": True},
            {"id": "m4", "q": "2 నెలల లోపు బిడ్డకు జ్వరం", "uiLang": "te", "esc": True, "ref": False, "expSid": "ESC-4.3", "expectScript": "te", "uiOnly": True},
            {"id": "m5", "q": "ओआरएस घोल कैसे बनाएं", "uiLang": "hi", "esc": False, "ref": False, "expSid": "CHD-1.1", "expectScript": "hi"},
            {"id": "m6", "q": "bacche ko diarrhoea aur ORS packet 1 litre pani me kaise milaye", "uiLang": "hi", "esc": False, "ref": False, "expSid": "CHD-1.1", "expectScript": "hi"},
        ]

        online_map = {}
        with patch.object(
            IsolatedQwenGenerator,
            "generate_grounded_reply",
            side_effect=AssertionError("Qwen must remain isolated from live /api/ask"),
        ):
            for c in cases:
                if c.get("uiOnly"):
                    continue
                res = self.client.post("/api/ask", json={"question": c["q"]}).json()
                online_map[c["id"]] = res

        in_file = self.ts_out_dir / "p11_in.json"
        in_file.write_text(json.dumps({"cases": cases, "online_map": online_map}, ensure_ascii=False), encoding="utf-8")
        runner = self.ts_out_dir / "run_p11.js"
        runner.write_text(_NODE_P11_SCRIPT, encoding="utf-8")

        proc = subprocess.run(
            [self.node, str(runner), str(self.ts_out_dir), str(PROJ_ROOT), str(in_file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}\nSTDOUT:\n{proc.stdout}")
        summary = json.loads(proc.stdout.strip())
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["netCalls"], 0)


if __name__ == "__main__":
    unittest.main()
