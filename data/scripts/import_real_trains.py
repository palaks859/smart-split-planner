"""Load the real Indian Railways timetable (datameet/railways) into data/smart_split.db.

What it does:
1. Downloads stations.json, trains.json, and schedules.json from datameet/railways if missing.
2. Adds every railway station with valid coordinates (~8,700) as a place + rail stop, attaching
   matching stations to seeded cities (Banda -> BNDA, Jhansi -> JHS, Bhopal -> BPL, etc.).
3. Stores every train (5,208) and stop time (~417k) with overnight day offsets applied:
   arr_min/dep_min = (day - 1) * 1440 + hour * 60 + minute.
4. Removes synthetic train rows from schedules and marks remaining formula flights/buses as 'estimated'.
"""
import argparse
import json
import math
import re
import sqlite3
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parents[2]
DB_PATH = BASE / "data" / "smart_split.db"
RAW_URL = "https://raw.githubusercontent.com/datameet/railways/master/{}"

SUFFIX_WORDS = {
    "JN", "JUNCTION", "CANTT", "CANT", "CANTONMENT",
    "TERMINUS", "TERMINAL", "CITY", "CENTRAL", "DECCAN",
}

SCHEMA = """
DROP TABLE IF EXISTS trains;
DROP TABLE IF EXISTS train_stops;
DROP TABLE IF EXISTS station_stats;
CREATE TABLE trains (
    train_no TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    train_type TEXT,
    zone TEXT,
    distance_km REAL,
    has_sl INTEGER,
    has_3a INTEGER,
    has_2a INTEGER,
    has_1a INTEGER,
    has_cc INTEGER
);
CREATE TABLE train_stops (
    train_no TEXT NOT NULL,
    seq INTEGER NOT NULL,
    station_code TEXT NOT NULL,
    arr_min INTEGER,
    dep_min INTEGER,
    cum_km REAL NOT NULL,
    PRIMARY KEY (train_no, seq)
) WITHOUT ROWID;
CREATE INDEX idx_train_stops_station ON train_stops(station_code);
CREATE TABLE station_stats (
    station_code TEXT PRIMARY KEY,
    n_trains INTEGER NOT NULL
);
"""


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 2 * r * math.asin(math.sqrt(a))


def base_name(raw: str) -> str:
    words = re.sub(r"[^A-Za-z0-9 ]", " ", raw or "").upper().split()
    while len(words) > 1 and words[-1] in SUFFIX_WORDS:
        words.pop()
    return " ".join(w.capitalize() for w in words)


def fetch(src: Path, name: str) -> Path:
    src.mkdir(parents=True, exist_ok=True)
    path = src / name
    if not path.exists():
        print(f"Downloading {name} ...")
        urllib.request.urlretrieve(RAW_URL.format(name), path)
    return path


def parse_t(value, day: int = 1):
    if not value or value == "None":
        return None
    parts = value.split(":")
    h, m = int(parts[0]), int(parts[1])
    return (max(1, int(day or 1)) - 1) * 1440 + h * 60 + m


