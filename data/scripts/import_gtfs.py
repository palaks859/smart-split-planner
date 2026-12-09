import argparse
import csv
import math
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parents[2]
DB_PATH = BASE_DIR / "data" / "smart_split.db"


def parse_gtfs_time(time_str: str) -> Tuple[str, int]:
    parts = time_str.strip().split(":")
    hours = int(parts[0])
    minutes = int(parts[1])
    return f"{hours % 24:02d}:{minutes:02d}", hours // 24


def gtfs_time_to_mins(time_str: str) -> int:
    parts = time_str.strip().split(":")
    return int(parts[0]) * 60 + int(parts[1])


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def load_csv(gtfs_dir: Path, filename: str) -> List[Dict[str, str]]:
    file_path = gtfs_dir / filename
    if not file_path.exists():
        raise FileNotFoundError(f"Missing required GTFS file: {file_path}")
    with file_path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def import_gtfs_feed(
    gtfs_dir: Path,
    mode: str,
    operator_name: str,
    booking_url: str,
    bus_operator_type: Optional[str] = None,
) -> None:
    stops_rows = load_csv(gtfs_dir, "stops.txt")
    routes_rows = load_csv(gtfs_dir, "routes.txt")
    trips_rows = load_csv(gtfs_dir, "trips.txt")
    stop_times_rows = load_csv(gtfs_dir, "stop_times.txt")

    route_map = {r["route_id"]: r for r in routes_rows}
    trip_to_route = {t["trip_id"]: t["route_id"] for t in trips_rows}

    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.cursor()
        existing_stops = {
            row[0].upper(): (row[1], row[2], row[3])
            for row in cur.execute("SELECT stop_code, city, lat, lon FROM stops")
        }

        gtfs_stop_coords: Dict[str, Tuple[str, float, float]] = {}
        inserted_stops = 0
        for s in stops_rows:
            code = (s.get("stop_code") or s["stop_id"]).strip().upper()
            name = s["stop_name"].strip()
            lat = float(s.get("stop_lat") or 0.0)
            lon = float(s.get("stop_lon") or 0.0)
            gtfs_stop_coords[s["stop_id"]] = (code, lat, lon)

            if code not in existing_stops:
                city = name.split()[0]
                place_id = f"PL-{city.upper()}"
                cur.execute(
                    "INSERT OR IGNORE INTO places VALUES (?, ?, ?, 'India', 'city', ?, ?, 'Partial')",
                    (place_id, city, city, lat, lon),
                )
                cur.execute(
                    "INSERT OR IGNORE INTO stops VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
                    (code, place_id, city, name, mode, lat, lon),
                )
                existing_stops[code] = (city, lat, lon)
                inserted_stops += 1

        trip_stops: Dict[str, List[Dict[str, str]]] = {}
        for st in stop_times_rows:
            trip_stops.setdefault(st["trip_id"], []).append(st)

        inserted_legs = 0
        rate_per_km = 1.45 if mode == "train" else 1.85
        travel_class = "3A" if mode == "train" else "SEATER"

        for trip_id, seq_list in trip_stops.items():
            if len(seq_list) < 2 or trip_id not in trip_to_route:
                continue
            seq_list.sort(key=lambda x: int(x["stop_sequence"]))
            route = route_map.get(trip_to_route[trip_id], {})
            service_no = (route.get("route_short_name") or route.get("route_long_name") or trip_id).strip()

            origin_st, dest_st = seq_list[0], seq_list[-1]
            if origin_st["stop_id"] not in gtfs_stop_coords or dest_st["stop_id"] not in gtfs_stop_coords:
                continue

            o_code, o_lat, o_lon = gtfs_stop_coords[origin_st["stop_id"]]
            d_code, d_lat, d_lon = gtfs_stop_coords[dest_st["stop_id"]]
            if o_code == d_code:
                continue

            duration_mins = max(30, gtfs_time_to_mins(dest_st["arrival_time"]) - gtfs_time_to_mins(origin_st["departure_time"]))
            dep_ist, _ = parse_gtfs_time(origin_st["departure_time"])
            arr_ist, day_offset = parse_gtfs_time(dest_st["arrival_time"])
            dist_km = max(50.0, haversine_km(o_lat, o_lon, d_lat, d_lon) * 1.2)
            est_fare = int(round(dist_km * rate_per_km / 10.0) * 10)

            cur.execute(
                """
                INSERT OR REPLACE INTO schedules (
                    trip_id, mode, operator, bus_operator_type, service_number,
                    origin_code, dest_code, dep_time_ist, arr_time_ist, day_offset,
                    duration_mins, base_fare_inr, travel_class, quota, seat_status,
                    freshness, booking_url
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'General', 'CNF', 'scheduled', ?)
                """,
                (
                    f"GTFS-{mode.upper()}-{trip_id}",
                    mode,
                    operator_name,
                    bus_operator_type,
                    service_no,
                    o_code,
                    d_code,
                    dep_ist,
                    arr_ist,
                    day_offset,
                    duration_mins,
                    est_fare,
                    travel_class,
                    booking_url,
                ),
            )
            inserted_legs += 1

        conn.commit()
    print(f"GTFS import complete: +{inserted_stops} stops, +{inserted_legs} scheduled legs into {DB_PATH}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Import Indian Railways or State RTC GTFS feed into smart_split.db")
    parser.add_argument("--gtfs-dir", type=Path, required=True)
    parser.add_argument("--mode", choices=["train", "bus"], required=True)
    parser.add_argument("--operator", required=True)
    parser.add_argument("--booking-url", required=True)
    parser.add_argument("--bus-type", default=None)
    args = parser.parse_args()
    import_gtfs_feed(args.gtfs_dir, args.mode, args.operator, args.booking_url, args.bus_type)