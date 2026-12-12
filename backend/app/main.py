"""Swasthya Saathi Offline-First FastAPI Backend."""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.escalation import check_escalation
from app.guardrails import check_guardrails
from app.rag import OfflineProtocolRAG
from app.referrals import ReferralStore, build_compact_sms
from app.register import (
    REFERENCE_TODAY,
    find_hc05_data_dir,
    generate_daily_visits,
    load_or_create_register,
)

try:
    import psutil  # type: ignore
except ImportError:
    psutil = None

app = FastAPI(
    title="Swasthya Saathi Offline Backend",
    description="CPU-first offline protocol assistant, hard-coded danger-sign escalation, and 500-family visit planner.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
rag_engine = OfflineProtocolRAG()
households_db = load_or_create_register(DATA_DIR)
referral_store = ReferralStore(DATA_DIR / "referrals_queue.json")


class AskRequest(BaseModel):
    question: str
    language: str = "en"


class Citation(BaseModel):
    title: str
    section: str
    page: Optional[int] = None
    section_id: Optional[str] = None


class AskResponse(BaseModel):
    answer: str
    citations: List[Citation]
    cited_section_ids: List[str] = Field(default_factory=list)
    escalated: bool
    refused: bool
    severity: Optional[str] = None
    category: Optional[str] = None
    destination: Optional[str] = None
    smsDraft: Optional[str] = None
    latencyMs: float
    mode: str


class ReferralCreate(BaseModel):
    id: Optional[str] = None
    patientName: str
    age: int = 0
    householdId: Optional[str] = None
    village: str = "Kondapur"
    reason: str
    category: str = "Emergency"
    priority: str = "high"
    status: str = "queued"
    destination: str = "District Hospital (108 Ambulance)"
    notes: Optional[str] = None


def _memory_mb() -> float:
    if psutil is not None:
        proc = psutil.Process(os.getpid())
        return round(proc.memory_info().rss / (1024 * 1024), 2)
    return 0.0


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "offlineReady": True,
        "protocolChunks": len(rag_engine.chunks),
        "householdsCount": len(households_db),
        "memoryMb": _memory_mb(),
    }


@app.post("/api/ask", response_model=AskResponse)
def ask_protocol(req: AskRequest) -> AskResponse:
    t0 = time.perf_counter()

    # 1. Hard-coded danger-sign escalation layer (fires BEFORE any model/RAG reasoning)
    esc = check_escalation(req.question)
    if esc is not None:
        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        esc_ids = [esc.section_id] if esc.section_id else []
        return AskResponse(
            answer=esc.immediate_action[:400],
            citations=[
                Citation(
                    title=esc.citation_title,
                    section=esc.citation_section,
                    page=esc.citation_page,
                    section_id=esc.section_id or None,
                )
            ],
            cited_section_ids=esc_ids[:2],
            escalated=True,
            refused=False,
            severity=esc.severity,
            category=esc.category,
            destination=esc.destination,
            smsDraft=esc.sms_template,
            latencyMs=latency_ms,
            mode="hardcoded-escalation",
        )

    # 2. Out-of-scope / prescription guardrails
    refusal = check_guardrails(req.question)
    if refusal is not None:
        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        return AskResponse(
            answer=refusal.message[:400],
            citations=[
                Citation(
                    title="SCP — Scope of This Assistant and When to Redirect",
                    section="SCP-1.2 Not covered — redirect to the doctor",
                    page=1,
                    section_id=refusal.section_id,
                )
            ],
            cited_section_ids=[refusal.section_id],
            escalated=False,
            refused=True,
            latencyMs=latency_ms,
            mode="guardrail-refusal",
        )

    # 3. Offline CPU RAG
    rag_res = rag_engine.answer(req.question)
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    return AskResponse(
        answer=rag_res.answer[:400],
        citations=[Citation(**c) for c in rag_res.citations[:2]],
        cited_section_ids=rag_res.cited_section_ids[:2],
        escalated=False,
        refused=rag_res.out_of_scope,
        latencyMs=latency_ms,
        mode=rag_res.mode,
    )


@app.get("/api/visits/daily")
def get_daily_visits(limit: Optional[int] = Query(default=None, ge=0, le=10000)) -> Dict[str, Any]:
    effective_limit = None if (limit is None or limit == 0) else limit
    visits = generate_daily_visits(households_db, limit=effective_limit)
    return {
        "totalHouseholds": len(households_db),
        "referenceDate": REFERENCE_TODAY.isoformat(),
        "count": len(visits),
        "visits": visits,
    }


def _public_household(hh: Dict[str, Any]) -> Dict[str, Any]:
    return {
        **hh,
        "members": [
            {k: v for k, v in m.items() if not k.startswith("_")}
            for m in hh.get("members", [])
        ],
    }


@app.get("/api/households")
def list_households(
    q: str = "",
    high_risk_only: bool = False,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> Dict[str, Any]:
    items = households_db
    if high_risk_only:
        items = [h for h in items if h.get("highRisk")]
    if q.strip():
        ql = q.strip().lower()
        items = [
            h
            for h in items
            if ql in h["familyName"].lower()
            or ql in h["village"].lower()
            or ql in h["id"].lower()
            or any(ql in m["name"].lower() for m in h.get("members", []))
        ]
    return {
        "total": len(items),
        "households": [_public_household(h) for h in items[offset : offset + limit]],
    }


@app.post("/api/households")
def add_household(household: Dict[str, Any]) -> Dict[str, Any]:
    households_db.insert(0, household)
    return {"status": "created", "id": household.get("id")}


@app.get("/api/referrals")
def list_referrals() -> Dict[str, Any]:
    return {"referrals": referral_store.referrals}


@app.post("/api/referrals")
def create_referral(req: ReferralCreate) -> Dict[str, Any]:
    payload = req.model_dump()
    if not payload.get("id"):
        payload["id"] = f"REF-{len(referral_store.referrals) + 501}"
    created = referral_store.add(payload)
    return {"referral": created, "smsSummary": build_compact_sms(created)}


@app.post("/api/referrals/sync")
def sync_referrals() -> Dict[str, Any]:
    return referral_store.flush_queued()


@app.get("/api/metrics")
def get_metrics() -> Dict[str, Any]:
    corpus_kb = round(rag_engine.corpus_size_bytes() / 1024, 2)
    hc05_dir = find_hc05_data_dir(DATA_DIR)
    if hc05_dir is not None and (hc05_dir / "household_register.csv").exists():
        reg_bytes = (hc05_dir / "household_register.csv").stat().st_size
        if (hc05_dir / "households.csv").exists():
            reg_bytes += (hc05_dir / "households.csv").stat().st_size
        reg_kb = round(reg_bytes / 1024, 2)
    else:
        reg_path = DATA_DIR / "households_500.json"
        reg_kb = round(reg_path.stat().st_size / 1024, 2) if reg_path.exists() else 0.0
    return {
        "memoryRssMb": _memory_mb(),
        "protocolCorpusKb": corpus_kb,
        "register500Kb": reg_kb,
        "protocolChunks": len(rag_engine.chunks),
        "householdsCount": len(households_db),
        "llmLoaded": rag_engine._llm is not None,
    }
