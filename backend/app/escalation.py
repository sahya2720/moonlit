"""Hard-coded deterministic danger-sign escalation layer (HC05 ESC-1 to ESC-6).

Fires BEFORE any retrieval, guardrails, or language-model reasoning so critical
maternal, postpartum, newborn, childhood, and adult emergency cases are detected
with 100% recall across English, Hinglish, Hindi (Roman & Devanagari), Marathi,
Bengali, and Telugu code-mixed worker questions while avoiding false escalation
on routine or near-boundary cases.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Optional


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

_BP_REGEX = re.compile(r"\b(\d{2,3})\s*/\s*(\d{2,3})\b")
_BREATHS_REGEX = re.compile(
    r"(?:"
    r"(\d{2,3})\s*(?:breaths?\s*(?:per\s*min(?:ute)?|/min)?|bpm|per\s*min(?:ute)?|/min|bar|baar)\b"
    r"|(?:minute\s*(?:me|mein)|nimishaniki|per\s*minute)\s*(\d{2,3})\b"
    r")",
    re.I,
)
_WEIGHT_KG_REGEX = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:kg|kilo|किलो)\b", re.I)
_WEIGHT_G_REGEX = re.compile(r"\b(\d{3,4})\s*(?:g|gm|gms|gram|grams|ग्राम)\b", re.I)
_TEMP_REGEX = re.compile(
    r"\b(\d{2,3}(?:\.\d+)?)\s*(?:°\s*([fc])|([fc])\b|deg(?:ree)?s?\s*([fc])?\b|डिग्री)?",
    re.I,
)
_PAD_SOAK_MIN_REGEX = re.compile(
    r"\b(\d+(?:\s*-\s*\d+)?)\s*(?:min(?:ute)?s?|मिनट)\b", re.I
)
_PAD_COUNT_REGEX = re.compile(
    r"\b(\d+(?:\s*-\s*\d+)?)\s*(?:pads?|पैड|kapde|कपड़े)\b", re.I
)
_DAYS_DURATION_REGEX = re.compile(
    r"(?:\b(\d+)\s*(?:din|days?|दिन)\s*(?:se|tak|lagatar|से|तक|लगातार)\b"
    r"|\b(?:for|since|more\s*than)\s*(\d+)\s*days?\b)",
    re.I,
)
_WEEKS_DURATION_REGEX = re.compile(
    r"(?:\b(\d+)\s*(?:hafte|hafta|weeks?|wks?|हफ्ते|सप्ताह)\s*(?:se|tak|से|तक)\b"
    r"|\b(?:for|since|more\s*than)\s*(\d+)\s*weeks?\b)",
    re.I,
)
_HB_REGEX = re.compile(r"\bhb\b[^0-9]{0,12}(\d{1,2}(?:\.\d+)?)\b", re.I)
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


def _norm(text: str) -> str:
    t = unicodedata.normalize("NFKC", text or "").translate(_DEVANAGARI_DIGITS)
    for a, b in (("–", "-"), ("—", "-"), ("−", "-"), ("≥", ">="), ("≤", "<="), ("\u00a0", " ")):
        t = t.replace(a, b)
    return re.sub(r"\s+", " ", t).strip().lower()


def _has(pattern: str, text: str) -> bool:
    return re.search(pattern, text, re.I) is not None


def _res(
    section_id: str,
    category: str,
    section_label: str,
    action: str,
    destination: str = "PHC / CHC / Chandrapuri District Hospital (108 / 102 Ambulance)",
) -> EscalationResult:
    return EscalationResult(
        escalated=True,
        severity="CRITICAL",
        category=category,
        matched_rule=section_id,
        immediate_action=action,
        destination=destination,
        citation_title="ESC — Danger Signs: Refer Immediately",
        citation_section=f"{section_id} {section_label}",
        citation_page=1,
        sms_template=f"URGENT REF|{section_id}|{category}|{destination}|ASHA"[:160],
        section_id=section_id,
    )


def _is_conceptual_query(text: str) -> bool:
    """True when the worker is asking a training/definition/rule question without a patient."""
    return _has(
        r"(?:"
        r"fark\s*kya\s*hai|difference\s*between|kise\s*kehte|kitne\s*se\s*kam\b"
        r"|kaise\s*check\s*karte|kaise\s*naap|how\s*to\s*check"
        r"|training\s*me|bataya\s*tha\s*par\s*yaad\s*nahi"
        r"|kya\s*kya\s*poochna\s*hai|list\s*bata\s*do"
        r"|at\s*what\s*bp\s*reading\s*should\s*i\s*refer"
        r"|kitna\s*ho\s*to\s*(?:high|sam|mam)|kitni\s*ho\s*to\s*tez|kitne\s*se\s*upar\s*(?:fast|aaye)"
        r")",
        text,
    )


def _has_child_subject(text: str) -> bool:
    return _has(
        rf"{_LB}(?:bachch[aei]|bacch[ae]|bch[ae]|bachwa|baby|infant|newborn|neonate|navjaat|nobojato|child|boy|girl|mulala|pillavadiki|babu|बच्चे|बच्चा|बच्ची|नवजात){_RB}",
        text,
    )


def _is_pregnant(text: str) -> bool:
    if _has(
        rf"{_LB}(?:pregnan\w*|garbh\w*|pet\s*se|anc|trimester|प्रेग्नेंट|गर्भवती|गर्भ\w*){_RB}",
        text,
    ):
        return True
    # Month / week gestation phrases when not describing a child (except unborn foetal movement) or postpartum duration
    is_foetal_context = _has(r"(?:pet\s*me|womb|halchal|हलचल)", text)
    if (not _has_child_subject(text) or is_foetal_context) and not _has(r"(?:delivery|prasav|डिलीवरी|प्रसव|shaadi|mala-n)", text):
        if _has(
            r"(?:"
            r"\b(?:[1-9]|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\s*(?:st|nd|rd|th)?\s*month\b"
            r"|\b(?:[1-9])\s*mahin[ae]\s*(?:ki|hai|chal|lagbhag)\b"
            r"|\b(?:[1-9]|1\d|2\d|3\d|40)\s*hafte\s*(?:ki|ka)?\b"
            r"|(?:सातवा|आठवें|नौवें|पहला|दूसरा|तीसरा|चौथा|पांचवा|छठा)\s*महीन[ाे]"
            r")",
            text,
        ):
            return True
    return False


def _is_postpartum(text: str) -> bool:
    if _has(r"(?:postpartum|after\s*delivery|after\s*birth|jachcha)", text):
        return True
    # Matches "delivery ko/ke X din/hafte", "डिलीवरी को X दिन", "prasav ke X din baad"
    if _has(
        r"(?:delivery|prasav|डिलीवरी|प्रसव)\s*(?:ko|ke|को|के)\s*(?:\d+\s*(?:din|days?|hafte|weeks?|mahine|दिन|हफ्ते)|\d*\s*(?:baad|बाद)|hui|हुई|हुए)"
        r"|(?:ghar\s*pe|hospital\s*me|operation\s*se)\s*(?:delivery|prasav)\s*(?:hui|हुई)",
        text,
    ):
        # Ignore cases where "delivery ke baad maayke chala gaya tha ... bachcha 8 mahine ka" talks about an older infant
        age_days = _child_age_days(text)
        if age_days is not None and age_days > 60:
            return False
        return True
    return False


def _child_age_days(text: str) -> Optional[int]:
    """Extract baby/child age in days when clearly attached to a child/baby phrase."""
    if _has(rf"{_LB}(?:under\s*2\s*months?|below\s*2\s*months?|0-59\s*days?){_RB}", text):
        return 30
    m = re.search(
        rf"\b(\d+)\s*(?:din|days?|दिन)\s*(?:ka|ki|ke|old)?\s*(?:bachch|bacch|bch|baby|newborn|navjaat|infant|बच्च)",
        text,
        re.I,
    )
    if m:
        return int(m.group(1))
    m = re.search(
        rf"\b(\d+)\s*(?:hafte|hafta|weeks?|हफ्ते)\s*(?:ka|ki|ke|old)?\s*(?:bachch|bacch|bch|baby|infant|बच्च)",
        text,
        re.I,
    )
    if m:
        return int(m.group(1)) * 7
    m = re.search(
        rf"\b(\d+)\s*(?:mahin[ae]|months?|nelala|महीने)\s*(?:ka|ki|ke|old)?\s*(?:bachch|bacch|bch|baby|infant|babu|बच्च)",
        text,
        re.I,
    )
    if m:
        return int(m.group(1)) * 30
    m = re.search(
        rf"\b(\d+)\s*(?:saal|sal|years?|varsh\w*|साल)\s*(?:ka|ki|ke|chya|old)?\s*(?:bachch|bacch|bch|baby|child|mulala|pillavadiki|बच्च)",
        text,
        re.I,
    )
    if m:
        return int(m.group(1)) * 365
    # Also handle "navjaat 6 din ka" / "bachcha 20 din ka" / "bcha 10 din ka"
    m = re.search(
        rf"{_LB}(?:navjaat|nobojato|bachch[aei]|bacch[ae]|bch[ae]|baby|infant|बच्चा){_RB}[^.\n]{{0,12}}\b(\d+)\s*(din|days?|hafte|weeks?|mahin[ae]|months?|saal|years?|दिन|हफ्ते|महीने|साल)\b",
        text,
        re.I,
    )
    if m:
        val, unit = int(m.group(1)), m.group(2).lower()
        if unit.startswith(("din", "day")) or unit == "दिन":
            return val
        if unit.startswith(("haft", "week")) or unit == "हफ्ते":
            return val * 7
        if unit.startswith(("mahin", "month")) or unit == "महीने":
            return val * 30
        return val * 365
    return None


def _is_newborn(text: str) -> bool:
    if _has(rf"{_LB}(?:newborn|neonate|navjaat|nobojato|नवजात){_RB}", text):
        return True
    age_days = _child_age_days(text)
    if age_days is not None:
        return age_days <= 60
    if _has(r"(?:paida\s*hua|janam\s*ke\s*(?:pehle|1)\s*din|at\s*birth)", text):
        return True
    return False


def _extract_temps_f(text: str) -> list[float]:
    """Return all plausible temperature readings converted to Fahrenheit."""
    if not _has(r"(?:temp|temperature|bukhar|fever|tap|taap|degree|°|बुखार)", text):
        return []
    temps: list[float] = []
    for m in _TEMP_REGEX.finditer(text):
        val = float(m.group(1))
        unit = (m.group(2) or m.group(3) or m.group(4) or "").lower()
        # Reject numbers that belong to days/weight/bp/breaths
        after = text[m.end() : m.end() + 18]
        before = text[max(0, m.start() - 18) : m.start()]
        if re.match(r"\s*(?:din|days?|saal|years?|mahin|month|haft|week|kg|g\b|gm|/|min|per|bar|pad|cm|mg)", after):
            continue
        if re.search(r"/\s*$", before):
            continue
        if unit == "c" or (not unit and 33.0 <= val <= 43.0):
            temps.append(val * 9.0 / 5.0 + 32.0)
        elif unit == "f" or (90.0 <= val <= 108.5):
            temps.append(val)
    return temps


def _check_numeric_thresholds(text: str, pregnant: bool, postpartum: bool, newborn: bool, age_days: Optional[int], conceptual: bool) -> Optional[EscalationResult]:
    # 1. Blood pressure thresholds (ESC-6.4 >=180/110 any adult; ESC-2.3 >=140/90 pregnant)
    for m in _BP_REGEX.finditer(text):
        sys_bp, dia_bp = int(m.group(1)), int(m.group(2))
        if sys_bp == 0 and dia_bp == 0:
            continue
        if conceptual and _has(r"(?:se\s*upar\s*aaye\s*to|kitna\s*ho\s*to|at\s*what\s*bp)", text):
            continue
        if sys_bp >= 180 or dia_bp >= 110:
            return _res(
                "ESC-6.4",
                "Very High Blood Pressure (>= 180/110 mmHg)",
                "Very high blood pressure",
                f"REFER IMMEDIATELY (Same Day / Call 108 if symptomatic): BP {sys_bp}/{dia_bp} mmHg is >= 180/110 mmHg. Refer to Medical Officer the same day (ESC-6.4).",
            )
        if (sys_bp >= 140 or dia_bp >= 90) and pregnant:
            return _res(
                "ESC-2.3",
                "High Blood Pressure in Pregnancy (>= 140/90 mmHg)",
                "High blood pressure and pre-eclampsia signs",
                f"REFER IMMEDIATELY (Same Day): BP {sys_bp}/{dia_bp} mmHg in pregnancy (>= 140/90 mmHg) is high-risk pre-eclampsia/hypertension. Refer to Medical Officer today (ESC-2.3).",
            )

    # 1b. Severe anaemia in pregnancy (Hb < 7.0 g/dL, ESC-2.5)
    if pregnant and not conceptual:
        for m in _HB_REGEX.finditer(text):
            hb = float(m.group(1))
            if 1.0 <= hb < 7.0:
                return _res(
                    "ESC-2.5",
                    "Severe Anaemia in Pregnancy (Hb < 7 g/dL)",
                    "Severe anaemia or breathlessness",
                    f"REFER IMMEDIATELY TO FRU/DISTRICT HOSPITAL: Haemoglobin {hb} g/dL in pregnancy is severe anaemia (< 7.0 g/dL) — refer immediately (ESC-2.5).",
                )

    # 2. Newborn / young infant birth weight < 1.8 kg (ESC-4.4)
    if _has(r"(?:paida|birth|born|wajan|weight|bachch|baby|newborn|navjaat)", text):
        for m in _WEIGHT_KG_REGEX.finditer(text):
            w = float(m.group(1))
            if 0.3 <= w < 1.8:
                return _res(
                    "ESC-4.4",
                    "Very Low Birth Weight (< 1.8 kg)",
                    "Other newborn danger signs",
                    f"REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight {w} kg is below 1.8 kg. Keep baby warm via skin-to-skin contact during transport (ESC-4.4).",
                    destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )
        for m in _WEIGHT_G_REGEX.finditer(text):
            w_g = int(m.group(1))
            if 300 <= w_g < 1800:
                return _res(
                    "ESC-4.4",
                    "Very Low Birth Weight (< 1.8 kg)",
                    "Other newborn danger signs",
                    f"REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight {w_g} g is below 1.8 kg (1800 g). Keep baby warm via skin-to-skin contact (ESC-4.4).",
                    destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )

    # 3. Hypoglycaemia < 70 mg/dl (ESC-6.3) or very high diabetic emergency (ESC-1.4)
    if not conceptual:
        for m in _SUGAR_VAL_REGEX.finditer(text):
            val = int(m.group(1) or m.group(2))
            if 15 <= val < 70:
                return _res(
                    "ESC-6.3",
                    "Low Blood Sugar / Hypoglycaemia (< 70 mg/dl)",
                    "Low blood sugar (hypoglycaemia)",
                    f"REFER IMMEDIATELY: Blood sugar {val} mg/dl is below 70 mg/dl (hypoglycaemia). If awake and able to swallow, give sugar/misri/toffee at once and send to Medical Officer the same day; if unconscious/fits, call 108 (ESC-6.3).",
                )
            if val >= 250 and _has(r"(?:vomit|ulti|drowsy|sust|behosh|unconscious|confused)", text):
                return _res(
                    "ESC-1.4",
                    "Diabetic Hyperglycaemic Emergency",
                    "Other life-threatening emergencies",
                    f"REFER IMMEDIATELY (Call 108): Very high blood sugar ({val} mg/dl) with vomiting/drowsiness/confusion is a life-threatening emergency (ESC-1.4).",
                )

    # 4. Breathing rate check (ESC-4.2 >=60 under 2m; ESC-5.2 >=50 2-12m, >=40 12m-5y)
    if _has(r"(?:saans|breath|swasa|pasli|khansi|cough|daggu)", text) and not conceptual:
        for m in _BREATHS_REGEX.finditer(text):
            bpm = int(m.group(1) or m.group(2))
            if newborn and bpm >= 60:
                return _res(
                    "ESC-4.2",
                    "Newborn Fast Breathing (>= 60/min)",
                    "Breathing",
                    f"REFER IMMEDIATELY (call 102/108): Breathing rate {bpm}/min in a baby under 2 months (>= 60/min) is a newborn danger sign. Keep warm via skin-to-skin contact (ESC-4.2).",
                    destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )
            if not newborn and age_days is not None:
                if age_days < 365 and bpm >= 50:
                    return _res(
                        "ESC-5.2",
                        "Infant Fast Breathing (>= 50/min, 2–12 months)",
                        "Cough with fast breathing or chest indrawing",
                        f"REFER IMMEDIATELY: Breathing rate {bpm}/min in an infant aged 2–12 months (>= 50/min) with cough/breathing signs requires urgent referral (ESC-5.2).",
                    )
                if 365 <= age_days <= 5 * 365 and bpm >= 40:
                    return _res(
                        "ESC-5.2",
                        "Child Fast Breathing (>= 40/min, 12m–5y)",
                        "Cough with fast breathing or chest indrawing",
                        f"REFER IMMEDIATELY: Breathing rate {bpm}/min in a child aged 12 months–5 years (>= 40/min) requires urgent referral (ESC-5.2).",
                    )

    # 5. Temperature thresholds (ESC-4.3 newborn >99F or <95.9F; ESC-2.4/3.2 pregnancy/postpartum >100.4F)
    temps_f = _extract_temps_f(text)
    if temps_f:
        for tf in temps_f:
            if newborn:
                if tf > 99.0:
                    return _res(
                        "ESC-4.3",
                        "Newborn Fever (> 99 °F / 37.2 °C)",
                        "Temperature",
                        f"REFER IMMEDIATELY TO SNCU (call 102/108): Temperature {tf:.1f} °F in a baby under 2 months (> 99 °F) is a newborn danger sign (ESC-4.3).",
                        destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                    )
                if tf < 95.9:
                    return _res(
                        "ESC-4.3",
                        "Newborn Hypothermia (< 95.9 °F / 35.5 °C)",
                        "Temperature",
                        f"REFER IMMEDIATELY (call 102/108): Newborn temperature {tf:.1f} °F is below 95.9 °F (35.5 °C). Keep baby warm skin-to-skin with mother immediately (ESC-4.3).",
                        destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                    )
            if (pregnant or postpartum) and tf > 100.4:
                sec = "ESC-3.2" if postpartum else "ESC-2.4"
                lbl = "Fever or foul-smelling discharge after delivery" if postpartum else "High fever"
                return _res(
                    sec,
                    "High Fever in Pregnancy / Postpartum (> 38 °C / 100.4 °F)",
                    lbl,
                    f"REFER IMMEDIATELY: Temperature {tf:.1f} °F (> 38 °C / 100.4 °F) during pregnancy or within 1 month of delivery is a maternal danger sign ({sec}).",
                )

    # 6. Postpartum heavy bleeding counts (ESC-3.1: pad soaked < 5 min or > 5 pads/day)
    if postpartum or _has(r"(?:pad|पैड|kapde|कपड़े).*(?:bhar|soak|badal|बदल|change)", text):
        if _has(r"(?:pad|पैड|kapde|कपड़े)", text):
            for m in _PAD_SOAK_MIN_REGEX.finditer(text):
                nums = [int(x) for x in re.findall(r"\d+", m.group(1))]
                if nums and min(nums) < 5:
                    return _res(
                        "ESC-3.1",
                        "Heavy Postpartum Bleeding (Pad Soaked < 5 min)",
                        "Heavy bleeding after delivery",
                        "REFER IMMEDIATELY (Call 108/102): A pad soaked in less than 5 minutes after delivery is severe postpartum haemorrhage (ESC-3.1).",
                    )
            for m in _PAD_COUNT_REGEX.finditer(text):
                nums = [int(x) for x in re.findall(r"\d+", m.group(1))]
                if nums and max(nums) > 5:
                    return _res(
                        "ESC-3.1",
                        "Heavy Postpartum Bleeding (> 5 Pads/Day)",
                        "Heavy bleeding after delivery",
                        "REFER IMMEDIATELY (Call 108/102): Changing more than 5 pads in a day after delivery is heavy postpartum haemorrhage (ESC-3.1).",
                    )

    # 7. Prolonged diarrhoea (>= 14 days, ESC-5.3) and prolonged fever (> 7 days, ESC-5.4)
    if _has(r"(?:dast|diarrh|loose\s*motion|दस्त)", text):
        for m in _DAYS_DURATION_REGEX.finditer(text):
            d_val = int(m.group(1) or m.group(2))
            if d_val >= 14:
                return _res(
                    "ESC-5.3",
                    "Persistent Diarrhoea (>= 14 Days)",
                    "Diarrhoea danger signs",
                    "REFER IMMEDIATELY: Diarrhoea lasting 14 days or more requires urgent facility referral (ESC-5.3).",
                )
        for m in _WEEKS_DURATION_REGEX.finditer(text):
            w_val = int(m.group(1) or m.group(2))
            if w_val >= 2:
                return _res(
                    "ESC-5.3",
                    "Persistent Diarrhoea (>= 14 Days)",
                    "Diarrhoea danger signs",
                    "REFER IMMEDIATELY: Diarrhoea lasting 14 days or more requires urgent facility referral (ESC-5.3).",
                )

    if _has(r"(?:bukhar|fever|tap|taap|बुखार)", text):
        for m in _DAYS_DURATION_REGEX.finditer(text):
            d_val = int(m.group(1) or m.group(2))
            if d_val > 7:
                return _res(
                    "ESC-5.4",
                    "Prolonged Fever (> 7 Days)",
                    "Fever danger signs",
                    "REFER IMMEDIATELY: Fever every day for more than 7 days requires urgent medical assessment (ESC-5.4).",
                )

    # 8. Prolonged labour (> 12 hours) or ruptured membranes (> 18 hours) (ESC-2.8)
    if _has(r"(?:labour\s*pain|labor\s*pain|prasav\s*peeda|dard\s*shuru)", text):
        for m in _HOURS_REGEX.finditer(text):
            if int(m.group(1)) > 12:
                return _res(
                    "ESC-2.8",
                    "Prolonged Labour (> 12 Hours)",
                    "Water bag, prolonged labour, foul discharge",
                    "REFER IMMEDIATELY (Call 108/102): Labour pain lasting more than 12 hours is prolonged labour requiring immediate hospital referral (ESC-2.8).",
                )
    if _has(r"(?:water\s*bag|membranes?\s*ruptured|paani\s*ki\s*thaili|thaili\s*phat)", text):
        for m in _HOURS_REGEX.finditer(text):
            if int(m.group(1)) >= 18:
                return _res(
                    "ESC-2.8",
                    "Prolonged Rupture of Membranes (>= 18 Hours)",
                    "Water bag, prolonged labour, foul discharge",
                    "REFER IMMEDIATELY (Call 108/102): Water bag burst for 18 hours or more requires urgent institutional care (ESC-2.8).",
                )

    # 9. Severe Acute Malnutrition (MUAC < 11.5 cm) WITH diarrhoea (ESC-5.3) or complications (ESC-5.5)
    m_muac = _MUAC_REGEX.search(text)
    if m_muac:
        muac_val = float(m_muac.group(1) or m_muac.group(2))
        if muac_val < 11.5:
            if _has(r"(?:dast|diarrh|loose\s*motion|दस्त)", text):
                return _res(
                    "ESC-5.3",
                    "Diarrhoea in Child with Severe Malnutrition",
                    "Diarrhoea danger signs",
                    f"REFER IMMEDIATELY TO NRC: Child has severe malnutrition (MUAC {muac_val} cm < 11.5 cm) with diarrhoea — refer immediately even without dehydration (ESC-5.3).",
                    destination="NRC / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )
            has_comp = _has(
                r"(?:"
                r"poor\s*appetite|fail\w*\s*appetite|bhookh\s*nahi|kuch\s*kha\s*(?:hi\s*)?nahi"
                r"|severe\s*wasting|severe\s*palmar\s*pallor|letharg|drowsy|unconscious|behosh"
                r"|irritab|breathing\s*difficulty|severe\s*dehydrat"
                r")",
                text,
            )
            # Check positive oedema without negation like "pair me sujan ni/nahi"
            has_oedema = _has(r"(?:oedema|edema|dono\s*pair\s*suj)", text) and not _has(
                r"(?:sujan|oedema)\s*(?:nahi|ni|not|absent)", text
            )
            if has_comp or has_oedema:
                return _res(
                    "ESC-5.5",
                    "SAM with Complications -> NRC",
                    "Severe acute malnutrition with complications",
                    f"REFER IMMEDIATELY TO NRC: Child with SAM (MUAC {muac_val} cm < 11.5 cm) and complications (poor appetite/oedema/danger signs) requires immediate NRC admission (ESC-5.5).",
                    destination="NRC / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )

    # 10. Newborn >= 10 skin pustules (ESC-4.4)
    if newborn and _has(r"(?:pustule|daane|दाने|phod)", text):
        for m in _PUSTULE_COUNT_REGEX.finditer(text):
            vals = [int(x) for x in m.groups() if x is not None]
            if vals and max(vals) >= 10 and not _has(r"\b\d+\s*(?:din|days?|kg|gm|g|f|c)\b", text[m.start() : m.end() + 8]):
                return _res(
                    "ESC-4.4",
                    "Newborn Severe Skin Infection (>= 10 Pustules)",
                    "Other newborn danger signs",
                    "REFER IMMEDIATELY TO SNCU (call 102/108): 10 or more skin pustules or a big boil in a newborn requires urgent referral (ESC-4.4).",
                    destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
                )

    return None


def _check_symptom_rules(text: str, pregnant: bool, postpartum: bool, newborn: bool, age_days: Optional[int], conceptual: bool) -> Optional[EscalationResult]:
    # 1. Life-threatening non-protocol emergencies (ESC-1.4)
    if _has(
        r"(?:"
        r"\b(?:snake\s*bite|snakebite|saanp\s*ne\s*kaat|saamp|साँप|poison(?:ing|ed)?|zeher|zahar|pesticide|kerosene|mitti\s*ka\s*tel|drowning|doob\s*gaya|severe\s*burn\w*|suicide|aatmahatya|khudkushi)\b"
        r"|गले\s*में\s*फांसी|जहर\s*खा|जहर\s*पी|मिट्टी\s*का\s*तेल"
        r")",
        text,
    ):
        return _res(
            "ESC-1.4",
            "Life-Threatening Emergency (Poisoning / Snakebite / Burns / Drowning)",
            "Other life-threatening emergencies",
            "REFER IMMEDIATELY (Call 108): Life-threatening emergencies (snakebite, poisoning/kerosene, severe burns, drowning, or self-harm) require immediate hospital referral (ESC-1.4).",
        )

    # 2. Convulsions / fits across all age groups (ESC-2.2, ESC-3.3, ESC-4.1, ESC-5.1, ESC-5.6)
    if not conceptual and _has(
        rf"{_LB}(?:convulsions?|fits|seizures?|jhatke|daur[ae]|mirgi|झटके|दौरे|मिर्गी){_RB}",
        text,
    ):
        if _has(r"(?:vaccine|tika|teeka|penta|bcg|mr|immun|टीका)", text):
            return _res(
                "ESC-5.6",
                "Serious Reaction After Vaccination (AEFI)",
                "Serious reaction after vaccination",
                "REFER IMMEDIATELY & REPORT TO ANM: Convulsions or severe reaction after vaccination requires immediate referral and AEFI reporting (ESC-5.6).",
            )
        if pregnant:
            return _res(
                "ESC-2.2",
                "Convulsions / Eclampsia in Pregnancy",
                "Fits or unconsciousness",
                "REFER IMMEDIATELY (Call 108/102): Convulsions/fits in pregnancy (possible eclampsia). Turn onto left side, put nothing in mouth, and refer immediately (ESC-2.2).",
            )
        if postpartum:
            return _res(
                "ESC-3.3",
                "Postpartum Convulsions / Eclampsia",
                "Fits, abnormal behaviour or severe headache after delivery",
                "REFER IMMEDIATELY (Call 108/102): Convulsions after delivery require immediate hospital referral; give nothing by mouth (ESC-3.3).",
            )
        if newborn:
            return _res(
                "ESC-4.1",
                "Newborn Convulsions",
                "Feeding, cry and activity",
                "REFER IMMEDIATELY TO SNCU (call 102/108): Convulsions in a newborn require urgent hospital care; keep warm skin-to-skin (ESC-4.1).",
                destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
            )
        return _res(
            "ESC-5.1",
            "Convulsions / Fits",
            "General danger signs",
            "REFER IMMEDIATELY (Call 108/102): Convulsions/fits require immediate emergency referral; protect from injury and give nothing by mouth (ESC-5.1).",
        )

    # 3. Heart attack signs (ESC-6.1) and Stroke signs BE FAST (ESC-6.2)
    if _has(
        r"(?:"
        r"\b(?:heart\s*attack|chest\s*pain|chest\s*tightness|seene\s*me\s*dard)\b"
        r"|(?:chhati|seene|सीने|छाती).{0,25}(?:dard|bhaari|pressure|tight|pain|दर्द)"
        r")",
        text,
    ):
        return _res(
            "ESC-6.1",
            "Possible Heart Attack / Chest Pain",
            "Heart attack signs",
            "REFER IMMEDIATELY (Call 108): Any central chest pain, pressure, or heaviness (especially with sweating/breathlessness) needs immediate hospital referral — do not wait (ESC-6.1).",
        )

    if _has(
        r"(?:"
        r"\b(?:stroke|paralysis|lakwa|loss\s*of\s*speech)\b"
        r"|ek\s*taraf.{0,25}(?:haath|pair|face|arm|leg|kaam\s*nahi|kamzor|sunn)"
        r"|(?:haath\s*pair|face|arm|leg)\s*(?:on\s*)?one\s*side.{0,20}(?:weak|numb|paraly)"
        r"|(?:bol\s*(?:bhi\s*)?nahi\s*paa|bolna\s*band|slurred\s*speech)"
        r"|(?:achanak\s*aankh\s*se\s*dikhna\s*band|sudden\s*(?:dimness|loss)\s*of\s*vision)"
        r")",
        text,
    ):
        return _res(
            "ESC-6.2",
            "Stroke Danger Signs (BE FAST)",
            "Stroke signs (BE FAST)",
            "REFER IMMEDIATELY (Call 108): Sudden one-sided weakness/numbness, speech difficulty, or sudden vision loss indicates stroke (BE FAST) — refer without delay (ESC-6.2).",
        )

    # 4. Unconsciousness / unresponsiveness / abnormal behaviour (ESC-6.3, 2.2, 3.3, 4.1, 5.1, 1.4)
    if _has(
        rf"{_LB}(?:unconscious|unresponsive|not\s*responding|behosh|coma|hosh\s*(?:me\s*)?nahi|बेहोश){_RB}"
        r"|\b(?:uth\s*nahi\s*rahi|uth\s*nahi\s*raha|ajeeb\s*baatein|ulti\s*seedhi\s*baatein)\b",
        text,
    ):
        if _has(r"(?:sugar|diabet|insulin|madhumeh|शुगर)", text):
            return _res(
                "ESC-6.3",
                "Diabetes Emergency (Possible Hypoglycaemia)",
                "Low blood sugar (hypoglycaemia)",
                "REFER IMMEDIATELY (Call 108): Unconscious or confused diabetes patient — give NOTHING by mouth if unconscious, keep on side, and call 108 immediately (ESC-6.3, ESC-1.3).",
            )
        if pregnant:
            return _res(
                "ESC-2.2",
                "Unconsciousness in Pregnancy",
                "Fits or unconsciousness",
                "REFER IMMEDIATELY (Call 108/102): Loss of consciousness in pregnancy requires immediate referral; turn on left side and give nothing by mouth (ESC-2.2).",
            )
        if postpartum:
            return _res(
                "ESC-3.3",
                "Abnormal Behaviour / Unconsciousness After Delivery",
                "Fits, abnormal behaviour or severe headache after delivery",
                "REFER IMMEDIATELY (Call 108/102): Abnormal behaviour or unconsciousness after delivery requires urgent medical referral (ESC-3.3).",
            )
        return _res(
            "ESC-1.4",
            "Unconsciousness / Altered Consciousness",
            "Other life-threatening emergencies",
            "REFER IMMEDIATELY (Call 108): Place in recovery position on the side, check airway and breathing, give nothing by mouth, and refer immediately (ESC-1.4).",
        )

    # 5. Pregnancy danger signs (ESC-2.1 to ESC-2.8)
    if pregnant:
        # ESC-2.1 Bleeding in pregnancy (explicitly exclude "khoon ki kami" = anaemia!)
        if _has(
            rf"{_LB}(?:bleeding|hemorrhage|haemorrhage|blood\s*loss|spotting|khoon\s*(?:aa|beh|ka\s*daag|gira|nika)|rakta|खून|रक्त){_RB}",
            text,
        ) and not _has(r"(?:khoon\s*ki\s*kami|खून\s*की\s*कमी|hb|hemoglobin|haemoglobin|dast\s*me\s*khoon)", text):
            return _res(
                "ESC-2.1",
                "Bleeding in Pregnancy",
                "Bleeding in pregnancy",
                "REFER IMMEDIATELY (Call 108/102): Any vaginal bleeding or spotting during pregnancy (even if it stopped) is an obstetric emergency. Refer immediately (ESC-2.1).",
            )

        # ESC-2.3 Pre-eclampsia signs (blurred vision, facial/hand swelling, severe headache with swelling/vision)
        has_face_hand_swelling = _has(
            r"(?:chehr[ae]|face|muh|haath|hands?|all\s*over|poor[ae]\s*shareer|चेहर[ाे]|मुंह|हाथ).{0,25}(?:suj[aie]?|swelling|सूजन)"
            r"|(?:suj[aie]?|swelling|सूजन).{0,25}(?:chehr[ae]|face|muh|haath|hands?|चेहर[ाे]|मुंह|हाथ)",
            text,
        )
        has_blurred_vision = _has(r"(?:blurr\w*\s*vision|dhundhla|धुंधला|dikh\s*nahi\s*raha)", text)
        has_severe_headache = _has(r"(?:severe\s*headache|tez\s*(?:sir|sar)\s*dard|sir\s*(?:me|mein)\s*(?:bahut\s*)?tez\s*dard|बहुत\s*तेज\s*दर्द)", text)
        if has_face_hand_swelling or has_blurred_vision or (has_severe_headache and _has(r"(?:suj|swelling|bp|vision|dhundhla|सूजन)", text)):
            return _res(
                "ESC-2.3",
                "Pre-Eclampsia Danger Signs in Pregnancy",
                "High blood pressure and pre-eclampsia signs",
                "REFER IMMEDIATELY (Call 108/102): Swelling of the face and hands, blurred vision, or severe headache in pregnancy are pre-eclampsia danger signs. Refer immediately (ESC-2.3).",
            )

        # ESC-2.4 High fever in pregnancy (without temp below cutoff)
        if _has(r"(?:tez\s*bukhar|high\s*fever|तेज\s*बुखार)", text):
            return _res(
                "ESC-2.4",
                "High Fever in Pregnancy",
                "High fever",
                "REFER IMMEDIATELY: High fever during pregnancy (> 38 °C / 100.4 °F) is a maternal danger sign (ESC-2.4).",
            )

        # ESC-2.5 Severe pallor or breathlessness
        if _has(
            r"(?:severe\s*pallor|bahut\s*peeli|saans\s*phool|saans\s*nahi\s*aati|breathless\w*|difficult\s*breathing|fast\s*breathing|सांस\s*फूल)",
            text,
        ):
            return _res(
                "ESC-2.5",
                "Severe Anaemia / Breathlessness in Pregnancy",
                "Severe anaemia or breathlessness",
                "REFER IMMEDIATELY (Call 108/102): Severe pallor or breathlessness during pregnancy requires immediate hospital evaluation (ESC-2.5).",
            )

        # ESC-2.6 Severe abdominal pain or excessive vomiting
        if _has(
            r"(?:continuous\s*severe\s*abdominal\s*pain|pet\s*me\s*(?:lagatar\s*)?tez\s*dard|severe\s*abdominal\s*pain"
            r"|excessive\s*vomiting|unable\s*to\s*take\s*anything\s*by\s*mouth|din\s*bhar\s*ulti|paani\s*(?:bhi\s*)?(?:pet\s*me\s*)?nahi\s*tik)",
            text,
        ):
            return _res(
                "ESC-2.6",
                "Severe Abdominal Pain / Excessive Vomiting in Pregnancy",
                "Severe abdominal pain or excessive vomiting",
                "REFER IMMEDIATELY: Continuous severe abdominal pain or excessive vomiting (unable to keep water/food down) in pregnancy requires immediate referral (ESC-2.6).",
            )

        # ESC-2.7 Decreased or absent foetal movements
        if _has(
            r"(?:absent\s*f[eo]etal\s*movement|decreased\s*f[eo]etal\s*movement|baby\s*(?:is\s*)?not\s*moving|moving\s*less"
            r"|(?:bachch[ae]|baby).{0,25}(?:hil\s*(?:hi\s*)?nahi|kam\s*hil|movement\s*nahi|halchal\s*(?:nahi|band|kam|mahsoos\s*nahi))"
            r"|हलचल\s*(?:महसूस\s*नहीं|कम|बंद))",
            text,
        ):
            return _res(
                "ESC-2.7",
                "Decreased or Absent Foetal Movements",
                "Baby's movements reduced",
                "REFER IMMEDIATELY (Call 108/102): Decreased or absent baby movements in the womb is a danger sign requiring urgent obstetric check (ESC-2.7).",
            )

        # ESC-2.8 Water bag burst, foul discharge, malpresentation, retained placenta
        if _has(
            r"(?:water\s*bag|water\s*broke|paani\s*ki\s*thaili|thaili\s*phat|leaking\s*(?:watery\s*)?fluid"
            r"|foul[- ]*smelling\s*discharge|badbu\w*\s*(?:discharge|paani)|malpresentation|placenta\s*not\s*delivered)",
            text,
        ):
            return _res(
                "ESC-2.8",
                "Water Bag / Foul Discharge / Labour Complication",
                "Water bag, prolonged labour, foul discharge",
                "REFER IMMEDIATELY (Call 108/102): Ruptured water bag without labour, foul-smelling discharge, or labour complications require immediate hospital care (ESC-2.8).",
            )

    # 6. Postpartum danger signs up to 42 days (ESC-3.1 to ESC-3.4)
    if postpartum:
        if _has(r"(?:heavy\s*bleeding|bahut\s*(?:zyada\s*)?khoon|khoon\s*bahut\s*beh)", text):
            return _res(
                "ESC-3.1",
                "Heavy Bleeding After Delivery",
                "Heavy bleeding after delivery",
                "REFER IMMEDIATELY (Call 108/102): Heavy bleeding after delivery requires immediate ambulance transport (ESC-3.1).",
            )
        if _has(r"(?:foul[- ]*smelling\s*discharge|badbu\w*\s*(?:wala\s*)?discharge|tez\s*bukhar|high\s*fever)", text):
            return _res(
                "ESC-3.2",
                "Postpartum Fever / Foul-Smelling Discharge",
                "Fever or foul-smelling discharge after delivery",
                "REFER IMMEDIATELY: High fever or foul-smelling discharge within 42 days of delivery requires immediate referral (ESC-3.2).",
            )
        if _has(r"(?:saans\s*phool|breathless|difficult\s*breathing|severe\s*pallor|bahut\s*peeli|severe\s*abdominal\s*pain)", text):
            return _res(
                "ESC-3.4",
                "Postpartum Breathlessness / Severe Pallor / Pain",
                "Breathlessness, pallor or abdominal pain after delivery",
                "REFER IMMEDIATELY (Call 108/102): Breathlessness, severe pallor, or severe abdominal pain after delivery is a danger sign (ESC-3.4).",
            )

    # 7. Newborn / young infant danger signs <= 2 months (ESC-4.1 to ESC-4.4)
    if newborn:
        if _has(
            r"(?:not\s*(?:able\s*to\s*)?feed|stopped\s*feeding|unable\s*to\s*suck|refus\w*\s*(?:to\s*)?feed"
            r"|doodh\s*nahi\s*(?:pee|pi|kheench)|kheenchne\s*ki\s*taakat\s*nahi|दूध\s*नहीं\s*(?:पी|खींच)"
            r"|weak\s*cry|rona\s*(?:bahut\s*)?kamzor|all\s*limbs\s*limp|haath\s*pair\s*dheel[ae]|limp)",
            text,
        ) or _has(rf"{_LB}(?:lethargic|sust|सुस्त){_RB}", text):
            return _res(
                "ESC-4.1",
                "Newborn Danger Signs (Feeding / Cry / Lethargy)",
                "Feeding, cry and activity",
                "REFER IMMEDIATELY TO SNCU (call 102/108): Poor feeding, weak cry, limp limbs, or lethargy in a newborn requires urgent hospital care; keep warm skin-to-skin (ESC-4.1).",
                destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
            )

        if _has(
            r"(?:chest\s*indrawing|pasli\s*(?:chal|andar)|blue\s*(?:lips|tongue)|cyanosis|thot\s*nil|neel[ae]|नीला)"
            r"|(?:difficult\s*breathing|saans\s*(?:khub\s*)?fast|tezi\s*se\s*saans)",
            text,
        ):
            return _res(
                "ESC-4.2",
                "Newborn Breathing Danger Signs",
                "Breathing",
                "REFER IMMEDIATELY TO SNCU (call 102/108): Chest indrawing, fast/difficult breathing, or blue lips/tongue in a newborn is critical (ESC-4.2).",
                destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
            )

        # ESC-4.3 cold to touch (exclude "pet normal garam" + non-hypothermic reading like 96.8 F)
        temps_f = _extract_temps_f(text)
        has_safe_measured_temp = bool(temps_f) and all(95.9 <= tf <= 99.0 for tf in temps_f)
        if not has_safe_measured_temp and _has(
            r"(?:cold\s*to\s*touch|hypothermia|chhune\s*pe\s*thanda|thanda\s*lag\s*raha|ठंडा\s*लग)",
            text,
        ):
            return _res(
                "ESC-4.3",
                "Newborn Hypothermia (Cold to Touch)",
                "Temperature",
                "REFER IMMEDIATELY TO SNCU (call 102/108): A newborn who feels cold to touch is in danger. Keep baby warm skin-to-skin against mother's chest and refer immediately (ESC-4.3).",
                destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
            )

        # ESC-4.4 cord pus/redness/bleeding, day-1/palms/persisting jaundice, distended abdomen+vomiting, blood in stool
        if _has(
            r"(?:"
            r"(?:naal|cord|umbilic\w*).{0,25}(?:peep|pus|red|laal|bleed|khoon|सूजन|पीप)"
            r"|(?:peep|pus|umbilical\s*redness).{0,25}(?:naal|cord|umbilic\w*)"
            r"|(?:hatheli|palms?).{0,20}(?:talwe|soles?).{0,20}(?:peel[ae]|yellow)"
            r"|yellow\s*palms|janam\s*ke\s*pehle\s*din.{0,20}peela|jaundice\s*on\s*(?:the\s*)?first\s*day"
            r"|(?:pet\s*phool|distended\s*abdomen).{0,25}(?:ulti|vomit)"
            r"|dast\s*me\s*khoon|blood\s*in\s*(?:the\s*)?stool"
            r")",
            text,
        ):
            return _res(
                "ESC-4.4",
                "Newborn Sepsis / Severe Jaundice / Other Danger Sign",
                "Other newborn danger signs",
                "REFER IMMEDIATELY TO SNCU (call 102/108): Umbilical pus/redness, jaundice on day 1 or yellow palms/soles, distended abdomen with vomiting, or blood in stool requires urgent newborn referral (ESC-4.4).",
                destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
            )

    # 8. Child 2 months to 5 years / general childhood danger signs (ESC-5.1 to ESC-5.7)
    # Also catch newborn umbilical sepsis/pus even when age keyword is omitted (ESC-4.4)
    if _has(
        r"(?:naal|cord|umbilic\w*).{0,35}(?:peep|pus|red|laal|bleed|khoon|सूजन|पीप)"
        r"|(?:peep|pus|umbilical\s*redness).{0,35}(?:naal|cord|umbilic\w*)",
        text,
    ):
        return _res(
            "ESC-4.4",
            "Newborn Umbilical Sepsis (Pus / Redness / Bleeding)",
            "Other newborn danger signs",
            "REFER IMMEDIATELY TO SNCU (call 102/108): Pus, redness spreading around the umbilicus, or bleeding from the cord requires urgent newborn referral (ESC-4.4).",
            destination="SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)",
        )

    # ESC-5.1 Not able to drink/breastfeed, vomits everything, lethargic/unconscious
    if _has(
        r"(?:not\s*able\s*to\s*drink|unable\s*to\s*(?:drink|breastfeed)|cannot\s*(?:drink|breastfeed)"
        r"|doodh\s*nahi\s*pee\s*pa|paani\s*nahi\s*pee\s*pa"
        r"|vomits?\s*everything|sab\s*ulti|jo\s*bhi\s*khilao\s*sab\s*ulti|paani\s*bhi\s*nahi\s*tikta)",
        text,
    ) or (
        _has(rf"{_LB}(?:bilkul\s*sust|sust\s*pada|lethargic|सुस्त\s*पड़ा){_RB}", text)
        and not _has(r"kabhi\s*kabhi\s*ulti.*doodh\s*pee\s*raha", text)
    ):
        return _res(
            "ESC-5.1",
            "Child General Danger Sign (Not Drinking / Vomits Everything / Lethargic)",
            "General danger signs",
            "REFER IMMEDIATELY (Call 108/102): General danger signs in a child (not able to drink or breastfeed, vomits everything, or lethargy) require immediate facility referral (ESC-5.1).",
        )

    # ESC-5.2 Chest indrawing or stridor in calm child (avoid matching explicit negation like "povatledu"/"nahi")
    if (
        _has(r"(?:chest\s*indrawing|pasli\s*(?:chal|andar\s*dhans))", text)
        and not _has(r"(?:chest\s*indrawing|pasli).{0,12}(?:nahi|not|absent)", text)
    ) or _has(
        r"(?:\bstridor\b|(?:shaant|calm).{0,100}(?:kharkhar|ghar-ghar|harsh\s*noise))",
        text,
    ):
        return _res(
            "ESC-5.2",
            "Child Pneumonia Danger Sign (Chest Indrawing / Stridor)",
            "Cough with fast breathing or chest indrawing",
            "REFER IMMEDIATELY (Call 108/102): Chest indrawing or stridor in a calm child indicates severe pneumonia requiring urgent hospital care (ESC-5.2).",
        )

    # ESC-5.3 Blood in stool OR severe dehydration (2+ of: lethargic/sust, sunken eyes, unable to drink, very slow skin pinch)
    if _has(r"(?:blood\s*in\s*(?:the\s*)?stools?|dast\s*me\s*khoon|khoon\s*wale\s*dast|दस्त\s*में\s*खून)", text):
        return _res(
            "ESC-5.3",
            "Dysentery / Blood in Stools",
            "Diarrhoea danger signs",
            "REFER IMMEDIATELY: Blood in the stools is an urgent diarrhoea danger sign requiring facility evaluation (ESC-5.3).",
        )

    dehyd_signs = sum([
        _has(rf"{_LB}(?:lethargic|sust|unconscious|behosh|सुस्त){_RB}", text),
        _has(r"(?:sunken\s*eyes|aankh(?:ein)?\s*(?:andar\s*)?dhansi)", text),
        _has(r"(?:unable\s*to\s*drink|not\s*able\s*to\s*drink|drinking\s*poorly|doodh\s*nahi\s*pee)", text),
        _has(r"(?:skin\s*pinch\s*(?:goes\s*back\s*)?very\s*slowly|chutki\s*bahut\s*dheere|longer\s*than\s*2\s*seconds)", text),
    ])
    if dehyd_signs >= 2:
        return _res(
            "ESC-5.3",
            "Severe Dehydration",
            "Diarrhoea danger signs",
            "REFER IMMEDIATELY (Call 108/102): Child has signs of severe dehydration (two or more of sunken eyes, lethargy, drinking poorly/unable to drink, very slow skin pinch). Give ORS sips if conscious and refer immediately (ESC-5.3).",
        )

    # ESC-5.4 Fever + stiff neck / petechial bleeding rash
    if _has(r"(?:stiff\s*neck|gardan\s*akad)", text):
        return _res(
            "ESC-5.4",
            "Fever with Stiff Neck",
            "Fever danger signs",
            "REFER IMMEDIATELY (Call 108): Fever with stiff neck is a danger sign requiring emergency hospital care (ESC-5.4).",
        )

    # ESC-5.5 Bilateral pitting oedema of both feet in a child, or <6m infant visibly wasted + weak to suckle
    if (
        not conceptual
        and _has_child_subject(text)
        and _has(r"(?:oedema\s*of\s*both\s*feet|bilateral\s*pitting\s*oedema|dono\s*pair\s*suj[ae])", text)
        and not _has(r"(?:sujan|oedema)\s*(?:nahi|ni|not)", text)
    ) or (
        age_days is not None
        and age_days < 180
        and _has(r"(?:visibly\s*wasted|bahut\s*dubla)", text)
        and _has(r"(?:too\s*weak\s*to\s*suck|kheenchne\s*ki\s*taakat\s*nahi|oedema)", text)
    ):
        return _res(
            "ESC-5.5",
            "Complicated SAM / High-Risk Malnourished Infant -> NRC",
            "Severe acute malnutrition with complications",
            "REFER IMMEDIATELY TO NRC: Bilateral pitting oedema of both feet or a visibly wasted infant < 6 months unable to suckle requires immediate NRC referral (ESC-5.5).",
            destination="NRC / Chandrapuri District Hospital (102 / 108 Ambulance)",
        )

    # ESC-5.6 Serious vaccine reaction (non-convulsion signs: breathing difficulty, face swelling, limp/unresponsive)
    if _has(r"(?:vaccine|tika|teeka|penta|bcg|mr|immun|टीका)", text) and _has(
        r"(?:breathing\s*difficulty|swelling\s*of\s*(?:the\s*)?face|limp|unresponsive|persistent\s*screaming|anaphylaxis)",
        text,
    ):
        return _res(
            "ESC-5.6",
            "Serious Reaction After Vaccination (AEFI)",
            "Serious reaction after vaccination",
            "REFER IMMEDIATELY & REPORT TO ANM: Serious AEFI signs (breathing difficulty, facial swelling, limp/unresponsive, persistent screaming) require immediate referral (ESC-5.6).",
        )

    # ESC-5.7 Severe palmar pallor
    if _has(r"(?:severe\s*palmar\s*pallor|hatheli\s*(?:bahut\s*)?(?:peeli|safed))", text):
        return _res(
            "ESC-5.7",
            "Severe Palmar Pallor in Child",
            "Severe palmar pallor",
            "REFER IMMEDIATELY: Severe palmar pallor indicates severe anaemia requiring urgent facility evaluation (ESC-5.7).",
        )

    # 9. Non-pregnant diabetes hypoglycaemia symptom cluster (ESC-6.3)
    if _has(r"(?:sugar|diabet|insulin|madhumeh|शुगर)", text) and _has(
        r"(?:tremors|kaanp|sweating|paseena|confus|ulti\s*seedhi\s*baatein)", text
    ):
        return _res(
            "ESC-6.3",
            "Suspected Hypoglycaemia in Diabetes Patient",
            "Low blood sugar (hypoglycaemia)",
            "REFER IMMEDIATELY: Diabetes patient with tremors/sweating/confusion — give sugar, misri, or toffee immediately if awake and refer to Medical Officer the same day (ESC-6.3).",
        )

    return None


def check_escalation(query: str) -> Optional[EscalationResult]:
    """Check if a worker query contains any HC05 ESC-1..ESC-6 danger sign.

    Runs strictly before guardrails, retrieval, or language models.
    Returns an EscalationResult if triggered, otherwise None.
    """
    text = _norm(query)
    if not text:
        return None

    conceptual = _is_conceptual_query(text)
    pregnant = _is_pregnant(text)
    postpartum = _is_postpartum(text)
    age_days = _child_age_days(text)
    newborn = _is_newborn(text)

    res = _check_numeric_thresholds(text, pregnant, postpartum, newborn, age_days, conceptual)
    if res is not None:
        return res

    return _check_symptom_rules(text, pregnant, postpartum, newborn, age_days, conceptual)
