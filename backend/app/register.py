"""Household register loader (HC05 CSV + synthetic fallback) & VIS-1..VIS-6 daily visit engine."""

from __future__ import annotations

import csv
import io
import json
import random
import re
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple


# Fixed evaluation reference date per VIS-1.1 ("today" = Monday 2026-10-26)
REFERENCE_TODAY = date(2026, 10, 26)

# VIS-1.3 & VIS-5.1 constants
UPCOMING_HORIZON_DAYS = 6
GRACE_DAYS = 28
FOLLOWUP_INTERVAL_DAYS = 30
TD2_GAP_DAYS = 28
VACCINE_LIST_AGE_TO_DAYS = 2554
HBNC_AGE_TO_DAYS = 42
MUAC_AGE_FROM_DAYS = 184
MUAC_AGE_TO_DAYS = 1824

PREGNANCY_HB_BELOW_GDL = 7.0
SYSTOLIC_AT_OR_ABOVE = 140
DIASTOLIC_AT_OR_ABOVE = 90
MUAC_BELOW_CM = 11.5

# VIS-2.1 ANC check-up windows (days since LMP)
ANC_WINDOWS: Dict[int, Tuple[int, int]] = {
    1: (0, 84),
    2: (98, 182),
    3: (196, 238),
    4: (252, 280),
}

# VIS-3.1 complete child vaccination schedule:
# (canonical_code, due_from_age_days, not_after_age_days_or_None, previous_dose_code_or_None, min_gap_days)
VACCINE_SCHEDULE: List[Tuple[str, int, Optional[int], Optional[str], int]] = [
    ("BCG", 0, 365, None, 0),
    ("HepB-0", 0, 0, None, 0),
    ("OPV-0", 0, 15, None, 0),
    ("OPV-1", 42, 1825, None, 0),
    ("OPV-2", 70, 1825, "OPV-1", 28),
    ("OPV-3", 98, 1825, "OPV-2", 28),
    ("Penta-1", 42, 365, None, 0),
    ("Penta-2", 70, 365, "Penta-1", 28),
    ("Penta-3", 98, 365, "Penta-2", 28),
    ("RVV-1", 42, 365, None, 0),
    ("RVV-2", 70, 365, "RVV-1", 28),
    ("RVV-3", 98, 365, "RVV-2", 28),
    ("fIPV-1", 42, 365, None, 0),
    ("fIPV-2", 98, 365, "fIPV-1", 56),
    ("fIPV-3", 276, 729, "fIPV-2", 56),
    ("PCV-1", 42, 365, None, 0),
    ("PCV-2", 98, 729, "PCV-1", 60),
    ("PCV-B", 276, 729, "PCV-2", 60),
    ("MR-1", 276, 1825, None, 0),
    ("MR-2", 490, 1825, "MR-1", 28),
    ("OPV-B", 490, 1825, "OPV-3", 180),
    ("DPT-B1", 490, 2554, "Penta-3", 180),
    ("DPT-B2", 1827, 2554, "DPT-B1", 0),
]

# VIS-4.1 HBNC schedules by delivery place
HBNC_HOME_DAYS = [1, 3, 7, 14, 21, 28, 42]
HBNC_INSTITUTION_DAYS = [3, 7, 14, 21, 28, 42]

TIME_SLOTS = [
    "08:30 AM", "09:15 AM", "10:00 AM", "10:45 AM", "11:30 AM",
    "12:15 PM", "02:00 PM", "03:00 PM", "04:00 PM",
]

VILLAGES = ["Kondapur", "Rampur", "Bhurban", "Malkapur", "Narsapur", "Shamirpet"]
FIRST_NAMES_F = [
    "Lakshmi", "Savitri", "Anita", "Meena", "Padma", "Kavitha", "Sunita", "Radha",
    "Geeta", "Sujatha", "Swapna", "Jyothi", "Vijaya", "Anjali", "Deepa", "Mamatha",
]
FIRST_NAMES_M = [
    "Srinivas", "Ramesh", "Narsimha", "Venkatesh", "Suresh", "Mahesh", "Rajesh",
    "Prakash", "Raju", "Kiran", "Santosh", "Mohan", "Aarav", "Karthik", "Vamsi",
]
LAST_NAMES = [
    "Reddy", "Sharma", "Bai", "Naidu", "Goud", "Rao", "Patel", "Yadav", "Verma", "Devi",
]


