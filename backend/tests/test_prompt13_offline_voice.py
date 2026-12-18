"""Prompt 13 offline Telugu/Hindi/English voice verification: real localhost HTTP, blocked external network, clinical audio queries, and browser audio playback."""

from __future__ import annotations

import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import uvicorn

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJ_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import main as app_main  # noqa: E402

_PS_EXE = Path(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe")


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _is_loopback_target(address: object) -> bool:
    if isinstance(address, tuple) and address:
        host = str(address[0]).strip().lower()
        return host in {"127.0.0.1", "::1", "localhost", ""}
    return False


class Prompt13OfflineVoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app_main.app)

    def test_all_16_health_voice_queries_and_live_edge_playback_with_external_network_blocked(self) -> None:
        if not _PS_EXE.exists():
            self.skipTest("Windows SAPI5 PowerShell synthesizer required for real EN WAV fixtures")

        with tempfile.TemporaryDirectory(prefix="ss_p13_") as tmp:
            wpath = Path(tmp)
            ps1 = wpath / "gen_en.ps1"
            en_cases = [
                ("en_fever_2d", "en", "I have fever for two days.", None, False, False),
                ("en_preg_emerg", "en", "Pregnant woman has severe headache and high blood pressure.", "ESC-2.3", True, False),
                ("en_newborn_fever", "en", "Baby 5 days old has fever and is hot to touch.", "ESC-4.3", True, False),
                ("en_ors", "en", "How to prepare ORS packet in 1 litre water?", "CHD-1.1", False, False),
                ("en_anc", "en", "How many ANC check-ups should a pregnant woman have?", "ANC-1.2", False, False),
                ("en_imm", "en", "When should BCG vaccine be given to a child?", "IMM-2.1", False, False),
            ]
            lines = [
                "Add-Type -AssemblyName System.Speech",
                "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
                "$s.Rate = -1",
            ]
            for cid, _, txt, _, _, _ in en_cases:
                lines.append(f'$s.SetOutputToWaveFile("{wpath / (cid + ".wav")}")')
                lines.append(f'$s.Speak("{txt}")')
                lines.append("$s.SetOutputToNull()")
            ps1.write_text("\n".join(lines), encoding="utf-8")
            subprocess.run([str(_PS_EXE), "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps1)], check=True, timeout=60)

            te_cases = [
                ("te_preg_emerg", "te", "గర్భిణీ మహిళకు తలనొప్పి మరియు అధిక రక్తపోటు ఉంది", "ESC-2.3", True, False),
                ("te_newborn_fever", "te", "నవజాత శిశువుకు జ్వరం ఉంది", "ESC-4.3", True, False),
                ("te_ors", "te", "ఓఆర్ఎస్ ద్రావణం ఒక లీటరు నీటిలో ఎలా తయారు చేయాలి", "CHD-1.1", False, False),
                ("te_anc", "te", "గర్భిణీ స్త్రీకి ఎన్ని ఏఎన్‌సీ పరీక్షలు ఉండాలి", "ANC-1.2", False, False),
                ("te_imm", "te", "పిల్లలకు బీసీజీ టీకా ఎప్పుడు వేయాలి", "IMM-2.1", False, False),
            ]
            hi_cases = [
                ("hi_preg_emerg", "hi", "गर्भवती महिला को सिरदर्द और तेज बीपी है", "ESC-2.3", True, False),
                ("hi_newborn_fever", "hi", "नवजात शिशु को बुखार है", "ESC-4.3", True, False),
                ("hi_ors", "hi", "ओआरएस घोल एक लीटर पानी में कैसे बनाएं", "CHD-1.1", False, False),
                ("hi_anc", "hi", "गर्भवती महिला की कम से कम कितनी जांच होनी चाहिए", "ANC-1.2", False, False),
                ("hi_imm", "hi", "बच्चे को बीसीजी का टीका कब लगता है", "IMM-2.1", False, False),
            ]

            # Start real uvicorn server on loopback while wrapping socket.socket.connect to block external internet
            api_port = _find_free_port()
            orig_connect = socket.socket.connect
            external_attempts = []

            def loopback_only_connect(sock_self: socket.socket, address: object) -> object:
                if not _is_loopback_target(address):
                    external_attempts.append(address)
                    raise ConnectionRefusedError(f"Blocked external connection to {address}")
                return orig_connect(sock_self, address)

            config = uvicorn.Config(app_main.app, host="127.0.0.1", port=api_port, log_level="error")
            server = uvicorn.Server(config)
            srv_thread = threading.Thread(target=server.run, daemon=True)

            node = shutil.which("node.exe") or shutil.which("node")
            self.assertIsNotNone(node, "Node.js required for TypeScript query routing")
            ts_dir = wpath / "ts_out"
            ts_files = [
                "services/api.ts",
                "services/offlineEscalation.ts",
                "services/offlineGuardrails.ts",
                "services/offlineRag.ts",
                "services/teluguProtocolSupport.ts",
                "services/voiceLocalization.ts",
                "types/index.ts",
            ]
            tr = wpath / "tr.js"
            tr.write_text(
                "\n".join(
                    [
                        "const fs=require('fs'), path=require('path'), ts=require(path.join(process.argv[2],'node_modules','typescript'));",
                        "for (const rel of JSON.parse(process.argv[4])) {",
                        "  const res=ts.transpileModule(fs.readFileSync(path.join(process.argv[2],rel),'utf8'),{fileName:rel,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,resolveJsonModule:true}});",
                        "  const dest=path.join(process.argv[3],rel.replace(/\\.ts$/,'.js')); fs.mkdirSync(path.dirname(dest),{recursive:true}); fs.writeFileSync(dest,res.outputText,'utf8');",
                        "}",
                    ]
                ),
                encoding="utf-8",
            )
            subprocess.run([node, str(tr), str(PROJ_ROOT), str(ts_dir), json.dumps(ts_files)], check=True, timeout=30)

            with patch.object(socket.socket, "connect", loopback_only_connect):
                srv_thread.start()
                deadline = time.time() + 10.0
                while not server.started and time.time() < deadline:
                    time.sleep(0.05)
                self.assertTrue(server.started, "Uvicorn failed to start cleanly")

                try:
                    import urllib.request

                    def post_json(path_str: str, body: dict) -> tuple[bytes, dict]:
                        req = urllib.request.Request(
                            f"http://127.0.0.1:{api_port}{path_str}",
                            data=json.dumps(body).encode("utf-8"),
                            headers={"Content-Type": "application/json"},
                            method="POST",
                        )
                        with urllib.request.urlopen(req, timeout=45) as resp:
                            return resp.read(), dict(resp.headers)

                    stt_rows = []
                    for cid, lang, expected_text, exp_sid, exp_esc, exp_ref in (en_cases + te_cases + hi_cases):
                        if lang == "en":
                            wav_bytes = (wpath / f"{cid}.wav").read_bytes()
                        else:
                            wav_bytes, _ = post_json("/api/voice/speak", {"text": expected_text, "language": lang})
                            self.assertEqual(wav_bytes[:4], b"RIFF")
                        b64 = base64.b64encode(wav_bytes).decode("ascii")
                        stt_raw, _ = post_json("/api/voice/transcribe", {"audioBase64": b64, "language": lang, "uiLanguage": lang})
                        stt_res = json.loads(stt_raw.decode("utf-8"))
                        self.assertFalse(stt_res["emptyAudio"], f"Empty transcript on {cid}")
                        stt_rows.append(
                            {
                                "cid": cid,
                                "lang": lang,
                                "expected_text": expected_text,
                                "actual_text": stt_res["text"],
                                "exp_sid": exp_sid,
                                "exp_esc": exp_esc,
                                "exp_ref": exp_ref,
                            }
                        )

                    route_js = wpath / "route.js"
                    route_js.write_text(
                        "\n".join(
                            [
                                "const fs=require('fs'), path=require('path'), Module=require('module');",
                                "const out=process.argv[2], root=process.argv[3], rows=JSON.parse(fs.readFileSync(process.argv[4],'utf8'));",
                                "const rn=path.join(out,'__rn.js'); fs.writeFileSync(rn,'module.exports={Platform:{OS:\"web\"},default:{}}');",
                                "const ec=path.join(out,'__ec.js'); fs.writeFileSync(ec,'module.exports={__esModule:true,default:{expoConfig:{}}}');",
                                "const orig=Module._resolveFilename;",
                                "Module._resolveFilename=function(req,p,m,o){ if(req==='react-native') return rn; if(req==='expo-constants') return ec; if(req.startsWith('@/')){ const rel=req.slice(2); return rel.endsWith('.json')?path.join(root,rel):orig.call(this,path.join(out,rel),p,m,o); } return orig.call(this,req,p,m,o); };",
                                "const {localOfflineAsk}=require(path.join(out,'services','api.js'));",
                                "const {prepareProtocolQuery}=require(path.join(out,'services','teluguProtocolSupport.js'));",
                                "const {translateMessageToLanguage}=require(path.join(out,'services','voiceLocalization.js'));",
                                "for (const r of rows) { const prep=prepareProtocolQuery(r.actual_text,r.lang,r.lang); const off=localOfflineAsk(prep.backendQuery); const loc=translateMessageToLanguage({answer:off.answer,text:off.answer,citations:off.citations,citedSectionIds:off.cited_section_ids,escalated:off.escalated,refused:off.refused},r.lang); console.log(JSON.stringify({...r,backendQuery:prep.backendQuery,offSids:off.cited_section_ids,offEsc:off.escalated,offRef:off.refused,locAnswer:loc})); }",
                            ]
                        ),
                        encoding="utf-8",
                    )
                    in_p = wpath / "in.json"
                    in_p.write_text(json.dumps(stt_rows, ensure_ascii=False), encoding="utf-8")
                    routed = subprocess.run([node, str(route_js), str(ts_dir), str(PROJ_ROOT), str(in_p)], capture_output=True, text=True, encoding="utf-8", check=True)

                    for line in routed.stdout.strip().splitlines():
                        row = json.loads(line)
                        ask_raw, _ = post_json("/api/ask", {"question": row["backendQuery"], "language": row["lang"]})
                        ask = json.loads(ask_raw.decode("utf-8"))
                        self.assertEqual(ask["escalated"], row["exp_esc"], f"ESC mismatch on {row['cid']}: {row}")
                        self.assertEqual(ask["refused"], row["exp_ref"], f"REF mismatch on {row['cid']}: {row}")
                        if row["exp_sid"]:
                            self.assertIn(row["exp_sid"], ask["cited_section_ids"], f"SID mismatch on {row['cid']}: {ask} from {row['actual_text']}")
                        self.assertEqual(ask["cited_section_ids"], row["offSids"], f"Online/Offline citation mismatch on {row['cid']}")

                    # Actually play synthesized Telugu & Hindi WAV audio returned from live localhost uvicorn over Windows SoundPlayer
                    for lang, sample_txt in (
                        ("te", "తక్షణ రిఫరల్ అవసరం, ప్రమాద సంకేతం గుర్తించబడింది"),
                        ("hi", "तुरंत रेफर करें, खतरे का संकेत पाया गया है"),
                    ):
                        wav_bytes, headers = post_json("/api/voice/speak", {"text": sample_txt, "language": lang})
                        self.assertEqual(wav_bytes[:4], b"RIFF")
                        self.assertIn(f"piper-onnx-offline:{lang}", headers.get("X-Voice-Engine", headers.get("x-voice-engine", "")))
                        out_wav = wpath / f"play_{lang}.wav"
                        out_wav.write_bytes(wav_bytes)
                        play_res = subprocess.run(
                            [
                                str(_PS_EXE),
                                "-NoProfile",
                                "-Command",
                                f"$p = New-Object System.Media.SoundPlayer '{out_wav}'; $p.PlaySync(); 'PLAYED_OK'",
                            ],
                            capture_output=True,
                            text=True,
                            encoding="utf-8",
                            errors="replace",
                            timeout=20,
                        )
                        self.assertEqual(play_res.returncode, 0, msg=play_res.stderr)
                        self.assertIn("PLAYED_OK", play_res.stdout)

                    self.assertEqual(external_attempts, [], f"Unexpected external connections: {external_attempts}")
                finally:
                    server.should_exit = True
                    srv_thread.join(timeout=5.0)


if __name__ == "__main__":
    unittest.main()
