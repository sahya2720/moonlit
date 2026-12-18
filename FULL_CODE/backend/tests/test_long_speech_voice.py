"""Comprehensive tests for long clinical speech, pauses, manual stop, permissions, and online/offline parity."""

from __future__ import annotations

import base64
import io
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJ_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402

_PS_EXE = Path(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe")

_NODE_LONG_SPEECH_SCRIPT = r"""
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert');

const outDir = process.argv[2];

const rnStubPath = path.join(outDir, '__rn_stub.js');
fs.writeFileSync(rnStubPath, 'module.exports = { Platform: { OS: "web" }, default: {} };');

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === 'react-native') return rnStubPath;
  return origResolve.call(this, request, parent, isMain, options);
};

// Deterministic timer & AudioContext harness for VAD silence auto-stop tests
let intervalCallbacks = new Map();
let nextTimerId = 1;
globalThis.setInterval = (cb) => {
  const id = nextTimerId++;
  intervalCallbacks.set(id, cb);
  return id;
};
globalThis.clearInterval = (id) => {
  intervalCallbacks.delete(id);
};

let currentRmsByte = 128; // 128 => zero amplitude; deviation gives exact RMS
let ctxClosed = 0;

class FakeAudioContext {
  createMediaStreamSource() {
    return { connect: () => {} };
  }
  createAnalyser() {
    return {
      fftSize: 1024,
      getByteTimeDomainData: (arr) => {
        arr.fill(currentRmsByte);
      },
    };
  }
  close() {
    ctxClosed += 1;
    return Promise.resolve();
  }
}

class FakeRec {}
let navOnline = true;
let permState = 'prompt';
let getUserMediaMode = 'ok';

globalThis.window = {
  isSecureContext: true,
  webkitSpeechRecognition: FakeRec,
  AudioContext: FakeAudioContext,
  MediaRecorder: class {},
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  writable: true,
  value: {
    get onLine() { return navOnline; },
    permissions: { query: async () => ({ state: permState }) },
    mediaDevices: {
      getUserMedia: async () => {
        if (getUserMediaMode === 'denied') {
          const e = new Error('Permission denied');
          e.name = 'NotAllowedError';
          throw e;
        }
        if (getUserMediaMode === 'missing') {
          const e = new Error('No mic');
          e.name = 'NotFoundError';
          throw e;
        }
        return { getTracks: () => [{ stop: () => {} }] };
      },
    },
  },
});

const {
  attachSilenceAutoStop,
  computeWavDurationSec,
  encodePcm16MonoWavBase64,
  extractSpeechRecognitionDelta,
  prepareWebMicrophoneCapture,
  prepareWebSpeechRecognition,
  trimLeadingTrailingSilence,
} = require(path.join(outDir, 'services', 'voiceInput.js'));

(async () => {
  const tickMs = (ms) => {
    const steps = Math.round(ms / 100);
    for (let s = 0; s < steps; s++) {
      for (const cb of [...intervalCallbacks.values()]) cb();
    }
  };

  // 1. Long speech + 1.8s brief mid-sentence pause must NOT prematurely stop VAD; 3.5s pause DOES stop
  let pausedFired = 0;
  currentRmsByte = 130; // ~0.015 ambient noise baseline (first 300ms)
  const detach1 = attachSilenceAutoStop({}, () => { pausedFired += 1; }, { silenceMs: 3500, initialNoSpeechMs: 9000 });
  tickMs(300); // ambient calibration (mean = 0.0156 -> threshold ~ 0.034)
  currentRmsByte = 148; // clear speech (~0.156 RMS)
  tickMs(1200); // 1.2s active speech
  currentRmsByte = 128; // brief 1.8s breath/thinking pause!
  tickMs(1800);
  assert.strictEqual(pausedFired, 0, 'Brief 1.8s mid-sentence pause must NOT stop microphone!');
  currentRmsByte = 148; // resume speaking for another 6s
  tickMs(6000);
  assert.strictEqual(pausedFired, 0);
  currentRmsByte = 128; // end-of-sentence long silence: 2.0s still listening, 3.6s completes!
  tickMs(2000);
  assert.strictEqual(pausedFired, 0);
  tickMs(1600);
  assert.strictEqual(pausedFired, 1, 'Continuous 3.5s+ post-speech silence must auto-complete');
  detach1();

  // 2. Initial zero speech -> long silence (~9s) cleanly closes mic without infinite wait
  let noSpeechStopped = 0;
  currentRmsByte = 129;
  const detach2 = attachSilenceAutoStop({}, () => { noSpeechStopped += 1; }, { silenceMs: 3500, initialNoSpeechMs: 9000 });
  tickMs(4000);
  assert.strictEqual(noSpeechStopped, 0);
  tickMs(5500);
  assert.strictEqual(noSpeechStopped, 1);
  detach2();

  // 3. Manual stop cleanup clears intervals & closes AudioContext cleanly
  let manualFired = 0;
  const detach3 = attachSilenceAutoStop({}, () => { manualFired += 1; });
  assert.ok(intervalCallbacks.size >= 1);
  detach3();
  assert.strictEqual(manualFired, 0);
  assert.ok(ctxClosed >= 3);

  // 4. Trimming outer silence preserves internal 1.8s pause in a 15s long recording
  const sr = 16000;
  const buf = new Float32Array(sr * 15);
  for (let i = sr * 1; i < sr * 6; i++) buf[i] = 0.25;      // 1s..6s speech 1
  // 6s..7.8s is a 1.8s internal silent gap!
  for (let i = Math.round(sr * 7.8); i < sr * 13; i++) buf[i] = 0.25; // 7.8s..13s speech 2
  const trimmed = trimLeadingTrailingSilence(buf, sr);
  const b64 = encodePcm16MonoWavBase64(trimmed, sr, sr);
  const dur = computeWavDurationSec(b64);
  assert.ok(dur >= 12.0 && dur <= 12.6, `Expected internal pause kept (~12.36s), got ${dur}`);

  // 5. Continuous Web Speech delta extraction preserves prior phrases & skips already-committed indices
  let committed = -1;
  const d1 = extractSpeechRecognitionDelta({
    resultIndex: 0,
    results: { length: 2, 0: { isFinal: true, 0: { transcript: 'Pregnant woman has severe headache' } }, 1: { isFinal: false, 0: { transcript: 'and high' } } },
  }, committed);
  committed = d1.newCommittedIdx;
  assert.deepStrictEqual(d1.finalChunks, ['Pregnant woman has severe headache']);
  assert.strictEqual(d1.interimText, 'and high');

  const d2 = extractSpeechRecognitionDelta({
    resultIndex: 1,
    results: { length: 2, 0: { isFinal: true, 0: { transcript: 'Pregnant woman has severe headache' } }, 1: { isFinal: true, 0: { transcript: 'and high blood pressure since morning' } } },
  }, committed);
  committed = d2.newCommittedIdx;
  assert.deepStrictEqual(d2.finalChunks, ['and high blood pressure since morning']);
  assert.strictEqual(committed, 1);

  // 6. Permission denied, missing hardware, offline capture, phone path without permissions API
  permState = 'denied';
  const deniedSpeech = await prepareWebSpeechRecognition();
  const deniedCap = await prepareWebMicrophoneCapture();
  assert.strictEqual(deniedSpeech.ready, false);
  assert.strictEqual(deniedCap.ready, false);

  permState = 'prompt';
  getUserMediaMode = 'missing';
  const missingCap = await prepareWebMicrophoneCapture();
  assert.strictEqual(missingCap.ready, false);
  assert.ok(missingCap.notice.toLowerCase().includes('no microphone'));

  getUserMediaMode = 'ok';
  const savedPerms = globalThis.navigator.permissions;
  globalThis.navigator.permissions = undefined;
  const phoneSpeech = await prepareWebSpeechRecognition();
  assert.strictEqual(phoneSpeech.ready, true);
  assert.strictEqual(phoneSpeech.permissionState, 'unknown');
  globalThis.navigator.permissions = savedPerms;

  console.log(JSON.stringify({ ok: true, trimmedLongWavSec: dur, ctxClosed }));
})();
"""


class LongSpeechVoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

    def test_vad_pause_survival_trim_continuous_delta_and_permissions_ts(self) -> None:
        node = shutil.which("node.exe") or shutil.which("node")
        if not node:
            self.skipTest("Node required for TypeScript long-speech tests")

        ts_files = ["services/voiceInput.ts"]
        with tempfile.TemporaryDirectory(prefix="ss_long_ts_") as tmp:
            tdir = Path(tmp)
            transpiler = tdir / "t.js"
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
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const dest = path.join(out, rel.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, res.outputText, 'utf8');
}
""",
                encoding="utf-8",
            )
            subprocess.run([node, str(transpiler), str(PROJ_ROOT), str(tdir), json.dumps(ts_files)], check=True, timeout=30)
            runner = tdir / "run.js"
            runner.write_text(_NODE_LONG_SPEECH_SCRIPT, encoding="utf-8")
            proc = subprocess.run([node, str(runner), str(tdir)], capture_output=True, text=True, encoding="utf-8", timeout=30)
            self.assertEqual(proc.returncode, 0, msg=f"STDERR:\n{proc.stderr}\nSTDOUT:\n{proc.stdout}")
            data = json.loads(proc.stdout.strip())
            self.assertTrue(data["ok"])

    def test_real_long_english_15s_clinical_audio_with_pause_offline(self) -> None:
        if not _PS_EXE.exists():
            self.skipTest("Windows SAPI5 PowerShell synthesizer required for offline long WAV fixture")
        if not (PROJ_ROOT / "models" / "voice" / "whisper" / "ggml-small-q5_1.bin").is_file():
            self.skipTest("Whisper offline model not cached")

        with tempfile.TemporaryDirectory(prefix="ss_long_en_") as tmp:
            tdir = Path(tmp)
            ps1 = tdir / "gen.ps1"
            ps1.write_text(
                r"""
