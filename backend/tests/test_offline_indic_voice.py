"""Offline Telugu, Hindi & English voice recognition (STT) and audio playback (TTS) tests."""

from __future__ import annotations

import base64
import io
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import unittest
import wave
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


def _make_silent_wav_b64(duration_sec: float = 0.4, sample_rate: int = 16000) -> str:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(duration_sec * sample_rate))
    return base64.b64encode(buf.getvalue()).decode("ascii")


_NODE_VOICE_TS_CHECK = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

const outDir = process.argv[2];
const projRoot = process.argv[3];
const inJson = process.argv[4];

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
    if (rel.endsWith('.json')) return path.join(projRoot, rel);
    return origResolve.call(this, path.join(outDir, rel), parent, isMain, options);
  }
  return origResolve.call(this, request, parent, isMain, options);
};

// Verify WAV encoding & Piper offline backend audio playback path in Node
let fetchLog = [];
let playedUrls = [];
let pausedCount = 0;

globalThis.URL = {
  createObjectURL: () => 'blob:mock-piper-wav',
  revokeObjectURL: () => {},
};
globalThis.Audio = class FakeAudio {
  constructor(src) {
    this.src = src;
    this.onplay = null;
    this.onended = null;
    this.onerror = null;
  }
  async play() {
    playedUrls.push(this.src);
    this.onplay?.();
    this.onended?.();
  }
  pause() {
    pausedCount += 1;
  }
};
globalThis.window = {
  isSecureContext: true,
  speechSynthesis: {
    speaking: false,
    pending: false,
    getVoices: () => [{ name: 'Microsoft David Desktop', lang: 'en-US', localService: true }],
    cancel: () => {},
    speak: (u) => { u.onstart?.(); u.onend?.(); },
  },
};
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  writable: true,
  value: { onLine: false },
});

const { encodePcm16MonoWavBase64 } = require(path.join(outDir, 'services', 'voiceInput.js'));
const { speakProtocolReply, stopProtocolSpeech } = require(path.join(outDir, 'services', 'voiceOutput.js'));
const { askProtocolAssistant } = require(path.join(outDir, 'services', 'api.js'));

