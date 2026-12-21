# Smart Split-Journey Planner(In Progress)

An Indian multimodal transit planner that compares direct trains, flights, buses, and safe multi-city split journeys in **INR (₹)** and **IST** using a time-expanded routing engine.

## Scope & Guardrails
- **Covers:** Indian intercity trains, flights, and buses in ₹ and IST; split journeys through hub cities with mode-specific transfer buffers; risk tags (`CNF`, `RAC`, `WL`, `TIGHT_CONNECTION`); and nearest-hub road drop fallbacks for towns/villages without direct stations.
- **Does Not Cover:** Ticket booking, payment processing, Tatkal automation, scraping gated portals (IRCTC/redBus), or delay protection across separately booked tickets. Users always tap out to official operator sites to verify and book.

## Data Freshness & Trust Badges
Because no free Indian API provides guaranteed live inventory across all three modes, every leg displays its exact data age:
- **Live** *(Green dot)*: Fetched within the last few minutes from an active source.
- **Cached** *(Amber dot)*: Real observed fare or seat availability older than a few minutes.
- **Scheduled** *(Grey dot)*: Official timetable or GTFS feed without live seat counts.
- **Estimated** *(Dashed border)*: Calculated from corridor distance/km rates or crowd-reported fares; confirm on the operator site before booking.

## India Data Sources & Verified Limits (Dec 2026)
| Mode | Source | Coverage | Free-Tier Limits & Caveats |
| :--- | :--- | :--- | :--- |
| **Trains** | Indian Railways GTFS & datameet | ~10,503 rail routes & ~8,900 station coordinates | Static schedules only; no live fares or seat counts. |
| **Trains** | RailRadar API | Timetables, live running status, station boards | Free-tier rate limits unverified; requires fallback to cached/scheduled data. |
| **Flights** | Travelpayouts (Aviasales) API | Cached flight prices & airport/city lists | Cache built from user searches; requires Aviasales partner sign-up; not live inventory. |
| **Flights** | Apify Flight Offers Actor | Live Google Flights fares with layovers | ~$0.008/search; constrained by Apify free monthly credit—use on-demand with short TTL cache. |
| **Buses** | State RTC GTFS (APSRTC, BMTC) | Static state bus routes & schedules | Limited to states publishing GTFS; no live seat counts or private operators. |
| **Buses** | Corridor Distance + Crowd Reports | Private AC/Non-AC Sleeper & Seater estimates | Partner APIs (redBus/AbhiBus) are gated; fares estimated per km and refined via user reports. |
| **Places** | LGD Villages + OSM + OSRM | Towns/villages and precomputed road distances | Distances precomputed offline in SQLite to respect public Nominatim/OSRM rate limits. |

## Repository Structure
- `backend/app/schemas/transit.py` — Canonical `Leg`, `Layover`, `DropPointInfo`, and `Journey` Pydantic models.
- `backend/app/engine/` — Time-expanded graph, transfer buffer enforcement, and `C = F + v * T + R` scoring.
- `data/processed/hubs_and_routes.json` — 20 Indian hub cities and 6 test corridors.
- `data/scripts/build_db.py` — Initializes and seeds `data/smart_split.db`.
- `data/scripts/import_gtfs.py` — Ingests Indian Railways and State RTC GTFS feeds into SQLite.
- `frontend/` — React + TypeScript UI, custom SVG icons, and MapLibre GL JS corridor map.