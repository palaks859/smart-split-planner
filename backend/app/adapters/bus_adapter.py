import sqlite3
from pathlib import Path
from typing import Dict, Tuple

from backend.app.engine.graph import DEFAULT_DB_PATH


class BusAdapter:
    """Refines bus leg fares using recent crowd_fare_reports in SQLite while preserving Estimated honesty."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path

    def get_crowd_fare_overrides(self) -> Dict[Tuple[str, str], int]:
        """Return average crowd-reported INR fare per (origin_code, dest_code) pair."""
        overrides: Dict[Tuple[str, str], int] = {}
        with sqlite3.connect(self.db_path) as conn:
            rows = conn.execute(
                """
                SELECT origin_code, dest_code, ROUND(AVG(reported_fare_inr))
                FROM crowd_fare_reports
                WHERE LOWER(mode) = 'bus'
                GROUP BY origin_code, dest_code
                """
            ).fetchall()
            for o_code, d_code, avg_fare in rows:
                overrides[(o_code.upper(), d_code.upper())] = int(avg_fare)
        return overrides