# Swasthya Saathi — Implementation Plan (Clinical Workflow + Agentic AI & Hybrid LLM)

This document defines the phased implementation plan for extending **Swasthya Saathi** into an offline-first, safety-gated **Agentic AI & Hybrid LLM** field assistant for ASHA community health workers, while preserving 100% deterministic clinical safety guarantees (`backend/evaluate.py`).

---

## 1. Guiding Architecture Principles

1. **Deterministic Safety First (Zero-Hallucination Clinical Floor)**
   - Hard-coded danger-sign escalation (`ESC`) and out-of-scope / prescription guardrails (`SCP-1.2`) **always execute before any LLM or agentic reasoning**.
   - An LLM can never override an emergency escalation or bypass a prescription/clinical refusal.
2. **Offline-First Hybrid LLM (Graceful Degradation)**
   - The backend supports pluggable LLM providers via environment variables (`LLM_PROVIDER=openai_compat|ollama|none`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`).
   - When offline or unconfigured (`LLM_PROVIDER=none`), the system seamlessly falls back to the verified offline CPU BM25 extractive engine — zero external dependencies required.
   - When an LLM is configured, responses are strictly grounded in retrieved NHM/WHO protocol chunks, citation-verified, and capped at 400 characters.
3. **Transparent, Human-in-the-Loop Agentic AI**
   - Every agent run emits an auditable `steps[]` trace (`tool`, `summary`, `status`, `latency_ms`) visible in the UI.
   - Read-only tools (`lookup_household_context`, `check_danger_signs`, `search_protocols`, `analyze_daily_cohort`) execute automatically.
   - State-changing tools (`propose_follow_up_visit`, `propose_referral`) return **structured Action Proposals** that require explicit one-tap confirmation by the ASHA worker before writing to the register or referral queue.

---

## 2. Agentic AI & LLM Architecture

```
User Query + Optional Household/Worker Context
                │
                ▼
┌──────────────────────────────────────────────────────────┐
│ Layer 0: Deterministic Danger-Sign Escalation (ESC)      │
│  -> Immediate 108 / PHC emergency alert (bypasses LLM)   │
└──────────────────────────────────────────────────────────┘
                │ (if safe)
                ▼
┌──────────────────────────────────────────────────────────┐
│ Layer 1: Deterministic Scope Guardrails (SCP-1.2)        │
│  -> Refuses prescriptions, surgery, off-topic queries    │
└──────────────────────────────────────────────────────────┘
                │ (if in-scope)
                ▼
┌──────────────────────────────────────────────────────────┐
│ Layer 2: Tool-Calling Clinical Agent Orchestrator        │
│  Tools:                                                  │
│   1. lookup_household_context(household_id, member_name) │
│   2. check_danger_signs(query, vitals, cohort)           │
│   3. search_protocols(query, cohort_hints, lang)         │
│   4. propose_follow_up_visit(household, member, reason)  │
│   5. propose_referral(household, member, urgency, sms)   │
└──────────────────────────────────────────────────────────┘
                │
                ▼
┌──────────────────────────────────────────────────────────┐
│ Layer 3: Hybrid Grounded Synthesis                       │
│  - If LLM configured & reachable: grounded synthesis     │
│    strictly constrained to retrieved chunks + citations  │
│  - Otherwise: offline CPU BM25 extractive synthesis      │
│  - Output: answer (<=400 chars), citations, agent_trace, │
│    proposed_actions[] (human-in-the-loop)                │
└──────────────────────────────────────────────────────────┘
```

### Agentic Workflows Included

| Workflow | Endpoint | Purpose |
|---|---|---|
| **Clinical Triage & Action Agent** | `POST /api/agent/run` | Multi-step tool-calling agent that inspects patient/household context, runs safety checks, retrieves NHM/WHO protocols, synthesizes grounded guidance (via LLM or offline RAG), and proposes follow-up visits or referrals with one-tap confirmation. |
| **Proactive Daily Shift Briefing Agent** | `GET /api/agent/briefing` | Analyzes the active ASHA worker's village/block register, clusters overdue HIGH-risk ANC/HBNC/MUAC/NCD visits by village, highlights pending referrals, and produces a concise shift action brief (LLM-enhanced when configured, deterministic offline otherwise). |
| **Grounded Hybrid QA** | `POST /api/ask` | Existing 3-stage pipeline upgraded with optional hybrid LLM synthesis flag while keeping `evaluate.py` 100% deterministic and passing. |
| **Offline Protocol Library** | `GET /api/protocols` | Serves all 107 NHM/WHO protocol chunks grouped by clinical category with keyword search. |

---

## 3. Phased Implementation Roadmap

### Phase 1 — SQLite Persistence Layer (`backend/app/db.py`)
- **Goal:** Persist newly registered households, completed visit logs + vitals, referrals, and agent execution audit logs across server restarts using Python's built-in `sqlite3` (zero new dependencies).
- **Files:** `backend/app/db.py`, `backend/app/main.py`, `backend/app/register.py`, `backend/app/referrals.py`.
- **Verification:** Restart server and confirm registered households, visit vitals, and referrals remain intact; `python backend/evaluate.py` remains 100% passing.

### Phase 2 — Hybrid LLM Adapter & Agentic AI Backend (`backend/app/llm.py`, `backend/app/agent.py`)
- **Goal:** Implement the pluggable OpenAI-compatible / Ollama LLM adapter (`urllib`-based, zero extra pip installs, short timeout + instant offline fallback), the multi-step tool-calling Clinical Agent (`POST /api/agent/run`), the Proactive Daily Shift Briefing Agent (`GET /api/agent/briefing`), and the Protocol Library endpoint (`GET /api/protocols`).
- **Files:** `backend/app/llm.py`, `backend/app/agent.py`, `backend/app/main.py`.
- **Verification:** `curl` tests against `/api/agent/run` (escalation, refusal, household-grounded triage with proposed actions), `/api/agent/briefing`, and `/api/protocols`; `backend/evaluate.py` 100% green.

### Phase 3 — Frontend: Agentic Assistant, Household Context, Daily Briefing & Protocol Library
- **Goal:**
  - Upgrade `app/(tabs)/assistant.tsx` with **Agent Mode** toggle, expandable **Tool Trace** pills, **Human-in-the-Loop Action Cards** (one-tap "Schedule Visit" / "Create Referral"), **Household Context Picker** (plus "Ask AI Agent" button in `household-detail.tsx`), and an **Offline Protocol Library** modal.
  - Add an **AI Daily Shift Briefing** card on `app/(tabs)/index.tsx` showing the agent's prioritized village route and risk summary.
- **Files:** `services/api.ts`, `types/index.ts`, `app/(tabs)/assistant.tsx`, `app/(tabs)/household-detail.tsx`, `app/(tabs)/index.tsx`.
- **Verification:** `npm run typecheck` passes; live web verification at `http://localhost:8081`.

### Phase 4 — Structured Visit Vitals & Member ANC / Immunisation Timeline
- **Goal:**
  - Add cohort-specific vitals & checklist inputs when completing/logging visits (ANC BP/weight/IFA, HBNC newborn temp/feeding/cord, MUAC cm, Hypertension BP, Diabetes blood sugar) with automatic clinical danger-sign flagging (e.g., BP >= 140/90, MUAC < 11.5 cm, newborn temp >= 38°C or < 36.5°C).
  - Add a visual **ANC & Immunisation Milestone Timeline** per member on `app/(tabs)/household-detail.tsx`.
- **Files:** `types/index.ts`, `store/appStore.tsx`, `app/(tabs)/visits.tsx`, `app/(tabs)/household-detail.tsx`, `backend/app/db.py`, `backend/app/main.py`.
- **Verification:** Typecheck passes; vitals persist to SQLite and trigger inline danger warnings when thresholds are crossed.

### Phase 5 — PHC Coverage Analytics, CSV Export & Sync Queue Inspector + One-Tap SMS
- **Goal:**
  - Add a **PHC / Monthly ASHA Coverage Report** section (village-level ANC, immunisation, high-risk completion, referral metrics) with **CSV Export** for monthly supervisor submission.
  - Add a **Sync Queue Inspector** (view pending offline items, retry/clear) and **One-Tap SMS Copy / Launch (`sms:`)** on referral cards.
- **Files:** `app/(tabs)/profile.tsx`, `app/(tabs)/referrals.tsx`, `backend/app/main.py`.
- **Verification:** Full `backend/evaluate.py`, endpoint smoke tests, and `npm run typecheck`.

---

## 4. LLM Configuration Reference (Optional)

By default, Swasthya Saathi runs 100% offline with zero API keys (`LLM_PROVIDER=none`). To enable Hybrid LLM synthesis:

```bash
# Option A: Local Ollama (fully offline on edge/laptop)
export LLM_PROVIDER=ollama
export LLM_BASE_URL=http://localhost:11434/v1
export LLM_MODEL=llama3.2:3b

# Option B: Any OpenAI-compatible endpoint
export LLM_PROVIDER=openai_compat
export LLM_BASE_URL=https://api.openai.com/v1
export LLM_API_KEY=sk-...
export LLM_MODEL=gpt-4o-mini
```

When enabled, the LLM is invoked **only after** Layer 0 (`ESC`) and Layer 1 (`SCP-1.2`) pass, receives strictly the retrieved NHM/WHO protocol excerpts, and falls back to offline CPU extractive synthesis on any network error or timeout.