(async () => {
  // 1. PCM16 48kHz -> 16kHz RIFF WAV encoder produces valid header
  const pcm = new Float32Array(4800).fill(0.05);
  const b64 = encodePcm16MonoWavBase64(pcm, 48000, 16000);
  const wavBuf = Buffer.from(b64, 'base64');
  assert.strictEqual(wavBuf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.strictEqual(wavBuf.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.strictEqual(wavBuf.readUInt32LE(24), 16000);

  // 2. Offline Piper backend playback path succeeds even with navigator.onLine = false
  globalThis.fetch = async (url) => {
    fetchLog.push(String(url));
    return {
      ok: true,
      blob: async () => ({ size: 4096 }),
    };
  };
  let ended = 0;
  const sp = await speakProtocolReply({
    text: 'గర్భిణీ మహిళను తక్షణమే 108 ద్వారా ఆసుపత్రికి పంపండి (ESC-2.3)',
    lang: 'te',
    apiBaseUrl: 'http://localhost:8000',
    onEnd: () => { ended += 1; },
  });
  assert.strictEqual(sp.supported, true);
  assert.ok(sp.matchedVoiceName.includes('Piper Offline ONNX'));
  assert.strictEqual(playedUrls.length, 1);
  assert.strictEqual(ended, 1);
  stopProtocolSpeech();

  // 3. Spoken Indic transcripts flow into offline ESC/RAG pipeline with zero network calls
  let offlineNet = 0;
  globalThis.fetch = async () => { offlineNet += 1; throw new Error('OFFLINE_NO_NET'); };

  const items = JSON.parse(fs.readFileSync(inJson, 'utf8'));
  for (const item of items) {
    const res = await askProtocolAssistant(item.transcript, item.lang, false, item.lang);
    assert.strictEqual(res.escalated, item.expectEsc, `ESC mismatch on ${item.label}: ${item.transcript}`);
    assert.strictEqual(res.refused, false, `Unexpected refusal on ${item.label}: ${item.transcript}`);
    assert.ok(
      res.cited_section_ids.includes(item.expectSid),
      `Expected ${item.expectSid} for ${item.label} (${item.transcript}), got ${res.cited_section_ids}`
    );
    assert.strictEqual(res.replyLanguage, item.lang);
  }
  assert.strictEqual(offlineNet, 0);
  console.log(JSON.stringify({ ok: true, checked: items.length, piperUrls: fetchLog.length, pausedCount }));
})();
"""


class OfflineIndicVoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

    def test_offline_telugu_and_hindi_voice_status_tts_stt_and_routing(self) -> None:
        status_resp = self.client.get("/api/voice/status")
        self.assertEqual(status_resp.status_code, 200)
        st = status_resp.json()
        self.assertTrue(st["offlineSttReady"], f"Expected offline STT models cached: {st}")
        self.assertTrue(st["offlineTtsReady"], f"Expected offline TTS models cached: {st}")
        self.assertIn("te", st["sttLanguages"])
        self.assertIn("hi", st["sttLanguages"])
        self.assertIn("te", st["ttsLanguages"])
        self.assertIn("hi", st["ttsLanguages"])

        # Block outbound TCP sockets to prove 100% offline CPU execution
        with (
            patch.object(socket, "create_connection", side_effect=AssertionError("Offline runtime must not connect outbound")),
            patch.object(IsolatedQwenGenerator, "generate_grounded_reply", side_effect=AssertionError("Qwen stays isolated")),
        ):
            # Silence guard & invalid payload validation
            sil = self.client.post(
                "/api/voice/transcribe",
                json={"audioBase64": _make_silent_wav_b64(), "language": "te", "uiLanguage": "te"},
            )
            self.assertEqual(sil.status_code, 200)
            self.assertTrue(sil.json()["emptyAudio"])
            self.assertEqual(sil.json()["text"], "")

            bad_wav = self.client.post(
                "/api/voice/transcribe",
                json={"audioBase64": base64.b64encode(b"not-a-wav").decode("ascii"), "language": "hi"},
            )
            self.assertEqual(bad_wav.status_code, 400)

            bad_tts = self.client.post("/api/voice/speak", json={"text": "   ", "language": "te"})
            self.assertEqual(bad_tts.status_code, 400)

            scenarios = [
                {
                    "label": "te_bp_headache",
                    "lang": "te",
                    "spoken": "గర్భిణీ మహిళకు తలనొప్పి మరియు అధిక రక్తపోటు ఉంది",
                    "expectEsc": True,
                    "expectSid": "ESC-2.3",
                },
                {
                    "label": "te_newborn_cold",
                    "lang": "te",
                    "spoken": "నవజాత శిశువు చల్లగా ఉంది పాలు తాగడం లేదు",
                    "expectEsc": True,
                    "expectSid": "ESC-4.3",
                },
                {
                    "label": "hi_bp_headache",
                    "lang": "hi",
                    "spoken": "गर्भवती महिला को सिरदर्द और तेज बीपी है",
                    "expectEsc": True,
                    "expectSid": "ESC-2.3",
                },
                {
                    "label": "hi_ors",
                    "lang": "hi",
                    "spoken": "ओआरएस घोल एक लीटर पानी में कैसे बनाएं",
                    "expectEsc": False,
                    "expectSid": "CHD-1.1",
                },
            ]

            roundtrip_results = []
            for sc in scenarios:
                tts = self.client.post(
                    "/api/voice/speak",
                    json={"text": sc["spoken"], "language": sc["lang"], "rate": 1.0},
                )
                self.assertEqual(tts.status_code, 200, f"TTS failed for {sc['label']}: {tts.text}")
                self.assertEqual(tts.headers.get("content-type"), "audio/wav")
                self.assertIn(f"piper-onnx-offline:{sc['lang']}", tts.headers.get("x-voice-engine", ""))
                self.assertGreater(len(tts.content), 20_000)
                self.assertEqual(tts.content[:4], b"RIFF")

                wav_b64 = base64.b64encode(tts.content).decode("ascii")
                stt = self.client.post(
                    "/api/voice/transcribe",
                    json={"audioBase64": wav_b64, "language": sc["lang"], "uiLanguage": sc["lang"]},
                )
                self.assertEqual(stt.status_code, 200, f"STT failed for {sc['label']}: {stt.text}")
                payload = stt.json()
                self.assertFalse(payload["emptyAudio"], f"Empty transcript on {sc['label']}")
                self.assertIn(f"indicconformer-int8:{sc['lang']}", payload["engine"])
                if sc["lang"] == "te":
                    self.assertRegex(payload["text"], r"[\u0C00-\u0C7F]")
                else:
                    self.assertRegex(payload["text"], r"[\u0900-\u097F]")

                roundtrip_results.append(
                    {
                        "label": sc["label"],
                        "lang": sc["lang"],
                        "transcript": payload["text"],
                        "expectEsc": sc["expectEsc"],
                        "expectSid": sc["expectSid"],
                    }
                )

        # Verify transcribed Telugu/Hindi text + browser WAV encoder + Piper client playback in TypeScript
        node = shutil.which("node.exe") or shutil.which("node")
        if node:
            ts_files = [
                "services/api.ts",
                "services/offlineEscalation.ts",
                "services/offlineGuardrails.ts",
                "services/offlineRag.ts",
                "services/teluguProtocolSupport.ts",
                "services/voiceInput.ts",
                "services/voiceLocalization.ts",
                "services/voiceOutput.ts",
                "types/index.ts",
            ]
            with tempfile.TemporaryDirectory(prefix="ss_voice_ts_") as tmp:
                tmp_dir = Path(tmp)
                transpiler = tmp_dir / "t.js"
                transpiler.write_text(
                    r"""
const fs = require('fs');
const path = require('path');
const ts = require(path.join(process.argv[2], 'node_modules', 'typescript'));
const root = process.argv[2];
const out = process.argv[3];
for (const rel of JSON.parse(process.argv[4])) {
  const res = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), {
    fileName: rel,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true, resolveJsonModule: true },
  });
  const dest = path.join(out, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, res.outputText, 'utf8');
}
""",
                    encoding="utf-8",
                )
                subprocess.run([node, str(transpiler), str(PROJ_ROOT), str(tmp_dir), json.dumps(ts_files)], check=True, timeout=30)
                in_json = tmp_dir / "in.json"
                in_json.write_text(json.dumps(roundtrip_results, ensure_ascii=False), encoding="utf-8")
                runner = tmp_dir / "run.js"
                runner.write_text(_NODE_VOICE_TS_CHECK, encoding="utf-8")
                proc = subprocess.run(
                    [node, str(runner), str(tmp_dir), str(PROJ_ROOT), str(in_json)],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    timeout=30,
                )
                self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}\nSTDOUT:\n{proc.stdout}")
                self.assertTrue(json.loads(proc.stdout.strip())["ok"])

    def test_newborn_fast_breathing_feeding_and_hinglish_das_din_parity(self) -> None:
        cases = [
            (
                "10 days old, baby has fast breathing and isn't feeding well. What are the exact reference signs for pneumonia?",
                True,
                "ESC-4.1",
            ),
            ("Das din ka bachche ko SaaS jor se le raha hai.", True, "ESC-4.2"),
            ("Das din ka bachcha sans jyaada le raha hai aur.", True, "ESC-4.2"),
            ("Is 48 breaths per minute normal for an 8 month old baby who is feeding well?", False, None),
        ]
        for q, exp_esc, exp_sid in cases:
            res = self.client.post("/api/ask", json={"question": q}).json()
            self.assertEqual(res["escalated"], exp_esc, f"Online ESC mismatch on: {q} -> {res}")
            if exp_sid:
                self.assertEqual(res["cited_section_ids"], [exp_sid], f"Online SID mismatch on: {q}")

        node = shutil.which("node.exe") or shutil.which("node")
        if node:
            ts_files = [
                "services/api.ts",
                "services/offlineEscalation.ts",
                "services/offlineGuardrails.ts",
                "services/offlineRag.ts",
                "services/teluguProtocolSupport.ts",
                "services/voiceLocalization.ts",
                "types/index.ts",
            ]
            with tempfile.TemporaryDirectory(prefix="ss_esc_fix_") as tmp:
                tmp_dir = Path(tmp)
                transpiler = tmp_dir / "t.js"
                transpiler.write_text(
                    r"""
