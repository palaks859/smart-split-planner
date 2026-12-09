import asyncio
from datetime import datetime, timedelta

from backend.app.adapters.bus_adapter import BusAdapter
from backend.app.adapters.cache import AdapterCache
from backend.app.adapters.flight_adapter import FlightAdapter
from backend.app.adapters.manager import AdapterManager
from backend.app.engine.graph import IST


def test_adapter_cache_live_and_stale_degradation() -> None:
    cache = AdapterCache()
    sample = [
        {
            "airline": "IndiGo",
            "flight_number": 999,
            "origin_city": "Bhopal",
            "dest_city": "Chennai",
            "duration_to": 245,
            "price": 6890,
        }
    ]
    cache.set("flight:BHO:MAA:2026-12-25", "flight", sample, ttl_seconds=600)

    # Immediate read must return 'live'
    hit = cache.get("flight:BHO:MAA:2026-12-25", allow_stale=False)
    assert hit is not None
    _, freshness, _ = hit
    assert freshness == "live"

    # Expired TTL read must return None when allow_stale=False, and 'cached' when allow_stale=True
    cache.set("flight:BHO:MAA:2026-12-26", "flight", sample, ttl_seconds=-1)
    assert cache.get("flight:BHO:MAA:2026-12-26", allow_stale=False) is None
    stale_hit = cache.get("flight:BHO:MAA:2026-12-26", allow_stale=True)
    assert stale_hit is not None
    assert stale_hit[1] == "cached"


def test_flight_adapter_reads_cached_entry_without_network() -> None:
    cache = AdapterCache()
    travel_date = datetime(2026, 12, 25, 0, 0, tzinfo=IST)
    adapter = FlightAdapter(cache=cache, timeout_secs=1.0)

    legs = asyncio.run(adapter.fetch_legs("BHO", "MAA", travel_date))
    assert len(legs) == 1
    assert legs[0].freshness == "live"
    assert legs[0].fare_inr == 6890


def test_bus_adapter_reads_crowd_fare_reports() -> None:
    bus = BusAdapter()
    overrides = bus.get_crowd_fare_overrides()
    assert ("BPL-ISBT", "HYD-MGBS") in overrides
    assert overrides[("BPL-ISBT", "HYD-MGBS")] >= 1350


def test_adapter_manager_overlay() -> None:
    mgr = AdapterManager()
    travel_date = datetime(2026, 12, 25, 0, 0, tzinfo=IST)
    overlay = asyncio.run(
        mgr.fetch_live_overlay(["BHO"], ["MAA"], travel_date, {"BHO": "Bhopal", "MAA": "Chennai"})
    )
    assert any(e.mode == "flight" and e.origin_city == "Bhopal" and e.dest_city == "Chennai" for e in overlay)