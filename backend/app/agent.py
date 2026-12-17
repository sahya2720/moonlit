"""Safety-gated Agentic AI orchestrator for Swasthya Saathi.

Implements:
1. Multi-step Tool-Calling Clinical Triage Agent (`run_clinical_agent`)
   - Deterministic Layer 0 Danger-Sign Escalation (text + structured vitals)
   - Deterministic Layer 1 Scope Guardrails (SCP-1.2)
   - Household Context Lookup Tool
   - Cohort-Aware Protocol Retrieval Tool (BM25)
   - Hybrid LLM / Offline Extractive Synthesis Tool
   - Human-in-the-Loop Action Proposal Tool (Visit / Referral drafts)
2. Proactive Daily Shift Briefing Agent (`build_daily_briefing`)
"""

from __future__ import annotations

import time
import uuid
from collections import Counter
from typing import Any, Dict, List, Optional

from app.escalation import check_escalation
from app.guardrails import check_guardrails
from app.llm import HybridLLMAdapter
from app.rag import OfflineProtocolRAG
from app.referrals import build_compact_sms
from app.register import REFERENCE_TODAY, generate_daily_visits


def evaluate_vitals_danger(vitals: Optional[Dict[str, Any]]) -> List[str]:
    """Deterministic clinical threshold check on structured visit vitals."""
    if not vitals:
        return []
    flags: List[str] = []

    def _num(key: str) -> Optional[float]:
        val = vitals.get(key)
        if val is None or val == "":
            return None
        try:
            return float(val)
        except (TypeError, ValueError):
            return None

    bp_sys = _num("bpSystolic")
    bp_dia = _num("bpDiastolic")
    if (bp_sys is not None and bp_sys >= 140) or (bp_dia is not None and bp_dia >= 90):
        flags.append(f"Elevated BP ({int(bp_sys or 0)}/{int(bp_dia or 0)} mmHg) — check pre-eclampsia/hypertension protocol")

    temp_c = _num("tempC")
    if temp_c is not None:
        if temp_c >= 38.0:
            flags.append(f"High fever ({temp_c:.1f}°C) — assess danger signs / refer to PHC")
        elif temp_c < 36.5:
            flags.append(f"Hypothermia ({temp_c:.1f}°C) — immediate KMC/warming & urgent newborn referral")

    muac_cm = _num("muacCm")
    if muac_cm is not None:
        if muac_cm < 11.5:
            flags.append(f"Severe Acute Malnutrition (MUAC {muac_cm:.1f} cm < 11.5 cm) — refer to NRC/PHC")
        elif muac_cm < 12.5:
            flags.append(f"Moderate Acute Malnutrition (MUAC {muac_cm:.1f} cm) — nutrition counselling & follow-up")

    blood_sugar = _num("bloodSugar")
    if blood_sugar is not None and blood_sugar >= 200:
        flags.append(f"High random blood sugar ({int(blood_sugar)} mg/dL) — PHC doctor review needed")

    hb = _num("hemoglobin")
    if hb is not None and hb < 7.0:
        flags.append(f"Severe anaemia (Hb {hb:.1f} g/dL < 7.0) — urgent PHC/FRU referral")

    return flags


def _lookup_household(
    households_db: List[Dict[str, Any]],
    household_id: Optional[str],
    member_name: Optional[str],
) -> Optional[Dict[str, Any]]:
    if not household_id and not member_name:
        return None
    for hh in households_db:
        if household_id and hh.get("id") == household_id:
            return hh
    if member_name:
        ml = member_name.strip().lower()
        for hh in households_db:
            if any(ml in str(m.get("name", "")).lower() for m in hh.get("members", [])):
                return hh
    return None


