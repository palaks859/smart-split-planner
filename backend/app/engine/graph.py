import math
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

IST = timezone(timedelta(hours=5, minutes=30))
DEFAULT_DB_PATH = Path(__file__).resolve().parents[3] / "data" / "smart_split.db"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@dataclass
class PlaceRecord:
    place_id: str
    name: str
    state: str
    place_type: str
    lat: float
    lon: float
    coverage: str


@dataclass
class DropOption:
    hub_stop_code: str
    hub_city: str
    road_distance_km: float
    drive_mins: int
    rate_per_km_inr: float


@dataclass
class ScheduleEdge:
    trip_id: str
    mode: str
    operator: str
    bus_operator_type: Optional[str]
    service_number: str
    origin_code: str
    origin_city: str
    dest_code: str
    dest_city: str
    departure_ist: datetime
    arrival_ist: datetime
    duration_mins: int
    fare_inr: int
    travel_class: Optional[str]
    quota: Optional[str]
    seat_status: Optional[str]
    freshness: str
    booking_url: str
    observed_at_ist: Optional[datetime] = None


class TimeExpandedGraph:
    """In-memory time-expanded transit graph with corridor pruning and nearest-drop resolution."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        self.places_by_name: Dict[str, PlaceRecord] = {}
        self.city_to_stops: Dict[str, List[str]] = {}
        self.stop_to_city: Dict[str, str] = {}
        self.stop_to_mode: Dict[str, str] = {}
        self.transfer_rules: Dict[Tuple[str, str], Tuple[int, int]] = {}
        self.drop_options: Dict[str, List[DropOption]] = {}
        self._load_metadata()

    def _load_metadata(self) -> None:
        with sqlite3.connect(self.db_path) as conn:
            for pid, name, state, ptype, lat, lon, cov in conn.execute(
                "SELECT place_id, name, state, place_type, lat, lon, coverage FROM places"
            ):
                self.places_by_name[name.strip().lower()] = PlaceRecord(
                    place_id=pid, name=name, state=state, place_type=ptype, lat=lat, lon=lon, coverage=cov
                )

            try:
                stop_rows = conn.execute("""
                    SELECT s.stop_code, s.city, s.mode
                    FROM stops s
                    LEFT JOIN station_stats ss ON UPPER(ss.station_code) = UPPER(s.stop_code)
                    ORDER BY COALESCE(ss.n_trains, 0) DESC, s.stop_code ASC
                """).fetchall()
            except sqlite3.OperationalError:
                stop_rows = conn.execute("SELECT stop_code, city, mode FROM stops").fetchall()

            for code, city, mode in stop_rows:
                key = city.strip().lower()
                self.city_to_stops.setdefault(key, []).append(code)
                self.stop_to_city[code] = city
                self.stop_to_mode[code] = mode

            for from_m, to_m, min_buf, night_buf in conn.execute(
                "SELECT from_mode, to_mode, min_buffer_mins, night_extra_buffer_mins FROM transfer_rules"
            ):
                self.transfer_rules[(from_m, to_m)] = (min_buf, night_buf)

            for target_pid, hub_code, dist_km, drive_mins, rate in conn.execute(
                "SELECT target_place_id, hub_stop_code, road_distance_km, drive_mins, rate_per_km_inr FROM nearest_hub_drops"
            ):
                hub_city = self.stop_to_city.get(hub_code, hub_code)
                self.drop_options.setdefault(target_pid, []).append(
                    DropOption(
                        hub_stop_code=hub_code,
                        hub_city=hub_city,
                        road_distance_km=float(dist_km),
                        drive_mins=int(drive_mins),
                        rate_per_km_inr=float(rate),
                    )
                )

    def resolve_destination_targets(self, dest_name: str) -> List[Tuple[str, Optional[DropOption], str]]:
        key = dest_name.strip().lower()
        if key not in self.places_by_name and key not in self.city_to_stops:
            nospace = key.replace(" ", "")
            for candidate_key in self.places_by_name:
                if candidate_key.replace(" ", "") == nospace:
                    key = candidate_key
                    break
        place = self.places_by_name.get(key)
        if key in self.city_to_stops:
            cov = place.coverage if place else "Full"
            return [(key, None, cov)]

        if not place:
            return []

        if place.place_id in self.drop_options:
            targets: List[Tuple[str, Optional[DropOption], str]] = []
            for opt in sorted(self.drop_options[place.place_id], key=lambda x: x.road_distance_km):
                targets.append((opt.hub_city.lower(), opt, place.coverage))
            return targets

        for radius_km in (10, 25, 50, 100, 200):
            nearby: List[Tuple[float, PlaceRecord]] = []
            for candidate_key, candidate in self.places_by_name.items():
                if candidate_key not in self.city_to_stops:
                    continue
                dist = haversine_km(place.lat, place.lon, candidate.lat, candidate.lon)
                if dist <= radius_km:
                    nearby.append((dist, candidate))
            if nearby:
                nearby.sort(key=lambda x: x[0])
                best_dist, best_hub = nearby[0]
                road_km = round(best_dist * 1.25, 1)
                drive_mins = max(20, int(round((road_km / 48.0) * 60)))
                hub_code = self.city_to_stops[best_hub.name.lower()][0]
                opt = DropOption(
                    hub_stop_code=hub_code,
                    hub_city=best_hub.name,
                    road_distance_km=road_km,
                    drive_mins=drive_mins,
                    rate_per_km_inr=12.0,
                )
                return [(best_hub.name.lower(), opt, "Map only")]

        return []

    def prune_corridor_hubs(self, origin_lower: str, dest_lower: str, max_hubs: int = 22) -> Set[str]:
        o_place = self.places_by_name.get(origin_lower)
        d_place = self.places_by_name.get(dest_lower)
        if not o_place or not d_place:
            return set(self.city_to_stops.keys())

        direct_km = max(100.0, haversine_km(o_place.lat, o_place.lon, d_place.lat, d_place.lon))
        scored_hubs: List[Tuple[int, float, str]] = []

        for hub_key in self.city_to_stops:
            if hub_key in (origin_lower, dest_lower):
                continue
            h_place = self.places_by_name.get(hub_key)
            if not h_place:
                continue
            detour_km = (
                haversine_km(o_place.lat, o_place.lon, h_place.lat, h_place.lon)
                + haversine_km(h_place.lat, h_place.lon, d_place.lat, d_place.lon)
            )
            if detour_km <= direct_km * 1.45:
                coverage_tier = 0 if h_place.coverage == "Full" else 1
                scored_hubs.append((coverage_tier, detour_km, hub_key))

        scored_hubs.sort(key=lambda x: (x[0], x[1]))
        allowed = {origin_lower, dest_lower}
        allowed.update(h for _, _, h in scored_hubs[:max_hubs])
        return allowed

    def get_required_buffer_mins(self, from_mode: str, to_mode: str, arrival_ist: datetime) -> int:
        base_buf, night_extra = self.transfer_rules.get((from_mode, to_mode), (120, 30))
        is_night_arrival = arrival_ist.hour >= 22 or arrival_ist.hour <= 5
        return base_buf + (night_extra if is_night_arrival else 0)

    def build_edges_for_window(self, travel_date: datetime, window_days: int = 2) -> List[ScheduleEdge]:
        base_day = datetime(travel_date.year, travel_date.month, travel_date.day, tzinfo=IST)
        edges: List[ScheduleEdge] = []

        query = """
            SELECT trip_id, mode, operator, bus_operator_type, service_number,
                   origin_code, dest_code, dep_time_ist, arr_time_ist, day_offset,
                   duration_mins, base_fare_inr, travel_class, quota, seat_status,
                   freshness, booking_url
            FROM schedules
        """
        with sqlite3.connect(self.db_path) as conn:
            rows = conn.execute(query).fetchall()

        for day_idx in range(window_days):
            service_day = base_day + timedelta(days=day_idx)
            for row in rows:
                (
                    trip_id, mode, operator, bus_op_type, service_no,
                    o_code, d_code, dep_str, arr_str, day_offset,
                    duration_mins, fare_inr, travel_class, quota, seat_status,
                    freshness, booking_url,
                ) = row

                dep_h, dep_m = map(int, dep_str.split(":"))
                arr_h, arr_m = map(int, arr_str.split(":"))

                dep_dt = service_day.replace(hour=dep_h, minute=dep_m)
                arr_dt = (service_day + timedelta(days=int(day_offset))).replace(hour=arr_h, minute=arr_m)
                if arr_dt <= dep_dt:
                    arr_dt = dep_dt + timedelta(minutes=int(duration_mins))

                edges.append(
                    ScheduleEdge(
                        trip_id=f"{trip_id}@D{day_idx}",
                        mode=mode,
                        operator=operator,
                        bus_operator_type=bus_op_type,
                        service_number=service_no,
                        origin_code=o_code,
                        origin_city=self.stop_to_city.get(o_code, o_code),
                        dest_code=d_code,
                        dest_city=self.stop_to_city.get(d_code, d_code),
                        departure_ist=dep_dt,
                        arrival_ist=arr_dt,
                        duration_mins=int(duration_mins),
                        fare_inr=int(fare_inr),
                        travel_class=travel_class,
                        quota=quota,
                        seat_status=seat_status,
                        freshness=freshness,
                        booking_url=booking_url,
                    )
                )
        return edges

    def query_direct_trains(
        self,
        origin_city: str,
        dest_city: str,
        travel_date: datetime,
        window_days: int = 2,
        limit: int = 25,
    ) -> List[ScheduleEdge]:
        """Query real direct trains from train_stops where origin appears before destination."""
        o_key = origin_city.strip().lower()
        d_key = dest_city.strip().lower()
        o_stops = [s for s in self.city_to_stops.get(o_key, []) if self.stop_to_mode.get(s) == "rail"]
        d_stops = [s for s in self.city_to_stops.get(d_key, []) if self.stop_to_mode.get(s) == "rail"]
        if not o_stops or not d_stops:
            return []

        o_ph = ",".join("?" for _ in o_stops)
        d_ph = ",".join("?" for _ in d_stops)
        sql = f"""
            SELECT t.train_no, t.name, t.train_type, t.has_3a, t.has_sl,
                   a.station_code, a.dep_min, a.cum_km,
                   b.station_code, b.arr_min, b.cum_km
            FROM train_stops a
            JOIN train_stops b
              ON a.train_no = b.train_no AND a.seq < b.seq
            JOIN trains t
              ON t.train_no = a.train_no
            WHERE a.station_code IN ({o_ph})
              AND b.station_code IN ({d_ph})
              AND a.dep_min IS NOT NULL
              AND b.arr_min IS NOT NULL
              AND b.arr_min > a.dep_min
            ORDER BY (b.arr_min - a.dep_min) ASC
            LIMIT ?
        """
        o_rank = {code: idx for idx, code in enumerate(o_stops)}
        d_rank = {code: idx for idx, code in enumerate(d_stops)}

        with sqlite3.connect(self.db_path) as conn:
            has_table = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='train_stops'"
            ).fetchone()
            if not has_table:
                return []
            raw_rows = conn.execute(sql, (*o_stops, *d_stops, limit * 8)).fetchall()

        best_per_train: Dict[str, Tuple[Tuple[int, int, int], tuple]] = {}
        for row in raw_rows:
            tno = row[0]
            o_code = row[5]
            d_code = row[8]
            dur = int(row[9] - row[6])
            if dur <= 0:
                continue
            # Prefer major terminals (station_stats rank) over suburban halts like MSO/WCN/BBQ.
            d_suburban_penalty = 1 if d_code == "BBQ" else 0
            rank_key = (o_rank.get(o_code, 999), d_suburban_penalty, d_rank.get(d_code, 999), dur)
            prev = best_per_train.get(tno)
            if prev is None or rank_key < prev[0]:
                best_per_train[tno] = (rank_key, row)

        rows = [
            item[1]
            for item in sorted(best_per_train.values(), key=lambda x: (x[1][9] - x[1][6]))[:limit]
        ]

        base_day = datetime(travel_date.year, travel_date.month, travel_date.day, tzinfo=IST)
        edges: List[ScheduleEdge] = []
        for day_idx in range(window_days):
            service_day = base_day + timedelta(days=day_idx)
            for (
                tno, tname, ttype, has_3a, has_sl,
                o_code, dep_min, o_km,
                d_code, arr_min, d_km,
            ) in rows:
                dur = int(arr_min - dep_min)
                if dur <= 0:
                    continue
                dist_km = max(10.0, float(d_km) - float(o_km))
                dep_offset_m = int(dep_min) % 1440
                dep_dt = service_day + timedelta(minutes=dep_offset_m)
                arr_dt = dep_dt + timedelta(minutes=dur)

                if has_3a:
                    travel_class = "3A"
                    fare = int(round((280 + dist_km * 1.15) / 10.0) * 10)
                elif has_sl:
                    travel_class = "SL"
                    fare = int(round((140 + dist_km * 0.55) / 10.0) * 10)
                else:
                    travel_class = "2S"
                    fare = int(round((60 + dist_km * 0.35) / 10.0) * 10)

                if ttype and ttype.upper() in ("RAJ", "SHAT", "VANDE", "SF"):
                    fare = int(round(fare * 1.15 / 10.0) * 10)

                edges.append(
                    ScheduleEdge(
                        trip_id=f"REAL-TR-{tno}-{o_code}-{d_code}@D{day_idx}",
                        mode="train",
                        operator="IRCTC",
                        bus_operator_type=None,
                        service_number=f"{tno} {tname}",
                        origin_code=o_code,
                        origin_city=self.stop_to_city.get(o_code, origin_city),
                        dest_code=d_code,
                        dest_city=self.stop_to_city.get(d_code, dest_city),
                        departure_ist=dep_dt,
                        arrival_ist=arr_dt,
                        duration_mins=dur,
                        fare_inr=max(50, fare),
                        travel_class=travel_class,
                        quota="General",
                        seat_status="CNF",
                        freshness="scheduled",
                        booking_url="https://www.irctc.co.in/",
                    )
                )
        return edges


    def query_corridor_train_edges(
        self,
        origin_city: str,
        dest_city: str,
        travel_date: datetime,
        window_days: int = 2,
        max_hubs: int = 10,
        per_pair_limit: int = 4,
    ) -> List[ScheduleEdge]:
        """Find real 1-transfer hubs via SQL intersection of stations reachable from origin and reaching destination."""
        o_key = origin_city.strip().lower()
        d_key = dest_city.strip().lower()
        o_stops = [s for s in self.city_to_stops.get(o_key, []) if self.stop_to_mode.get(s) == "rail"]
        d_stops = [s for s in self.city_to_stops.get(d_key, []) if self.stop_to_mode.get(s) == "rail"]
        if not o_stops or not d_stops:
            return []

        o_ph = ",".join("?" for _ in o_stops)
        d_ph = ",".join("?" for _ in d_stops)

        with sqlite3.connect(self.db_path) as conn:
            has_table = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='train_stops'"
            ).fetchone()
            if not has_table:
                return []

            hub_rows = conn.execute(
                f"""
                WITH from_o AS (
                    SELECT DISTINCT b.station_code AS code
                    FROM train_stops a
                    JOIN train_stops b ON a.train_no = b.train_no AND a.seq < b.seq
                    WHERE a.station_code IN ({o_ph})
                      AND a.dep_min IS NOT NULL AND b.arr_min IS NOT NULL
                ),
                to_d AS (
                    SELECT DISTINCT a.station_code AS code
                    FROM train_stops a
                    JOIN train_stops b ON a.train_no = b.train_no AND a.seq < b.seq
                    WHERE b.station_code IN ({d_ph})
                      AND a.dep_min IS NOT NULL AND b.arr_min IS NOT NULL
                )
                SELECT f.code, COALESCE(st.n_trains, 0) AS n_trains
                FROM from_o f
                JOIN to_d t ON f.code = t.code
                LEFT JOIN station_stats st ON f.code = st.station_code
                ORDER BY n_trains DESC
                LIMIT ?
                """,
                (*o_stops, *d_stops, max_hubs),
            ).fetchall()

        hub_codes = [r[0] for r in hub_rows]
        if not hub_codes:
            return []

        def _fetch_for_hub(from_codes: List[str], to_codes: List[str], limit: int) -> List[ScheduleEdge]:
            f_ph = ",".join("?" for _ in from_codes)
            t_ph = ",".join("?" for _ in to_codes)
            sql = f"""
                SELECT t.train_no, t.name, t.train_type, t.has_3a, t.has_sl,
                       a.station_code, a.dep_min, a.cum_km,
                       b.station_code, b.arr_min, b.cum_km
                FROM train_stops a
                JOIN train_stops b ON a.train_no = b.train_no AND a.seq < b.seq
                JOIN trains t ON t.train_no = a.train_no
                WHERE a.station_code IN ({f_ph})
                  AND b.station_code IN ({t_ph})
                  AND a.dep_min IS NOT NULL
                  AND b.arr_min IS NOT NULL
                  AND b.arr_min > a.dep_min
                ORDER BY (b.arr_min - a.dep_min) ASC
                LIMIT ?
            """
            with sqlite3.connect(self.db_path) as conn:
                rows = conn.execute(sql, (*from_codes, *to_codes, limit)).fetchall()

            base_day = datetime(travel_date.year, travel_date.month, travel_date.day, tzinfo=IST)
            out: List[ScheduleEdge] = []
            for day_idx in range(window_days):
                service_day = base_day + timedelta(days=day_idx)
                for (
                    tno, tname, ttype, has_3a, has_sl,
                    oc, dep_min, o_km,
                    dc, arr_min, d_km,
                ) in rows:
                    dur = int(arr_min - dep_min)
                    if dur <= 0:
                        continue
                    dist_km = max(10.0, float(d_km) - float(o_km))
                    dep_dt = service_day + timedelta(minutes=int(dep_min) % 1440)
                    arr_dt = dep_dt + timedelta(minutes=dur)
                    if has_3a:
                        t_class, fare = "3A", int(round((280 + dist_km * 1.15) / 10.0) * 10)
                    elif has_sl:
                        t_class, fare = "SL", int(round((140 + dist_km * 0.55) / 10.0) * 10)
                    else:
                        t_class, fare = "2S", int(round((60 + dist_km * 0.35) / 10.0) * 10)
                    if ttype and ttype.upper() in ("RAJ", "SHAT", "VANDE", "SF"):
                        fare = int(round(fare * 1.15 / 10.0) * 10)
                    out.append(
                        ScheduleEdge(
                            trip_id=f"SPLIT-TR-{tno}-{oc}-{dc}@D{day_idx}",
                            mode="train",
                            operator="IRCTC",
                            bus_operator_type=None,
                            service_number=f"{tno} {tname}",
                            origin_code=oc,
                            origin_city=self.stop_to_city.get(oc, oc),
                            dest_code=dc,
                            dest_city=self.stop_to_city.get(dc, dc),
                            departure_ist=dep_dt,
                            arrival_ist=arr_dt,
                            duration_mins=dur,
                            fare_inr=max(50, fare),
                            travel_class=t_class,
                            quota="General",
                            seat_status="CNF",
                            freshness="scheduled",
                            booking_url="https://www.irctc.co.in/",
                        )
                    )
            return out

        edges: List[ScheduleEdge] = []
        for h_code in hub_codes:
            edges.extend(_fetch_for_hub(o_stops, [h_code], per_pair_limit))
            edges.extend(_fetch_for_hub([h_code], d_stops, per_pair_limit))

        # 2-change routes: connect the busiest corridor hubs to each other
        # so Dijkstra can find origin -> hub1 -> hub2 -> destination with >=2h buffers.
        core_hubs = hub_codes[:6]
        if len(core_hubs) >= 2:
            edges.extend(_fetch_for_hub(core_hubs, core_hubs, limit=18))
        return edges

    def find_nearest_connected_hub(
        self, place_name: str, min_trains: int = 20
    ) -> Optional[Tuple[str, DropOption]]:
        """Find the nearest well-connected railway junction and build an estimated road-drop option."""
        key = place_name.strip().lower()
        place = self.places_by_name.get(key)
        if not place:
            return None

        with sqlite3.connect(self.db_path) as conn:
            has_stats = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='station_stats'"
            ).fetchone()
            if not has_stats:
                return None
            rows = conn.execute(
                """
                SELECT s.stop_code, s.city, s.lat, s.lon, st.n_trains
                FROM stops s
                JOIN station_stats st ON s.stop_code = st.station_code
                WHERE s.mode = 'rail' AND st.n_trains >= ?
                """,
                (min_trains,),
            ).fetchall()

        best: Optional[Tuple[float, str, str]] = None
        for code, city, lat, lon, _n in rows:
            if city.strip().lower() == key:
                continue
            dist = haversine_km(place.lat, place.lon, lat, lon)
            if best is None or dist < best[0]:
                best = (dist, code, city)

        if best is None or best[0] > 250.0:
            return None

        dist_km, hub_code, hub_city = best
        road_km = round(max(5.0, dist_km * 1.25), 1)
        drive_mins = max(15, int(round((road_km / 48.0) * 60)))
        opt = DropOption(
            hub_stop_code=hub_code,
            hub_city=hub_city,
            road_distance_km=road_km,
            drive_mins=drive_mins,
            rate_per_km_inr=12.0,
        )
        return (hub_city.strip().lower(), opt)