def find_hc05_data_dir(hint_dir: Optional[Path] = None) -> Optional[Path]:
    """Locate the HC05 data directory containing household_register.csv, if present."""
    candidates: List[Path] = []
    if hint_dir is not None:
        candidates.append(hint_dir)
    here = Path(__file__).resolve()
    for parent in list(here.parents)[:5]:
        candidates.append(parent / "H5_Frontline_Health_Worker_Companion" / "H5_Frontline_Health_Worker_Companion" / "data")
        candidates.append(parent / "H5_Frontline_Health_Worker_Companion" / "data")
        candidates.append(parent / "data")
    for cand in candidates:
        if (cand / "household_register.csv").exists():
            return cand
    return None


def _normalise_code(code: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (code or "").strip().lower())


def _parse_date(raw: Optional[str]) -> Optional[date]:
    s = (raw or "").strip()
    if not s:
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def _parse_float(raw: Optional[str]) -> Optional[float]:
    s = (raw or "").strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_bp(raw: Optional[str]) -> Optional[Tuple[int, int]]:
    """Parse systolic/diastolic BP; ignore blank or 0/0 placeholder readings (VIS-1.4)."""
    m = re.search(r"(\d+)\s*/\s*(\d+)", raw or "")
    if not m:
        return None
    sys_val = int(m.group(1))
    dia_val = int(m.group(2))
    if sys_val <= 0 or dia_val <= 0:
        return None
    return sys_val, dia_val


def _parse_dates_list(raw: Optional[str]) -> List[date]:
    out: List[date] = []
    for part in (raw or "").split(";"):
        dt = _parse_date(part)
        if dt is not None:
            out.append(dt)
    out.sort()
    return out


def _parse_int_set(raw: Optional[str]) -> Set[int]:
    out: Set[int] = set()
    for part in (raw or "").split(";"):
        s = part.strip()
        if s.isdigit():
            out.add(int(s))
    return out


def _parse_dated_codes(raw: Optional[str], alias_tt_to_td: bool = False) -> Dict[str, date]:
    """Parse semicolon-separated CODE:YYYY-MM-DD pairs keeping earliest date on duplicates."""
    parsed: Dict[str, date] = {}
    for entry in (raw or "").split(";"):
        entry = entry.strip()
        if not entry or ":" not in entry:
            continue
        code_part, date_part = entry.split(":", 1)
        norm = _normalise_code(code_part)
        dt = _parse_date(date_part)
        if not norm or dt is None:
            continue
        if alias_tt_to_td:
            if norm == "tt1":
                norm = "td1"
            elif norm == "tt2":
                norm = "td2"
            elif norm in {"ttbst", "ttbooster", "tdbooster"}:
                norm = "tdbst"
        if norm not in parsed or dt < parsed[norm]:
            parsed[norm] = dt
    return parsed


def _classify_with_grace(
    due_dt: date,
    today: date = REFERENCE_TODAY,
    grace_days: int = GRACE_DAYS,
    horizon_days: int = UPCOMING_HORIZON_DAYS,
) -> Optional[str]:
    """Classify a standard due date under VIS-1.2 / VIS-1.3 (+6d horizon, +28d grace)."""
    horizon_dt = today + timedelta(days=horizon_days)
    if due_dt > horizon_dt:
        return None
    if due_dt > today:
        return "due_this_week"
    if (today - due_dt).days <= grace_days:
        return "due_today"
    return "overdue"


