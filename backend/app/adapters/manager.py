import asyncio
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from backend.app.adapters.bus_adapter import BusAdapter
from backend.app.adapters.cache import AdapterCache
from backend.app.adapters.flight_adapter import FlightAdapter
from backend.app.adapters.train_adapter import TrainAdapter
from backend.app.engine.graph import DEFAULT_DB_PATH, ScheduleEdge


class AdapterManager:
    """Coordinates live flight, train, and crowd-refined bus adapters with safe fallbacks."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.cache = AdapterCache(db_path=db_path)
        self.flight_adapter = FlightAdapter(cache=self.cache)
        self.train_adapter = TrainAdapter(cache=self.cache)
        self.bus_adapter = BusAdapter(db_path=db_path)

    async def fetch_live_overlay(
        self,
        origin_stops: List[str],
        dest_stops: List[str],
        travel_date: datetime,
        stop_to_city: Dict[str, str],
        stop_to_mode: Optional[Dict[str, str]] = None,
    ) -> List[ScheduleEdge]:
        mode_map = stop_to_mode or {}
        air_origins = [s for s in origin_stops if mode_map.get(s, "air") == "air"][:2]
        air_dests = [s for s in dest_stops if mode_map.get(s, "air") == "air"][:2]
        rail_origins = [s for s in origin_stops if mode_map.get(s, "rail") == "rail"][:2]
        rail_dests = [s for s in dest_stops if mode_map.get(s, "rail") == "rail"][:2]

        tasks = []
        for o_code in air_origins:
            for d_code in air_dests:
                tasks.append(self.flight_adapter.fetch_legs(o_code, d_code, travel_date))
        for o_code in rail_origins:
            for d_code in rail_dests:
                tasks.append(self.train_adapter.fetch_legs(o_code, d_code, travel_date))

        results = await asyncio.gather(*tasks, return_exceptions=True)
        merged: List[ScheduleEdge] = []
        for res in results:
            if isinstance(res, list):
                for edge in res:
                    edge.origin_city = stop_to_city.get(edge.origin_code, edge.origin_city)
                    edge.dest_city = stop_to_city.get(edge.dest_code, edge.dest_city)
                    merged.append(edge)
        return merged

    def apply_bus_crowd_fares(self, edges: List[ScheduleEdge]) -> List[ScheduleEdge]:
        overrides = self.bus_adapter.get_crowd_fare_overrides()
        for edge in edges:
            if edge.mode == "bus":
                key = (edge.origin_code.upper(), edge.dest_code.upper())
                if key in overrides:
                    edge.fare_inr = overrides[key]
        return edges