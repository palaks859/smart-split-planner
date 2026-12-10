import { useState } from "react";
import { CrowdFareModal } from "./components/CrowdFareModal";
import { JourneyCard } from "./components/JourneyCard";
import { LoginModal } from "./components/LoginModal";
import { RouteMapPanel } from "./components/RouteMapPanel";
import { SavedRoutesPanel } from "./components/SavedRoutesPanel";
import { SearchBar } from "./components/SearchBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { Journey, Leg, SearchRequest, SearchResponse } from "./types/transit";

type WindowFilter = "all" | "split" | "trains" | "flights" | "buses";

interface ModeWindowConfig {
  key: Exclude<WindowFilter, "all">;
  title: string;
  subtitle: string;
  emptyText: string;
  journeys: Journey[];
}

function PlannerDashboard() {
  const { displayName, isAuthenticatedOrGuest, isGuest, signOut } = useAuth();
  const [loginOpen, setLoginOpen] = useState(false);

  const [activeRequest, setActiveRequest] = useState<SearchRequest | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [selectedMapJourney, setSelectedMapJourney] = useState<Journey | null>(null);
  const [windowFilter, setWindowFilter] = useState<WindowFilter>("all");
  const [reportLeg, setReportLeg] = useState<Leg | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (req: SearchRequest) => {
    setActiveRequest(req);
    setLoading(true);
    setError(null);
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
      setSelectedMapJourney(data.best_route ?? data.all_options[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routes");
    } finally {
      setLoading(false);
    }
  };

  const modeWindows: ModeWindowConfig[] = searchResult
    ? [
        {
          key: "split",
          title: "Split Journeys",
          subtitle: "Multimodal & hub-transfer combinations",
          emptyText: `No split journeys found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: searchResult.split_journeys,
        },
        {
          key: "trains",
          title: "Trains",
          subtitle: "Direct & rail-only options",
          emptyText: `No train routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: searchResult.trains,
        },
        {
          key: "flights",
          title: "Flights",
          subtitle: "Air connections & airport hops",
          emptyText: `No flight routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: searchResult.flights,
        },
        {
          key: "buses",
          title: "Buses",
          subtitle: "Intercity & state-transport coaches",
          emptyText: `No bus routes found for ${searchResult.origin} → ${searchResult.destination}.`,
          journeys: searchResult.buses,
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
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
              Smart Split-Journey Planner
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Multimodal Indian transit routing in INR &amp; IST
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 sm:inline-block">
              {displayName}
            </span>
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
          initialOrigin={activeRequest?.origin ?? "Bhopal"}
          initialDestination={activeRequest?.destination ?? "Chennai"}
          initialDate={activeRequest?.travel_date ?? "2026-12-20"}
          initialValueOfHour={activeRequest?.value_of_hour_inr ?? 100}
          loading={loading}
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
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <h2 className="text-base font-bold text-slate-900">Ready to plan your split journey</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Enter an origin, destination, travel date, and your hourly time value above to compare direct and split routes side-by-side.
                </p>
              </div>
            )}

            {searchResult && (
              <>
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
                  {searchResult.best_route && (
                    <div className="xl:col-span-6">
                      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
                        Recommended Best Route
                      </h2>
                      <JourneyCard
                        journey={searchResult.best_route}
                        highlight
                        isSelectedOnMap={selectedMapJourney?.journey_id === searchResult.best_route.journey_id}
                        onSelectMap={(j) => setSelectedMapJourney(j)}
                        onReportFare={(leg) => setReportLeg(leg)}
                      />
                    </div>
                  )}

                  <div className={searchResult.best_route ? "xl:col-span-6" : "xl:col-span-12"}>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                      Interactive Corridor Map
                    </h2>
                    <RouteMapPanel journey={selectedMapJourney ?? searchResult.best_route} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Mode Comparison Windows</h2>
                    <p className="text-xs text-slate-500">
                      Compare Split Journeys, Trains, Flights, and Buses side-by-side
                    </p>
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

                <div
                  className={`grid grid-cols-1 gap-5 ${
                    windowFilter === "all" ? "xl:grid-cols-2" : ""
                  }`}
                >
                  {visibleWindows.map((win) => (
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
                          {win.journeys.map((journey) => (
                            <JourneyCard
                              key={`${win.key}-${journey.journey_id}`}
                              journey={journey}
                              isSelectedOnMap={selectedMapJourney?.journey_id === journey.journey_id}
                              onSelectMap={(j) => setSelectedMapJourney(j)}
                              onReportFare={(leg) => setReportLeg(leg)}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  ))}
                </div>

                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  {searchResult.disclaimer}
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
