import os
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import httpx

from backend.app.adapters.cache import AdapterCache
from backend.app.engine.graph import IST, ScheduleEdge


class TrainAdapter:
    """Fetches train schedules/availability via RailRadar with 6s timeout and TTL cache fallback."""

    def __init__(self, cache: AdapterCache, timeout_secs: float = 6.0) -> None:
        self.cache = cache
        self.timeout_secs = timeout_secs
        self.api_key = os.getenv("RAILRADAR_API_KEY", "").strip()

    async def fetch_legs(
        self, origin_code: str, dest_code: str, travel_date: datetime
    ) -> List[ScheduleEdge]:
        date_str = travel_date.strftime("%Y-%m-%d")
        cache_key = f"train:{origin_code}:{dest_code}:{date_str}"

        cached = self.cache.get(cache_key, allow_stale=False)
        if cached:
            payload, freshness, observed_dt = cached
            return self._parse_payload(payload, origin_code, dest_code, travel_date, freshness, observed_dt)

        live_items: Optional[List[Dict[str, Any]]] = None
        if self.api_key:
            live_items = await self._query_railradar(origin_code, dest_code, date_str)

        if live_items:
            observed_dt = self.cache.set(cache_key, "train", live_items, ttl_seconds=600)
            return self._parse_payload(live_items, origin_code, dest_code, travel_date, "live", observed_dt)

        stale = self.cache.get(cache_key, allow_stale=True)
        if stale:
            payload, freshness, observed_dt = stale
            return self._parse_payload(payload, origin_code, dest_code, travel_date, freshness, observed_dt)

        return []

    async def _query_railradar(
        self, origin_code: str, dest_code: str, date_str: str
    ) -> Optional[List[Dict[str, Any]]]:
        url = f"https://api.railradar.in/v1/trains/between/{origin_code}/{dest_code}"
        headers = {"X-API-Key": self.api_key}
        params = {"date": date_str}
        try:
            async with httpx.AsyncClient(timeout=self.timeout_secs) as client:
                resp = await client.get(url, headers=headers, params=params)
                resp.raise_for_status()
                body = resp.json()
                trains = body.get("data", {}).get("trains", []) if isinstance(body, dict) else []
                return trains if isinstance(trains, list) else None
        except Exception:
            return None

    def _parse_payload(
        self,
        items: List[Dict[str, Any]],
        origin_code: str,
        dest_code: str,
        travel_date: datetime,
        freshness: str,
        observed_dt: datetime,
    ) -> List[ScheduleEdge]:
        edges: List[ScheduleEdge] = []
        base_day = datetime(travel_date.year, travel_date.month, travel_date.day, tzinfo=IST)
        for idx, item in enumerate(items):
            train_info = item.get("train", {}) if isinstance(item.get("train"), dict) else {}
            from_info = item.get("from", {}) if isinstance(item.get("from"), dict) else {}
            to_info = item.get("to", {}) if isinstance(item.get("to"), dict) else {}

            dep_str = from_info.get("departure") or item.get("dep_time") or "08:00"
            try:
                dep_h, dep_m = map(int, str(dep_str).split(":")[:2])
            except Exception:
                dep_h, dep_m = 8, 0

            duration_mins = int(item.get("duration") or item.get("duration_mins") or 720)
            dep_dt = base_day.replace(hour=dep_h, minute=dep_m)
            arr_dt = dep_dt + timedelta(minutes=duration_mins)
            train_no = str(train_info.get("number") or item.get("train_number") or f"1200{idx}")
            train_name = str(train_info.get("name") or item.get("train_name") or "Express")

            distance_km = float(item.get("distance") or 0)
            est_fare = int(item.get("fare_inr") or (max(350, int(distance_km * 1.45)) if distance_km else 1150))

            edges.append(
                ScheduleEdge(
                    trip_id=f"LIVE-TR-{train_no}-{idx}",
                    mode="train",
                    operator="IRCTC",
                    bus_operator_type=None,
                    service_number=f"{train_no} {train_name}",
                    origin_code=origin_code,
                    origin_city=str(from_info.get("city") or item.get("origin_city") or origin_code),
                    dest_code=dest_code,
                    dest_city=str(to_info.get("city") or item.get("dest_city") or dest_code),
                    departure_ist=dep_dt,
                    arrival_ist=arr_dt,
                    duration_mins=duration_mins,
                    fare_inr=est_fare,
                    travel_class=str(item.get("travel_class") or "3A"),
                    quota=str(item.get("quota") or "General"),
                    seat_status=str(item.get("seat_status") or "CNF"),
                    freshness=freshness,
                    observed_at_ist=observed_dt,
                    booking_url="https://www.irctc.co.in/",
                )
            )
        return edges

    async def fetch_delay(self, train_number: str) -> Optional[Dict[str, Any]]:
        """Fetches historical average delay & punctuality stats for a train (6h SQLite cache)."""
        train_no = "".join(ch for ch in str(train_number).split()[0] if ch.isdigit())
        if not train_no:
            return None

        cache_key = f"train_delay:{train_no}"
        cached = self.cache.get(cache_key, allow_stale=False)
        if cached:
            payload, _, _ = cached
            return payload if isinstance(payload, dict) else None

        if not self.api_key:
            return None

        url = f"https://api.railradar.in/v1/trains/{train_no}/delay"
        headers = {"X-API-Key": self.api_key}
        try:
            async with httpx.AsyncClient(timeout=self.timeout_secs) as client:
                resp = await client.get(url, headers=headers)
                resp.raise_for_status()
                body = resp.json()
                data = body.get("data") if isinstance(body, dict) else None
                if isinstance(data, dict):
                    summary = data.get("summary") or {}
                    result = {
                        "train_number": train_no,
                        "avg_arrival_delay_mins": summary.get("averageArrivalDelayMinutes"),
                        "avg_departure_delay_mins": summary.get("averageDepartureDelayMinutes"),
                        "punctuality_pct": summary.get("punctualityPercentage"),
                        "max_delay_station": summary.get("maxDelayStation"),
                    }
                    self.cache.set(cache_key, "train_delay", result, ttl_seconds=21600)
                    return result
        except Exception:
            pass

        stale = self.cache.get(cache_key, allow_stale=True)
        if stale:
            payload, _, _ = stale
            return payload if isinstance(payload, dict) else None
        return None