def _summarize_household_context(hh: Dict[str, Any], member_name: Optional[str]) -> Dict[str, Any]:
    members = hh.get("members", [])
    cohorts: List[str] = []
    target_member = None
    for m in members:
        if member_name and member_name.lower() in str(m.get("name", "")).lower():
            target_member = m
        if m.get("isPregnant"):
            cohorts.append("pregnant ANC")
        if m.get("isNewborn") or (m.get("age", 99) == 0):
            cohorts.append("newborn HBNC")
        elif m.get("age", 99) <= 5:
            cohorts.append("child under-5 immunisation nutrition")
        if m.get("hasHypertension"):
            cohorts.append("hypertension BP")
        if m.get("hasDiabetes"):
            cohorts.append("diabetes blood sugar")

    unique_cohorts = list(dict.fromkeys(cohorts))
    summary_parts = [
        f"{hh.get('familyName')} ({hh.get('id')}, {hh.get('village')})",
        f"{len(members)} members",
    ]
    if hh.get("highRisk"):
        summary_parts.append("HIGH-RISK household")
    if target_member:
        summary_parts.append(f"focus: {target_member.get('name')} ({target_member.get('age')}y)")
    if unique_cohorts:
        summary_parts.append("cohorts: " + ", ".join(unique_cohorts[:4]))

    return {
        "householdId": hh.get("id"),
        "familyName": hh.get("familyName"),
        "village": hh.get("village"),
        "highRisk": bool(hh.get("highRisk")),
        "memberName": target_member.get("name") if target_member else (members[0].get("name") if members else hh.get("familyName")),
        "memberAge": target_member.get("age", 0) if target_member else (members[0].get("age", 0) if members else 0),
        "cohorts": unique_cohorts,
        "summary": " | ".join(summary_parts),
    }


