"""The only thing kept after a trial: name, question and verdict, for the site owner.

Trials live in memory (trials.py) and are cleared when they end. This small
SQLite file is what remains. Trials that stop without a verdict are not logged.
"""

import sqlite3
from pathlib import Path
from typing import TypedDict


class LoggedVerdict(TypedDict):
    name: str
    question: str
    ruling: str    # "for" / "against"
    verdict: str   # the judge's one-sentence decision


class VerdictLog:
    def __init__(self, path: str) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path)
        self._db.row_factory = sqlite3.Row
        with self._db:
            self._db.execute("""
                CREATE TABLE IF NOT EXISTS verdicts (
                    name TEXT NOT NULL, question TEXT NOT NULL, ruling TEXT NOT NULL, verdict TEXT NOT NULL
                )""")

    def add(self, entry: LoggedVerdict) -> None:
        with self._db:
            self._db.execute("INSERT INTO verdicts VALUES (:name, :question, :ruling, :verdict)", entry)

    def newest(self, limit: int = 500) -> list[LoggedVerdict]:
        rows = self._db.execute("SELECT * FROM verdicts ORDER BY rowid DESC LIMIT ?", (limit,))
        return [LoggedVerdict(**row) for row in rows]

    def close(self) -> None:
        self._db.close()
