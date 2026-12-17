"""Offline SMS referral queue & compact <=160-char SMS summary generator."""

from __future__ import annotations

import json
from datetime import datetime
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
    def __init__(self, store_path: Optional[Path] = None, db: Optional[Any] = None):
        if store_path is None:
            store_path = Path(__file__).resolve().parent.parent / "data" / "referrals_queue.json"
        self.store_path = Path(store_path)
        self.db = db
        self.referrals: List[Dict[str, Any]] = self._load()

    def _load(self) -> List[Dict[str, Any]]:
        if self.db is not None:
            db_items = self.db.load_referrals()
            if db_items:
                return db_items
            if self.store_path.exists():
                legacy = json.loads(self.store_path.read_text(encoding="utf-8"))
                for item in reversed(legacy):
                    if item.get("id"):
                        self.db.save_referral(item)
                return legacy
            return []
        if self.store_path.exists():
            return json.loads(self.store_path.read_text(encoding="utf-8"))
        return []

    def _save(self) -> None:
        if self.db is not None:
            for item in self.referrals:
                if item.get("id"):
                    self.db.save_referral(item)
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        self.store_path.write_text(json.dumps(self.referrals, indent=2), encoding="utf-8")

    def add(self, referral: Dict[str, Any]) -> Dict[str, Any]:
        item = dict(referral)
        item.setdefault("createdAt", datetime.utcnow().strftime("%Y-%m-%d"))
        item["smsSummary"] = build_compact_sms(item)
        self.referrals.insert(0, item)
        self._save()
        return item

    def flush_queued(self) -> Dict[str, Any]:
        """Mark all queued offline referrals as sent/completed when 2G returns."""
        flushed = 0
        for r in self.referrals:
            if r.get("status") == "queued":
                r["status"] = "pending"
                r["smsSentAt"] = datetime.utcnow().isoformat()
                flushed += 1
        if flushed:
            self._save()
        return {"flushedCount": flushed, "total": len(self.referrals)}
