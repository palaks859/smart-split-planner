from fastapi.testclient import TestClient
from backend.app.adapters.cache import AdapterCache
from backend.app.main import app

client = TestClient(app)


def test_health_and_places_autocomplete() -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    places = client.get("/api/places", params={"q": "Bho"})
    assert places.status_code == 200
    data = places.json()
    assert any(p["name"] == "Bhopal" and "BPL" in p["codes"] for p in data)


def test_search_endpoint_returns_dashboard_windows() -> None:
    resp = client.post(
        "/api/search",
        json={
            "origin": "Bhopal",
            "destination": "Chennai",
            "travel_date": "2026-12-20",
            "value_of_hour_inr": 50.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["best_route"] is not None
    assert body["best_route"]["is_split"] is True
    assert len(body["trains"]) >= 1
    assert len(body["flights"]) >= 1
    assert len(body["split_journeys"]) >= 1


def test_search_uses_live_cache_override_when_available() -> None:
    cache = AdapterCache()
    cache.set(
        "flight:BHO:MAA:2026-12-25",
        "flight",
        [{"airline": "IndiGo", "flight_number": 999, "duration_to": 245, "price": 6890}],
        ttl_seconds=900,
    )

    resp = client.post(
        "/api/search",
        json={
            "origin": "Bhopal",
            "destination": "Chennai",
            "travel_date": "2026-12-25",
            "value_of_hour_inr": 600.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["flights"]) >= 1
    assert body["flights"][0]["total_fare_inr"] == 6890
    assert body["flights"][0]["legs"][0]["freshness"] == "live"


def test_crowd_fare_submission() -> None:
    resp = client.post(
        "/api/crowd-fare",
        json={
            "origin_code": "BPL-ISBT",
            "dest_code": "HYD-MGBS",
            "mode": "bus",
            "travel_class": "AC_SLEEPER",
            "reported_fare_inr": 1400,
        },
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "recorded"