param([string]$OutShort, [string]$OutP1, [string]$OutP2)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = -1
$s.SetOutputToWaveFile($OutShort)
$s.Speak("How many ANC checkups are needed during pregnancy?")
$s.SetOutputToNull()

$s.SetOutputToWaveFile($OutP1)
$s.Speak("Pregnant woman has severe headache and high blood pressure since morning.")
$s.SetOutputToNull()

$s.SetOutputToWaveFile($OutP2)
$s.Speak("Now she is feeling dizzy and has blurred vision and swelling of face and hands, what should I do immediately?")
$s.SetOutputToNull()
""",
                encoding="utf-8",
            )
            f_short, f_p1, f_p2 = tdir / "short.wav", tdir / "p1.wav", tdir / "p2.wav"
            subprocess.run(
                [str(_PS_EXE), "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1), str(f_short), str(f_p1), str(f_p2)],
                check=True,
                timeout=30,
            )

            with wave.open(str(f_p1), "rb") as w1, wave.open(str(f_p2), "rb") as w2:
                sr, ch, sw = w1.getframerate(), w1.getnchannels(), w1.getsampwidth()
                b1 = w1.readframes(w1.getnframes())
                b2 = w2.readframes(w2.getnframes())
                pause_bytes = b"\x00" * (int(1.8 * sr) * ch * sw)
                long_buf = io.BytesIO()
                with wave.open(long_buf, "wb") as wl:
                    wl.setnchannels(ch)
                    wl.setsampwidth(sw)
                    wl.setframerate(sr)
                    wl.writeframes(b1 + pause_bytes + b2)

            short_b64 = base64.b64encode(f_short.read_bytes()).decode("ascii")
            long_b64 = base64.b64encode(long_buf.getvalue()).decode("ascii")

            with patch.object(socket, "create_connection", side_effect=AssertionError("NO_NET_ALLOWED")):
                # Short English WAV -> ANC-1.2
                st_short = self.client.post("/api/voice/transcribe", json={"audioBase64": short_b64, "language": "en"}).json()
                self.assertGreater(st_short["durationSec"], 2.0)
                ask_short = self.client.post("/api/ask", json={"question": st_short["text"]}).json()
                self.assertEqual(ask_short["cited_section_ids"], ["ANC-1.2"])
                self.assertFalse(ask_short["escalated"])

                # Long (~14s+) English WAV with 1.8s mid-sentence pause -> ESC-2.3
                t0 = time.perf_counter()
                st_long = self.client.post("/api/voice/transcribe", json={"audioBase64": long_b64, "language": "en"}).json()
                decode_ms = round((time.perf_counter() - t0) * 1000, 1)
                self.assertGreaterEqual(st_long["durationSec"], 12.0)
                self.assertIn("dizzy", st_long["text"].lower())
                self.assertIn("headache", st_long["text"].lower())
                ask_long = self.client.post("/api/ask", json={"question": st_long["text"]}).json()
                self.assertTrue(ask_long["escalated"])
                self.assertEqual(ask_long["cited_section_ids"], ["ESC-2.3"])
                self.assertGreater(decode_ms, 0.0)


if __name__ == "__main__":
    unittest.main()
