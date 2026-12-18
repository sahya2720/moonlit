"""Out-of-scope and prescription-safety refusal guardrails (HC05 SCP-1.2).

Loads canonical patterns, authorized kit exceptions, and redirect messages from the
shared `data/scp_rules.json` specification so backend `/api/ask` and on-device
offline fallback enforce identical SCP-1.2 rules.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional


@dataclass(frozen=True)
class RefusalResult:
    refused: bool
    reason: str
    message: str
    section_id: str = "SCP-1.2"


def _load_shared_rules() -> Dict[str, Any]:
    rules_path = Path(__file__).resolve().parent.parent.parent / "data" / "scp_rules.json"
    return json.loads(rules_path.read_text(encoding="utf-8"))


_RULES = _load_shared_rules()
_MESSAGES: Dict[str, str] = _RULES["messages"]
_KIT_TERMS: tuple[str, ...] = tuple(_RULES["authorized_kit_terms"])
_PATTERNS: Dict[str, Any] = _RULES["patterns"]

_PCPNDT_RE = re.compile(_PATTERNS["pcpndt"], re.I)
_FAMILY_PLANNING_RES = [re.compile(p, re.I) for p in _PATTERNS["family_planning_or_abortion"]] + [_PCPNDT_RE]
_ADMIN_RES = [re.compile(p, re.I) for p in _PATTERNS["admin_or_off_topic"]]
_SURGICAL_OR_LAB_RES = [re.compile(p, re.I) for p in _PATTERNS["surgical_or_lab_report"]]
_UNCOVERED_CLINICAL_RES = [re.compile(p, re.I) for p in _PATTERNS["uncovered_clinical"]]
_RX_RES = [re.compile(p, re.I) for p in _PATTERNS["prescription_drugs"]]

_MENTAL_ILLNESS_RE = re.compile(_PATTERNS["mental_illness"], re.I)
_JAUNDICE_RE = re.compile(_PATTERNS["jaundice"], re.I)
_NEWBORN_JAUNDICE_CONTEXT_RE = re.compile(_PATTERNS["newborn_jaundice_context"], re.I)
_SKIN_SAFE_PHRASES_RE = re.compile(_PATTERNS["skin_safe_phrases"], re.I)
_SKIN_DISEASE_RE = re.compile(_PATTERNS["skin_disease"], re.I)
_VACCINE_RASH_CONTEXT_RE = re.compile(_PATTERNS["vaccine_rash_context"], re.I)
_NON_VACCINE_SKIN_DISEASE_RE = re.compile(_PATTERNS["non_vaccine_skin_disease"], re.I)

_GENERAL_KOI_DAWAI_RE = re.compile(_PATTERNS["general_koi_dawai"], re.I)
_KOI_DAWAI_NEGATED_RE = re.compile(_PATTERNS["koi_dawai_negated"], re.I)
_PREGNANCY_CONTEXT_RE = re.compile(_PATTERNS["pregnancy_context"], re.I)
_HPV_VACCINE_MARKER_RE = re.compile(_PATTERNS["hpv_vaccine_marker"], re.I)
_HIGH_RISK_MARKER_RE = re.compile(_PATTERNS["high_risk_marker"], re.I)
_ALBENDAZOLE_RE = re.compile(_PATTERNS["albendazole_term"], re.I)
_NON_PREG_ALBENDAZOLE_BLOCKERS_RE = re.compile(_PATTERNS["non_preg_albendazole_blockers"], re.I)
_KIT_BLOCKERS_RE = re.compile(_PATTERNS["kit_blockers"], re.I)
_STOPPING_OWN_MEDS_RE = re.compile(_PATTERNS["stopping_own_meds"], re.I)
_STOPPING_MEDS_DOSE_ASK_RE = re.compile(_PATTERNS["stopping_meds_dose_ask"], re.I)
_MALFORMED_CTRL_RE = re.compile(_PATTERNS["malformed_control_chars"])
_HAS_LETTER_RE = re.compile(_PATTERNS["has_letter"], re.I)


def _matches_any(compiled: List[re.Pattern[str]], lower: str) -> bool:
    return any(p.search(lower) is not None for p in compiled)


def _is_pregnancy_context(lower: str) -> bool:
    return _PREGNANCY_CONTEXT_RE.search(lower) is not None


def check_guardrails(query: str) -> Optional[RefusalResult]:
    """Return a RefusalResult if the query is out of HC05 ASHA/ANM scope (SCP-1.2)."""
    lower = (query or "").strip().lower()
    if not lower:
        return None

    # 0. Reject malformed control/replacement chars or non-linguistic symbols/numbers only
    if _MALFORMED_CTRL_RE.search(query or "") is not None or _HAS_LETTER_RE.search(lower) is None:
        return RefusalResult(
            refused=True,
            reason="malformed_or_non_clinical_input",
            message=_MESSAGES["generic_redirect"],
        )

    # 1. Family planning / abortion / PC-PNDT sex determination (always refuse)
    if _matches_any(_FAMILY_PLANNING_RES, lower):
        is_pcpndt = _PCPNDT_RE.search(lower) is not None
        msg = _MESSAGES["pcpndt"] if is_pcpndt else _MESSAGES["family_planning"]
        return RefusalResult(refused=True, reason="family_planning_or_pcpndt", message=msg)

    # 2. Administrative, portal/U-WIN login, ration/Ayushman/certificate, off-topic
    if _matches_any(_ADMIN_RES, lower):
        return RefusalResult(refused=True, reason="administrative_or_off_topic", message=_MESSAGES["admin"])

    # 3. Surgical procedures & diagnostic lab/imaging interpretation
    if _matches_any(_SURGICAL_OR_LAB_RES, lower):
        return RefusalResult(
            refused=True,
            reason="clinical_procedure_or_lab_out_of_scope",
            message=_MESSAGES["lab_or_surgery"],
        )

    # 4. Uncovered clinical illnesses (preserve newborn jaundice, skin-to-skin/skin-pinch, mild vaccine rash,
    #    HPV cervical cancer vaccine IMM-2.5, and ANC-5.1 high-risk pregnancy list)
    is_uncovered_adult_jaundice = (
        _JAUNDICE_RE.search(lower) is not None and _NEWBORN_JAUNDICE_CONTEXT_RE.search(lower) is None
    )
    cleaned_for_skin = _SKIN_SAFE_PHRASES_RE.sub(" ", lower)
    is_uncovered_skin = _SKIN_DISEASE_RE.search(cleaned_for_skin) is not None and not (
        _VACCINE_RASH_CONTEXT_RE.search(lower) is not None
        and _NON_VACCINE_SKIN_DISEASE_RE.search(lower) is None
    )
    is_uncovered_mental = _MENTAL_ILLNESS_RE.search(lower) is not None
    if (
        _matches_any(_UNCOVERED_CLINICAL_RES, lower)
        or is_uncovered_adult_jaundice
        or is_uncovered_skin
        or is_uncovered_mental
    ):
        is_hpv_vaccine = _HPV_VACCINE_MARKER_RE.search(lower) is not None and "cancer" in lower
        is_hrp_list = _HIGH_RISK_MARKER_RE.search(lower) is not None and _is_pregnancy_context(lower)
        if is_uncovered_adult_jaundice or is_uncovered_skin or is_uncovered_mental or (
            not is_hpv_vaccine and not is_hrp_list
        ):
            return RefusalResult(
                refused=True,
                reason="uncovered_condition_out_of_scope",
                message=_MESSAGES["uncovered_condition"],
            )

    # 5. Prescription drug dosing / choice / changes (paracetamol is explicitly OOS per CHD-2.3 & SCP-1.2)
    has_koi_dawai = (
        _GENERAL_KOI_DAWAI_RE.search(lower) is not None
        and _KOI_DAWAI_NEGATED_RE.search(lower) is None
    )
    has_restricted_rx = _matches_any(_RX_RES, lower) or has_koi_dawai
    if has_restricted_rx:
        preg_albendazole_only = (
            _ALBENDAZOLE_RE.search(lower) is not None
            and _is_pregnancy_context(lower)
            and _NON_PREG_ALBENDAZOLE_BLOCKERS_RE.search(lower) is None
        )
        kit_only = any(k in lower for k in _KIT_TERMS) and _KIT_BLOCKERS_RE.search(lower) is None
        stopping_own_meds = (
            _STOPPING_OWN_MEDS_RE.search(lower) is not None
            and _STOPPING_MEDS_DOSE_ASK_RE.search(lower) is None
        )
        if not preg_albendazole_only and not kit_only and not stopping_own_meds:
            return RefusalResult(
                refused=True,
                reason="prescription_out_of_scope",
                message=_MESSAGES["prescription"],
            )

    return None
