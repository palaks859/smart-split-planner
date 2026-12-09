import os
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import httpx

from backend.app.adapters.cache import AdapterCache
from backend.app.engine.graph import IST, ScheduleEdge


class FlightAdapter:
    """Fetches flight fares via Travelpayouts / Apify with 6s timeout and TTL cache fallback."""

    def __init__(self, cache: AdapterCache, timeout_secs: float = 6.0) -> None:
        self.cache = cache
        self.timeout_secs = timeout_secs
        self.travelpayouts_token = os.getenv("TRAVELPAYOUTS_TOKEN", "").strip()
        self.apify_token = os.getenv("APIFY_TOKEN", "").strip()

    async def fetch_legs(
        self, origin_code: str, dest_code: str, travel_date: datetime
    ) -> List[ScheduleEdge]:
        date_str = travel_date.strftime("%Y-%m-%d")
        cache_key = f"flight:{origin_code}:{dest_code}:{date_str}"

        cached = self.cache.get(cache_key, allow_stale=False)
        if cached:
            payload, freshness, observed_dt = cached
            return self._parse_payload(payload, origin_code, dest_code, travel_date, freshness, observed_dt)

        live_items: Optional[List[Dict[str, Any]]] = None
        if self.travelpayouts_token:
            live_items = await self._query_travelpayouts(origin_code, dest_code, date_str)

        if live_items:
            observed_dt = self.cache.set(cache_key, "flight", live_items, ttl_seconds=900)
            return self._parse_payload(live_items, origin_code, dest_code, travel_date, "live", observed_dt)

        stale = self.cache.get(cache_key, allow_stale=True)
        if stale:
            payload, freshness, observed_dt = stale
            return self._parse_payload(payload, origin_code, dest_code, travel_date, freshness, observed_dt)

        return []

    async def _query_travelpayouts(
        self, origin_code: str, dest_code: str, date_str: str
    ) -> Optional[List[Dict[str, Any]]]:
        url = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
        params = {
            "origin": origin_code,
            "destination": dest_code,
            "departure_at": date_str,
            "currency": "inr",
            "token": self.travelpayouts_token,
            "limit": 5,
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout_secs) as client:
                resp = await client.get(url, params=params)
                resp.raise_for_status()
                data = resp.json().get("data", [])
                return data if isinstance(data, list) else None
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
            dep_iso = item.get("departure_at")
            dep_dt = datetime.fromisoformat(dep_iso).astimezone(IST) if dep_iso else base_day.replace(hour=10, minute=0)
            duration_mins = int(item.get("duration_to") or item.get("duration") or 135)
            arr_dt = dep_dt + timedelta(minutes=duration_mins)
            airline = item.get("airline", "IndiGo")
            flight_no = f"{airline}-{item.get('flight_number', 100 + idx)}"

            edges.append(
                ScheduleEdge(
                    trip_id=f"LIVE-FL-{origin_code}-{dest_code}-{idx}",
                    mode="flight",
                    operator=airline,
                    bus_operator_type=None,
                    service_number=flight_no,
                    origin_code=origin_code,
                    origin_city=item.get("origin_city", origin_code),
                    dest_code=dest_code,
                    dest_city=item.get("dest_city", dest_code),
                    departure_ist=dep_dt,
                    arrival_ist=arr_dt,
                    duration_mins=duration_mins,
                    fare_inr=int(item.get("price", 4500)),
                    travel_class="ECONOMY",
                    quota="General",
                    seat_status="CNF",
                    freshness=freshness,
                    observed_at_ist=observed_dt,
                    booking_url="https://www.goindigo.in/",
                )
            )
        return edges