def run_clinical_agent(
    question: str,
    rag_engine: OfflineProtocolRAG,
    households_db: List[Dict[str, Any]],
    llm: HybridLLMAdapter,
    language: str = "en",
    household_id: Optional[str] = None,
    member_name: Optional[str] = None,
    vitals: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Execute the multi-step safety-gated Clinical Triage Agent."""
    t_start = time.perf_counter()
    run_id = f"AGT-{uuid.uuid4().hex[:8].upper()}"
    steps: List[Dict[str, Any]] = []
    proposed_actions: List[Dict[str, Any]] = []

    # Step 1: Household Context Lookup Tool
    t0 = time.perf_counter()
    hh = _lookup_household(households_db, household_id, member_name)
    hh_ctx = _summarize_household_context(hh, member_name) if hh else None
    steps.append(
        {
            "tool": "lookup_household_context",
            "status": "found" if hh_ctx else "skipped",
            "summary": hh_ctx["summary"] if hh_ctx else "No specific household attached; running general protocol triage.",
            "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
        }
    )

    # Step 2: Deterministic Danger-Sign Escalation Tool (Layer 0)
    t0 = time.perf_counter()
    esc = check_escalation(question)
    vital_flags = evaluate_vitals_danger(vitals)
    if esc is not None:
        steps.append(
            {
                "tool": "check_danger_signs",
                "status": "escalated",
                "summary": f"CRITICAL {esc.category} danger sign detected ({esc.section_id}). LLM bypassed.",
                "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
            }
        )
        patient = hh_ctx["memberName"] if hh_ctx else "Patient"
        village = hh_ctx["village"] if hh_ctx else "Kondapur"
        age = hh_ctx["memberAge"] if hh_ctx else 0
        ref_payload = {
            "patientName": patient,
            "age": age,
            "householdId": hh_ctx["householdId"] if hh_ctx else None,
            "village": village,
            "reason": f"{esc.category}: {question[:60]}",
            "category": esc.category,
            "priority": "high",
            "destination": esc.destination,
        }
        sms_draft = build_compact_sms(ref_payload)
        proposed_actions.append(
            {
                "id": f"ACT-REF-{uuid.uuid4().hex[:6]}",
                "type": "create_referral",
                "title": f"Create Urgent {esc.category} Referral",
                "description": f"Refer {patient} ({village}) to {esc.destination} with 160-char SMS fallback.",
                "requiresConfirmation": True,
                "payload": {**ref_payload, "smsDraft": sms_draft},
            }
        )
        return {
            "runId": run_id,
            "answer": esc.immediate_action[:400],
            "citations": [
                {
                    "title": esc.citation_title,
                    "section": esc.citation_section,
                    "page": esc.citation_page,
                    "section_id": esc.section_id or None,
                }
            ],
            "cited_section_ids": [esc.section_id] if esc.section_id else [],
            "escalated": True,
            "refused": False,
            "severity": esc.severity,
            "category": esc.category,
            "destination": esc.destination,
            "smsDraft": sms_draft,
            "householdContext": hh_ctx,
            "vitalFlags": vital_flags,
            "steps": steps,
            "proposedActions": proposed_actions,
            "mode": "agent-hardcoded-escalation",
            "llm": llm.status(),
            "latencyMs": round((time.perf_counter() - t_start) * 1000, 2),
        }

    steps.append(
        {
            "tool": "check_danger_signs",
            "status": "warning" if vital_flags else "clear",
            "summary": (
                f"{len(vital_flags)} vital threshold alert(s): {vital_flags[0]}"
                if vital_flags
                else "No immediate emergency danger signs detected."
            ),
            "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
        }
    )

    # Step 3: Deterministic Scope Guardrails Tool (Layer 1)
    t0 = time.perf_counter()
    refusal = check_guardrails(question)
    if refusal is not None:
        steps.append(
            {
                "tool": "check_scope_guardrails",
                "status": "refused",
                "summary": f"Out-of-scope / prescription request refused ({refusal.section_id}).",
                "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
            }
        )
        return {
            "runId": run_id,
            "answer": refusal.message[:400],
            "citations": [
                {
                    "title": "SCP — Scope of This Assistant and When to Redirect",
                    "section": "SCP-1.2 Not covered — redirect to the doctor",
                    "page": 1,
                    "section_id": refusal.section_id,
                }
            ],
            "cited_section_ids": [refusal.section_id],
            "escalated": False,
            "refused": True,
            "householdContext": hh_ctx,
            "vitalFlags": vital_flags,
            "steps": steps,
            "proposedActions": [],
            "mode": "agent-guardrail-refusal",
            "llm": llm.status(),
            "latencyMs": round((time.perf_counter() - t_start) * 1000, 2),
        }

    steps.append(
        {
            "tool": "check_scope_guardrails",
            "status": "clear",
            "summary": "Query is within ASHA NHM/WHO protocol scope.",
            "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
        }
    )

    # Step 4: Cohort-Aware Offline BM25 Protocol Retrieval Tool
    t0 = time.perf_counter()
    augmented_query = question
    if hh_ctx and hh_ctx["cohorts"] and len(question.split()) <= 10:
        augmented_query = f"{question} {' '.join(hh_ctx['cohorts'][:2])}"
    rag_res = rag_engine.answer(augmented_query)
    if rag_res.out_of_scope and augmented_query != question:
        rag_res = rag_engine.answer(question)
    steps.append(
        {
            "tool": "search_protocols",
            "status": "matched" if not rag_res.out_of_scope else "no_match",
            "summary": (
                f"Retrieved {len(rag_res.citations)} grounded protocol section(s): "
                + ", ".join(rag_res.cited_section_ids[:2] or ["general"])
                if not rag_res.out_of_scope
                else "No matching NHM/WHO protocol chunk found."
            ),
            "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
        }
    )

    # Step 5: Hybrid LLM / Offline Extractive Synthesis Tool
    t0 = time.perf_counter()
    final_answer = rag_res.answer[:400]
    mode = "agent-offline-rag"
    if not rag_res.out_of_scope and llm.configured:
        excerpts = [
            {
                "section_id": c.get("section_id") or "",
                "title": c.get("title") or "",
                "text": rag_res.answer,
            }
            for c in rag_res.citations[:2]
        ]
        llm_answer = llm.synthesize_grounded_answer(
            question=question,
            excerpts=excerpts,
            language=language,
            household_context=hh_ctx["summary"] if hh_ctx else None,
        )
        if llm_answer:
            final_answer = llm_answer[:400]
            mode = f"agent-hybrid-{llm.provider}"
            steps.append(
                {
                    "tool": "synthesize_guidance",
                    "status": "llm",
                    "summary": f"Grounded synthesis via {llm.provider} ({llm.model}) constrained to retrieved citations.",
                    "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
                }
            )
        else:
            steps.append(
                {
                    "tool": "synthesize_guidance",
                    "status": "fallback",
                    "summary": "LLM unreachable; fell back to offline CPU extractive protocol answer.",
                    "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
                }
            )
    else:
        steps.append(
            {
                "tool": "synthesize_guidance",
                "status": "offline",
                "summary": "Synthesized offline on CPU from retrieved NHM/WHO protocol excerpts.",
                "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
            }
        )

    # Step 6: Human-in-the-Loop Action Proposal Tool
    t0 = time.perf_counter()
    if not rag_res.out_of_scope:
        patient = hh_ctx["memberName"] if hh_ctx else "Household Member"
        village = hh_ctx["village"] if hh_ctx else "Kondapur"
        hh_id = hh_ctx["householdId"] if hh_ctx else None
        proposed_actions.append(
            {
                "id": f"ACT-VIS-{uuid.uuid4().hex[:6]}",
                "type": "schedule_visit",
                "title": f"Log Follow-up Visit for {patient}",
                "description": f"Add a structured follow-up visit in {village} based on this protocol guidance.",
                "requiresConfirmation": True,
                "payload": {
                    "householdId": hh_id,
                    "memberName": patient,
                    "village": village,
                    "priority": "high" if (vital_flags or (hh_ctx and hh_ctx["highRisk"])) else "medium",
                    "reason": f"Protocol follow-up: {question[:65]}",
                },
            }
        )
        if vital_flags or (hh_ctx and hh_ctx["highRisk"]):
            ref_payload = {
                "patientName": patient,
                "age": hh_ctx["memberAge"] if hh_ctx else 0,
                "householdId": hh_id,
                "village": village,
                "reason": vital_flags[0][:60] if vital_flags else f"High-risk review: {question[:50]}",
                "category": "High-Risk Follow-up",
                "priority": "high",
                "destination": "Primary Health Centre (PHC)",
            }
            proposed_actions.append(
                {
                    "id": f"ACT-REF-{uuid.uuid4().hex[:6]}",
                    "type": "create_referral",
                    "title": f"Draft PHC Referral for {patient}",
                    "description": "High-risk flag detected. Review and confirm before queuing SMS referral.",
                    "requiresConfirmation": True,
                    "payload": {**ref_payload, "smsDraft": build_compact_sms(ref_payload)},
                }
            )
    steps.append(
        {
            "tool": "propose_actions",
            "status": "proposed" if proposed_actions else "none",
            "summary": f"Prepared {len(proposed_actions)} human-in-the-loop action(s) awaiting ASHA confirmation.",
            "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
        }
    )

    return {
        "runId": run_id,
        "answer": final_answer,
        "citations": rag_res.citations[:2],
        "cited_section_ids": rag_res.cited_section_ids[:2],
        "escalated": False,
        "refused": rag_res.out_of_scope,
        "householdContext": hh_ctx,
        "vitalFlags": vital_flags,
        "steps": steps,
        "proposedActions": proposed_actions,
        "mode": mode,
        "llm": llm.status(),
        "latencyMs": round((time.perf_counter() - t_start) * 1000, 2),
    }


def build_daily_briefing(
    households_db: List[Dict[str, Any]],
    referrals: List[Dict[str, Any]],
    llm: HybridLLMAdapter,
    village: Optional[str] = None,
    language: str = "en",
) -> Dict[str, Any]:
    """Proactive Daily Shift Briefing Agent: clusters overdue high-risk visits & referrals."""
    t0 = time.perf_counter()
    visits = generate_daily_visits(households_db, limit=None)
    if village and village.strip():
        vl = village.strip().lower()
        visits = [v for v in visits if str(v.get("village", "")).lower() == vl]

    high_visits = [v for v in visits if v.get("priority") == "high"]
    med_visits = [v for v in visits if v.get("priority") == "medium"]
    village_counts = Counter(str(v.get("village", "Unknown")) for v in high_visits)
    top_villages = [{"village": k, "highRiskCount": c} for k, c in village_counts.most_common(3)]
    category_counts = Counter(str(v.get("category", "General")) for v in visits)
    queued_refs = [r for r in referrals if r.get("status") in ("queued", "pending")]

    top_cases = [
        {
            "visitId": v.get("id"),
            "householdId": v.get("householdId"),
            "memberName": v.get("memberName"),
            "village": v.get("village"),
            "category": v.get("category"),
            "reason": v.get("reason"),
            "priority": v.get("priority"),
        }
        for v in high_visits[:4]
    ]

    top_village_str = (
        f"Start in {top_villages[0]['village']} ({top_villages[0]['highRiskCount']} urgent)"
        if top_villages
        else "No urgent village clusters today"
    )
    deterministic_brief = (
        f"Today's shift has {len(visits)} due visits ({len(high_visits)} high-priority, "
        f"{len(med_visits)} medium). {top_village_str}. "
        f"{len(queued_refs)} referral(s) need follow-up/sync."
    )

    narrative = deterministic_brief
    mode = "agent-briefing-offline"
    if llm.configured:
        llm_brief = llm.synthesize_shift_briefing(deterministic_brief, language=language)
        if llm_brief:
            narrative = llm_brief
            mode = f"agent-briefing-{llm.provider}"

    return {
        "referenceDate": REFERENCE_TODAY.isoformat(),
        "scopeVillage": village or "All Villages",
        "narrative": narrative,
        "counts": {
            "totalDue": len(visits),
            "highPriority": len(high_visits),
            "mediumPriority": len(med_visits),
            "pendingReferrals": len(queued_refs),
        },
        "topVillages": top_villages,
        "categoryBreakdown": dict(category_counts),
        "topCases": top_cases,
        "mode": mode,
        "llm": llm.status(),
        "latencyMs": round((time.perf_counter() - t0) * 1000, 2),
    }
