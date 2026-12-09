import asyncio
from datetime import datetime, timedelta

from backend.app.adapters.freshness import format_freshness_label
from backend.app.engine.graph import IST
from data.scripts.refresh_corridors import warm_corridor_caches


def test_dynamic_freshness_labels() -> None:
    now = datetime(2026, 12, 20, 12, 0, tzinfo=IST)

    assert format_freshness_label("live", now, now) == "updated just now"
    assert format_freshness_label("live", now - timedelta(minutes=4), now) == "updated 4 min ago"
    assert format_freshness_label("cached", now - timedelta(minutes=42), now) == "cached 42 min ago"
    assert format_freshness_label("cached", now - timedelta(hours=3), now) == "cached 3 hr ago"
    assert format_freshness_label("scheduled", now, now) == "check operator"
    assert format_freshness_label("estimated", now, now) == "approx."


def test_corridor_cache_warmer_runs_cleanly() -> None:
    summary = asyncio.run(warm_corridor_caches(days_ahead=(1,)))
    assert summary["corridors_checked"] == 6
    assert summary["date_windows_warmed"] == 6