const fs = require('fs');
const path = require('path');
const ts = require(path.join(process.argv[2], 'node_modules', 'typescript'));
const root = process.argv[2];
const out = process.argv[3];
for (const rel of JSON.parse(process.argv[4])) {
  const res = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), {
    fileName: rel,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true, resolveJsonModule: true },
  });
  const dest = path.join(out, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, res.outputText, 'utf8');
}
""",
                    encoding="utf-8",
                )
                subprocess.run([node, str(transpiler), str(PROJ_ROOT), str(tmp_dir), json.dumps(ts_files)], check=True, timeout=30)
                runner = tmp_dir / "check.js"
                runner.write_text(
                    r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');
const out = process.argv[2];
const root = process.argv[3];
const cases = JSON.parse(process.argv[4]);
const rnStub = path.join(out, '__rn.js');
fs.writeFileSync(rnStub, 'module.exports = { Platform: { OS: "web" }, default: {} };');
const ecStub = path.join(out, '__ec.js');
fs.writeFileSync(ecStub, 'module.exports = { __esModule: true, default: { expoConfig: {} } };');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, parent, isMain, opts) {
  if (req === 'react-native') return rnStub;
  if (req === 'expo-constants') return ecStub;
  if (req.startsWith('@/')) {
    const rel = req.slice(2);
    if (rel.endsWith('.json')) return path.join(root, rel);
    return orig.call(this, path.join(out, rel), parent, isMain, opts);
  }
  return orig.call(this, req, parent, isMain, opts);
};
const { localOfflineAsk } = require(path.join(out, 'services', 'api.js'));
for (const [q, expEsc, expSid] of cases) {
  const r = localOfflineAsk(q);
  assert.strictEqual(r.escalated, expEsc, `Offline ESC mismatch on ${q}`);
  if (expSid) assert.deepStrictEqual(r.cited_section_ids, [expSid]);
}
console.log('OK');
""",
                    encoding="utf-8",
                )
                proc = subprocess.run(
                    [node, str(runner), str(tmp_dir), str(PROJ_ROOT), json.dumps(cases)],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    timeout=30,
                )
                self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}")


if __name__ == "__main__":
    unittest.main()
