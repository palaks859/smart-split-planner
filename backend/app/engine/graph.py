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
    observed_at_ist: Optional[datetime] = None
    observed_at_ist: Optional[datetime] = None
    booking_url: str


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

            for code, city, mode in conn.execute("SELECT stop_code, city, mode FROM stops"):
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
        """
        Return list of (routable_city_lower, drop_option_or_none, coverage_tag).
        If dest_name has direct stops, returns [(dest_lower, None, coverage)].
        Otherwise widens search across precomputed drops / nearby hubs (10..200 km).
        """
        key = dest_name.strip().lower()
        place = self.places_by_name.get(key)
        if key in self.city_to_stops:
            cov = place.coverage if place else "Full"
            return [(key, None, cov)]

        if not place:
            return []

        # 1. Check explicit precomputed road drops first
        if place.place_id in self.drop_options:
            targets: List[Tuple[str, Optional[DropOption], str]] = []
            for opt in sorted(self.drop_options[place.place_id], key=lambda x: x.road_distance_km):
                targets.append((opt.hub_city.lower(), opt, place.coverage))
            return targets

        # 2. Fallback widening radius search (10, 25, 50, 100, 200 km) against connected hubs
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
        """Keep intermediate hubs within a 1.45x detour ellipse so graph search stays fast."""
        o_place = self.places_by_name.get(origin_lower)
        d_place = self.places_by_name.get(dest_lower)
        if not o_place or not d_place:
            return set(self.city_to_stops.keys())

        direct_km = max(100.0, haversine_km(o_place.lat, o_place.lon, d_place.lat, d_place.lon))
        scored_hubs: List[Tuple[float, str]] = []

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
                scored_hubs.append((detour_km, hub_key))

        scored_hubs.sort(key=lambda x: x[0])
        allowed = {origin_lower, dest_lower}
        allowed.update(h for _, h in scored_hubs[:max_hubs])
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
