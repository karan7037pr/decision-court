"""A lasting list of who filed a case, for the site owner.

Trials themselves live in memory (trials.py). This small SQLite file keeps only
the visitor's name, the question and the outcome, so it survives a restart.
The visitor's answers are never saved here.
"""

import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, TypedDict

Status = Literal["running", "finished", "stopped"]


class CaseRow(TypedDict):
    id: str
    filed_at: str   # ISO 8601, UTC
    name: str
    motion: str
    status: Status
    ruling: str | None     # "for" / "against", once finished
    decision: str | None   # the judge's one-sentence decision


class CaseLog:
    def __init__(self, path: str) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path)
        self._db.row_factory = sqlite3.Row
        with self._db:
            self._db.execute("""
                CREATE TABLE IF NOT EXISTS cases (
                    id TEXT PRIMARY KEY, filed_at TEXT NOT NULL, name TEXT NOT NULL,
                    motion TEXT NOT NULL, status TEXT NOT NULL, ruling TEXT, decision TEXT
                )""")
            # Trials do not survive a restart, so nothing can still be running now.
            self._db.execute("UPDATE cases SET status = 'stopped' WHERE status = 'running'")

    def filed(self, case_id: str, name: str, motion: str) -> None:
        with self._db:
            self._db.execute(
                "INSERT INTO cases (id, filed_at, name, motion, status) VALUES (?, ?, ?, ?, 'running')",
                (case_id, datetime.now(UTC).isoformat(timespec="seconds"), name, motion),
            )

    def finished(self, case_id: str, ruling: str, decision: str) -> None:
        with self._db:
            self._db.execute(
                "UPDATE cases SET status = 'finished', ruling = ?, decision = ? WHERE id = ?",
                (ruling, decision, case_id),
            )

    def stopped(self, case_id: str) -> None:
        with self._db:
            self._db.execute("UPDATE cases SET status = 'stopped' WHERE id = ?", (case_id,))

    def newest(self, limit: int = 500) -> list[CaseRow]:
        rows = self._db.execute("SELECT * FROM cases ORDER BY filed_at DESC, rowid DESC LIMIT ?", (limit,))
        return [CaseRow(**row) for row in rows]

    def close(self) -> None:
        self._db.close()
