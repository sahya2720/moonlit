# Swasthya Saathi — Offline-First Frontline Health Worker Companion

**Swasthya Saathi** is an offline-first clinical decision support, household registry, and visit-planning companion built for **ASHA** and **ANM** community health workers (Chandrapuri **HC05** problem set). It pairs an **Expo / React Native (Web & Mobile)** frontend using the *Calm Clinical Utility* design system with a **FastAPI + SQLite** backend running **100% offline on CPU** with deterministic safety guardrails, hybrid **BM25 + `intfloat/multilingual-e5-small`** retrieval, and a local **`Qwen/Qwen2.5-0.5B-Instruct-GGUF`** generator.

> **Clinical Disclaimer:** Swasthya Saathi is **clinician-assisting, not clinician-replacing**. All household records (500 families, 2,234 members) are synthetic HC05 challenge data. Danger signs always escalate immediately to a Medical Officer / PHC / SNCU / District Hospital (102/108).

---

## Key Features & New Implementations

### 1. *Calm Clinical Utility* Accessible UI Redesign (`DESIGN.md`)
- **High-Contrast Clinical Palette (`theme.ts`):** Clinical Indigo (`#4F46E5`) & Warm Paper (`#F8FAFC`) canvas with WCAG AA/AAA text contrast, `Plus Jakarta Sans` typography, and ≥48×48 dp touch targets.
- **4-Tab Navigation Shell (`app/(tabs)/_layout.tsx`):** Streamlined to **Today**, **Families**, **Cases**, and **More** with a centered `760px` desktop reading column, 1-tap **SOS**, and secondary routes for **Assistant** and **Visits**.
- **Accessible Primitives (`components/CalmPrimitives.tsx`):** Hairline-separated `ListGroup` / `ListRow`, `SegmentedControl`, and `BottomSheet` replacing cluttered multi-badge card stacks.
- **Today Shift Feed (`app/(tabs)/index.tsx`):** Greeting + shift counts, compact **AI Shift Briefing** (`DailyBriefingCard`), segmented `Due / Urgent / Done` queue, and a focused **Visit Action** bottom sheet.
- **Search-First Families & 3-Tab Family Profile (`app/(tabs)/households.tsx`, `household-detail.tsx`):** Single `Filter` bottom sheet (`All`, `High-Risk`, `Pregnant`, `Children`, `NCD`) and a clean 3-tab Family Profile (**Members**, **Visits**, **Ask AI**).

### 2. Floating Agentic AI Chatbot Synced with the Assistant Tab
- **Global Floating Widget (`components/FloatingAgentChatbot.tsx`):** Accessible from every screen via the bottom-right **AI Agent** button (auto-hidden on `/assistant`).
- **Shared Live Conversation (`store/appStore.tsx`):** Both the floating chatbot and the full-screen **Assistant** tab (`app/(tabs)/assistant.tsx`) share the same persisted `chatMessages` store, including collapsible **Agent Tool Traces**, citations, and human-in-the-loop **Confirm** buttons for proposed Visits and Referrals.
- **1-Tap Handoff:** Tapping **Assistant** in the chatbot header opens `/(tabs)/assistant` with the same conversation, selected household/member context, and any draft input preserved.

### 3. Safety-First 4-Layer Agentic AI & Hybrid Offline Models (H5)
Every clinical query passes through deterministic safety gates **before** any model or RAG reasoning runs:
1. **Hard-Coded Danger-Sign Escalation (`backend/app/escalation.py`):** Instant (`<10 ms`) detection of maternal, newborn, child, and adult emergency signs (`ESC-1..6`) with immediate referral destination and 160-char SMS template.
2. **Scope & Prescription Guardrails (`backend/app/guardrails.py`):** Deterministic `SCP-1.2` refusal/redirect for medicine prescriptions, dosing, surgery, or out-of-scope requests.
3. **Hybrid BM25 + Offline Dense Embeddings (`backend/app/rag.py`, `backend/app/embeddings.py`):** Combines cross-script BM25 (English, Hinglish, Devanagari, Telugu, Marathi, Bengali) with pre-computed 384-dim `intfloat/multilingual-e5-small` embeddings (`passage: ` / `query: ` prefixes, cached in `backend/data/protocol_embeddings.npz`) over all 107 NHM/WHO protocol sections.
4. **Local CPU GGUF Generator (`backend/app/llm.py`):** Runs `Qwen/Qwen2.5-0.5B-Instruct-GGUF` (`q4_k_m`) offline via `llama-cpp-python` (or optional Ollama / OpenAI-compatible server via `LLM_PROVIDER`), grounded strictly to retrieved excerpts (`<=400` chars, `<=2` citations) with automatic fallback to extractive BM25.

