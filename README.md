# Smart Split-Journey Planner

Multimodal Indian transit routing engine comparing **direct** and **split-journey** routes in INR and IST. When a direct train isn't available (or is sold out / too slow), it finds real **1-transfer and 2-transfer** rail combinations via busy junctions with enforced layover buffers, plus a **nearest well-connected station fallback** with an estimated road leg.

**Live Demo:** https://smart-split-planner.vercel.app

## What's Inside (Real Numbers)
- **Timetable:** 5,208 real Indian Railways trains, 417,080 stops, 7,991 deduplicated places (~8,500 stations).
- **Routing:** Dijkstra time-expanded graph with SQL hub-intersection queries for 1-transfer and 2-transfer rail splits (>=120 min buffer, +30 min night buffer).
- **Fallback:** Nearest well-connected railway junction (n_trains >= 20) with an estimated road drop-off leg.
- **Performance:** ~0.58s median local search latency (Banda -> Chennai: 0.59s, Jhansi -> Mathura: 0.57s).
- **Tests:** 14/14 passing pytest suite covering health, autocomplete, direct trains, split routing, and buffer rules.

## Architecture
- Frontend: React + Vite + TypeScript (Vercel) -> /api/* proxy
- Backend: FastAPI (Render)
  - TimeExpandedGraph (SQLite: trains, train_stops, stops, places)
  - SplitJourneyRouter (Dijkstra + transfer buffers + time-value scoring)

## Data Honesty & Limitations
- **Train timings** come from an open Indian Railways timetable dataset. Running days are not included in the source data, so trains are treated as **daily**.
- **Fares** for trains, flights, and buses are **distance-based estimates** in INR -- always verify live fares and seat availability on the official operator site before booking.
- **Split-journey tickets** are booked separately and carry no delay protection.

## Local Setup
- Backend: uvicorn backend.app.main:app --reload
- Frontend: cd frontend && npm install && npm run dev
- Tests & Build: pytest -q && cd frontend && npm run build

## Tech Stack
- **Backend:** Python, FastAPI, SQLite, Pydantic, Pytest
- **Frontend:** React, Vite, TypeScript, Tailwind CSS
- **Deployment:** Vercel (frontend), Render (backend)
