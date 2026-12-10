import json
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.app.engine.graph import DEFAULT_DB_PATH, IST
from backend.app.engine.router import SplitJourneyRouter
from backend.app.schemas.transit import Journey

app = FastAPI(
    title="Smart Split-Journey Planner API",
    description="Indian multimodal transit routing engine comparing direct and split journeys in INR and IST.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router_engine = SplitJourneyRouter(db_path=DEFAULT_DB_PATH)


def _ensure_saved_routes_table() -> None:
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        conn.execute(
            """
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
            """
        )
        conn.commit()


class SearchRequest(BaseModel):
    origin: str = Field(..., min_length=2, examples=["Bhopal"])
    destination: str = Field(..., min_length=2, examples=["Chennai"])
    travel_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$", examples=["2026-12-20"])
    value_of_hour_inr: float = Field(default=100.0, ge=0.0, le=2000.0)
    max_transfers: int = Field(default=2, ge=0, le=3)


class SearchResponse(BaseModel):
    origin: str
    destination: str
    travel_date: str
    value_of_hour_inr: float
    best_route: Optional[Journey]
    all_options: List[Journey]
    trains: List[Journey]
    flights: List[Journey]
    buses: List[Journey]
    split_journeys: List[Journey]
    disclaimer: str = (
        "Every leg displays its data freshness badge. Separate split-journey tickets carry no delay protection; "
        "verify fares and seat availability on the official operator site before booking."
    )


class PlaceSuggestion(BaseModel):
    place_id: str
    name: str
    state: str
    place_type: str
    coverage: str
    codes: List[str]


class CrowdFareReport(BaseModel):
    origin_code: str
    dest_code: str
    mode: str
    travel_class: Optional[str] = None
    reported_fare_inr: int = Field(..., gt=0)
    reported_status: Optional[str] = "CNF"


class SavedRouteCreate(BaseModel):
    user_id: str = Field(..., min_length=2)
    label: str = Field(..., min_length=1, max_length=80)
    origin: str = Field(..., min_length=2)
    destination: str = Field(..., min_length=2)
    travel_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    value_of_hour_inr: float = Field(default=100.0, ge=0.0, le=2000.0)
    best_summary: Optional[Dict[str, Any]] = None


class SavedRouteOut(BaseModel):
    route_id: int
    user_id: str
    label: str
    origin: str
    destination: str
    travel_date: str
    value_of_hour_inr: float
    best_summary: Optional[Dict[str, Any]]
    created_at_ist: str


@app.get("/api/stops/coords")
def list_stop_coordinates() -> Dict[str, Dict[str, Any]]:
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        rows = conn.execute(
            """
            SELECT s.stop_code, s.stop_name, s.mode, s.lat, s.lon, p.name AS city
            FROM stops s
            JOIN places p ON s.place_id = p.place_id
            """
        ).fetchall()
    return {
        r[0]: {
            "stop_code": r[0],
            "stop_name": r[1],
            "mode": r[2],
            "lat": r[3],
            "lon": r[4],
            "city": r[5],
        }
        for r in rows
    }


@app.get("/api/health")
def health_check() -> dict:
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        places_count = conn.execute("SELECT COUNT(*) FROM places").fetchone()[0]
        schedules_count = conn.execute("SELECT COUNT(*) FROM schedules").fetchone()[0]
    return {"status": "ok", "places_loaded": places_count, "schedules_loaded": schedules_count}


@app.get("/api/places", response_model=List[PlaceSuggestion])
def autocomplete_places(q: str = Query(default="", max_length=60)) -> List[PlaceSuggestion]:
    term = f"%{q.strip().lower()}%"
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        rows = conn.execute(
            """
            SELECT DISTINCT p.place_id, p.name, p.state, p.place_type, p.coverage
            FROM places p
            LEFT JOIN stops s ON p.place_id = s.place_id
            WHERE LOWER(p.name) LIKE ? OR LOWER(COALESCE(s.stop_code, '')) LIKE ?
            ORDER BY CASE p.coverage WHEN 'Full' THEN 1 WHEN 'Partial' THEN 2 ELSE 3 END, p.name
            LIMIT 15
            """,
            (term, term),
        ).fetchall()

        results: List[PlaceSuggestion] = []
        for pid, name, state, ptype, cov in rows:
            codes = [
                r[0]
                for r in conn.execute("SELECT stop_code FROM stops WHERE place_id = ? ORDER BY mode", (pid,))
            ]
            results.append(
                PlaceSuggestion(
                    place_id=pid,
                    name=name,
                    state=state,
                    place_type=ptype,
                    coverage=cov,
                    codes=codes,
                )
            )
    return results


@app.post("/api/search", response_model=SearchResponse)
async def search_routes(req: SearchRequest) -> SearchResponse:
    try:
        parsed_date = datetime.strptime(req.travel_date, "%Y-%m-%d").replace(tzinfo=IST)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid travel_date format; expected YYYY-MM-DD") from exc

    merged_edges = await router_engine.prepare_merged_edges(req.origin, req.destination, parsed_date)

    all_options = router_engine._run_search_on_edges(
        origin_city=req.origin,
        dest_city=req.destination,
        travel_date=parsed_date,
        all_edges=merged_edges,
        value_of_hour_inr=req.value_of_hour_inr,
        top_k=5,
        max_transfers=req.max_transfers,
    )
    trains = router_engine._run_search_on_edges(
        origin_city=req.origin,
        dest_city=req.destination,
        travel_date=parsed_date,
        all_edges=merged_edges,
        value_of_hour_inr=req.value_of_hour_inr,
        top_k=5,
        allowed_modes={"train"},
    )
    flights = router_engine._run_search_on_edges(
        origin_city=req.origin,
        dest_city=req.destination,
        travel_date=parsed_date,
        all_edges=merged_edges,
        value_of_hour_inr=req.value_of_hour_inr,
        top_k=5,
        allowed_modes={"flight"},
    )
    buses = router_engine._run_search_on_edges(
        origin_city=req.origin,
        dest_city=req.destination,
        travel_date=parsed_date,
        all_edges=merged_edges,
        value_of_hour_inr=req.value_of_hour_inr,
        top_k=5,
        allowed_modes={"bus"},
    )
    split_journeys = router_engine._run_search_on_edges(
        origin_city=req.origin,
        dest_city=req.destination,
        travel_date=parsed_date,
        all_edges=merged_edges,
        value_of_hour_inr=req.value_of_hour_inr,
        top_k=5,
        max_transfers=req.max_transfers,
        split_only=True,
    )

    return SearchResponse(
        origin=req.origin.strip(),
        destination=req.destination.strip(),
        travel_date=req.travel_date,
        value_of_hour_inr=req.value_of_hour_inr,
        best_route=all_options[0] if all_options else None,
        all_options=all_options,
        trains=trains,
        flights=flights,
        buses=buses,
        split_journeys=split_journeys,
    )


@app.post("/api/crowd-fare")
def submit_crowd_fare(report: CrowdFareReport) -> dict:
    created_ist = datetime.now(IST).isoformat()
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO crowd_fare_reports (
                origin_code, dest_code, mode, travel_class, reported_fare_inr, reported_status, created_at_ist
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                report.origin_code.upper(),
                report.dest_code.upper(),
                report.mode.lower(),
                report.travel_class,
                report.reported_fare_inr,
                report.reported_status,
                created_ist,
            ),
        )
        conn.commit()
    return {"status": "recorded", "created_at_ist": created_ist}


