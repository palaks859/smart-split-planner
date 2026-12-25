import heapq
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from backend.app.adapters.freshness import format_freshness_label
from backend.app.adapters.manager import AdapterManager
from backend.app.engine.graph import (
    DEFAULT_DB_PATH,
    IST,
    DropOption,
    ScheduleEdge,
    TimeExpandedGraph,
)
from backend.app.schemas.transit import (
    CoverageType,
    DropPointInfo,
    Journey,
    Layover,
    Leg,
    RiskTagType,
)

FRESHNESS_LABELS = {
    "live": "updated 2 min ago",
    "cached": "cached 1 hr ago",
    "scheduled": "check operator",
    "estimated": "approx.",
}


def _risk_tags_for_edge(edge: ScheduleEdge) -> List[RiskTagType]:
    tags: List[RiskTagType] = []
    status = (edge.seat_status or "").upper()
    if status.startswith("WL"):
        tags.append("WL")
    elif status.startswith("RAC"):
        tags.append("RAC")
    elif status == "CNF":
        tags.append("CNF")
    return tags


def _risk_penalty(edge: ScheduleEdge) -> int:
    status = (edge.seat_status or "").upper()
    if status.startswith("WL"):
        return 1500
    if status.startswith("RAC"):
        return 450
    return 0


