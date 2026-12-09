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
        url = "https://api.railradar.in/api/v1/trains/between"
        headers = {"X-API-Key": self.api_key}
        params = {"from": origin_code, "to": dest_code, "date": date_str}
        try:
            async with httpx.AsyncClient(timeout=self.timeout_secs) as client:
                resp = await client.get(url, headers=headers, params=params)
                resp.raise_for_status()
                trains = resp.json().get("trains", [])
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
            dep_h, dep_m = map(int, item.get("dep_time", "08:00").split(":"))
            duration_mins = int(item.get("duration_mins", 720))
            dep_dt = base_day.replace(hour=dep_h, minute=dep_m)
            arr_dt = dep_dt + timedelta(minutes=duration_mins)
            train_no = str(item.get("train_number", f"1200{idx}"))
            train_name = item.get("train_name", "Express")

            edges.append(
                ScheduleEdge(
                    trip_id=f"LIVE-TR-{train_no}-{idx}",
                    mode="train",
                    operator="IRCTC",
                    bus_operator_type=None,
                    service_number=f"{train_no} {train_name}",
                    origin_code=origin_code,
                    origin_city=item.get("origin_city", origin_code),
                    dest_code=dest_code,
                    dest_city=item.get("dest_city", dest_code),
                    departure_ist=dep_dt,
                    arrival_ist=arr_dt,
                    duration_mins=duration_mins,
                    fare_inr=int(item.get("fare_inr", 1150)),
                    travel_class=item.get("travel_class", "3A"),
                    quota=item.get("quota", "General"),
                    seat_status=item.get("seat_status", "CNF"),
                    freshness=freshness,
                    observed_at_ist=observed_dt,
                    booking_url="https://www.irctc.co.in/",
                )
            )
        return edges