from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)


def test_health_endpoint_reports_real_timetable() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["trains_loaded"] >= 5000
    assert body["train_stops_loaded"] >= 400000


def test_places_autocomplete_merges_and_ignores_spaces() -> None:
    resp = client.get("/api/places", params={"q": "mathur"})
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) >= 1
    assert items[0]["name"] == "Mathura"
    assert "MTJ" in items[0]["codes"]


def test_search_jhansi_to_mathura_direct_trains() -> None:
    resp = client.post(
        "/api/search",
        json={
            "origin": "Jhansi",
            "destination": "Mathura",
            "travel_date": "2026-12-26",
            "value_of_hour_inr": 100.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["best_route"] is not None
    assert len(body["trains"]) >= 1
    assert all(leg["mode"] == "train" for leg in body["trains"][0]["legs"])


def test_search_banda_to_chennai_split_journeys() -> None:
    resp = client.post(
        "/api/search",
        json={
            "origin": "Banda",
            "destination": "Chennai",
            "travel_date": "2026-12-26",
            "value_of_hour_inr": 100.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["split_journeys"]) >= 1
    first = body["split_journeys"][0]
    assert first["is_split"] is True
    assert len(first["legs"]) >= 2
    assert all(ly["wait_mins"] >= 120 for ly in first["layovers"])