@app.get("/api/saved-routes", response_model=List[SavedRouteOut])
def list_saved_routes(user_id: str = Query(..., min_length=2)) -> List[SavedRouteOut]:
    _ensure_saved_routes_table()
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        rows = conn.execute(
            """
            SELECT route_id, user_id, label, origin, destination, travel_date,
                   value_of_hour_inr, best_summary_json, created_at_ist
            FROM saved_routes
            WHERE user_id = ?
            ORDER BY route_id DESC
            """,
            (user_id.strip(),),
        ).fetchall()

    return [
        SavedRouteOut(
            route_id=r[0],
            user_id=r[1],
            label=r[2],
            origin=r[3],
            destination=r[4],
            travel_date=r[5],
            value_of_hour_inr=r[6],
            best_summary=json.loads(r[7]) if r[7] else None,
            created_at_ist=r[8],
        )
        for r in rows
    ]


@app.post("/api/saved-routes", response_model=SavedRouteOut)
def create_saved_route(payload: SavedRouteCreate) -> SavedRouteOut:
    _ensure_saved_routes_table()
    created_ist = datetime.now(IST).isoformat()
    summary_str = json.dumps(payload.best_summary) if payload.best_summary else None
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        cur = conn.execute(
            """
            INSERT INTO saved_routes (
                user_id, label, origin, destination, travel_date, value_of_hour_inr, best_summary_json, created_at_ist
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.user_id.strip(),
                payload.label.strip(),
                payload.origin.strip(),
                payload.destination.strip(),
                payload.travel_date,
                payload.value_of_hour_inr,
                summary_str,
                created_ist,
            ),
        )
        conn.commit()
        route_id = int(cur.lastrowid)

    return SavedRouteOut(
        route_id=route_id,
        user_id=payload.user_id.strip(),
        label=payload.label.strip(),
        origin=payload.origin.strip(),
        destination=payload.destination.strip(),
        travel_date=payload.travel_date,
        value_of_hour_inr=payload.value_of_hour_inr,
        best_summary=payload.best_summary,
        created_at_ist=created_ist,
    )


@app.delete("/api/saved-routes/{route_id}")
def delete_saved_route(route_id: int, user_id: str = Query(..., min_length=2)) -> dict:
    _ensure_saved_routes_table()
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        cur = conn.execute(
            "DELETE FROM saved_routes WHERE route_id = ? AND user_id = ?",
            (route_id, user_id.strip()),
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Saved route not found")
    return {"status": "deleted", "route_id": route_id}