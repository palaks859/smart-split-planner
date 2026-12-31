"""Idempotent seed script for multi-modal bus & connector corridor legs in smart_split.db."""

import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parents[2] / "data" / "smart_split.db"

CORRIDOR_BUS_ROWS = [
    (
        "BUS-SEED-BPL-HYD-AM",
        "bus",
        "Zingbus Plus",
        "Private AC",
        "ZB-401 AC Sleeper",
        "BPL-ISBT",
        "HYD-MGBS",
        "07:30",
        "21:30",
        0,
        840,
        1250,
        "AC_SLEEPER",
        "General",
        "CNF",
        "estimated",
        "https://www.redbus.in/",
    ),
    (
        "BUS-SEED-HYD-MAA-AM",
        "bus",
        "Orange Tours",
        "Private AC",
        "OR-712 Volvo Sleeper",
        "HYD-MGBS",
        "MAA-CMBT",
        "08:00",
        "20:30",
        0,
        750,
        950,
        "AC_SLEEPER",
        "General",
        "CNF",
        "estimated",
        "https://www.redbus.in/",
    ),
    (
        "BUS-SEED-HYD-MAA-PM",
        "bus",
        "SRS Travels",
        "Private AC",
        "SRS-814 Volvo Seater",
        "HYD-MGBS",
        "MAA-CMBT",
        "23:30",
        "12:00",
        1,
        750,
        1050,
        "AC_SEATER",
        "General",
        "CNF",
        "estimated",
        "https://www.redbus.in/",
    ),
    (
        "BUS-SEED-BPL-NGP-AM",
        "bus",
        "Chartered Bus",
        "Private AC",
        "CB-205 Volvo 9600",
        "BPL-ISBT",
        "NGP-GANESH",
        "06:30",
        "13:45",
        0,
        435,
        650,
        "AC_SEATER",
        "General",
        "CNF",
        "estimated",
        "https://www.redbus.in/",
    ),
    (
        "BUS-SEED-NGP-MAA-PM",
        "bus",
        "VRL Travels",
        "Private AC",
        "VRL-908 AC Sleeper",
        "NGP-GANESH",
        "MAA-CMBT",
        "16:30",
        "14:30",
        1,
        1320,
        1450,
        "AC_SLEEPER",
        "General",
        "CNF",
        "estimated",
        "https://www.redbus.in/",
    ),
]


def seed() -> int:
    with sqlite3.connect(DB_PATH) as conn:
        before = conn.total_changes
        conn.executemany(
            """
            INSERT OR IGNORE INTO schedules (
                trip_id, mode, operator, bus_operator_type, service_number,
                origin_code, dest_code, dep_time_ist, arr_time_ist, day_offset,
                duration_mins, base_fare_inr, travel_class, quota, seat_status,
                freshness, booking_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            CORRIDOR_BUS_ROWS,
        )
        conn.commit()
        return conn.total_changes - before


if __name__ == "__main__":
    inserted = seed()
    print(f"Seeded {inserted} new corridor bus schedule row(s) into {DB_PATH}")
