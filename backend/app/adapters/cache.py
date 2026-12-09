import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any, Optional, Tuple

from backend.app.engine.graph import DEFAULT_DB_PATH, IST


class AdapterCache:
    """SQLite-backed TTL cache that tracks exact observation timestamps in IST."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        self._ensure_table()

    def _ensure_table(self) -> None:
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS live_fare_cache (
                    cache_key TEXT PRIMARY KEY,
                    mode TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    observed_at_ist TEXT NOT NULL,
                    ttl_seconds INTEGER NOT NULL
                )
                """
            )
            conn.commit()

    def get(self, cache_key: str, allow_stale: bool = False) -> Optional[Tuple[Any, str, datetime]]:
        """
        Return (payload, freshness_tag, observed_at_ist) or None.
        If age <= ttl_seconds -> freshness_tag = 'live'.
        If age > ttl_seconds and allow_stale=True -> freshness_tag = 'cached'.
        """
        with sqlite3.connect(self.db_path) as conn:
            row = conn.execute(
                "SELECT payload_json, observed_at_ist, ttl_seconds FROM live_fare_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()

        if not row:
            return None

        payload_json, observed_str, ttl_seconds = row
        observed_dt = datetime.fromisoformat(observed_str)
        age_seconds = (datetime.now(IST) - observed_dt).total_seconds()

        if age_seconds <= ttl_seconds:
            return json.loads(payload_json), "live", observed_dt
        if allow_stale:
            return json.loads(payload_json), "cached", observed_dt
        return None

    def set(self, cache_key: str, mode: str, payload: Any, ttl_seconds: int = 900) -> datetime:
        now_ist = datetime.now(IST)
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO live_fare_cache (cache_key, mode, payload_json, observed_at_ist, ttl_seconds)
                VALUES (?, ?, ?, ?, ?)
                """,
                (cache_key, mode, json.dumps(payload), now_ist.isoformat(), ttl_seconds),
            )
            conn.commit()
        return now_ist