class SplitJourneyRouter:
    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.graph = TimeExpandedGraph(db_path=db_path)
        self.adapters = AdapterManager(db_path=db_path)

    def _merge_edges(
        self, base_edges: List[ScheduleEdge], overlay_edges: List[ScheduleEdge]
    ) -> List[ScheduleEdge]:
        """Override static schedule edges with live/cached overlay edges for the same service & OD."""
        overlay_keys = {
            (e.mode, e.origin_code, e.dest_code) for e in overlay_edges
        }
        kept_base = [
            e for e in base_edges
            if (e.mode, e.origin_code, e.dest_code) not in overlay_keys
        ]
        combined = overlay_edges + kept_base
        return self.adapters.apply_bus_crowd_fares(combined)

    def _dijkstra_single(
        self,
        origin_lower: str,
        dest_lower: str,
        by_origin_city: Dict[str, List[ScheduleEdge]],
        earliest_start: datetime,
        value_of_hour_inr: float,
        max_transfers: int,
        enforce_buffers: bool,
        banned_edge_ids: Set[str],
    ) -> Optional[List[ScheduleEdge]]:
        pq: List[Tuple[float, int, str, datetime, Optional[str], List[ScheduleEdge]]] = []
        counter = 0

        for edge in by_origin_city.get(origin_lower, []):
            if edge.trip_id in banned_edge_ids or edge.departure_ist < earliest_start:
                continue
            edge_cost = (
                edge.fare_inr
                + value_of_hour_inr * (edge.duration_mins / 60.0)
                + _risk_penalty(edge)
            )
            heapq.heappush(pq, (edge_cost, counter, edge.dest_city.lower(), edge.arrival_ist, edge.mode, [edge]))
            counter += 1

        visited_best: Dict[Tuple[str, Optional[str], int], float] = {}

        while pq:
            cum_cost, _, curr_city, curr_time, prev_mode, path = heapq.heappop(pq)

            if curr_city == dest_lower:
                return path

            transfers_used = len(path) - 1
            if transfers_used >= max_transfers:
                continue

            state_key = (curr_city, prev_mode, transfers_used)
            if state_key in visited_best and visited_best[state_key] <= cum_cost:
                continue
            visited_best[state_key] = cum_cost

            for next_edge in by_origin_city.get(curr_city, []):
                if next_edge.trip_id in banned_edge_ids or next_edge.dest_city.lower() == origin_lower:
                    continue
                wait_mins = int((next_edge.departure_ist - curr_time).total_seconds() // 60)
                if wait_mins < 0:
                    continue

                if enforce_buffers and prev_mode is not None:
                    req_buf = self.graph.get_required_buffer_mins(prev_mode, next_edge.mode, curr_time)
                    if wait_mins < req_buf:
                        continue

                wait_cost = value_of_hour_inr * (wait_mins / 60.0)
                leg_cost = (
                    next_edge.fare_inr
                    + value_of_hour_inr * (next_edge.duration_mins / 60.0)
                    + _risk_penalty(next_edge)
                )
                new_cost = cum_cost + wait_cost + leg_cost
                heapq.heappush(
                    pq,
                    (new_cost, counter, next_edge.dest_city.lower(), next_edge.arrival_ist, next_edge.mode, path + [next_edge]),
                )
                counter += 1

        return None

    def _run_search_on_edges(
        self,
        origin_city: str,
        dest_city: str,
        travel_date: datetime,
        all_edges: List[ScheduleEdge],
        value_of_hour_inr: float = 100.0,
        top_k: int = 5,
        max_transfers: int = 2,
        enforce_buffers: bool = True,
        allowed_modes: Optional[Set[str]] = None,
        split_only: bool = False,
    ) -> List[Journey]:
        o_key = origin_city.strip().lower()
        if o_key not in self.graph.city_to_stops:
            return []

        dest_targets = self.graph.resolve_destination_targets(dest_city)
        if not dest_targets:
            return []

        filtered_edges = [e for e in all_edges if not allowed_modes or e.mode in allowed_modes]
        earliest_start = datetime(travel_date.year, travel_date.month, travel_date.day, tzinfo=IST)
        raw_journeys: List[Journey] = []
        seen_signatures: Set[Tuple[str, ...]] = set()

        for target_city_lower, drop_opt, coverage_tag in dest_targets:
            allowed_hubs = self.graph.prune_corridor_hubs(o_key, target_city_lower, max_hubs=22)
            for e in filtered_edges:
                if e.trip_id.startswith("SPLIT-TR-"):
                    allowed_hubs.add(e.origin_city.lower())
                    allowed_hubs.add(e.dest_city.lower())
            by_origin_city: Dict[str, List[ScheduleEdge]] = {}
            for edge in filtered_edges:
                oc = edge.origin_city.lower()
                dc = edge.dest_city.lower()
                if oc in allowed_hubs and dc in allowed_hubs:
                    by_origin_city.setdefault(oc, []).append(edge)

            banned_sets: List[Set[str]] = [set()]
            attempts = 0
            while banned_sets and len(raw_journeys) < top_k * 2 and attempts < 18:
                attempts += 1
                banned = banned_sets.pop(0)
                path = self._dijkstra_single(
                    origin_lower=o_key,
                    dest_lower=target_city_lower,
                    by_origin_city=by_origin_city,
                    earliest_start=earliest_start,
                    value_of_hour_inr=value_of_hour_inr,
                    max_transfers=max_transfers,
                    enforce_buffers=enforce_buffers,
                    banned_edge_ids=banned,
                )
                if not path:
                    continue

                for edge in path:
                    next_ban = set(banned)
                    next_ban.add(edge.trip_id)
                    if next_ban not in banned_sets:
                        banned_sets.append(next_ban)

                if split_only and len(path) < 2:
                    continue

                sig = tuple(e.service_number for e in path) + ((drop_opt.hub_stop_code,) if drop_opt else ())
                if sig in seen_signatures:
                    continue
                seen_signatures.add(sig)

                journey = self._build_journey(
                    edges=path,
                    value_of_hour_inr=value_of_hour_inr,
                    dest_display_name=dest_city.strip(),
                    drop_opt=drop_opt,
                    coverage_tag=coverage_tag,  # type: ignore[arg-type]
                )
                raw_journeys.append(journey)

        if not raw_journeys and not split_only:
            fb = self.graph.find_nearest_connected_hub(dest_city)
            if fb is not None:
                fb_city_lower, fb_drop_opt = fb
                fb_edges = list(filtered_edges)
                if not allowed_modes or "train" in allowed_modes:
                    fb_edges.extend(
                        self.graph.query_direct_trains(origin_city, fb_city_lower, travel_date, window_days=2)
                    )
                    fb_edges.extend(
                        self.graph.query_corridor_train_edges(origin_city, fb_city_lower, travel_date, window_days=2)
                    )
                fb_by_origin: Dict[str, List[ScheduleEdge]] = {}
                for e in fb_edges:
                    fb_by_origin.setdefault(e.origin_city.lower(), []).append(e)
                path = self._dijkstra_single(
                    origin_lower=o_key,
                    dest_lower=fb_city_lower,
                    by_origin_city=fb_by_origin,
                    earliest_start=earliest_start,
                    value_of_hour_inr=value_of_hour_inr,
                    max_transfers=max_transfers,
                    enforce_buffers=enforce_buffers,
                    banned_edge_ids=set(),
                )
                if path:
                    raw_journeys.append(
                        self._build_journey(
                            edges=path,
                            value_of_hour_inr=value_of_hour_inr,
                            dest_display_name=dest_city.strip(),
                            drop_opt=fb_drop_opt,
                            coverage_tag="Map only",
                        )
                    )

        raw_journeys.sort(key=lambda j: j.weighted_cost_score)
        top_results = raw_journeys[:top_k]

        if top_results:
            best_cost = top_results[0].weighted_cost_score
            for idx, j in enumerate(top_results):
                if idx == 0:
                    j.match_score_pct = 98
                else:
                    ratio_penalty = int(round(((j.weighted_cost_score - best_cost) / max(best_cost, 1.0)) * 35))
                    j.match_score_pct = max(52, min(95, 96 - ratio_penalty - idx))

        return top_results

    def find_top_journeys(
        self,
        origin_city: str,
        dest_city: str,
        travel_date: datetime,
        value_of_hour_inr: float = 100.0,
        top_k: int = 5,
        max_transfers: int = 2,
        enforce_buffers: bool = True,
        allowed_modes: Optional[Set[str]] = None,
        split_only: bool = False,
    ) -> List[Journey]:
        base_edges = self.graph.build_edges_for_window(travel_date, window_days=2)
        merged_edges = self.adapters.apply_bus_crowd_fares(base_edges)
        return self._run_search_on_edges(
            origin_city=origin_city,
            dest_city=dest_city,
            travel_date=travel_date,
            all_edges=merged_edges,
            value_of_hour_inr=value_of_hour_inr,
            top_k=top_k,
            max_transfers=max_transfers,
            enforce_buffers=enforce_buffers,
            allowed_modes=allowed_modes,
            split_only=split_only,
        )

    async def prepare_merged_edges(
        self, origin_city: str, dest_city: str, travel_date: datetime
    ) -> List[ScheduleEdge]:
        o_key = origin_city.strip().lower()
        origin_stops = self.graph.city_to_stops.get(o_key, [])
        dest_targets = self.graph.resolve_destination_targets(dest_city)
        dest_stops: List[str] = []
        for target_city_lower, _, _ in dest_targets:
            dest_stops.extend(self.graph.city_to_stops.get(target_city_lower, []))

        overlay = await self.adapters.fetch_live_overlay(
            origin_stops=origin_stops,
            dest_stops=dest_stops,
            travel_date=travel_date,
            stop_to_city=self.graph.stop_to_city,
            stop_to_mode=self.graph.stop_to_mode,
        )
        base_edges = self.graph.build_edges_for_window(travel_date, window_days=2)
        for target_city_lower, _, _ in dest_targets:
            base_edges.extend(
                self.graph.query_direct_trains(origin_city, target_city_lower, travel_date, window_days=2)
            )
            base_edges.extend(
                self.graph.query_corridor_train_edges(origin_city, target_city_lower, travel_date, window_days=2)
            )
        return self._merge_edges(base_edges, overlay)

    def find_best_journey(
        self,
        origin_city: str,
        dest_city: str,
        travel_date: datetime,
        value_of_hour_inr: float = 100.0,
        max_transfers: int = 2,
        enforce_buffers: bool = True,
        allowed_modes: Optional[Set[str]] = None,
    ) -> Optional[Journey]:
        results = self.find_top_journeys(
            origin_city=origin_city,
            dest_city=dest_city,
            travel_date=travel_date,
            value_of_hour_inr=value_of_hour_inr,
            top_k=1,
            max_transfers=max_transfers,
            enforce_buffers=enforce_buffers,
            allowed_modes=allowed_modes,
        )
        return results[0] if results else None

    def _build_journey(
        self,
        edges: List[ScheduleEdge],
        value_of_hour_inr: float,
        dest_display_name: str,
        drop_opt: Optional[DropOption],
        coverage_tag: CoverageType,
    ) -> Journey:
        now_ist = datetime.now(IST)
        legs: List[Leg] = []
        layovers: List[Layover] = []
        total_fare = 0
        total_risk = 0

        for idx, edge in enumerate(edges):
            tags = _risk_tags_for_edge(edge)
            if idx > 0:
                prev = edges[idx - 1]
                wait_mins = int((edge.departure_ist - prev.arrival_ist).total_seconds() // 60)
                req_buf = self.graph.get_required_buffer_mins(prev.mode, edge.mode, prev.arrival_ist)
                is_safe = wait_mins >= req_buf
                if not is_safe:
                    tags.append("TIGHT_CONNECTION")
                tags.append("UNPROTECTED_TRANSFER")
                layovers.append(
                    Layover(
                        hub_city=edge.origin_city,
                        hub_code=edge.origin_code,
                        wait_mins=wait_mins,
                        min_required_mins=req_buf,
                        is_safe=is_safe,
                    )
                )

            total_fare += edge.fare_inr
            total_risk += _risk_penalty(edge)
            legs.append(
                Leg(
                    leg_id=edge.trip_id,
                    mode=edge.mode,  # type: ignore[arg-type]
                    operator=edge.operator,
                    service_number=edge.service_number,
                    origin_code=edge.origin_code,
                    origin_city=edge.origin_city,
                    dest_code=edge.dest_code,
                    dest_city=edge.dest_city,
                    departure_ist=edge.departure_ist,
                    arrival_ist=edge.arrival_ist,
                    duration_mins=edge.duration_mins,
                    fare_inr=edge.fare_inr,
                    travel_class=edge.travel_class,
                    quota=edge.quota,
                    seat_status=edge.seat_status,
                    bus_operator_type=edge.bus_operator_type,
                    freshness=edge.freshness,  # type: ignore[arg-type]
                    freshness_label=format_freshness_label(edge.freshness, edge.observed_at_ist or now_ist, now_ist),
                    observed_at_ist=(edge.observed_at_ist or now_ist),
                    risk_tags=tags,
                    booking_url=edge.booking_url,
                )
            )

        drop_info: Optional[DropPointInfo] = None
        last_arrival = edges[-1].arrival_ist
        if drop_opt is not None:
            road_fare = int(round(drop_opt.road_distance_km * drop_opt.rate_per_km_inr / 10.0) * 10)
            road_dep = last_arrival + timedelta(minutes=20)
            road_arr = road_dep + timedelta(minutes=drop_opt.drive_mins)
            total_fare += road_fare
            last_arrival = road_arr

            drop_info = DropPointInfo(
                drop_hub_city=drop_opt.hub_city,
                drop_hub_code=drop_opt.hub_stop_code,
                destination_place=dest_display_name,
                road_distance_km=drop_opt.road_distance_km,
                estimated_drive_mins=drop_opt.drive_mins,
                estimated_fare_inr=road_fare,
            )
            legs.append(
                Leg(
                    leg_id=f"DROP-{drop_opt.hub_stop_code}-{dest_display_name.upper()}",
                    mode="road_drop",
                    operator="Local Cab / Bus / Shared Jeep",
                    service_number=f"ROAD-{int(drop_opt.road_distance_km)}KM",
                    origin_code=drop_opt.hub_stop_code,
                    origin_city=drop_opt.hub_city,
                    dest_code="LOCAL-DROP",
                    dest_city=dest_display_name,
                    departure_ist=road_dep,
                    arrival_ist=road_arr,
                    duration_mins=drop_opt.drive_mins,
                    fare_inr=road_fare,
                    travel_class="CAB_OR_BUS",
                    quota="On-Arrival",
                    seat_status="ESTIMATED",
                    freshness="estimated",
                    freshness_label="approx.",
                    observed_at_ist=(edge.observed_at_ist or now_ist),
                    risk_tags=["ESTIMATED_LAST_MILE"],
                    booking_url="https://www.openstreetmap.org/",
                )
            )

        total_duration_mins = int((last_arrival - edges[0].departure_ist).total_seconds() // 60)
        weighted_score = round(total_fare + value_of_hour_inr * (total_duration_mins / 60.0) + total_risk, 2)

        return Journey(
            journey_id="-".join(e.trip_id for e in edges) + (f"-DROP-{drop_opt.hub_stop_code}" if drop_opt else ""),
            legs=legs,
            layovers=layovers,
            drop_point=drop_info,
            total_fare_inr=total_fare,
            total_duration_mins=total_duration_mins,
            risk_penalty_inr=total_risk,
            weighted_cost_score=weighted_score,
            match_score_pct=95,
            is_split=len(edges) > 1,
            coverage_tag=coverage_tag,
        )
