import asyncio
import json
from datetime import datetime, timedelta
from pathlib import Path

from backend.app.engine.graph import DEFAULT_DB_PATH, IST
from backend.app.engine.router import SplitJourneyRouter

BASE_DIR = Path(__file__).resolve().parents[2]
HUBS_JSON = BASE_DIR / "data" / "processed" / "hubs_and_routes.json"


async def warm_corridor_caches(days_ahead: tuple[int, ...] = (1, 3, 7)) -> dict:
    router = SplitJourneyRouter(db_path=DEFAULT_DB_PATH)
    spec = json.loads(HUBS_JSON.read_text(encoding="utf-8-sig"))
    routes = spec.get("test_routes", [])

    now_ist = datetime.now(IST)
    warmed_pairs = 0

    for route in routes:
        origin = route["from"]
        dest = route["to"]
        for offset in days_ahead:
            target_date = (now_ist + timedelta(days=offset)).replace(hour=0, minute=0, second=0, microsecond=0)
            await router.prepare_merged_edges(origin, dest, target_date)
            warmed_pairs += 1

    summary = {
        "refreshed_at_ist": now_ist.isoformat(),
        "corridors_checked": len(routes),
        "date_windows_warmed": warmed_pairs,
    }
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    asyncio.run(warm_corridor_caches())