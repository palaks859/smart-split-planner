import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DB_PATH = BASE_DIR / "data" / "smart_split.db"
HUBS_JSON = BASE_DIR / "data" / "processed" / "hubs_and_routes.json"

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS places (
    place_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    district TEXT,
    state TEXT NOT NULL,
    place_type TEXT CHECK(place_type IN ('metro', 'city', 'town', 'village')) NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    coverage TEXT CHECK(coverage IN ('Full', 'Partial', 'Map only')) NOT NULL
);

CREATE TABLE IF NOT EXISTS stops (
    stop_code TEXT PRIMARY KEY,
    place_id TEXT NOT NULL,
    city TEXT NOT NULL,
    stop_name TEXT NOT NULL,
    mode TEXT CHECK(mode IN ('rail', 'air', 'bus')) NOT NULL,
    has_scheduled_service INTEGER DEFAULT 1,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    FOREIGN KEY (place_id) REFERENCES places(place_id)
);

CREATE TABLE IF NOT EXISTS nearest_hub_drops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_place_id TEXT NOT NULL,
    hub_stop_code TEXT NOT NULL,
    road_distance_km REAL NOT NULL,
    drive_mins INTEGER NOT NULL,
    rate_per_km_inr REAL DEFAULT 12.0,
    FOREIGN KEY (target_place_id) REFERENCES places(place_id),
    FOREIGN KEY (hub_stop_code) REFERENCES stops(stop_code)
);

CREATE TABLE IF NOT EXISTS schedules (
    trip_id TEXT PRIMARY KEY,
    mode TEXT CHECK(mode IN ('train', 'flight', 'bus')) NOT NULL,
    operator TEXT NOT NULL,
    bus_operator_type TEXT,
    service_number TEXT NOT NULL,
    origin_code TEXT NOT NULL,
    dest_code TEXT NOT NULL,
    dep_time_ist TEXT NOT NULL,
    arr_time_ist TEXT NOT NULL,
    day_offset INTEGER DEFAULT 0,
    duration_mins INTEGER NOT NULL,
    base_fare_inr INTEGER NOT NULL,
    travel_class TEXT,
    quota TEXT DEFAULT 'General',
    seat_status TEXT DEFAULT 'CNF',
    freshness TEXT CHECK(freshness IN ('live', 'cached', 'scheduled', 'estimated')) NOT NULL,
    booking_url TEXT NOT NULL,
    FOREIGN KEY (origin_code) REFERENCES stops(stop_code),
    FOREIGN KEY (dest_code) REFERENCES stops(stop_code)
);

CREATE TABLE IF NOT EXISTS transfer_rules (
    from_mode TEXT NOT NULL,
    to_mode TEXT NOT NULL,
    min_buffer_mins INTEGER NOT NULL,
    night_extra_buffer_mins INTEGER DEFAULT 30,
    PRIMARY KEY (from_mode, to_mode)
);

