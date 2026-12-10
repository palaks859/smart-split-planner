import { useState } from "react";
import { JourneyCard } from "./components/JourneyCard";
import { LoginModal } from "./components/LoginModal";
import { SavedRoutesPanel } from "./components/SavedRoutesPanel";
import { SearchBar } from "./components/SearchBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { Journey, SearchRequest, SearchResponse } from "./types/transit";

type TabKey = "all" | "split" | "trains" | "flights" | "buses";

function PlannerDashboard() {
  const { displayName, isGuest, signOut } = useAuth();
  const [loginOpen, setLoginOpen] = useState(false);

  const [activeRequest, setActiveRequest] = useState<SearchRequest | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("all");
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
      setActiveTab("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routes");
    } finally {
      setLoading(false);
    }
  };

  const tabJourneys: Record<TabKey, Journey[]> = {
    all: searchResult?.all_options ?? [],
    split: searchResult?.split_journeys ?? [],
    trains: searchResult?.trains ?? [],
    flights: searchResult?.flights ?? [],
    buses: searchResult?.buses ?? [],
  };

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All Options", count: tabJourneys.all.length },
    { key: "split", label: "Split Journeys", count: tabJourneys.split.length },
    { key: "trains", label: "Trains", count: tabJourneys.trains.length },
    { key: "flights", label: "Flights", count: tabJourneys.flights.length },
    { key: "buses", label: "Buses", count: tabJourneys.buses.length },
  ];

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
          <section className="space-y-4 lg:col-span-8">
            {error && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
                {error}
              </div>
            )}

            {!searchResult && !loading && !error && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <h2 className="text-base font-bold text-slate-900">Ready to plan your split journey</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Enter an origin, destination, travel date, and your hourly time value above to compare direct and split routes.
                </p>
              </div>
            )}

            {searchResult && (
              <>
                {searchResult.best_route && (
                  <div>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
                      Recommended Best Route
                    </h2>
                    <JourneyCard journey={searchResult.best_route} highlight />
                  </div>
                )}

                <div className="flex flex-wrap gap-2 border-b border-slate-200 pt-2 pb-3">
                  {tabs.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                        activeTab === tab.key
                          ? "bg-slate-900 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>

                <div className="space-y-4">
                  {tabJourneys[activeTab].length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
                      No journeys found in this category for {searchResult.origin} → {searchResult.destination}.
                    </div>
                  ) : (
                    tabJourneys[activeTab].map((journey) => (
                      <JourneyCard key={journey.journey_id} journey={journey} />
                    ))
                  )}
                </div>

                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  {searchResult.disclaimer}
                </p>
              </>
            )}
          </section>

          <div className="lg:col-span-4">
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
