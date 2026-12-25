from datetime import datetime

from backend.app.engine.graph import IST, TimeExpandedGraph
from backend.app.engine.router import SplitJourneyRouter


def test_direct_trains_jhansi_to_mathura() -> None:
    graph = TimeExpandedGraph()
    travel_date = datetime(2026, 12, 26, 0, 0, tzinfo=IST)
    edges = graph.query_direct_trains("Jhansi", "Mathura", travel_date)
    assert len(edges) >= 1
    assert all(e.mode == "train" and e.duration_mins > 0 for e in edges)


def test_corridor_split_hubs_banda_to_chennai() -> None:
    graph = TimeExpandedGraph()
    travel_date = datetime(2026, 12, 26, 0, 0, tzinfo=IST)
    edges = graph.query_corridor_train_edges("Banda", "Chennai", travel_date)
    assert len(edges) >= 2
    from_banda = {e.dest_city.lower() for e in edges if e.origin_city.lower() == "banda"}
    to_chennai = {e.origin_city.lower() for e in edges if e.dest_city.lower() == "chennai"}
    assert len(from_banda & to_chennai) >= 1


def test_nearest_connected_hub_fallback() -> None:
    graph = TimeExpandedGraph()
    res = graph.find_nearest_connected_hub("Mathur")
    assert res is not None
    hub_city, drop_opt = res
    assert hub_city
    assert drop_opt.road_distance_km > 0
    assert drop_opt.drive_mins > 0


def test_router_respects_transfer_buffer_for_banda_to_chennai() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 26, 0, 0, tzinfo=IST)
    edges = router.graph.query_corridor_train_edges("Banda", "Chennai", travel_date)
    journeys = router._run_search_on_edges(
        origin_city="Banda",
        dest_city="Chennai",
        travel_date=travel_date,
        all_edges=edges,
        value_of_hour_inr=100.0,
        top_k=5,
        split_only=True,
    )
    assert len(journeys) >= 1
    assert all(ly.wait_mins >= 120 for j in journeys for ly in j.layovers)