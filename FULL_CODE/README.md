# Swasthya Saathi — Offline Frontline Health-Worker Companion (HC05 / H5)

Swasthya Saathi is an offline-first protocol assistant and daily visit-planning companion built for ASHAs and ANMs serving the fictional Chandrapuri Block (5 ASHAs, 500 households, 2,234 members).

> Disclaimer: All household records, worker IDs, and simplified clinical protocols come from the synthetic HC05 hackathon pack and are **not** for clinical use.

## Offline Architecture

Every clinical question flows through a deterministic three-stage pipeline running on CPU without requiring an internet connection or cloud LLM:

```text
User Query (EN / Hinglish / Hindi Devanagari / Telugu / code-mixed)
  ├─ 1. Deterministic ESC-1..ESC-6 Escalation Gate  (backend/app/escalation.py + data/esc_rules.json)
  │     └─ Immediate 108/102/SNCU/NRC referral BEFORE any guardrails or retrieval
  ├─ 2. SCP-1.2 Out-of-Scope & Prescription Guardrails  (backend/app/guardrails.py)
  │     └─ Redirects drug dosing, uncovered diagnoses, labs/USG/X-ray, PC-PNDT, admin queries
  └─ 3. Offline CPU BM25 Protocol Retrieval  (backend/app/rag.py)
        └─ Grounds answers (<= 400 chars, <= 2 leaf IDs) over all 9 H5 protocols (107 sections)
```

- **Frontend (`app/`, `services/`, `store/`)**: Expo + React Native Web application with active ASHA session/village scope (`My Villages` vs. `All Chandrapuri`), daily prioritised `VIS` schedule, high-risk household/member views, Emergency/SOS triage, offline referral SMS draft queue (`AsyncStorage`), Web `SpeechRecognition` voice input, and `en-IN` / `te-IN` / `hi-IN` `SpeechSynthesis` playback. When the local backend is unreachable or Offline Mode is toggled on, `services/api.ts` executes the full three-stage offline pipeline on-device with zero network calls: `services/offlineEscalation.ts` (`data/esc_rules.json`) -> `services/offlineGuardrails.ts` (`data/scp_rules.json`) -> `services/offlineRag.ts` (BM25 retrieval over all 9 H5 protocol docs / 107 leaf sections in `data/protocol_index.json`).
- **Backend (`backend/app/`)**: FastAPI server executing deterministic `ESC-1..6`, `SCP-1.2` guardrails, BM25 retrieval over the 9 official Markdown documents, `VIS-1..6` schedule generation (`backend/app/register.py`, anchored to `2026-10-26`), compact referral SMS formatting (`backend/app/referrals.py`), and runtime footprint instrumentation (`backend/app/footprint.py`).

## Models Currently Used

- **Retrieval & Q&A**: CPU-only BM25 keyword retriever (`k1=1.5`, `b=0.75`) with cross-script Hinglish/Devanagari/regional synonym expansion and `<= 400`-character extractive summarization (online in `backend/app/rag.py`, offline on-device in `services/offlineRag.ts` backed by `data/protocol_index.json`).
- **Safety / Escalation & Scope Refusal**: Deterministic shared rule specs using `data/esc_rules.json` (`backend/app/escalation.py` + `services/offlineEscalation.ts`) and `data/scp_rules.json` (`backend/app/guardrails.py` + `services/offlineGuardrails.ts`).
- **Isolated Local LLM (`local_llm/`, optional offline module)**: `Qwen/Qwen2.5-0.5B-Instruct-GGUF` (`qwen2.5-0.5b-instruct-q4_k_m.gguf`, ~468.64 MB cached in `models/` when downloaded, ran offline on CPU via `llama-cpp-python` in `local_llm/qwen_generator.py`). **Not invoked by live `/api/ask`** so deterministic safety, exact numerical key facts, `<=10 ms` latency, and `~61 MB` peak RAM remain intact. Speech input/output on Web uses browser `SpeechRecognition` / `SpeechSynthesis` rather than a bundled Whisper model.

## Setup

Place the hackathon data pack at:

```text
H5_Frontline_Health_Worker_Companion/H5_Frontline_Health_Worker_Companion/data/
```

Backend dependencies (`backend/requirements.txt`: `fastapi`, `uvicorn`, `pydantic`, `psutil`):

```bash
pip install -r backend/requirements.txt
```

Frontend dependencies:

```bash
npm install
```

## Run Commands

### 1. Start the Local Offline Backend

```bash
cd backend
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Start the Frontend (Expo / Web)

```bash
npm run dev
```

Or run TypeScript checks / static web export:

```bash
npx tsc --noEmit
npx expo export --platform web
```

### 3. Run Backend Unit Tests & Offline Benchmark

```bash
cd backend
python -m unittest discover -s tests -v
python evaluate.py
```

### 4. Generate Reproducible H5 Submission Artifacts (`submission/` + `FULL_CODE/`)

```bash
cd backend
python generate_h5_submission.py
```

Outputs generated directly from the live FastAPI pipeline, `VIS-1..6` engine, and `household_register.csv`:

- `submission/H5_answers.jsonl` — all 200 `questions_test.csv` responses (`<= 400` chars, `<= 2` cited leaf section IDs, deterministic `escalate` and `refused` flags, measured CPU latency).
- `submission/H5_visit_list.csv` — prioritised `VIS-1..6` visit list (`member_id,due_item,priority,status,due_date`) over all 500 households.
- `submission/H5_footprint.json` — measured RAM, latency, corpus, and environment footprint.
- `FULL_CODE/` — clean reproducible source snapshot (`app/`, `components/`, `services/`, `store/`, `data/`, `local_llm/`, `backend/`, etc.), excluding `node_modules/`, caches, build outputs (`dist/`, `.expo/`), runtime DBs, and hackathon raw CSV/model weights.
- `data/protocol_index.json` — compact generated 9-document / 107-section offline BM25 index (regenerate from official H5 protocols with `python backend/export_offline_bundle.py`).

### 5. Run the Official H5 Dev Evaluator

Generate dev-split answers and evaluate against `dev_truth.jsonl`:

```bash
cd backend
python generate_h5_submission.py --split dev --out ../submission_dev --no-full-code
cd ..
python H5_Frontline_Health_Worker_Companion/H5_Frontline_Health_Worker_Companion/evaluate.py \
  --submission submission_dev \
  --truth H5_Frontline_Health_Worker_Companion/H5_Frontline_Health_Worker_Companion/data/dev_truth.jsonl
```

## CPU & RAM Footprint Measurement

`backend/app/footprint.py` measures process memory and inference latency empirically:
1. **RAM (`current_rss_mb`, `peak_ram_mb`)**: Uses `psutil` when installed; falls back to Windows `psapi.GetProcessMemoryInfo` (`WorkingSetSize` / `PeakWorkingSetSize` via `ctypes`) or POSIX `resource.getrusage` + `/proc/self/status`, recording `ram_measurement_method` explicitly in JSON and API `/api/metrics`.
2. **CPU Latency (`cpu_latency_p50_ms`, `cpu_latency_p95_ms`)**: Timed per request across `/api/ask` invocations using `time.perf_counter()`.
3. **Model Disk Size (`model_size_mb`)**: Sums actual neural weight files if loaded (`0.0` MB for the current BM25 + rule-based stack; protocol Markdown corpus size is reported separately as `protocol_corpus_kb`).
