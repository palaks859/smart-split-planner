# Smart Split-Journey Planner

An Indian multimodal travel planner that discovers cheaper, practical split-city itineraries across **trains, flights, and buses** (e.g., `Bhopal -> Hyderabad -> Chennai`) using a time-expanded routing engine and explicit data-freshness transparency.

## What It Covers & Does Not Cover
- **Covers:** Indian domestic trains, flights, and buses in `INR` and `IST`; multi-station city mapping (`BPL`/`RKMP`/`BHO`); minimum connection safety buffers; waitlist/RAC risk penalties; deep links to official booking portals.
- **Does Not Cover:** Ticket booking or payment processing; guaranteed real-time seat inventory across private bus operators; missed-connection insurance on separately booked tickets; scraping IRCTC or private portals.

## Freshness & Accuracy Badges
- **Live:** Fetched within the last few minutes from an upstream source.
- **Cached:** Real snapshot from scheduled corridor refreshes (older than live threshold).
- **Scheduled:** Static official timetable (GTFS/open rail data) without live fare/seat counts.
- **Estimated:** Distance-calculated corridor fare (`INR/km`) until confirmed by user-reported fares.