from datetime import datetime
from backend.app.engine.graph import IST


def format_freshness_label(
    freshness: str,
    observed_at_ist: datetime,
    now_ist: datetime | None = None,
) -> str:
    """Compute truthful UI badge sub-label from actual IST observation timestamp."""
    if freshness == "scheduled":
        return "check operator"
    if freshness == "estimated":
        return "approx."

    ref_now = now_ist or datetime.now(IST)
    age_mins = max(0, int((ref_now - observed_at_ist).total_seconds() // 60))

    if freshness == "live":
        if age_mins < 1:
            return "updated just now"
        return f"updated {age_mins} min ago"

    # freshness == "cached"
    if age_mins < 60:
        return f"cached {max(1, age_mins)} min ago"
    hours = age_mins // 60
    if hours < 24:
        return f"cached {hours} hr ago"
    days = hours // 24
    return f"cached {days}d ago"