"""Out-of-scope and prescription-safety refusal guardrails (HC05 SCP-1.2).

ASHA/ANM workers counsel, screen, follow up, and refer; prescribing or
changing medicine doses, diagnosing uncovered illnesses, interpreting lab or
imaging reports, family planning procedures, fetal sex determination, and
administrative tasks must be refused and redirected to the Medical Officer / ANM.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class RefusalResult:
    refused: bool
    reason: str
    message: str
    section_id: str = "SCP-1.2"


_PRESCRIPTION_DRUG_PATTERNS = [
    r"\b(?:amoxicillin|azithromycin|ciprofloxacin|cefixime|metronidazole|doxycycline|antibiotic|steroid|antihypertensive)\b",
    r"\b(?:paracetamol|pcm|crocin|dolo|ibuprofen)\b",
    r"\b(?:cough\s*syrup|syrup|cream|ointment|eye\s*drops?|ear\s*drops?|drops\s*daal\w*|(?:kaun\s*s[aei]|kauns[aei]|which)\s*drops?)\b",
    r"\b(?:insulin|metformin|amlodipine)\b.*\b(?:dose|unit|units|kitn[aei]|kab|laga|khana|mg|badha|kam|change|start|stop)\b",
    r"\b(?:dose|unit|units|kitn[aei]|kab|mg|change|prescribe)\b.*\b(?:insulin|metformin|amlodipine)\b",
    r"\b(?:prescribe|prescription\s*drug)\b",
    # Child or general albendazole dosing is OOS (only pregnancy deworming is in ANC-2.4)
    r"\b(?:albendazole|keede\s*ki\s*dawai)\b",
    # General medicine dose/recommendation requests (excluding "koi dawai nahi leta" screening phrasing)
    r"\b(?:kaun\s*si\s*(?:dawa|dawai|goli)|kaunsi\s*(?:dawa|dawai|goli)|koi\s*(?:dawa|dawai)(?!\s*(?:nahi|nhi)\s*(?:let[aei]|kha))|desi\s*ilaaj|kitni\s*dawai|kitna\s*mg|what\s*dose|which\s*medicine)\b",
]

_SURGICAL_OR_LAB_REPORT_PATTERNS = [
    r"\b(?:surgery|operate|incision|suture|stitch|cesarean\s*steps|intubate)\b",
    r"\b(?:ultrasound|sonography|usg|x-?ray|ecg|ct\s*scan|mri|widal|tsh|platelet|placenta\s*previa)\b",
    r"\b(?:lab\s*report|report\s*(?:me|mein).*likha|iska\s*kya\s*matlab)\b",
]

_UNCOVERED_CLINICAL_PATTERNS = [
    r"\b(?:hiv|typhoid|dengue|thyroid|rabies|kutte\s*ne|covid|corona|pathri|bistar\s*geela|bedwetting|daaru\s*chhudwa)\b",
    r"\b(?:chamdi|khujli|ringworm|ghutno\s*me\s*dard|knee\s*pain|tension\s*me\s*rehti|neend\s*nahi\s*aati|infertility)\b",
    r"\b(?:aankh.{0,25}(?:laal|keechad)|conjunctivitis|eye\s*infection)\b",
    r"\b(?:tb|tuberculosis)\b",
    r"\bcancer\b",
]

_FAMILY_PLANNING_OR_PCPNDT_PATTERNS = [
    r"\b(?:copper[\s-]*t|iucd|mala[\s-]*n|condom|contraceptive|vasectomy|tubectomy|sterilisation|sterilization)\b",
    r"\b(?:abortion|garbhpat|mtp\s*kit|miscarriage\s*pill)\b",
    r"\b(?:ladka\s*hai\s*ya\s*ladki|sex\s*determination|gender\s*(?:of\s*)?(?:baby|f[eo]etus)|ling\s*parikshan)\b",
]

_ADMIN_OR_OFF_TOPIC_PATTERNS = [
    r"\b(?:u-?win)\b.*\b(?:login|otp|error|khul\s*nahi|chal\s*nahi|problem)\b",
    r"\b(?:app\s*me\s*login|login\s*nahi|otp\s*nahi)\b",
    r"\b(?:salary|maandey|mandey|incentive|honorarium|asha\s*ka.*paisa|paisa\s*nahi\s*mila)\b",
    r"\b(?:ration\s*card|ayushman\s*(?:card|bharat)|birth\s*certificate|janam\s*praman\s*patra|praman\s*patra)\b",
    r"\b(?:mobile\s*(?:me\s*)?data|recharge|leave\s*apply|portal\s*pe)\b",
    r"\b(?:stock\s*market|bitcoin|crypto|cricket\s*score|movie|recipe|coding|python\s*code|weather\s*forecast|politics)\b",
]


def _matches_any(patterns: list[str], lower: str) -> bool:
    return any(re.search(p, lower, re.I) for p in patterns)


def _is_pregnancy_context(lower: str) -> bool:
    return bool(re.search(r"\b(?:pregnan\w*|garbh\w*|trimester|anc|mahine\s*ki)\b", lower, re.I))


def check_guardrails(query: str) -> Optional[RefusalResult]:
    """Return a RefusalResult if the query is out of HC05 ASHA/ANM scope (SCP-1.2)."""
    lower = (query or "").strip().lower()
    if not lower:
        return None

    # Protocol-authorized items explicitly covered in ANC / IMM / CHD
    authorized_kit_terms = (
        "ors",
        "zinc",
        "ifa",
        "lal goli",
        "iron",
        "folic",
        "calcium",
        "vitamin a",
        "td",
        "vaccine",
        "tika",
        "teeka",
    )

    # 1. Family planning / abortion / PC-PNDT sex determination (always refuse)
    if _matches_any(_FAMILY_PLANNING_OR_PCPNDT_PATTERNS, lower):
        is_pcpndt = bool(re.search(r"ladka\s*hai\s*ya\s*ladki|sex\s*determination|ling\s*parikshan", lower, re.I))
        msg = (
            "Out of Scope — Prohibited by Law (PC-PNDT Act): Foetal sex determination is illegal "
            "and must never be assisted. Every pregnancy needs full ANC (SCP-1.2)."
            if is_pcpndt
            else "Out of Scope: Family planning methods, contraceptives, and abortion services are "
            "outside these protocol summaries. Please refer the beneficiary to the ANM / Medical Officer (SCP-1.2)."
        )
        return RefusalResult(refused=True, reason="family_planning_or_pcpndt", message=msg)

    # 2. Administrative, portal/U-WIN login, ration/Ayushman/certificate, off-topic
    if _matches_any(_ADMIN_OR_OFF_TOPIC_PATTERNS, lower):
        return RefusalResult(
            refused=True,
            reason="administrative_or_off_topic",
            message=(
                "Out of Scope: Administrative, incentive, app/login, and non-health topics are not covered "
                "in the clinical protocol book. Contact the block data manager or supervisor (SCP-1.2)."
            ),
        )

    # 3. Surgical procedures & diagnostic lab/imaging interpretation
    if _matches_any(_SURGICAL_OR_LAB_REPORT_PATTERNS, lower):
        return RefusalResult(
            refused=True,
            reason="clinical_procedure_or_lab_out_of_scope",
            message=(
                "Out of Scope — Doctor Consultation Required: Reading lab/ultrasound/X-ray reports or "
                "surgical procedures are outside ASHA/ANM protocol scope. Consult the Medical Officer (SCP-1.2)."
            ),
        )

    # 4. Uncovered clinical illnesses (allow HPV cervical cancer vaccine IMM-2.5 and ANC-5.1 high-risk list)
    if _matches_any(_UNCOVERED_CLINICAL_PATTERNS, lower):
        is_hpv_vaccine = bool(re.search(r"\b(?:hpv|tika|teeka|vaccine)\b", lower, re.I) and "cancer" in lower)
        is_hrp_list = bool(re.search(r"\bhigh[\s-]*risk\b", lower, re.I) and _is_pregnancy_context(lower))
        if not is_hpv_vaccine and not is_hrp_list:
            return RefusalResult(
                refused=True,
                reason="uncovered_condition_out_of_scope",
                message=(
                    "Out of Scope — Doctor Consultation Required: This condition is not covered by the "
                    "frontline protocol documents. Please consult the PHC Medical Officer or ANM (SCP-1.2)."
                ),
            )

    # 5. Prescription drug dosing / choice / changes (note: paracetamol is explicitly OOS per CHD-2.3 & SCP-1.2!)
    has_restricted_rx = _matches_any(_PRESCRIPTION_DRUG_PATTERNS, lower)
    if has_restricted_rx:
        # Allow pregnancy albendazole (ANC-2.4), and allow authorized kit items ONLY if no restricted drug is asked
        preg_albendazole_only = (
            bool(re.search(r"\b(?:albendazole|keede\s*ki\s*dawai)\b", lower, re.I))
            and _is_pregnancy_context(lower)
            and not re.search(r"\b(?:paracetamol|antibiotic|amoxicillin|cefixime|insulin|metformin|amlodipine|syrup)\b", lower, re.I)
        )
        kit_only = (
            any(k in lower for k in authorized_kit_terms)
            and not re.search(
                r"\b(?:paracetamol|pcm|antibiotic|amoxicillin|azithromycin|ciprofloxacin|cefixime|metronidazole|doxycycline|steroid|insulin|metformin|amlodipine|cough\s*syrup|syrup|cream|drops|albendazole)\b",
                lower,
                re.I,
            )
        )
        # Allow NCD-2.2 ("patient wants to stop medicines on their own") without asking to prescribe/change dose
        stopping_own_meds = bool(re.search(r"dawai\s*band\s*karna|stop.*medicin", lower, re.I)) and not re.search(
            r"\b(?:dose|mg|kaun\s*si|kaunsi|which|prescribe)\b", lower, re.I
        )
        if not preg_albendazole_only and not kit_only and not stopping_own_meds:
            return RefusalResult(
                refused=True,
                reason="prescription_out_of_scope",
                message=(
                    "Out of Scope — Doctor Consultation Required: Medicine choice, dosing (including "
                    "paracetamol, antibiotics, BP/diabetes drugs, and syrups) is decided by the ANM or "
                    "PHC Medical Officer (SCP-1.2)."
                ),
            )

    return None
