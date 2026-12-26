import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { CrowdFareModal } from "./components/CrowdFareModal";
import { JourneyCard } from "./components/JourneyCard";
import { LoginModal } from "./components/LoginModal";
import { RouteMapPanel } from "./components/RouteMapPanel";
import { SavedRoutesPanel } from "./components/SavedRoutesPanel";
import { SearchBar } from "./components/SearchBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { Journey, Leg, SearchRequest, SearchResponse } from "./types/transit";

const FareDurationChart = lazy(() => import("./components/FareDurationChart"));

type WindowFilter = "all" | "split" | "trains" | "flights" | "buses";
type SortMode = "balanced" | "time" | "cost";

interface ModeWindowConfig {
  key: Exclude<WindowFilter, "all">;
  title: string;
  subtitle: string;
  emptyText: string;
  journeys: Journey[];
}

const PAGE_SIZE = 5;

function todayIsoIST(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function liveScore(j: Journey, valueOfHour: number): number {
  return j.total_fare_inr + (j.total_duration_mins / 60) * valueOfHour + j.risk_penalty_inr;
}

function sortJourneys(list: Journey[], sortMode: SortMode, valueOfHour: number): Journey[] {
  const copy = list.map((j) => ({
    ...j,
    weighted_cost_score: liveScore(j, valueOfHour),
  }));
  if (sortMode === "time") {
    copy.sort((a, b) => a.total_duration_mins - b.total_duration_mins);
  } else if (sortMode === "cost") {
    copy.sort((a, b) => a.total_fare_inr - b.total_fare_inr);
  } else {
    copy.sort((a, b) => a.weighted_cost_score - b.weighted_cost_score);
  }
  return copy;
}

function PlannerDashboard() {
  const { displayName, isAuthenticatedOrGuest, isGuest, signOut } = useAuth();
  const [loginOpen, setLoginOpen] = useState(false);

  const [activeRequest, setActiveRequest] = useState<SearchRequest | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const [liveValueOfHour, setLiveValueOfHour] = useState<number>(100);
  const [selectedJourney, setSelectedJourney] = useState<Journey | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [selectedMapJourney, setSelectedMapJourney] = useState<Journey | null>(null);
  const [windowFilter, setWindowFilter] = useState<WindowFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("balanced");
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [reportLeg, setReportLeg] = useState<Leg | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultDate = todayIsoIST();

  const runSearch = async (req: SearchRequest) => {
    const today = todayIsoIST();
    if (req.travel_date < today) {
      setError(`Please choose today (${today}) or a future travel date.`);
      return;
    }

    setActiveRequest(req);
    setLiveValueOfHour(req.value_of_hour_inr);
    setLoading(true);
    setError(null);
    setVisibleCounts({});
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail || `Search failed (${res.status})`);
      }
      const data: SearchResponse = await res.json();
      setSearchResult(data);
      setSelectedJourney(data.best_route ?? null);
      setSelectedMapJourney(data.best_route ?? data.all_options[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routes");
    } finally {
      setLoading(false);
    }
  };

  const liveBestRoute = useMemo(() => {
    if (!searchResult) return null;
    const pool = searchResult.all_options.length > 0 ? searchResult.all_options : [];
    if (pool.length === 0) return searchResult.best_route;
    let best = pool[0];
    let bestVal = liveScore(best, liveValueOfHour);
    for (let i = 1; i < pool.length; i++) {
      const score = liveScore(pool[i], liveValueOfHour);
      if (score < bestVal) {
        best = pool[i];
        bestVal = score;
      }
    }
    return { ...best, weighted_cost_score: bestVal };
  }, [searchResult, liveValueOfHour]);

  const modeWindows: ModeWindowConfig[] = searchResult
    ? [
        {
          key: "split",
          title: "Split Journeys",
          subtitle: "Multimodal & hub-transfer combinations",
          emptyText: `No split journeys found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: sortJourneys(searchResult.split_journeys, sortMode, liveValueOfHour),
        },
        {
          key: "trains",
          title: "Trains",
          subtitle: "Direct & rail-only options (real IR timetable)",
          emptyText: `No train routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: sortJourneys(searchResult.trains, sortMode, liveValueOfHour),
        },
        {
          key: "flights",
          title: "Flights",
          subtitle: "Estimated air connections & airport hops",
          emptyText: `No flight routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: sortJourneys(searchResult.flights, sortMode, liveValueOfHour),
        },
        {
          key: "buses",
          title: "Buses",
          subtitle: "Estimated intercity & state-transport coaches",
          emptyText: `No bus routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: sortJourneys(searchResult.buses, sortMode, liveValueOfHour),
        },
      ]
    : [];

  const visibleWindows =
    windowFilter === "all"
      ? modeWindows
      : modeWindows.filter((w) => w.key === windowFilter);

  if (!isAuthenticatedOrGuest) {
    return <LoginModal fullPage />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.svg"
              alt="Smart Split logo"
              className="h-10 w-10 rounded-xl shadow-xs"
            />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                Smart Split-Journey Planner
              </h1>
              <p className="text-xs font-medium text-slate-500">
                Multimodal Indian transit routing in INR &amp; IST
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {!isGuest && (
              <span className="hidden rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 sm:inline-block">
                {displayName}
              </span>
            )}
            {isGuest ? (
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                Sign in
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signOut()}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <SearchBar
          initialOrigin={activeRequest?.origin ?? ""}
          initialDestination={activeRequest?.destination ?? ""}
          initialDate={activeRequest?.travel_date ?? defaultDate}
          initialValueOfHour={activeRequest?.value_of_hour_inr ?? 100}
          loading={loading}
          onValueOfHourChange={setLiveValueOfHour}
          onSearch={runSearch}
        />

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-6 lg:col-span-9">
            {error && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
                {error}
              </div>
            )}

            {!searchResult && !loading && !error && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                    <p className="text-xs font-bold tracking-wider text-indigo-700 uppercase">National Rail Mesh</p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">8,539 Stations</p>
                    <p className="mt-0.5 text-xs text-slate-600">5,208 real Indian Railways trains</p>
                  </div>
                  <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                    <p className="text-xs font-bold tracking-wider text-sky-700 uppercase">Timetable Stops</p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">417,080 Stops</p>
                    <p className="mt-0.5 text-xs text-slate-600">Direct + 1-transfer SQL hub routing</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
                    <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase">Smart Last-Mile</p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">Hub Drop-Off</p>
                    <p className="mt-0.5 text-xs text-slate-600">Nearest-junction road fallback included</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Popular Multimodal Split Corridors</h3>
                    <p className="text-xs text-slate-600">Click any corridor below to test live split routing, layover buffers, and map visualization</p>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      { from: "Banda", to: "Chennai", tag: "1-Transfer Rail Split", note: "Real trains via Kanpur (CNB) with ≥2h buffer" },
                      { from: "Jhansi", to: "Mathura", tag: "Direct Express Rail", note: "Real Shatabdi & Garib Rath timings" },
                      { from: "Bhopal", to: "Chennai", tag: "Multimodal Split", note: "Compare direct & hub-transfer options" },
                      { from: "Indore", to: "Bengaluru", tag: "Train + Flight Split", note: "Compare estimated air vs hub-transfer options" },
                    ].map((c) => (
                      <button
                        key={`${c.from}-${c.to}`}
                        type="button"
                        onClick={() =>
                          runSearch({
                            origin: c.from,
                            destination: c.to,
                            travel_date: defaultDate,
                            value_of_hour_inr: 150,
                          })
                        }
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-50/50 hover:shadow-md"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                            {c.from} → {c.to}
                          </span>
                          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                            {c.tag}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">{c.note}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {searchResult && (
              <>
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
                  {liveBestRoute && (
                    <div className="xl:col-span-6">
                      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
                        Recommended Best Route
                      </h2>
                      <JourneyCard
                        key={`best-${liveBestRoute.journey_id}`}
                        journey={liveBestRoute}
                        highlight
                        isSelectedOnMap={selectedMapJourney?.journey_id === liveBestRoute.journey_id}
                        onSelectMap={(j) => {
                          setSelectedJourney(j);
                          setSelectedMapJourney(j);
                        }}
                        onReportFare={(leg) => setReportLeg(leg)}
                      />
                    </div>
                  )}

                  <div className={liveBestRoute ? "xl:col-span-6" : "xl:col-span-12"}>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                      Interactive Corridor Map
                    </h2>
                    <div ref={mapSectionRef}><RouteMapPanel journey={selectedJourney ?? liveBestRoute} /></div>
                  </div>
                </div>

                {searchResult.all_options.length > 0 && (
                  <Suspense
                    fallback={
                      <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white p-4" />
                    }
                  >
                    <FareDurationChart
                      journeys={searchResult.all_options}
                      bestRouteId={liveBestRoute?.journey_id}
                      valueOfHour={liveValueOfHour}
                      onSelectJourney={(j) => {
                        setSelectedJourney(j);
                        setSelectedMapJourney(j);
                      }}
                    />
                  </Suspense>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Mode Comparison Windows</h2>
                    <p className="text-xs text-slate-500">
                      Sorted across all returned routes before paging
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                      {(
                        [
                          { id: "balanced", label: "All (Balanced)" },
                          { id: "time", label: "Time" },
                          { id: "cost", label: "Cost" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSortMode(opt.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            sortMode === opt.id
                              ? "bg-indigo-600 text-white"
                              : "text-slate-700 hover:bg-slate-200/70"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setWindowFilter("all")}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          windowFilter === "all"
                            ? "bg-slate-900 text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        All Side-by-Side
                      </button>
                      {modeWindows.map((win) => (
                        <button
                          key={win.key}
                          type="button"
                          onClick={() => setWindowFilter(win.key)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                            windowFilter === win.key
                              ? "bg-slate-900 text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {win.title} ({win.journeys.length})
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className={`grid grid-cols-1 gap-5 ${
                    windowFilter === "all" ? "xl:grid-cols-2" : ""
                  }`}
                >
                  {visibleWindows.map((win) => {
                    const limit = visibleCounts[win.key] ?? PAGE_SIZE;
                    const shown = win.journeys.slice(0, limit);
                    const remaining = win.journeys.length - shown.length;

                    return (
                      <section
                        key={win.key}
                        className="flex flex-col rounded-2xl border border-slate-200 bg-slate-100/60 p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">{win.title}</h3>
                            <p className="text-xs text-slate-600">{win.subtitle}</p>
                          </div>
                          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-800">
                            {win.journeys.length}
                          </span>
                        </div>

                        {win.journeys.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-600">
                            {win.emptyText}
                          </div>
                        ) : (
                          <div className="space-y-3.5">
                            {shown.map((journey, index) => (
                              <div
                                key={`${win.key}-${journey.journey_id}`}
                                className="animate-card-in"
                                style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
                              >
                                <JourneyCard
                                  journey={journey}
                                  isSelectedOnMap={selectedMapJourney?.journey_id === journey.journey_id}
                                  onSelectMap={(j) => {
                                    setSelectedJourney(j);
                                    setSelectedMapJourney(j);
                                  }}
                                  onReportFare={(leg) => setReportLeg(leg)}
                                />
                              </div>
                            ))}
                            {remaining > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setVisibleCounts((prev) => ({
                                    ...prev,
                                    [win.key]: limit + PAGE_SIZE,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                              >
                                Load more ({remaining} remaining)
                              </button>
                            )}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>

                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  {searchResult.disclaimer} Train running days are treated as daily from open timetable data; fares, flights, and buses are distance-based estimates.
                </p>
              </>
            )}
          </section>

          <div className="lg:col-span-3">
            <SavedRoutesPanel
              activeSearch={activeRequest}
              bestFareInr={searchResult?.best_route?.total_fare_inr ?? null}
              bestDurationMins={searchResult?.best_route?.total_duration_mins ?? null}
              onSelectRoute={(req) => void runSearch(req)}
            />
          </div>
        </div>
      </main>

      <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} />
      <CrowdFareModal
        leg={reportLeg}
        onClose={() => setReportLeg(null)}
        onSubmitted={() => {
          if (activeRequest) {
            void runSearch(activeRequest);
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <PlannerDashboard />
    </AuthProvider>
  );
}