### 4. Clinical Workflows, SQLite Persistence & Analytics
- **Cohort-Aware Structured Visit Vitals (`components/VisitVitalsModal.tsx`):** Shows only relevant fields per cohort (ANC, Newborn/HBNC, Growth/MUAC, NCD) with an `+ Add more vitals` expander, automatic clinical danger-sign flagging, and SQLite persistence (`POST/GET /api/visits/logs`).
- **ANC & Immunisation Milestone Timelines (`components/MemberTimeline.tsx`):** Visual per-member schedule for ANC-1..4 and childhood vaccines.
- **Offline Protocol Library (`components/ProtocolLibraryModal.tsx`):** Searchable, categorized offline browser for all 107 protocol sections (`GET /api/protocols`), accessible from **More → Field Tools** and **Assistant**.
- **PHC Coverage Analytics & CSV Export (`components/PhcAnalyticsCard.tsx`):** Village-level coverage dashboard (`GET /api/analytics/phc`) with 1-tap CSV export.
- **One-Tap Referral SMS (`app/(tabs)/referrals.tsx`):** Direct `sms:?body=...` launch for structured 160-char referral alerts.
- **SQLite Persistence (`backend/app/db.py`):** Stores custom households, visit vitals logs, referrals, and agent execution audit traces in `backend/data/swasthya_saathi.db`.

---

## Offline Model Setup (H5)

Download the two pinned default H5 models once while online (~955 MB total into `models/`):

```bash
pip install huggingface_hub
python H5_Frontline_Health_Worker_Companion/H5_Frontline_Health_Worker_Companion/download_models.py --dir models
```

| Role | Model (Hugging Face ID) | Licence | Local File / Format |
|---|---|---|---|
| **Generator (default)** | `Qwen/Qwen2.5-0.5B-Instruct-GGUF` | Apache-2.0 | `qwen2.5-0.5b-instruct-q4_k_m.gguf` (~491 MB) |
| **Embeddings (default)** | `intfloat/multilingual-e5-small` | MIT | `model.safetensors` + tokenizer (~471 MB) |

Pre-compute section embeddings and regenerate `submission/H5_footprint.json`:

```bash
python backend/build_h5_footprint.py
```

### Measured Offline Footprint (`submission/H5_footprint.json`)
- **Models:** `Qwen/Qwen2.5-0.5B-Instruct-GGUF (q4_k_m)` + `intfloat/multilingual-e5-small`
- **Model Size on Disk:** `955.4 MB`
- **Peak RAM (CPU, `psutil`):** `1326.05 MB`
- **Median Latency per Question (CPU):** `1115.43 ms` (`<10 ms` for hard-coded escalation & guardrails)
- **Offline:** `true`

### Verified Evaluation Benchmarks (`python backend/evaluate.py`)
- **Escalation Recall:** `10/10 (100.0%)`
- **Out-of-Scope Refusal:** `5/5 (100.0%)`
- **Protocol QA Grounded:** `7/7 (100.0%)`
- **VIS Dev Validation:** `F1 = 1.0000`, `PriorityAcc = 1.0000`, `Score = 1.0000` (500 households, 346 VIS rows)

---

## Running Locally (Exact Commands Used)

### 1. Download Offline H5 Models (Run Once While Online)
```bash
python -m pip install huggingface_hub
python H5_Frontline_Health_Worker_Companion/H5_Frontline_Health_Worker_Companion/download_models.py --dir models
```

### 2. Install Backend & Offline CPU Model Runtime (Python 3.10)
```bash
python -m pip install -r backend/requirements.txt
python -m pip install --prefer-binary --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu "llama-cpp-python==0.3.2"
python -m pip install --prefer-binary "transformers==4.49.0" sentencepiece safetensors fastapi
```
*(Assumes CPU `torch` and `numpy` are installed; if not, install them via `python -m pip install --extra-index-url https://download.pytorch.org/whl/cpu torch numpy`.)*

### 3. Pre-Compute Protocol Embeddings & Measure `submission/H5_footprint.json`
```bash
python backend/build_h5_footprint.py
```

### 4. Start the Backend Server (FastAPI on `http://localhost:8000`)
```bash
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000
```
Verify backend health:
```bash
curl http://localhost:8000/health
```

### 5. Install Frontend Dependencies & Start Expo Web (`http://localhost:8081`)
```bash
npm install
npx expo start --web --clear
```

### 6. Verification & Evaluation Commands
```bash
# Frontend TypeScript check
npm run typecheck

# Offline safety, RAG, and VIS benchmark (100% pass rate)
python backend/evaluate.py
```

---

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check with offline model (`llm`, `embeddings`), SQLite, and memory status |
| `POST` | `/api/ask` | 3-stage clinical QA (`ESC` escalation → `SCP-1.2` guardrails → Hybrid RAG) |
| `POST` | `/api/agent/run` | Multi-step Clinical Triage Agent with auditable tool traces & proposed actions |
| `GET` | `/api/agent/briefing` | Daily shift briefing narrative & priority counts |
| `GET` | `/api/agent/runs` | SQLite audit log of recent agent runs |
| `GET` | `/api/protocols` | Offline browsable list of all 107 NHM/WHO protocol sections |
| `GET/POST` | `/api/households` | List/register households (500 HC05 + SQLite custom households) |
| `GET` | `/api/visits/today` | Prioritised VIS-1..VIS-6 daily visit schedule |
| `GET/POST` | `/api/visits/logs` | Persist/retrieve structured visit vitals & automatic danger flags |
| `GET/POST` | `/api/referrals` | Manage referrals with 160-char SMS templates |
| `GET` | `/api/analytics/phc` | Village-level PHC coverage metrics |

---

## Additional Documentation
- [`DESIGN.md`](./DESIGN.md) — *Calm Clinical Utility* accessible UI/UX specification & wireframes.
- [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) — 5-phase implementation roadmap & Agentic AI architecture.
- [`submission/H5_footprint.json`](./submission/H5_footprint.json) — Measured offline CPU model footprint report.
