import sqlite3
from datetime import datetime
from backend.app.engine.graph import DEFAULT_DB_PATH, IST
from backend.app.engine.router import SplitJourneyRouter


def test_bhopal_to_chennai_top5_descending_match() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    results = router.find_top_journeys("Bhopal", "Chennai", travel_date, value_of_hour_inr=50.0, top_k=5)
    assert len(results) >= 3
    # Verify descending match score and ascending weighted cost
    for i in range(len(results) - 1):
        assert results[i].weighted_cost_score <= results[i + 1].weighted_cost_score
        assert results[i].match_score_pct >= results[i + 1].match_score_pct

    # #1 option at v=50/hr should be the confirmed Bus + Train split journey
    assert results[0].is_split is True
    assert results[0].total_fare_inr in (2330, 2380)


def test_bhopal_to_chennai_direct_flight_wins_when_time_is_expensive() -> None:
    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    journey = router.find_best_journey("Bhopal", "Chennai", travel_date, value_of_hour_inr=600.0)
    assert journey is not None
    assert journey.is_split is False
    assert journey.legs[0].mode == "flight"
    assert journey.legs[0].service_number == "6E-512"


def test_nearest_drop_fallback_for_banda_via_jhansi() -> None:
    # Seed a Bhopal -> Jhansi train leg if not already present so Bhopal -> Banda routes end-to-end
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO schedules VALUES (
                'TR-12137', 'train', 'IRCTC', NULL, '12137 Punjab Mail',
                'BPL', 'VGLJ', '16:40', '21:10', 0, 270, 620,
                '3A', 'General', 'CNF', 'scheduled', 'https://www.irctc.co.in/'
            )
            """
        )
        conn.commit()

    router = SplitJourneyRouter()
    travel_date = datetime(2026, 12, 20, 0, 0, tzinfo=IST)

    results = router.find_top_journeys("Bhopal", "Banda", travel_date, value_of_hour_inr=100.0, top_k=3)
    assert len(results) >= 1
    best = results[0]
    assert best.drop_point is not None
    assert best.drop_point.drop_hub_code == "VGLJ"
    assert best.drop_point.destination_place == "Banda"
    assert best.legs[-1].mode == "road_drop"
    assert best.legs[-1].freshness == "estimated"