def main(src: Path) -> None:
    stations = json.load(open(fetch(src, "stations.json"), encoding="utf-8"))["features"]
    trains_meta = {
        f["properties"]["number"]: f["properties"]
        for f in json.load(open(fetch(src, "trains.json"), encoding="utf-8"))["features"]
    }
    rows = json.load(open(fetch(src, "schedules.json"), encoding="utf-8"))

    coords: dict[str, tuple[float, float]] = {}
    st_info: dict[str, dict] = {}
    for feat in stations:
        geom = feat.get("geometry")
        props = feat.get("properties") or {}
        code = (props.get("code") or "").strip().upper()
        if not geom or not code or code.startswith("XX-"):
            continue
        lon, lat = geom["coordinates"][0], geom["coordinates"][1]
        coords[code] = (lat, lon)
        st_info[code] = {
            "name": (props.get("name") or code).strip(),
            "state": props.get("state") or "Unknown",
        }

    # Group schedule rows by train_number
    by_train: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        tno = str(r.get("train_number") or "").strip()
        if tno:
            by_train[tno].append(r)

    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(SCHEMA)

        # Make script idempotent on reruns
        conn.execute("DELETE FROM stops WHERE place_id LIKE 'PL-ST-%'")
        conn.execute("DELETE FROM places WHERE place_id LIKE 'PL-ST-%'")

        seeded = conn.execute("SELECT place_id, name, lat, lon FROM places").fetchall()
        seeded_by_base: dict[str, list[tuple[str, str, float, float]]] = defaultdict(list)
        for pid, name, lat, lon in seeded:
            seeded_by_base[base_name(name)].append((pid, name, lat, lon))

        attach: dict[str, tuple[str, str]] = {}
        new_places = []
        new_stops = []

        for code, info in st_info.items():
            lat, lon = coords[code]
            bname = base_name(info["name"])
            matched = None

            # Match by base name within 25 km
            for pid, cname, plat, plon in seeded_by_base.get(bname, []):
                if haversine_km(lat, lon, plat, plon) <= 25.0:
                    matched = (pid, cname)
                    break

            # Fallback: match any seeded city within 12 km
            if not matched:
                best_d = 12.0
                for pid, cname, plat, plon in seeded:
                    d = haversine_km(lat, lon, plat, plon)
                    if d <= best_d:
                        best_d = d
                        matched = (pid, cname)

            if matched:
                attach[code] = matched
                new_stops.append((code, matched[0], matched[1], f"{info['name']} ({code})", "rail", lat, lon))
            else:
                pid = f"PL-ST-{code}"
                disp_name = bname or info["name"].title()
                new_places.append((pid, disp_name, info["state"], "town", "Partial", lat, lon))
                new_stops.append((code, pid, disp_name, f"{info['name']} ({code})", "rail", lat, lon))

        if new_places:
            conn.executemany(
                "INSERT OR REPLACE INTO places (place_id, name, state, place_type, coverage, lat, lon) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                new_places,
            )

        attached_ids = {v[0] for v in attach.values()}
        conn.executemany(
            "UPDATE places SET coverage = 'Partial' WHERE place_id = ? AND coverage = 'Map only'",
            [(pid,) for pid in attached_ids],
        )
        conn.executemany(
            "INSERT OR REPLACE INTO stops (stop_code, place_id, city, stop_name, mode, lat, lon) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            new_stops,
        )

        # Insert trains and stop sequences with monotonic overnight minutes & cumulative km
        train_rows = []
        stop_rows = []
        station_counts: Counter[str] = Counter()

        for tno, seq_stops in by_train.items():
            seq_stops.sort(key=lambda x: (int(x.get("day") or 1), int(x.get("id") or 0)))
            meta = trains_meta.get(tno, {})

            cum = [0.0]
            pts = [coords.get((s.get("station_code") or "").strip().upper()) for s in seq_stops]
            prev_pt, prev_cum = pts[0], 0.0
            for i in range(1, len(seq_stops)):
                if pts[i] is not None and prev_pt is not None:
                    prev_cum += haversine_km(*prev_pt, *pts[i]) * 1.18
                if pts[i] is not None:
                    prev_pt = pts[i]
                cum.append(prev_cum)

            total_km = float(meta.get("distance") or round(cum[-1], 1))
            train_rows.append((
                tno,
                (meta.get("name") or seq_stops[0].get("train_name") or f"Train {tno}").strip(),
                (meta.get("type") or "").strip(),
                (meta.get("zone") or "").strip(),
                total_km,
                int(bool(meta.get("sleeper"))),
                int(bool(meta.get("third_ac"))),
                int(bool(meta.get("second_ac"))),
                int(bool(meta.get("first_ac"))),
                int(bool(meta.get("chair_car"))),
            ))

            prev_time = None
            for seq, s in enumerate(seq_stops):
                scode = (s.get("station_code") or "").strip().upper()
                day = int(s.get("day") or 1)
                arr_m = parse_t(s.get("arrival"), day)
                dep_m = parse_t(s.get("departure"), day)

                # Guard against midnight wrap inside the same day record
                if arr_m is not None and prev_time is not None:
                    while arr_m < prev_time:
                        arr_m += 1440
                if dep_m is not None and arr_m is not None:
                    while dep_m < arr_m:
                        dep_m += 1440
                elif dep_m is not None and prev_time is not None:
                    while dep_m < prev_time:
                        dep_m += 1440

                prev_time = dep_m if dep_m is not None else (arr_m if arr_m is not None else prev_time)
                stop_rows.append((tno, seq, scode, arr_m, dep_m, round(cum[seq], 1)))
                station_counts[scode] += 1

        conn.executemany(
            "INSERT OR REPLACE INTO trains VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            train_rows,
        )
        conn.executemany(
            "INSERT OR REPLACE INTO train_stops VALUES (?, ?, ?, ?, ?, ?)",
            stop_rows,
        )
        conn.executemany(
            "INSERT OR REPLACE INTO station_stats VALUES (?, ?)",
            station_counts.items(),
        )

        # Clean up synthetic train schedules and label formula flights/buses honestly
        conn.execute("DELETE FROM schedules WHERE mode = 'train'")
        conn.execute(
            "UPDATE schedules SET freshness = 'estimated' WHERE mode IN ('flight', 'bus') AND freshness != 'live'"
        )
        conn.commit()

        p_total = conn.execute("SELECT COUNT(*) FROM places").fetchone()[0]
        s_total = conn.execute("SELECT COUNT(*) FROM stops WHERE mode = 'rail'").fetchone()[0]
        print(
            f"trains={len(train_rows)} train_stops={len(stop_rows)} "
            f"new_places={len(new_places)} attached_to_cities={len(attach)} "
            f"places_total={p_total} rail_stops_total={s_total}"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", type=Path, default=BASE / "data" / "raw")
    args = parser.parse_args()
    main(args.src)