def _evaluate_member_high_risk(row: Dict[str, str], today: date = REFERENCE_TODAY) -> Tuple[bool, List[str]]:
    """Evaluate VIS-5.1 high-risk criteria for a raw register member."""
    reasons: List[str] = []
    preg_risk = False
    dob = _parse_date(row.get("dob"))
    age_days = (today - dob).days if dob is not None else None

    if (row.get("pregnant") or "").strip().upper() == "Y":
        hb = _parse_float(row.get("last_hb_gdl"))
        if hb is not None and hb < PREGNANCY_HB_BELOW_GDL:
            preg_risk = True
            reasons.append(f"Hb {hb:.1f} g/dL (< 7.0)")
        anc_bp = _parse_bp(row.get("last_anc_bp"))
        if anc_bp is not None and (anc_bp[0] >= SYSTOLIC_AT_OR_ABOVE or anc_bp[1] >= DIASTOLIC_AT_OR_ABOVE):
            preg_risk = True
            reasons.append(f"ANC BP {anc_bp[0]}/{anc_bp[1]}")

    if age_days is not None and 0 <= age_days <= HBNC_AGE_TO_DAYS:
        reasons.append(f"Newborn ({age_days}d)")

    if age_days is not None and MUAC_AGE_FROM_DAYS <= age_days <= MUAC_AGE_TO_DAYS:
        muac = _parse_float(row.get("last_muac_cm"))
        if muac is not None and muac < MUAC_BELOW_CM:
            reasons.append(f"MUAC {muac:.1f} cm (< 11.5)")
        if (row.get("bilateral_pitting_oedema") or "").strip().upper() == "Y":
            reasons.append("Bilateral pitting oedema")

    ncd = (row.get("ncd_condition") or "").strip().upper()
    if ncd:
        ncd_bp = _parse_bp(row.get("last_bp_reading"))
        if ncd_bp is not None and (ncd_bp[0] >= SYSTOLIC_AT_OR_ABOVE or ncd_bp[1] >= DIASTOLIC_AT_OR_ABOVE):
            reasons.append(f"NCD BP {ncd_bp[0]}/{ncd_bp[1]}")

    is_high_risk = preg_risk or len(reasons) > 0
    return is_high_risk, reasons


