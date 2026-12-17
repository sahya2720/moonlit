"""SQLite persistence layer for Swasthya Saathi (stdlib sqlite3, zero extra deps)."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional


class LocalSQLiteDB:
    def __init__(self, db_path: Optional[Path] = None):
        if db_path is None:
            db_path = Path(__file__).resolve().parent.parent / "data" / "swasthya_saathi.db"
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS custom_households (
                    id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS referrals (
                    id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS visit_logs (
                    id TEXT PRIMARY KEY,
                    household_id TEXT,
                    member_name TEXT,
                    category TEXT,
                    vitals_json TEXT NOT NULL,
                    notes TEXT,
                    danger_flags_json TEXT NOT NULL,
                    completed_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS agent_runs (
                    id TEXT PRIMARY KEY,
                    query TEXT NOT NULL,
                    household_id TEXT,
                    mode TEXT NOT NULL,
                    escalated INTEGER NOT NULL DEFAULT 0,
                    refused INTEGER NOT NULL DEFAULT 0,
                    trace_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    # --- Custom Households ---
    def save_household(self, household: Dict[str, Any]) -> None:
        hh_id = str(household.get("id") or f"HH-CUSTOM-{int(datetime.utcnow().timestamp())}")
        now = datetime.utcnow().isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO custom_households (id, payload, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET payload = excluded.payload
                """,
                (hh_id, json.dumps(household), now),
            )

    def load_custom_households(self) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT payload FROM custom_households ORDER BY created_at DESC"
            ).fetchall()
        return [json.loads(r["payload"]) for r in rows]

    # --- Referrals ---
    def save_referral(self, referral: Dict[str, Any]) -> None:
        ref_id = str(referral["id"])
        status = str(referral.get("status", "queued"))
        created_at = str(referral.get("createdAt") or datetime.utcnow().isoformat())
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO referrals (id, payload, status, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    payload = excluded.payload,
                    status = excluded.status
                """,
                (ref_id, json.dumps(referral), status, created_at),
            )

    def load_referrals(self) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT payload FROM referrals ORDER BY rowid DESC"
            ).fetchall()
        return [json.loads(r["payload"]) for r in rows]

    # --- Visit Vitals & Completion Logs ---
    def save_visit_log(self, log: Dict[str, Any]) -> Dict[str, Any]:
        log_id = str(log.get("id") or f"VLOG-{int(datetime.utcnow().timestamp() * 1000)}")
        completed_at = str(log.get("completedAt") or datetime.utcnow().isoformat())
        record = {
            "id": log_id,
            "householdId": log.get("householdId"),
            "memberName": log.get("memberName"),
            "category": log.get("category", "General"),
            "vitals": log.get("vitals") or {},
            "notes": log.get("notes") or "",
            "dangerFlags": log.get("dangerFlags") or [],
            "completedAt": completed_at,
        }
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO visit_logs (
                    id, household_id, member_name, category,
                    vitals_json, notes, danger_flags_json, completed_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    vitals_json = excluded.vitals_json,
                    notes = excluded.notes,
                    danger_flags_json = excluded.danger_flags_json,
                    completed_at = excluded.completed_at
                """,
                (
                    record["id"],
                    record["householdId"],
                    record["memberName"],
                    record["category"],
                    json.dumps(record["vitals"]),
                    record["notes"],
                    json.dumps(record["dangerFlags"]),
                    record["completedAt"],
                ),
            )
        return record

    def list_visit_logs(self, household_id: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            if household_id:
                rows = conn.execute(
                    "SELECT * FROM visit_logs WHERE household_id = ? ORDER BY completed_at DESC LIMIT ?",
                    (household_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM visit_logs ORDER BY completed_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [
            {
                "id": r["id"],
                "householdId": r["household_id"],
                "memberName": r["member_name"],
                "category": r["category"],
                "vitals": json.loads(r["vitals_json"]),
                "notes": r["notes"],
                "dangerFlags": json.loads(r["danger_flags_json"]),
                "completedAt": r["completed_at"],
            }
            for r in rows
        ]

    # --- Agent Execution Audit Log ---
    def save_agent_run(
        self,
        run_id: str,
        query: str,
        household_id: Optional[str],
        mode: str,
        escalated: bool,
        refused: bool,
        trace: List[Dict[str, Any]],
    ) -> None:
        now = datetime.utcnow().isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO agent_runs (
                    id, query, household_id, mode, escalated, refused, trace_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    query,
                    household_id,
                    mode,
                    1 if escalated else 0,
                    1 if refused else 0,
                    json.dumps(trace),
                    now,
                ),
            )

    def recent_agent_runs(self, limit: int = 20) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "query": r["query"],
                "householdId": r["household_id"],
                "mode": r["mode"],
                "escalated": bool(r["escalated"]),
                "refused": bool(r["refused"]),
                "trace": json.loads(r["trace_json"]),
                "createdAt": r["created_at"],
            }
            for r in rows
        ]

    def stats(self) -> Dict[str, int]:
        with self._connect() as conn:
            return {
                "customHouseholds": conn.execute("SELECT COUNT(*) FROM custom_households").fetchone()[0],
                "referrals": conn.execute("SELECT COUNT(*) FROM referrals").fetchone()[0],
                "visitLogs": conn.execute("SELECT COUNT(*) FROM visit_logs").fetchone()[0],
                "agentRuns": conn.execute("SELECT COUNT(*) FROM agent_runs").fetchone()[0],
            }