CREATE TABLE IF NOT EXISTS crowd_fare_reports (
    report_id INTEGER PRIMARY KEY AUTOINCREMENT,
    origin_code TEXT NOT NULL,
    dest_code TEXT NOT NULL,
    mode TEXT NOT NULL,
    travel_class TEXT,
    reported_fare_inr INTEGER NOT NULL,
    reported_status TEXT,
    created_at_ist TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_schedules_od ON schedules(origin_code, dest_code);
CREATE INDEX IF NOT EXISTS idx_stops_city ON stops(city);
CREATE INDEX IF NOT EXISTS idx_places_name ON places(name);
"""


def seed_database(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA_SQL)
    cur = conn.cursor()

    transfer_buffers = [
        ("bus", "train", 180, 45),
        ("bus", "flight", 300, 60),
        ("train", "train", 120, 30),
        ("train", "flight", 240, 45),
        ("flight", "train", 120, 30),
        ("flight", "flight", 120, 30),
        ("bus", "bus", 90, 30),
    ]
    cur.executemany("INSERT OR REPLACE INTO transfer_rules VALUES (?, ?, ?, ?)", transfer_buffers)

    data = json.loads(HUBS_JSON.read_text(encoding="utf-8-sig"))
    for hub in data["hub_cities"]:
        place_id = f"PL-{hub['city'].upper().replace(' ', '_')}"
        cur.execute(
            "INSERT OR REPLACE INTO places VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (place_id, hub["city"], hub["city"], hub["state"], "city", hub["lat"], hub["lon"], hub["coverage"]),
        )
        for code in hub["rail"]:
            cur.execute(
                "INSERT OR REPLACE INTO stops VALUES (?, ?, ?, ?, 'rail', 1, ?, ?)",
                (code, place_id, hub["city"], f"{hub['city']} ({code}) Junction", hub["lat"], hub["lon"]),
            )
        for code in hub["air"]:
            cur.execute(
                "INSERT OR REPLACE INTO stops VALUES (?, ?, ?, ?, 'air', 1, ?, ?)",
                (code, place_id, hub["city"], f"{hub['city']} ({code}) Airport", hub["lat"], hub["lon"]),
            )
        for code in hub["bus"]:
            cur.execute(
                "INSERT OR REPLACE INTO stops VALUES (?, ?, ?, ?, 'bus', 1, ?, ?)",
                (code, place_id, hub["city"], f"{hub['city']} ({code}) Bus Terminal", hub["lat"], hub["lon"]),
            )

    cur.execute(
        "INSERT OR REPLACE INTO places VALUES ('PL-BANDA', 'Banda', 'Banda', 'Uttar Pradesh', 'town', 25.4760, 80.3360, 'Map only')"
    )
    cur.execute(
        "INSERT OR REPLACE INTO nearest_hub_drops (target_place_id, hub_stop_code, road_distance_km, drive_mins, rate_per_km_inr) VALUES ('PL-BANDA', 'VGLJ', 192.0, 240, 12.0)"
    )

    sample_schedules = [
        ("TR-12616", "train", "IRCTC", None, "12616 GT Express", "BPL", "MAS", "18:10", "17:45", 1, 1415, 1680, "3A", "Tatkal", "WL 14", "cached", "https://www.irctc.co.in/"),
        ("FL-6E512", "flight", "IndiGo", None, "6E-512", "BHO", "MAA", "09:15", "13:25", 0, 250, 12400, "ECONOMY", "General", "CNF", "live", "https://www.goindigo.in/"),
        ("BS-IC901", "bus", "InterCity SmartBus", "Private", "IC-901 Volvo 9600", "BPL-ISBT", "HYD-MGBS", "18:30", "08:30", 1, 840, 1350, "AC_SLEEPER", "General", "CNF", "estimated", "https://www.redbus.in/"),
        ("TR-12604", "train", "IRCTC", None, "12604 MAS Express", "HYB", "MAS", "16:45", "05:40", 1, 775, 980, "3A", "General", "CNF", "scheduled", "https://www.irctc.co.in/"),
        ("TR-12724", "train", "IRCTC", None, "12724 Telangana Exp", "BPL", "HYB", "02:15", "17:00", 0, 885, 1120, "3A", "General", "CNF", "scheduled", "https://www.irctc.co.in/"),
        ("FL-6E884", "flight", "IndiGo", None, "6E-884", "HYD", "MAA", "20:10", "21:30", 0, 80, 3150, "ECONOMY", "General", "CNF", "live", "https://www.goindigo.in/"),
    ]
    cur.executemany(
        "INSERT OR REPLACE INTO schedules VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        sample_schedules,
    )
            conn.execute("""
            CREATE TABLE IF NOT EXISTS saved_routes (
                route_id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                label TEXT NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                travel_date TEXT NOT NULL,
                value_of_hour_inr REAL NOT NULL DEFAULT 100.0,
                best_summary_json TEXT,
                created_at_ist TEXT NOT NULL
            )
        """)
        conn.commit()


if __name__ == "__main__":
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as connection:
        seed_database(connection)
    print(f"Initialized SQLite database at: {DB_PATH}")