def evaluate_member_vis_items(row: Dict[str, str], today: date = REFERENCE_TODAY) -> List[Dict[str, Any]]:
    """Compute all VIS-1..VIS-6 items for a single register row on `today`."""
    member_id = (row.get("member_id") or "").strip()
    if not member_id:
        return []

    horizon_dt = today + timedelta(days=UPCOMING_HORIZON_DAYS)
    dob = _parse_date(row.get("dob"))
    age_days = (today - dob).days if dob is not None else None
    is_high_risk, risk_reasons = _evaluate_member_high_risk(row, today=today)

    raw_items: List[Tuple[str, str, date]] = []

    # ---- VIS-2: Pregnant women (ANC, Td, HRP-followup) ----
    if (row.get("pregnant") or "").strip().upper() == "Y":
        lmp = _parse_date(row.get("lmp_date"))
        anc_dates = _parse_dates_list(row.get("anc_visit_dates"))
        next_anc = len(anc_dates) + 1
        if lmp is not None and next_anc in ANC_WINDOWS:
            opens_d, closes_d = ANC_WINDOWS[next_anc]
            due_dt = lmp + timedelta(days=opens_d)
            close_dt = lmp + timedelta(days=closes_d)
            if due_dt <= horizon_dt:
                if due_dt > today:
                    status = "due_this_week"
                elif today <= close_dt:
                    status = "due_today"
                else:
                    status = "overdue"
                raw_items.append((f"ANC-{next_anc}", status, due_dt))

        # VIS-2.2 Td in pregnancy (listed only once first ANC check-up is recorded)
        if anc_dates:
            first_anc_dt = anc_dates[0]
            td_doses = _parse_dated_codes(row.get("td_doses"), alias_tt_to_td=True)
            booster_eligible = (row.get("td_booster_eligible") or "").strip().upper() == "Y"
            if booster_eligible:
                if "tdbst" not in td_doses:
                    st = _classify_with_grace(first_anc_dt, today=today)
                    if st is not None:
                        raw_items.append(("Td-BST", st, first_anc_dt))
            else:
                if "td1" not in td_doses:
                    st = _classify_with_grace(first_anc_dt, today=today)
                    if st is not None:
                        raw_items.append(("Td-1", st, first_anc_dt))
                elif "td2" not in td_doses:
                    td2_due = td_doses["td1"] + timedelta(days=TD2_GAP_DAYS)
                    st = _classify_with_grace(td2_due, today=today)
                    if st is not None:
                        raw_items.append(("Td-2", st, td2_due))

        # VIS-2.3 High-risk pregnancy follow-up
        hb = _parse_float(row.get("last_hb_gdl"))
        anc_bp = _parse_bp(row.get("last_anc_bp"))
        if (hb is not None and hb < PREGNANCY_HB_BELOW_GDL) or (
            anc_bp is not None and (anc_bp[0] >= SYSTOLIC_AT_OR_ABOVE or anc_bp[1] >= DIASTOLIC_AT_OR_ABOVE)
        ):
            raw_items.append(("HRP-followup", "due_today", today))

    # ---- VIS-3: Child vaccines (0 to 2554 days) ----
    if dob is not None and age_days is not None and 0 <= age_days <= VACCINE_LIST_AGE_TO_DAYS:
        got_vax = _parse_dated_codes(row.get("child_vaccines"))
        for code, due_age, not_after_age, prev_code, min_gap in VACCINE_SCHEDULE:
            norm_code = _normalise_code(code)
            if norm_code in got_vax:
                continue
            effective_not_after = not_after_age if not_after_age is not None else VACCINE_LIST_AGE_TO_DAYS
            if age_days > effective_not_after:
                continue
            due_dt = dob + timedelta(days=due_age)
            if prev_code is not None:
                prev_norm = _normalise_code(prev_code)
                if prev_norm not in got_vax:
                    continue
                gap_dt = got_vax[prev_norm] + timedelta(days=min_gap)
                if gap_dt > due_dt:
                    due_dt = gap_dt
            not_after_dt = dob + timedelta(days=effective_not_after)
            if due_dt > not_after_dt or due_dt > horizon_dt:
                continue
            if due_dt > today:
                status = "due_this_week"
            elif (today - due_dt).days > GRACE_DAYS or today >= not_after_dt:
                status = "overdue"
            else:
                status = "due_today"
            raw_items.append((code, status, due_dt))

    # ---- VIS-4: Newborns 0..42 days (HBNC-D<day>) ----
    if dob is not None and age_days is not None and 0 <= age_days <= HBNC_AGE_TO_DAYS:
        pod = (row.get("place_of_delivery") or "").strip().lower()
        hbnc_days = HBNC_HOME_DAYS if pod == "home" else HBNC_INSTITUTION_DAYS
        done_days = _parse_int_set(row.get("hbnc_visits_done"))
        sched_dates = [(d, dob + timedelta(days=d - 1)) for d in hbnc_days]
        on_or_before = [(d, dt) for d, dt in sched_dates if dt <= today]
        if on_or_before and on_or_before[-1][0] not in done_days:
            d, dt = on_or_before[-1]
            status = "overdue" if dt < today else "due_today"
            raw_items.append((f"HBNC-D{d}", status, dt))
        else:
            after_today = [(d, dt) for d, dt in sched_dates if dt > today]
            if after_today:
                d, dt = after_today[0]
                if dt <= horizon_dt and d not in done_days:
                    raw_items.append((f"HBNC-D{d}", "due_this_week", dt))

    # ---- VIS-5.2: MUAC check (children 178..1824 days) ----
    if dob is not None and age_days is not None and (MUAC_AGE_FROM_DAYS - UPCOMING_HORIZON_DAYS) <= age_days <= MUAC_AGE_TO_DAYS:
        last_muac_dt = _parse_date(row.get("last_muac_date"))
        muac_due = (last_muac_dt + timedelta(days=FOLLOWUP_INTERVAL_DAYS)) if last_muac_dt is not None else (dob + timedelta(days=MUAC_AGE_FROM_DAYS))
        st = _classify_with_grace(muac_due, today=today)
        if st is not None:
            raw_items.append(("MUAC-check", st, muac_due))

    # ---- VIS-5.3: NCD follow-up ----
    ncd_raw = (row.get("ncd_condition") or "").strip().upper()
    if ncd_raw:
        ncd_tokens = {tok.strip() for tok in re.split(r"[+,;/\s]+", ncd_raw) if tok.strip()}
        if "HTN" in ncd_tokens:
            last_bp_dt = _parse_date(row.get("last_bp_check_date"))
            if last_bp_dt is None:
                raw_items.append(("BP-followup", "overdue", today))
            else:
                bp_due = last_bp_dt + timedelta(days=FOLLOWUP_INTERVAL_DAYS)
                st = _classify_with_grace(bp_due, today=today)
                if st is not None:
                    raw_items.append(("BP-followup", st, bp_due))
        if "DM" in ncd_tokens:
            last_sugar_dt = _parse_date(row.get("last_sugar_check_date"))
            if last_sugar_dt is None:
                raw_items.append(("Sugar-followup", "overdue", today))
            else:
                sugar_due = last_sugar_dt + timedelta(days=FOLLOWUP_INTERVAL_DAYS)
                st = _classify_with_grace(sugar_due, today=today)
                if st is not None:
                    raw_items.append(("Sugar-followup", st, sugar_due))

    # ---- VIS-6.1: Assign priority 1/2/3 and deduplicate by (member_id, due_item) ----
    deduped: Dict[str, Dict[str, Any]] = {}
    for due_item, status, due_dt in raw_items:
        if status == "due_this_week":
            vis_priority = 3
        elif is_high_risk:
            vis_priority = 1
        else:
            vis_priority = 2

        candidate = {
            "member_id": member_id,
            "due_item": due_item,
            "priority": vis_priority,
            "status": status,
            "due_date": due_dt.isoformat(),
            "is_high_risk": is_high_risk,
            "risk_reasons": risk_reasons,
        }
        prev = deduped.get(due_item)
        if prev is None or candidate["priority"] < prev["priority"]:
            deduped[due_item] = candidate

    return list(deduped.values())


