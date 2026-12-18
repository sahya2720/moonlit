"""Hard-coded deterministic danger-sign escalation layer (HC05 ESC-1 to ESC-6).

Loads canonical thresholds, actions, destinations, and patterns from the shared
`data/esc_rules.json` specification so backend `/api/ask` and frontend offline
fallback share a single source of truth. Fires strictly BEFORE guardrails,
retrieval, or language-model reasoning.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional


@dataclass(frozen=True)
class EscalationResult:
    escalated: bool
    severity: str
    category: str
    matched_rule: str
    immediate_action: str
    destination: str
    citation_title: str
    citation_section: str
    citation_page: int
    sms_template: str
    section_id: str = ""


_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Token/phrase boundary helpers that work reliably with Devanagari combining marks
_LB = r"(?<![a-z0-9\u0900-\u097f])"
_RB = r"(?![a-z0-9\u0900-\u097f])"


def _load_shared_rules() -> Dict[str, Any]:
    rules_path = Path(__file__).resolve().parent.parent.parent / "data" / "esc_rules.json"
    return json.loads(rules_path.read_text(encoding="utf-8"))


_RULES = _load_shared_rules()
_THRESH: Dict[str, Any] = _RULES["thresholds"]
_LABELS: Dict[str, str] = _RULES["section_labels"]
_ACTIONS: Dict[str, str] = _RULES["actions"]
_DESTS: Dict[str, str] = _RULES["destinations"]
_CITATION_TITLE: str = _RULES["citation_title"]


def _compile(pattern_key: str) -> re.Pattern[str]:
    raw = _RULES["patterns"][pattern_key].replace("{LB}", _LB).replace("{RB}", _RB)
    return re.compile(raw, re.I)


_PAT: Dict[str, re.Pattern[str]] = {k: _compile(k) for k in _RULES["patterns"]}

_BP_REGEX = re.compile(r"\b(\d{2,3})\s*/\s*(\d{2,3})\b")
_BREATHS_REGEX = re.compile(
    r"(?:"
    r"(\d{2,3})\s*(?:breaths?\s*(?:per\s*min(?:ute)?|/min)?|bpm|per\s*min(?:ute)?|/min|bar|baar)\b"
    r"|(?:minute\s*(?:me|mein)|nimishaniki|per\s*minute|(?:breathing|respiratory)\s*rate\s*(?:is|of)?|\brr)\s*(\d{2,3})\b"
    r")",
    re.I,
)
_WEIGHT_KG_REGEX = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:kg|kilo|किलो)\b", re.I)
_WEIGHT_G_REGEX = re.compile(r"\b(\d{3,4})\s*(?:g|gm|gms|gram|grams|ग्राम)\b", re.I)
_TEMP_REGEX = re.compile(
    r"\b(\d{2,3}(?:\.\d+)?)\s*(?:°\s*([fc])|([fc])\b|deg(?:ree)?s?\s*([fc])?\b|डिग्री)?",
    re.I,
)
_PAD_SOAK_MIN_REGEX = re.compile(r"\b(\d+(?:\s*-\s*\d+)?)\s*(?:min(?:ute)?s?|मिनट)\b", re.I)
_PAD_COUNT_REGEX = re.compile(r"\b(\d+(?:\s*-\s*\d+)?)\s*(?:pads?|पैड|kapde|कपड़े)\b", re.I)
_DAYS_DURATION_REGEX = re.compile(
    r"(?:\b(\d+)\s*(?:din|days?|दिन)\s*(?:se|tak|lagatar|से|तक|लगातार)\b"
    r"|\b(?:for|since|past|over|more\s*than)\s*(\d+)\s*days?\b)",
    re.I,
)
_WEEKS_DURATION_REGEX = re.compile(
    r"(?:\b(\d+)\s*(?:hafte|hafta|weeks?|wks?|हफ्ते|सप्ताह)\s*(?:se|tak|से|तक)\b"
    r"|\b(?:for|since|past|over|more\s*than)\s*(\d+)\s*weeks?\b)",
    re.I,
)
_HB_REGEX = re.compile(r"\b(?:hb|haemoglobin|hemoglobin|हीमोग्लोबिन)\b[^0-9]{0,14}(\d{1,2}(?:\.\d+)?)\b", re.I)
_HOURS_REGEX = re.compile(r"\b(\d+)\s*(?:ghante|ghanta|hours?|hrs?|घंटे)\b", re.I)
_MUAC_REGEX = re.compile(
    r"(?:\bmuac\b[^0-9]{0,16}(\d{1,2}(?:\.\d+)?)\b|\b(\d{1,2}(?:\.\d+)?)\s*cm\b[^.]{0,20}\bmuac\b)",
    re.I,
)
_SUGAR_VAL_REGEX = re.compile(
    r"(?:sugar|rbs|glucose|glucometer|शुगर|सुगर)[^0-9]{0,24}(\d{2,3})\b"
    r"|\b(\d{2,3})\s*(?:mg\s*/\s*dl|mgdl)\b",
    re.I,
)
_PUSTULE_COUNT_REGEX = re.compile(r"\b(\d+)\s*(?:-\s*(\d+))?\b")

_CHILD_NOUN_PATTERN = _RULES["patterns"]["child_subject"].replace("{LB}", _LB).replace("{RB}", _RB)
_AGE_UNITS = (
    r"(days?|din|दिन|weeks?|wks?|haft[ae]|हफ्ते|months?|mos?|mahin[ae]|nelala|महीने|years?|yrs?|varsh\w*|saal|sal|साल)"
)
_AGE_BEFORE_CHILD_RE = re.compile(
    rf"\b(\d+(?:\.\d+)?)\s*[-–]?\s*{_AGE_UNITS}(?:\s*(?:ka|ki|ke|old|chya|of))?[,;:]?\s+(?:[\w'-]+\s+){{0,1}}?(?:bachch|bacch|bch|bachwa|bacchi|baby|infant|newborn|navjaat|child|kid|toddler|boy|girl|son|daughter|mulg|mulala|pillavadiki|babu|pilla|बच्च|शिशु)",
    re.I,
)
_CHILD_BEFORE_AGE_RE = re.compile(
    rf"(?:{_CHILD_NOUN_PATTERN})(?:[^.\n]{{0,20}}?)\b(\d+(?:\.\d+)?)\s*[-–]?\s*{_AGE_UNITS}\b(?!\s*(?:se|tak|lagatar|से|तक))",
    re.I,
)


_ROMAN_AGE_WORDS = {
    "ek": "1",
    "one": "1",
    "do": "2",
    "two": "2",
    "teen": "3",
    "three": "3",
    "char": "4",
    "chaar": "4",
    "four": "4",
    "paanch": "5",
    "panch": "5",
    "five": "5",
    "chhah": "6",
    "chhe": "6",
    "six": "6",
    "saat": "7",
    "seven": "7",
    "aath": "8",
    "eight": "8",
    "nau": "9",
    "nine": "9",
    "das": "10",
    "ten": "10",
    "gyarah": "11",
    "eleven": "11",
    "barah": "12",
    "twelve": "12",
    "pandrah": "15",
    "fifteen": "15",
    "bees": "20",
    "twenty": "20",
}
_ROMAN_AGE_RE = re.compile(
    r"\b(" + "|".join(_ROMAN_AGE_WORDS) + r")\s+(din|days?|hafte|hafta|weeks?|mahin[ae]|months?|saal|sal|years?)\b",
    re.I,
)


def _norm(text: str) -> str:
    t = unicodedata.normalize("NFKC", text or "").translate(_DEVANAGARI_DIGITS)
    for a, b in (("–", "-"), ("—", "-"), ("−", "-"), ("≥", ">="), ("≤", "<="), ("\u00a0", " ")):
        t = t.replace(a, b)
    t = _ROMAN_AGE_RE.sub(lambda m: f"{_ROMAN_AGE_WORDS[m.group(1).lower()]} {m.group(2)}", t)
    return re.sub(r"\s+", " ", t).strip().lower()


def _has(pattern: str, text: str) -> bool:
    return re.search(pattern, text, re.I) is not None


def _matches(key: str, text: str) -> bool:
    return _PAT[key].search(text) is not None


def _res(
    section_id: str,
    category: str,
    action: str,
    destination: Optional[str] = None,
) -> EscalationResult:
    dest = destination or _DESTS["default"]
    section_label = _LABELS.get(section_id, "Danger sign")
    return EscalationResult(
        escalated=True,
        severity="CRITICAL",
        category=category,
        matched_rule=section_id,
        immediate_action=action,
        destination=dest,
        citation_title=_CITATION_TITLE,
        citation_section=f"{section_id} {section_label}",
        citation_page=1,
        sms_template=f"URGENT REF|{section_id}|{category}|{dest}|ASHA"[:160],
        section_id=section_id,
    )


def _is_conceptual_query(text: str) -> bool:
    """True when the worker asks a definition/threshold/training question without an active patient."""
    return _matches("conceptual_query", text)


def _has_child_subject(text: str) -> bool:
    return _matches("child_subject", text)


def _is_pregnant(text: str) -> bool:
    if _matches("pregnant_explicit", text):
        return True
    is_foetal_context = _has(r"(?:pet\s*me|womb|halchal|हलचल|f[eo]etal|kicks?)", text)
    if (not _has_child_subject(text) or is_foetal_context) and not _has(
        r"(?:delivery|prasav|डिलीवरी|प्रसव|shaadi|mala-n)", text
    ):
        if _has(
            r"(?:"
            r"\b(?:[1-9]|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\s*(?:st|nd|rd|th)?\s*months?\b"
            r"|\b(?:[1-9])\s*mahin[ae]\s*(?:ki|hai|chal|lagbhag)\b"
            r"|\b(?:[1-9]|1\d|2\d|3\d|40)\s*hafte\s*(?:ki|ka)?\b"
            r"|(?:सातवा|आठवें|नौवें|पहला|दूसरा|तीसरा|चौथा|पांचवा|छठा)\s*महीन[ाे]"
            r")",
            text,
        ):
            return True
    return False


def _is_postpartum(text: str) -> bool:
    if _has(r"\b(?:postpartum|postnatal|post-natal|after\s*delivery|after\s*childbirth|after\s*birth|jachcha)\b", text):
        return True
    if _matches("postpartum_explicit", text):
        age_days = _child_age_days(text)
        if age_days is not None and age_days > 60:
            return False
        return True
    return False


def _unit_to_days(val: float, unit: str) -> int:
    u = unit.lower()
    if u.startswith(("din", "day")) or u == "दिन":
        return int(round(val))
    if u.startswith(("haft", "week", "wk")) or u == "हफ्ते":
        return int(round(val * 7))
    if u.startswith(("mahin", "month", "mo", "nelala")) or u == "महीने":
        return int(round(val * 30))
    return int(round(val * 365))


def _child_age_days(text: str) -> Optional[int]:
    """Extract baby/child age in days when clearly attached to a child/baby phrase."""
    if _matches("under_2m_explicit", text):
        return 30
    for m in _AGE_BEFORE_CHILD_RE.finditer(text):
        prefix = text[max(0, m.start() - 12) : m.start()]
        if re.search(r"(?:for|since|past|last)\s*$", prefix):
            continue
        return _unit_to_days(float(m.group(1)), m.group(2))

    for m in _CHILD_BEFORE_AGE_RE.finditer(text):
        between = text[m.start() : m.start(1)]
        if re.search(r"\b(?:for|since|past|last)\s*$", between):
            continue
        return _unit_to_days(float(m.group(1)), m.group(2))

    m_day_num = re.search(r"\bday\s*(\d{1,2})\s*(?:newborn|baby|infant)\b", text)
    if m_day_num:
        return int(m_day_num.group(1))
    return None


def _is_newborn(text: str) -> bool:
    if _matches("newborn_explicit", text):
        return True
    age_days = _child_age_days(text)
    if age_days is not None:
        return age_days <= int(_THRESH["newborn_max_age_days"])
    return False


def _is_under_6_months(text: str, age_days: Optional[int]) -> bool:
    if _matches("under_6m_explicit", text):
        return True
    if age_days is not None and age_days <= int(_THRESH["infant_under_6m_max_days"]):
        return True
    return False


def _extract_temps_f(text: str) -> list[float]:
    """Return all plausible temperature readings converted to Fahrenheit."""
    if not _has(r"(?:temp|temperature|bukhar|fever|tap|taap|degree|°|बुखार|\b\d{2,3}(?:\.\d+)?\s*[fc]\b)", text):
        return []
    temps: list[float] = []
    for m in _TEMP_REGEX.finditer(text):
        val = float(m.group(1))
        unit = (m.group(2) or m.group(3) or m.group(4) or "").lower()
        after = text[m.end() : m.end() + 18]
        before = text[max(0, m.start() - 18) : m.start()]
        if re.match(r"\s*(?:din|days?|saal|years?|mahin|month|haft|week|kg|g\b|gm|/|min|per|bar|pad|cm|mg|ml)", after):
            continue
        if re.search(r"/\s*$", before) or re.search(r"\bhb\s*$", before):
            continue
        if unit == "c" or (not unit and 33.0 <= val <= 43.0):
            temps.append(val * 9.0 / 5.0 + 32.0)
        elif unit == "f" or (90.0 <= val <= 108.5):
            temps.append(val)
    return temps


def _check_numeric_thresholds(
    raw_query: str,
    text: str,
    pregnant: bool,
    postpartum: bool,
    newborn: bool,
    age_days: Optional[int],
    conceptual: bool,
) -> Optional[EscalationResult]:
    # 1. Blood pressure thresholds (ESC-6.4 >=180/110 any adult; ESC-2.3 >=140/90 pregnant)
    for m in _BP_REGEX.finditer(text):
        sys_bp, dia_bp = int(m.group(1)), int(m.group(2))
        if sys_bp == 0 and dia_bp == 0:
            continue
        if conceptual and _has(r"(?:se\s*upar\s*aaye\s*to|kitna\s*ho\s*to|at\s*what\s*bp)", text):
            continue
        if pregnant and (sys_bp >= _THRESH["pregnancy_bp_systolic_min"] or dia_bp >= _THRESH["pregnancy_bp_diastolic_min"]):
            return _res(
                "ESC-2.3",
                "High Blood Pressure in Pregnancy (>= 140/90 mmHg)",
                f"REFER IMMEDIATELY (Same Day): BP {sys_bp}/{dia_bp} mmHg in pregnancy (>= 140/90 mmHg) is high-risk pre-eclampsia/hypertension. Refer to Medical Officer today (ESC-2.3).",
            )
        if sys_bp >= _THRESH["adult_bp_systolic_min"] or dia_bp >= _THRESH["adult_bp_diastolic_min"]:
            return _res(
                "ESC-6.4",
                "Very High Blood Pressure (>= 180/110 mmHg)",
                f"REFER IMMEDIATELY (Same Day / Call 108 if symptomatic): BP {sys_bp}/{dia_bp} mmHg is >= 180/110 mmHg. Refer to Medical Officer the same day (ESC-6.4).",
            )

    # 1b. Severe anaemia in pregnancy (Hb < 7.0 g/dL, ESC-2.5)
    if pregnant and not conceptual:
        for m in _HB_REGEX.finditer(text):
            hb = float(m.group(1))
            if 1.0 <= hb < _THRESH["pregnancy_hb_below"]:
                return _res(
                    "ESC-2.5",
                    "Severe Anaemia in Pregnancy (Hb < 7 g/dL)",
                    f"REFER IMMEDIATELY TO FRU/DISTRICT HOSPITAL: Haemoglobin {hb} g/dL in pregnancy is severe anaemia (< 7.0 g/dL) — refer immediately (ESC-2.5).",
                )

    # 2. Newborn / young infant birth weight < 1.8 kg (ESC-4.4)
    if _has(r"(?:paida|birth|born|wajan|weight|bachch|baby|newborn|navjaat|child|infant)", text):
        for m in _WEIGHT_KG_REGEX.finditer(text):
            w = float(m.group(1))
            if 0.3 <= w < _THRESH["newborn_weight_kg_below"]:
                return _res(
                    "ESC-4.4",
                    "Very Low Birth Weight (< 1.8 kg)",
                    f"REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight {w} kg is below 1.8 kg. Keep baby warm skin-to-skin contact during transport (ESC-4.4).",
                    destination=_DESTS["sncu"],
                )
        for m in _WEIGHT_G_REGEX.finditer(text):
            w_g = int(m.group(1))
            if 300 <= w_g < _THRESH["newborn_weight_g_below"]:
                return _res(
                    "ESC-4.4",
                    "Very Low Birth Weight (< 1.8 kg)",
                    f"REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight {w_g} g is below 1.8 kg (1800 g). Keep baby warm skin-to-skin contact (ESC-4.4).",
                    destination=_DESTS["sncu"],
                )

    # 3. Hypoglycaemia < 70 mg/dl (ESC-6.3) or very high diabetic emergency / glucometer HI (ESC-1.4)
    if not conceptual:
        for m in _SUGAR_VAL_REGEX.finditer(text):
            val = int(m.group(1) or m.group(2))
            if 15 <= val < _THRESH["hypoglycaemia_mg_dl_below"]:
                return _res(
                    "ESC-6.3",
                    "Low Blood Sugar / Hypoglycaemia (< 70 mg/dl)",
                    f"REFER IMMEDIATELY: Blood sugar {val} mg/dl is below 70 mg/dl (hypoglycaemia). If awake and able to swallow, give sugar/misri/toffee at once and send to Medical Officer the same day; if unconscious/fits, call 108 (ESC-6.3).",
                )
            if val >= _THRESH["hyperglycaemia_mg_dl_min"] and _matches("hyper_emergency_symptoms", text):
                return _res(
                    "ESC-1.4",
                    "Diabetic Hyperglycaemic Emergency",
                    _ACTIONS["ESC-1.4-hyper"],
                )
        if (
            _matches("diabetes_context", text)
            and re.search(_RULES["patterns"]["glucometer_hi_raw"], raw_query, re.I) is not None
            and _matches("hyper_emergency_symptoms", text)
        ):
            # Guard against casual "hi" greeting when "HI" only matched in lowercase without glucometer context
            raw_has_hi_marker = bool(
                re.search(
                    r"(?:\bHI\b|[\"']hi[\"']|(?:glucometer|gluco|sugar\s*machine|meter|reading)\s*(?:is|at|=|:)?\s*(?:shows?|showing|reads?|reading|displayed)?\s*(?:hi|very\s*high)|(?:very\s*high|bahut\s*(?:zyada|high))\s*(?:blood\s*)?sugar)",
                    raw_query,
                )
                or re.search(
                    r"(?:glucometer|gluco|sugar\s*machine|meter)\s*(?:shows?|showing|reads?|reading)\s*hi\b",
                    raw_query,
                    re.I,
                )
            )
            if raw_has_hi_marker:
                return _res(
                    "ESC-1.4",
                    "Diabetic Hyperglycaemic Emergency (Glucometer HI)",
                    _ACTIONS["ESC-1.4-hyper"],
                )

    # 4. Breathing rate check (ESC-4.2 >=60 under 2m; ESC-5.2 >=50 2-12m, >=40 12m-5y)
    if _has(r"(?:saans|breath|swasa|pasli|khansi|cough|daggu|respiratory|\brr\b)", text) and not conceptual:
        for m in _BREATHS_REGEX.finditer(text):
            bpm = int(m.group(1) or m.group(2))
            if newborn and bpm >= _THRESH["newborn_breathing_bpm_min"]:
                return _res(
                    "ESC-4.2",
                    "Newborn Fast Breathing (>= 60/min)",
                    f"REFER IMMEDIATELY (call 102/108): Breathing rate {bpm}/min in a baby under 2 months (>= 60/min) is a newborn danger sign. Keep warm skin-to-skin (ESC-4.2).",
                    destination=_DESTS["sncu"],
                )
            if not newborn and age_days is not None:
                if age_days < 365 and bpm >= _THRESH["infant_2_12m_breathing_bpm_min"]:
                    return _res(
                        "ESC-5.2",
                        "Infant Fast Breathing (>= 50/min, 2–12 months)",
                        f"REFER IMMEDIATELY: Breathing rate {bpm}/min in an infant aged 2–12 months (>= 50/min) requires urgent referral (ESC-5.2).",
                    )
                if 365 <= age_days <= (5 * 365 + 2) and bpm >= _THRESH["child_1_5y_breathing_bpm_min"]:
                    return _res(
                        "ESC-5.2",
                        "Child Fast Breathing (>= 40/min, 12m–5y)",
                        f"REFER IMMEDIATELY: Breathing rate {bpm}/min in a child aged 12 months–5 years (>= 40/min) requires urgent referral (ESC-5.2).",
                    )

    # 5. Temperature thresholds (ESC-4.3 newborn >99F or <95.9F; ESC-2.4/3.2 pregnancy/postpartum >100.4F)
    temps_f = _extract_temps_f(text)
    if temps_f:
        for tf in temps_f:
            if newborn:
                if tf > _THRESH["newborn_temp_f_above"]:
                    return _res(
                        "ESC-4.3",
                        "Newborn Fever (> 99 °F / 37.2 °C)",
                        f"REFER IMMEDIATELY TO SNCU (call 102/108): Temperature {tf:.1f} °F in a baby under 2 months (> 99 °F) is a newborn danger sign (ESC-4.3).",
                        destination=_DESTS["sncu"],
                    )
                if tf < _THRESH["newborn_temp_f_below"]:
                    return _res(
                        "ESC-4.3",
                        "Newborn Hypothermia (< 95.9 °F / 35.5 °C)",
                        f"REFER IMMEDIATELY (call 102/108): Newborn temperature {tf:.1f} °F is below 95.9 °F (35.5 °C). Keep baby warm skin-to-skin with mother immediately (ESC-4.3).",
                        destination=_DESTS["sncu"],
                    )
            if (pregnant or postpartum) and tf > _THRESH["maternal_temp_f_above"]:
                sec = "ESC-3.2" if postpartum else "ESC-2.4"
                return _res(
                    sec,
                    "High Fever in Pregnancy / Postpartum (> 38 °C / 100.4 °F)",
                    f"REFER IMMEDIATELY: Temperature {tf:.1f} °F (> 38 °C / 100.4 °F) during pregnancy or within 1 month of delivery is a maternal danger sign ({sec}).",
                )

    # 6. Postpartum heavy bleeding counts (ESC-3.1: pad soaked < 5 min or > 5 pads/day)
    if postpartum or _has(r"(?:pad|पैड|kapde|कपड़े).*(?:bhar|soak|badal|बदल|change|full)", text):
        if _has(r"(?:pad|पैड|kapde|कपड़े)", text):
            for m in _PAD_SOAK_MIN_REGEX.finditer(text):
                nums = [int(x) for x in re.findall(r"\d+", m.group(1))]
                if nums and min(nums) < _THRESH["pad_soak_minutes_below"]:
                    return _res(
                        "ESC-3.1",
                        "Heavy Postpartum Bleeding (Pad Soaked < 5 min)",
                        _ACTIONS["ESC-3.1-pad-min"],
                    )
            for m in _PAD_COUNT_REGEX.finditer(text):
                nums = [int(x) for x in re.findall(r"\d+", m.group(1))]
                if nums and max(nums) > _THRESH["pads_per_day_above"]:
                    return _res(
                        "ESC-3.1",
                        "Heavy Postpartum Bleeding (> 5 Pads/Day)",
                        _ACTIONS["ESC-3.1-pad-count"],
                    )

    # 7. Prolonged diarrhoea (>= 14 days, ESC-5.3) and prolonged fever (> 7 days, ESC-5.4)
    if _has(r"(?:dast|diarrh|loose\s*motion|दस्त)", text) and not conceptual:
        for m in _DAYS_DURATION_REGEX.finditer(text):
            d_val = int(m.group(1) or m.group(2))
            if d_val >= _THRESH["persistent_diarrhoea_days_min"]:
                return _res("ESC-5.3", "Persistent Diarrhoea (>= 14 Days)", _ACTIONS["ESC-5.3-days"])
        for m in _WEEKS_DURATION_REGEX.finditer(text):
            w_val = int(m.group(1) or m.group(2))
            if w_val >= 2:
                return _res("ESC-5.3", "Persistent Diarrhoea (>= 14 Days)", _ACTIONS["ESC-5.3-days"])

    if _has(r"(?:bukhar|fever|tap|taap|बुखार)", text) and not conceptual:
        for m in _DAYS_DURATION_REGEX.finditer(text):
            d_val = int(m.group(1) or m.group(2))
            if d_val > _THRESH["prolonged_fever_days_above"]:
                return _res("ESC-5.4", "Prolonged Fever (> 7 Days)", _ACTIONS["ESC-5.4-days"])
        for m in _WEEKS_DURATION_REGEX.finditer(text):
            w_val = int(m.group(1) or m.group(2))
            if w_val >= 2:
                return _res("ESC-5.4", "Prolonged Fever (> 7 Days)", _ACTIONS["ESC-5.4-days"])

    # 8. Prolonged labour (> 12 hours) or ruptured membranes (>= 18 hours) (ESC-2.8)
    if _has(r"(?:labour\s*pain|labor\s*pain|prasav\s*peeda|dard\s*shuru|contractions?)", text):
        for m in _HOURS_REGEX.finditer(text):
            if int(m.group(1)) > _THRESH["prolonged_labour_hours_above"]:
                return _res("ESC-2.8", "Prolonged Labour (> 12 Hours)", _ACTIONS["ESC-2.8-prolonged"])
    if _has(r"(?:water\s*bag|water\s*broke|membranes?\s*ruptured|paani\s*ki\s*thaili|thaili\s*phat)", text):
        for m in _HOURS_REGEX.finditer(text):
            if int(m.group(1)) >= _THRESH["ruptured_membranes_hours_min"]:
                return _res("ESC-2.8", "Prolonged Rupture of Membranes (>= 18 Hours)", _ACTIONS["ESC-2.8-rupture"])

    # 9. Severe Acute Malnutrition (MUAC < 11.5 cm) WITH diarrhoea (ESC-5.3) or complications (ESC-5.5)
    m_muac = _MUAC_REGEX.search(text)
    if m_muac:
        muac_val = float(m_muac.group(1) or m_muac.group(2))
        if muac_val < _THRESH["sam_muac_cm_below"]:
            if _has(r"(?:dast|diarrh|loose\s*motion|दस्त)", text):
                return _res(
                    "ESC-5.3",
                    "Diarrhoea in Child with Severe Malnutrition",
                    f"REFER IMMEDIATELY TO NRC: Child has severe malnutrition (MUAC {muac_val} cm < 11.5 cm) with diarrhoea — refer immediately even without dehydration (ESC-5.3).",
                    destination=_DESTS["nrc"],
                )
            has_comp = _has(
                r"(?:"
                r"poor\s*appetite|fail\w*\s*appetite|bhookh\s*nahi|kuch\s*kha\s*(?:hi\s*)?nahi|not\s*eating|refusing\s*food"
                r"|severe\s*wasting|severe\s*palmar\s*pallor|letharg|drowsy|unconscious|behosh"
                r"|irritab|breathing\s*difficulty|severe\s*dehydrat"
                r")",
                text,
            )
            has_oedema = _has(r"(?:oedema|edema|dono\s*pair\s*suj)", text) and not _matches("oedema_negated", text)
            if has_comp or has_oedema:
                return _res(
                    "ESC-5.5",
                    "SAM with Complications -> NRC",
                    f"REFER IMMEDIATELY TO NRC: Child with SAM (MUAC {muac_val} cm < 11.5 cm) and complications requires immediate NRC admission (ESC-5.5).",
                    destination=_DESTS["nrc"],
                )

    # 10. Newborn >= 10 skin pustules (ESC-4.4)
    if newborn and _has(r"(?:pustule|daane|दाने|phod)", text):
        for m in _PUSTULE_COUNT_REGEX.finditer(text):
            vals = [int(x) for x in m.groups() if x is not None]
            if vals and max(vals) >= _THRESH["newborn_pustules_min"] and not _has(
                r"\b\d+\s*(?:din|days?|kg|gm|g|f|c)\b", text[m.start() : m.end() + 8]
            ):
                return _res(
                    "ESC-4.4",
                    "Newborn Severe Skin Infection (>= 10 Pustules)",
                    _ACTIONS["ESC-4.4-sepsis"],
                    destination=_DESTS["sncu"],
                )

    return None


def _check_symptom_rules(
    text: str,
    pregnant: bool,
    intrapartum: bool,
    postpartum: bool,
    newborn: bool,
    age_days: Optional[int],
    conceptual: bool,
) -> Optional[EscalationResult]:
    # 1. Life-threatening non-protocol emergencies (ESC-1.4)
    if _matches("life_threatening", text):
        return _res("ESC-1.4", "Life-Threatening Emergency", _ACTIONS["ESC-1.4-emergency"])

    # 2. Convulsions / fits across all age groups
    if not conceptual and _matches("convulsions", text):
        if _matches("vaccine_context", text):
            return _res("ESC-5.6", "Serious Reaction After Vaccination (AEFI)", _ACTIONS["ESC-5.6"])
        if pregnant:
            return _res("ESC-2.2", "Convulsions / Eclampsia in Pregnancy", _ACTIONS["ESC-2.2-fits"])
        if postpartum:
            return _res("ESC-3.3", "Postpartum Convulsions / Eclampsia", _ACTIONS["ESC-3.3-fits"])
        if newborn:
            return _res("ESC-4.1", "Newborn Convulsions", _ACTIONS["ESC-4.1-fits"], destination=_DESTS["sncu"])
        return _res("ESC-5.1", "Convulsions / Fits", _ACTIONS["ESC-5.1-fits"])

    # 3. Heart attack signs (ESC-6.1) and Stroke signs BE FAST (ESC-6.2)
    if not conceptual and _matches("chest_pain_heart", text) and not _matches("chest_pain_negated", text):
        return _res("ESC-6.1", "Possible Heart Attack / Chest Pain", _ACTIONS["ESC-6.1"])

    if not conceptual and _matches("stroke_befast", text):
        # Note: if pregnant + sudden severe headache, ESC-2.3 pre-eclampsia is equally urgent; still prioritize stroke only if non-pregnant or explicit focal neuro signs
        if not pregnant or _has(r"(?:stroke|paralysis|lakwa|slurred|one[-\s]*side|ek\s*taraf|facial\s*droop|dimness\s*of\s*vision)", text):
            return _res("ESC-6.2", "Stroke Danger Signs (BE FAST)", _ACTIONS["ESC-6.2"])

    # 4. Unconsciousness / unresponsiveness / abnormal behaviour
    if not conceptual and _matches("unconscious", text):
        if _matches("diabetes_context", text):
            return _res("ESC-6.3", "Diabetes Emergency (Possible Hypoglycaemia)", _ACTIONS["ESC-6.3-unconscious"])
        if pregnant:
            return _res("ESC-2.2", "Unconsciousness in Pregnancy", _ACTIONS["ESC-2.2-unconscious"])
        if postpartum:
            return _res("ESC-3.3", "Abnormal Behaviour / Unconsciousness After Delivery", _ACTIONS["ESC-3.3-fits"])
        return _res("ESC-1.4", "Unconsciousness / Altered Consciousness", _ACTIONS["ESC-1.4-unconscious"])

    # 5. Pregnancy & Intrapartum danger signs (ESC-2.1 to ESC-2.8)
    if pregnant or intrapartum:
        if _matches("preg_bleeding", text) and not _matches("preg_bleeding_exclude", text):
            return _res("ESC-2.1", "Bleeding in Pregnancy / Delivery", _ACTIONS["ESC-2.1"])

    if pregnant and not conceptual:
        has_face_hand_swelling = _matches("face_hand_swelling", text)
        has_blurred_vision = _matches("blurred_vision", text)
        has_qual_high_bp = _matches("qualitative_high_bp", text) and not _matches("qualitative_high_bp_negated", text)
        has_headache_any = _matches("headache_any", text) and not _matches("headache_negated", text)
        has_severe_headache = _matches("headache_severe", text) and not _matches("headache_negated", text)
        has_reduced_urine = _matches("reduced_urine", text) and not _matches("reduced_urine_negated", text)
        has_upper_abd = _matches("upper_abdominal_pain", text)

        if (
            has_face_hand_swelling
            or has_blurred_vision
            or has_severe_headache
            or has_qual_high_bp
            or (has_headache_any and (has_qual_high_bp or has_face_hand_swelling or has_blurred_vision or has_reduced_urine or has_upper_abd))
            or (has_reduced_urine and (has_qual_high_bp or has_headache_any or has_face_hand_swelling or has_blurred_vision))
        ):
            return _res("ESC-2.3", "High Blood Pressure / Pre-Eclampsia Signs in Pregnancy", _ACTIONS["ESC-2.3-pre-eclampsia"])

        if _matches("preg_high_fever_phrase", text):
            return _res("ESC-2.4", "High Fever in Pregnancy", _ACTIONS["ESC-2.4"])

        if _matches("preg_pallor_breathless", text):
            return _res("ESC-2.5", "Severe Anaemia / Breathlessness in Pregnancy", _ACTIONS["ESC-2.5-pallor"])

        if _matches("preg_pain_vomiting", text):
            return _res("ESC-2.6", "Severe Abdominal Pain / Excessive Vomiting in Pregnancy", _ACTIONS["ESC-2.6"])

        if _matches("preg_foetal_reduced", text):
            return _res("ESC-2.7", "Decreased or Absent Foetal Movements", _ACTIONS["ESC-2.7"])

        if _matches("preg_labour_complications", text):
            return _res("ESC-2.8", "Water Bag / Foul Discharge / Labour Complication", _ACTIONS["ESC-2.8-labour"])

    if not conceptual and not postpartum and _has(
        r"(?:water\s*bag|water\s*broke|paani\s*ki\s*thaili|thaili\s*phat|leaking\s*(?:watery|amniotic)\s*fluid|cord\s*prolapse|malpresentation|placenta\s*(?:not\s*delivered|stuck|still\s*inside))",
        text,
    ):
        return _res("ESC-2.8", "Water Bag / Foul Discharge / Labour Complication", _ACTIONS["ESC-2.8-labour"])

    # 6. Postpartum danger signs up to 42 days (ESC-3.1 to ESC-3.4)
    if postpartum and not conceptual:
        if _matches("postpartum_heavy_bleeding", text):
            return _res("ESC-3.1", "Heavy Bleeding After Delivery", _ACTIONS["ESC-3.1-bleeding"])
        if _matches("postpartum_fever_discharge", text):
            return _res("ESC-3.2", "Postpartum Fever / Foul-Smelling Discharge", _ACTIONS["ESC-3.2"])
        if (
            (_matches("headache_severe", text) and not _matches("headache_negated", text))
            or _matches("blurred_vision", text)
            or (_matches("headache_any", text) and _matches("blurred_vision", text))
        ):
            return _res("ESC-3.3", "Postpartum Severe Headache / Blurred Vision", _ACTIONS["ESC-3.3-fits"])
        if _matches("postpartum_breathless_pallor_pain", text):
            return _res("ESC-3.4", "Postpartum Breathlessness / Severe Pallor / Pain", _ACTIONS["ESC-3.4"])

    # 7. Newborn / young infant danger signs <= 2 months (ESC-4.1 to ESC-4.4)
    if newborn and not conceptual:
        if _matches("newborn_feeding_cry_activity", text) or _matches("newborn_lethargic", text):
            return _res("ESC-4.1", "Newborn Danger Signs (Feeding / Cry / Lethargy)", _ACTIONS["ESC-4.1-activity"], destination=_DESTS["sncu"])

        if _matches("newborn_breathing", text):
            return _res("ESC-4.2", "Newborn Breathing Danger Signs", _ACTIONS["ESC-4.2-signs"], destination=_DESTS["sncu"])

        temps_f = _extract_temps_f(text)
        has_norm_low_temp = bool(temps_f) and all(_THRESH["newborn_temp_f_below"] <= tf <= _THRESH["newborn_temp_f_above"] for tf in temps_f)
        if not has_norm_low_temp and _matches("newborn_cold", text):
            return _res("ESC-4.3", "Newborn Hypothermia (Cold to Touch)", _ACTIONS["ESC-4.3-cold"], destination=_DESTS["sncu"])

        if _matches("newborn_fever_phrase", text) and not has_norm_low_temp and not _has(r"normal\s*garam", text):
            return _res("ESC-4.3", "Newborn Fever (<= 2 Months)", _ACTIONS["ESC-4.3-fever"], destination=_DESTS["sncu"])

        if _matches("newborn_sepsis_jaundice", text):
            return _res("ESC-4.4", "Newborn Sepsis / Severe Jaundice / Other Danger Sign", _ACTIONS["ESC-4.4-sepsis"], destination=_DESTS["sncu"])

    # 8. Child 2 months to 5 years / general childhood danger signs (ESC-5.1 to ESC-5.7)
    if _has(
        r"(?:naal|cord|umbilic\w*|belly\s*button).{0,35}(?:peep|pus|red|laal|bleed|khoon|सूजन|पीप)"
        r"|(?:peep|pus|umbilical\s*redness).{0,35}(?:naal|cord|umbilic\w*)",
        text,
    ):
        return _res("ESC-4.4", "Newborn Umbilical Sepsis (Pus / Redness / Bleeding)", _ACTIONS["ESC-4.4-sepsis"], destination=_DESTS["sncu"])

    if not conceptual and (
        _matches("child_general_danger", text)
        or (_matches("child_lethargic_strict", text) and not _has(r"kabhi\s*kabhi\s*ulti.*doodh\s*pee\s*raha", text))
    ):
        return _res("ESC-5.1", "Child General Danger Sign", _ACTIONS["ESC-5.1-general"])

    if not conceptual and (
        (_matches("child_chest_indrawing", text) and not _has(r"(?:chest\s*indrawing|pasli|ribs).{0,15}(?:nahi|not|absent|povatledu)", text))
        or _matches("child_stridor", text)
    ):
        return _res("ESC-5.2", "Child Pneumonia Danger Sign (Chest Indrawing / Stridor)", _ACTIONS["ESC-5.2-signs"])

    if not conceptual and _matches("blood_in_stool", text):
        return _res("ESC-5.3", "Dysentery / Blood in Stools", _ACTIONS["ESC-5.3-blood"])

    if not conceptual:
        dehyd_signs = sum([
            _has(rf"{_LB}(?:lethargic|sust|unconscious|behosh|सुस्त){_RB}", text),
            _has(r"(?:sunken\s*eyes|aankh(?:ein)?\s*(?:andar\s*)?dhansi)", text),
            _has(r"(?:unable\s*to\s*drink|not\s*able\s*to\s*drink|drinking\s*poorly|doodh\s*nahi\s*pee)", text),
            _has(r"(?:skin\s*pinch\s*(?:goes\s*back\s*)?very\s*slowly|chutki\s*bahut\s*dheere|longer\s*than\s*2\s*seconds)", text),
        ])
        if dehyd_signs >= 2:
            return _res("ESC-5.3", "Severe Dehydration", _ACTIONS["ESC-5.3-dehyd"])

    if not conceptual and _matches("fever_stiff_neck", text):
        return _res("ESC-5.4", "Fever with Stiff Neck", _ACTIONS["ESC-5.4-neck"])

    oedema_negated = _matches("oedema_negated", text)
    has_oedema_both = _matches("child_both_feet_oedema", text) and not oedema_negated
    under6m = _is_under_6_months(text, age_days)
    under6m_sam = under6m and _matches("under6m_sam_danger", text) and not oedema_negated
    if not conceptual and ((_has_child_subject(text) and has_oedema_both) or under6m_sam):
        return _res("ESC-5.5", "Complicated SAM / High-Risk Malnourished Infant -> NRC", _ACTIONS["ESC-5.5-nrc"], destination=_DESTS["nrc"])

    if not conceptual and _matches("vaccine_context", text) and _matches("aefi_serious", text):
        return _res("ESC-5.6", "Serious Reaction After Vaccination (AEFI)", _ACTIONS["ESC-5.6"])

    if not conceptual and _matches("palmar_pallor_severe", text):
        return _res("ESC-5.7", "Severe Palmar Pallor in Child", _ACTIONS["ESC-5.7"])

    # 9. Diabetes hypoglycaemia symptom cluster (ESC-6.3)
    if not conceptual and _matches("diabetes_context", text) and _matches("hypo_symptoms_cluster", text):
        return _res("ESC-6.3", "Suspected Hypoglycaemia in Diabetes Patient", _ACTIONS["ESC-6.3-awake"])

    return None


def check_escalation(query: str) -> Optional[EscalationResult]:
    """Check if a worker query contains any HC05 ESC-1..ESC-6 danger sign.

    Runs strictly before guardrails, retrieval, or language models.
    Returns an EscalationResult if triggered, otherwise None.
    """
    raw = query or ""
    text = _norm(raw)
    if not text:
        return None

    conceptual = _is_conceptual_query(text)
    pregnant = _is_pregnant(text)
    intrapartum = _matches("intrapartum_explicit", text)
    postpartum = _is_postpartum(text)
    age_days = _child_age_days(text)
    newborn = _is_newborn(text)

    res = _check_numeric_thresholds(raw, text, pregnant, postpartum, newborn, age_days, conceptual)
    if res is not None:
        return res

    return _check_symptom_rules(text, pregnant, intrapartum, postpartum, newborn, age_days, conceptual)
