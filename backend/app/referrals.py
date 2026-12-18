"""Offline SMS referral queue & compact <=160-char SMS summary generator."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def build_compact_sms(referral: Dict[str, Any]) -> str:
    """Build a compact <=160 character SMS referral summary for 2G/SMS fallback."""
    name = str(referral.get("patientName", "Patient"))[:22]
    age = referral.get("age")
    age_part = f"({age}y)" if age else ""
    village = str(referral.get("village", ""))[:14]
    reason = str(referral.get("reason", "Urgent referral"))[:45]
    dest = str(referral.get("destination", "PHC/DH"))[:24]
    priority = str(referral.get("priority", "high")).upper()
    sms = f"REF {priority}:{name}{age_part}|{village}|{reason}|->{dest}|ASHA"
    return sms[:160]


class ReferralStore:
    def __init__(self, store_path: Optional[Path] = None):
        if store_path is None:
            store_path = Path(__file__).resolve().parent.parent / "data" / "referrals_queue.json"
        self.store_path = Path(store_path)
        self.referrals: List[Dict[str, Any]] = self._load()

    def _load(self) -> List[Dict[str, Any]]:
        if not self.store_path.exists():
            return []
        try:
            raw = json.loads(self.store_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, ValueError):
            return []
        if not isinstance(raw, list):
            return []
        seen: set[str] = set()
        loaded: List[Dict[str, Any]] = []
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            rid = str(entry.get("id") or "").strip()
            if rid:
                if rid in seen:
                    continue
                seen.add(rid)
            loaded.append(dict(entry))
        return loaded

    def _save(self) -> None:
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.store_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.referrals, indent=2), encoding="utf-8")
        tmp.replace(self.store_path)

    def add(self, referral: Dict[str, Any]) -> Dict[str, Any]:
        item = dict(referral)
        rid = str(item.get("id") or "").strip()
        if not rid:
            raise ValueError("Referral id is required")
        item["id"] = rid
        item.setdefault("createdAt", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
        item["smsSummary"] = build_compact_sms(item)

        for idx, existing in enumerate(self.referrals):
            if existing.get("id") == rid:
                self.referrals[idx] = {**existing, **item}
                self._save()
                return self.referrals[idx]

        self.referrals.insert(0, item)
        self._save()
        return item

    def flush_queued(self) -> Dict[str, Any]:
        """Mark all queued offline referrals as sent/completed when 2G returns."""
        flushed = 0
        for r in self.referrals:
            if r.get("status") == "queued":
                r["status"] = "pending"
                r["smsSentAt"] = datetime.now(timezone.utc).isoformat()
                flushed += 1
        if flushed:
            self._save()
        return {"flushedCount": flushed, "total": len(self.referrals)}