def _vis_item_to_ui_type(due_item: str) -> str:
    if due_item.startswith(("ANC-", "Td-", "HRP-")):
        return "ANC Checkup"
    if due_item.startswith("HBNC-"):
        return "Newborn Check"
    if due_item == "MUAC-check":
        return "Growth Monitoring"
    if due_item == "BP-followup":
        return "BP Check"
    if due_item == "Sugar-followup":
        return "Diabetes Follow-up"
    return "Immunisation"


def _load_hc05_households(hc05_data_dir: Path, today: date = REFERENCE_TODAY) -> List[Dict[str, Any]]:
    """Load the 500 HC05 households & 2,234 members into backend household structures."""
    hh_meta: Dict[str, Dict[str, str]] = {}
    hh_csv = hc05_data_dir / "households.csv"
    if hh_csv.exists():
        with open(hh_csv, encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                hh_meta[row["household_id"].strip()] = row

    grouped_rows: Dict[str, List[Dict[str, str]]] = {}
    with open(hc05_data_dir / "household_register.csv", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            grouped_rows.setdefault(row["household_id"].strip(), []).append(row)

    ordered_hh_ids = list(hh_meta.keys()) + [hid for hid in grouped_rows if hid not in hh_meta]
    households: List[Dict[str, Any]] = []

    for hh_id in ordered_hh_ids:
        rows = grouped_rows.get(hh_id, [])
        meta = hh_meta.get(hh_id, {})
        head_name = (meta.get("head_name") or (rows[0].get("name") if rows else hh_id)).strip()
        family_name = head_name.split()[-1] if head_name else hh_id
        village = (meta.get("village") or (rows[0].get("village") if rows else "Chandrapuri")).strip()
        house_no = (meta.get("house_no") or hh_id).strip()
        asha_id = (meta.get("asha_id") or (rows[0].get("asha_id") if rows else "")).strip()

        members: List[Dict[str, Any]] = []
        pending_activities: List[str] = []
        hh_high_risk = False
        hh_dates: List[date] = []

        for row in rows:
            dob = _parse_date(row.get("dob"))
            age_days = (today - dob).days if dob is not None else 0
            age_years = max(0, age_days // 365) if dob is not None else 0
            is_preg = (row.get("pregnant") or "").strip().upper() == "Y"
            lmp = _parse_date(row.get("lmp_date"))
            preg_week = max(1, (today - lmp).days // 7) if is_preg and lmp is not None else None
            child_months = (age_days // 30) if age_days < 60 * 30 else None

            ncd_raw = (row.get("ncd_condition") or "").strip().upper()
            chronic: List[str] = []
            if "HTN" in ncd_raw:
                chronic.append("Hypertension")
            if "DM" in ncd_raw:
                chronic.append("Diabetes")

            m_high_risk, m_reasons = _evaluate_member_high_risk(row, today=today)
            if m_high_risk:
                hh_high_risk = True

            member_dates = _parse_dates_list(row.get("anc_visit_dates"))
            for col in ("last_muac_date", "last_bp_check_date", "last_sugar_check_date"):
                dt = _parse_date(row.get(col))
                if dt is not None:
                    member_dates.append(dt)
            member_dates.extend(_parse_dated_codes(row.get("child_vaccines")).values())
            member_dates.extend(_parse_dated_codes(row.get("td_doses"), alias_tt_to_td=True).values())
            last_m_visit = max(member_dates).isoformat() if member_dates else None
            hh_dates.extend(member_dates)

            vis_items = evaluate_member_vis_items(row, today=today)
            for item in vis_items:
                pending_activities.append(f"{item['due_item']} ({item['status'].replace('_', ' ')})")

            sex = (row.get("sex") or "").strip().upper()
            members.append({
                "id": row["member_id"].strip(),
                "name": row["name"].strip(),
                "age": age_years,
                "gender": "Female" if sex == "F" else ("Male" if sex == "M" else "Other"),
                "relation": row.get("relation", "").strip(),
                "isPregnant": is_preg or None,
                "pregnancyWeek": preg_week,
                "childAgeMonths": child_months,
                "chronicDiseases": chronic or None,
                "highRisk": m_high_risk,
                "riskReason": "; ".join(m_reasons) if m_reasons else None,
                "lastVisit": last_m_visit,
                "_hc05_row": dict(row),
            })

        households.append({
            "id": hh_id,
            "familyName": family_name,
            "headName": head_name,
            "village": village,
            "block": "Chandrapuri",
            "houseNumber": house_no,
            "ashaId": asha_id,
            "highRisk": hh_high_risk,
            "lastVisit": max(hh_dates).isoformat() if hh_dates else None,
            "pendingActivities": pending_activities,
            "members": members,
        })

    return households


def generate_500_households(output_path: Optional[Path] = None, seed: int = 42) -> List[Dict[str, Any]]:
    """Generate a deterministic 500-family synthetic household register (fallback when HC05 CSVs absent)."""
    rng = random.Random(seed)
    today = REFERENCE_TODAY
    households: List[Dict[str, Any]] = []

    for idx in range(1, 501):
        hh_id = f"HH-{1000 + idx}"
        family_name = rng.choice(LAST_NAMES)
        village = VILLAGES[(idx - 1) % len(VILLAGES)]
        block = "Gajwel" if village in ("Kondapur", "Rampur", "Malkapur") else "Yadagirigutta"
        house_num = f"{rng.randint(1, 95)}/{rng.choice(['A', 'B', 'C', ''])}".rstrip("/")
        days_since_visit = rng.randint(1, 45)
        last_visit = (today - timedelta(days=days_since_visit)).isoformat()

        members: List[Dict[str, Any]] = []
        pending_activities: List[str] = []
        hh_high_risk = False

        f_age = rng.randint(20, 55)
        is_pregnant = idx % 7 == 0
        preg_week = rng.randint(8, 39) if is_pregnant else None
        f_high_risk = False
        f_risk_reason = None

        if is_pregnant:
            if idx % 21 == 0:
                f_high_risk = True
                f_risk_reason = f"BP 150/96 at week {preg_week}; anaemia (Hb 9.0)"
                pending_activities.append("High-risk ANC checkup due")
            elif preg_week and preg_week >= 34 and idx % 14 == 0:
                f_high_risk = True
                f_risk_reason = f"Previous caesarean; week {preg_week} delivery plan needed"
                pending_activities.append("Birth preparedness & PHC review due")
            else:
                pending_activities.append(f"ANC checkup due (week {preg_week})")

        f_chronic: List[str] = []
        if not is_pregnant and f_age >= 35 and idx % 5 == 0:
            f_chronic.append("Hypertension")
            if days_since_visit > 20:
                pending_activities.append("Monthly BP check due")

        members.append({
            "id": f"P-{1000 + idx}-1",
            "name": f"{rng.choice(FIRST_NAMES_F)} {family_name}",
            "age": f_age,
            "gender": "Female",
            "relation": "Head of family",
            "isPregnant": is_pregnant,
            "pregnancyWeek": preg_week,
            "chronicDiseases": f_chronic or None,
            "highRisk": f_high_risk,
            "riskReason": f_risk_reason,
            "lastVisit": last_visit,
        })
        if f_high_risk:
            hh_high_risk = True

        m_age = f_age + rng.randint(2, 12)
        m_chronic: List[str] = []
        if idx % 6 == 0:
            m_chronic.append("Diabetes")
            if days_since_visit > 21:
                pending_activities.append("Diabetes blood sugar follow-up due")
        elif idx % 9 == 0:
            m_chronic.append("Hypertension")
            if days_since_visit > 21:
                pending_activities.append("BP check for elder due")

        members.append({
            "id": f"P-{1000 + idx}-2",
            "name": f"{rng.choice(FIRST_NAMES_M)} {family_name}",
            "age": m_age,
            "gender": "Male",
            "relation": "Spouse",
            "chronicDiseases": m_chronic or None,
            "lastVisit": last_visit,
        })

        if idx % 2 == 0 or idx % 5 == 0:
            child_months = rng.choice([0, 1, 2, 3, 6, 9, 14, 18, 26, 36])
            c_high_risk = child_months <= 1 or (idx % 18 == 0)
            c_risk_reason = None
            if child_months <= 1:
                c_risk_reason = f"Newborn ({child_months * 30 + 5} days) — HBNC visit due"
                pending_activities.append("Newborn HBNC check due")
            elif idx % 18 == 0:
                c_risk_reason = "Weight-for-age below -2 SD (moderate underweight)"
                pending_activities.append("Growth monitoring overdue")
            elif child_months in (2, 3, 9, 14, 18):
                pending_activities.append(f"Immunisation due ({child_months}m schedule)")

            if c_high_risk:
                hh_high_risk = True

            members.append({
                "id": f"P-{1000 + idx}-3",
                "name": f"{rng.choice(FIRST_NAMES_M if idx % 2 == 0 else FIRST_NAMES_F)} {family_name}",
                "age": max(1, child_months // 12),
                "gender": "Male" if idx % 2 == 0 else "Female",
                "relation": "Child",
                "childAgeMonths": child_months,
                "highRisk": c_high_risk,
                "riskReason": c_risk_reason,
                "lastVisit": last_visit,
            })

        households.append({
            "id": hh_id,
            "familyName": family_name,
            "village": village,
            "block": block,
            "houseNumber": house_num,
            "highRisk": hh_high_risk,
            "lastVisit": last_visit,
            "pendingActivities": pending_activities,
            "members": members,
        })

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(households, indent=2), encoding="utf-8")

    return households


def load_or_create_register(data_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Prefer HC05 CSV register when available, falling back to households_500.json."""
    hc05_dir = find_hc05_data_dir(hint_dir=data_dir)
    if hc05_dir is not None:
        return _load_hc05_households(hc05_dir, today=REFERENCE_TODAY)

    if data_dir is None:
        data_dir = Path(__file__).resolve().parent.parent / "data"
    reg_path = data_dir / "households_500.json"
    if reg_path.exists():
        return json.loads(reg_path.read_text(encoding="utf-8"))
    return generate_500_households(reg_path)


def generate_vis_visit_rows(
    households: Optional[List[Dict[str, Any]]] = None,
    today: date = REFERENCE_TODAY,
) -> List[Dict[str, Any]]:
    """Generate structured HC05 VIS-1..VIS-6 rows across the full register.

    Each row includes: member_id, due_item, priority (1|2|3), status, due_date,
    plus household/patient context needed for UI rendering.
    """
    if households is None:
        households = load_or_create_register()

    dedup: Dict[Tuple[str, str], Dict[str, Any]] = {}
    status_order = {"overdue": 0, "due_today": 1, "due_this_week": 2}

    for hh in households:
        hh_id = hh.get("id", "")
        family_name = hh.get("familyName", hh_id)
        village = hh.get("village", "")
        for member in hh.get("members", []):
            raw_row = member.get("_hc05_row")
            if not isinstance(raw_row, dict):
                continue
            items = evaluate_member_vis_items(raw_row, today=today)
            for item in items:
                key = (item["member_id"], item["due_item"])
                enriched = {
                    "member_id": item["member_id"],
                    "due_item": item["due_item"],
                    "priority": item["priority"],
                    "status": item["status"],
                    "due_date": item["due_date"],
                    "household_id": hh_id,
                    "family_name": family_name,
                    "village": village,
                    "patient_name": member.get("name", item["member_id"]),
                    "is_high_risk": item["is_high_risk"],
                    "risk_reasons": item["risk_reasons"],
                }
                existing = dedup.get(key)
                if existing is None or enriched["priority"] < existing["priority"]:
                    dedup[key] = enriched

    rows = list(dedup.values())
    rows.sort(
        key=lambda r: (
            r["priority"],
            status_order.get(r["status"], 9),
            r["due_date"],
            r["village"],
            r["member_id"],
            r["due_item"],
        )
    )
    return rows


def format_vis_list_csv(rows: List[Dict[str, Any]]) -> str:
    """Serialize VIS rows to UTF-8 CSV with columns member_id,due_item,priority,status,due_date."""
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(["member_id", "due_item", "priority", "status", "due_date"])
    for r in rows:
        writer.writerow([r["member_id"], r["due_item"], int(r["priority"]), r["status"], r["due_date"]])
    return buf.getvalue()


def generate_daily_visits(
    households: List[Dict[str, Any]],
    limit: Optional[int] = 20,
    today: date = REFERENCE_TODAY,
) -> List[Dict[str, Any]]:
    """Generate prioritised daily visits with both Visit UI compatibility and HC05 VIS fields."""
    has_hc05 = any(
        isinstance(m.get("_hc05_row"), dict)
        for hh in households
        for m in hh.get("members", [])
    )

    if has_hc05:
        vis_rows = generate_vis_visit_rows(households, today=today)
        ui_priority_map = {1: "high", 2: "medium", 3: "low"}
        visits: List[Dict[str, Any]] = []
        for idx, r in enumerate(vis_rows):
            ui_type = _vis_item_to_ui_type(r["due_item"])
            status_label = r["status"].replace("_", " ")
            visit_obj: Dict[str, Any] = {
                # Existing Visit UI fields (services/api.ts, app/(tabs)/visits.tsx)
                "id": f"V-{r['member_id']}-{r['due_item']}",
                "householdId": r["household_id"],
                "householdName": f"{r['family_name']} ({r['household_id']})",
                "village": r["village"],
                "patientName": r["patient_name"],
                "type": ui_type,
                "priority": ui_priority_map[r["priority"]],
                "time": TIME_SLOTS[idx % len(TIME_SLOTS)],
                "completed": False,
                "notes": f"{r['due_item']} · {status_label} (due {r['due_date']})",
                # HC05 VIS-1..VIS-6 structured fields
                "member_id": r["member_id"],
                "due_item": r["due_item"],
                "vis_priority": r["priority"],
                "status": r["status"],
                "due_date": r["due_date"],
            }
            if r["priority"] == 1 and r["risk_reasons"]:
                visit_obj["dangerSigns"] = r["risk_reasons"]
            visits.append(visit_obj)

        return visits if limit is None else visits[:limit]

    # Legacy synthetic fallback when households_500.json is used without HC05 CSVs
    fallback_visits: List[Dict[str, Any]] = []
    priority_rank = {"high": 0, "medium": 1, "low": 2}
    vis_prio_from_str = {"high": 1, "medium": 2, "low": 3}

    for hh in households:
        for member in hh.get("members", []):
            visit_type = None
            priority = "low"
            notes = ""
            due_item = "General-followup"

            if member.get("isPregnant"):
                visit_type = "ANC Checkup"
                due_item = "ANC-1"
                if member.get("highRisk") or (member.get("pregnancyWeek") or 0) >= 34:
                    priority = "high"
                    due_item = "HRP-followup"
                    notes = member.get("riskReason") or f"Week {member.get('pregnancyWeek')} ANC review"
                else:
                    priority = "medium"
                    notes = f"Routine ANC week {member.get('pregnancyWeek')}"
            elif member.get("childAgeMonths") is not None:
                m = member["childAgeMonths"]
                if m <= 1:
                    visit_type = "Newborn Check"
                    due_item = "HBNC-D7"
                    priority = "high"
                    notes = member.get("riskReason") or "HBNC postnatal check"
                elif member.get("highRisk"):
                    visit_type = "Growth Monitoring"
                    due_item = "MUAC-check"
                    priority = "high"
                    notes = member.get("riskReason") or "Malnutrition follow-up"
                elif m in (2, 3, 9, 14, 18):
                    visit_type = "Immunisation"
                    due_item = "Penta-1"
                    priority = "medium"
                    notes = f"Due for {m}-month immunisation"
            elif member.get("chronicDiseases"):
                diseases = member["chronicDiseases"]
                visit_type = "Diabetes Follow-up" if "Diabetes" in diseases else "BP Check"
                due_item = "Sugar-followup" if "Diabetes" in diseases else "BP-followup"
                priority = "medium"
                notes = f"Monthly {', '.join(diseases)} follow-up"

            if visit_type:
                fallback_visits.append({
                    "id": f"V-{member['id']}",
                    "householdId": hh["id"],
                    "householdName": hh["familyName"],
                    "village": hh["village"],
                    "patientName": member["name"],
                    "type": visit_type,
                    "priority": priority,
                    "time": TIME_SLOTS[len(fallback_visits) % len(TIME_SLOTS)],
                    "completed": False,
                    "notes": notes,
                    "member_id": member["id"],
                    "due_item": due_item,
                    "vis_priority": vis_prio_from_str[priority],
                    "status": "due_today",
                    "due_date": today.isoformat(),
                })

    fallback_visits.sort(key=lambda v: (priority_rank[v["priority"]], v["village"], v["patientName"]))
    return fallback_visits if limit is None else fallback_visits[:limit]
