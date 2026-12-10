from datetime import datetime
from backend.app.engine.router import SplitJourneyRouter, IST


def test_bhopal_to_chennai_top5_descending_match() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    results = router.find_top_journeys("Bhopal", "Chennai", travel_date, value_of_hour_inr=50.0, top_k=5)
    assert len(results) >= 3
    for i in range(len(results) - 1):
        assert results[i].weighted_cost_score <= results[i + 1].weighted_cost_score
        assert results[i].match_score_pct >= results[i + 1].match_score_pct

    # #1 option at v=50/hr should be a cost-saving split journey
    assert results[0].is_split is True
    assert results[0].total_fare_inr <= 2380


def test_bhopal_to_chennai_direct_flight_wins_when_time_is_expensive() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    journey = router.find_best_journey("Bhopal", "Chennai", travel_date, value_of_hour_inr=600.0)
    assert journey is not None
    assert any(leg.mode == "flight" for leg in journey.legs)
    assert journey.total_duration_mins <= 700


def test_nearest_drop_fallback_for_banda_via_jhansi() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    results = router.find_top_journeys("Bhopal", "Banda", travel_date, value_of_hour_inr=200.0, top_k=5)
    assert len(results) >= 1
    best = results[0]
    assert best.drop_point is not None
    assert best.drop_point.drop_hub_city == "Jhansi"
    assert best.drop_point.road_distance_km == 192.0
    assert best.legs[-1].mode == "road_drop"
