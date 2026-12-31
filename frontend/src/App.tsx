import { useRef, useState } from "react";
import { CrowdFareModal } from "./components/CrowdFareModal";
import { formatDuration, JourneyCard } from "./components/JourneyCard";
import { LoginModal } from "./components/LoginModal";
import { RouteMapPanel } from "./components/RouteMapPanel";
import { SavedRoutesPanel } from "./components/SavedRoutesPanel";
import { SearchBar, type ModeTab } from "./components/SearchBar";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { Journey, Leg, SearchRequest, SearchResponse } from "./types/transit";

type NavSection = "home" | "saved" | "corridors" | "freshness";
type SortMode = "balanced" | "time" | "cost";

const PAGE_SIZE = 3;

const POPULAR_CORRIDORS = [
  { from: "New Delhi", to: "Bhopal", tag: "Direct Express Rail", note: "Real Shatabdi & Vande Bharat timings" },
  { from: "Bhopal", to: "Chennai", tag: "Multimodal Split", note: "Compare direct & hub-transfer options" },
  { from: "Banda", to: "Chennai", tag: "1-Transfer Rail Split", note: "Real trains via Kanpur (CNB) with ≥2h buffer" },
  { from: "Indore", to: "Bengaluru", tag: "Train + Flight Split", note: "Compare estimated air vs hub-transfer options" },
];

function todayIsoIST(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function sortJourneys(list: Journey[], sortMode: SortMode): Journey[] {
  const copy = [...list];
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [navSection, setNavSection] = useState<NavSection>("home");

  const [activeTab, setActiveTab] = useState<ModeTab>("all");
  const [activeRequest, setActiveRequest] = useState<SearchRequest | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [selectedJourney, setSelectedJourney] = useState<Journey | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("balanced");
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [reportLeg, setReportLeg] = useState<Leg | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const defaultDate = todayIsoIST();

  const runSearch = async (req: SearchRequest) => {
    const today = todayIsoIST();
    if (req.travel_date < today) {
      setError(`Please choose today (${today}) or a future travel date.`);
      return;
    }

    setNavSection("home");
    setActiveRequest(req);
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
      setSelectedJourney(data.best_route ?? data.all_options[0] ?? null);
      window.setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routes");
    } finally {
      setLoading(false);
    }
  };

  if (!isAuthenticatedOrGuest) {
    return <LoginModal fullPage />;
  }

  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    {
      id: "home",
      label: "Home",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3l9-8z" />
        </svg>
      ),
    },
    {
      id: "saved",
      label: "Saved Routes",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
        </svg>
      ),
    },
    {
      id: "corridors",
      label: "Corridors",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4" />
        </svg>
      ),
    },
    {
      id: "freshness",
      label: "Data & Freshness",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2.5 2.5" />
        </svg>
      ),
    },
  ];

  const sortedTrains = searchResult ? sortJourneys(searchResult.trains, sortMode) : [];
  const sortedBuses = searchResult ? sortJourneys(searchResult.buses, sortMode) : [];
  const sortedFlights = searchResult ? sortJourneys(searchResult.flights, sortMode) : [];
  const sortedSplits = searchResult ? sortJourneys(searchResult.split_journeys, sortMode) : [];

  const modeColumns = [
    {
      key: "trains",
      title: "Trains",
      journeys: sortedTrains,
      empty: "No train routes found.",
      badge: "bg-indigo-50 text-indigo-700",
    },
    {
      key: "buses",
      title: "Buses",
      journeys: sortedBuses,
      empty: "No bus routes found.",
      badge: "bg-emerald-50 text-emerald-700",
    },
    {
      key: "flights",
      title: "Flights",
      journeys: sortedFlights,
      empty: "No flight routes found.",
      badge: "bg-sky-50 text-sky-700",
    },
  ];

  const focusedList =
    activeTab === "trains"
      ? sortedTrains
      : activeTab === "buses"
      ? sortedBuses
      : activeTab === "flights"
      ? sortedFlights
      : sortedSplits;

  const userInitial = (displayName || "G").charAt(0).toUpperCase();

  return (
    <div className="flex min-h-screen w-full">
      {/* Left deep-indigo sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col justify-between bg-gradient-to-b from-[#17193f] via-[#1c1f4a] to-[#131533] px-4 py-6 text-white lg:flex">
        <div>
          <button
            type="button"
            onClick={() => setNavSection("home")}
            className="flex w-full flex-col items-center gap-2 text-center"
          >
            <img src="/logo.svg" alt="Smart Split logo" className="h-11 w-11 rounded-2xl shadow-lg shadow-indigo-950/50" />
            <div>
              <p className="text-sm font-bold tracking-tight text-white">Smart Split-Planner</p>
              <p className="text-[10px] font-medium text-indigo-200/80">India&apos;s Multimodal Router</p>
            </div>
          </button>

          <nav className="mt-8 space-y-1.5">
            {navItems.map((item) => {
              const active = navSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNavSection(item.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#534cc9] text-white shadow-md shadow-indigo-950/40"
                      : "text-indigo-100/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-white/10 pt-4">
          <p className="font-display text-center text-sm italic text-indigo-200/90">
            Explore More
          </p>
          <p className="text-center text-[10px] leading-relaxed text-indigo-200/60">
            INR (₹) · IST · Verify fares on official operator sites before booking.
          </p>
        </div>
      </aside>

      {/* Mobile slide-over nav */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-gradient-to-b from-[#17193f] to-[#131533] p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/logo.svg" alt="Smart Split logo" className="h-8 w-8 rounded-xl" />
                <span className="text-sm font-bold">Smart Split-Planner</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1 text-indigo-200 hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <nav className="mt-6 space-y-1.5">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setNavSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                    navSection === item.id ? "bg-[#534cc9] text-white" : "text-indigo-100/80 hover:bg-white/10"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Hero Banner */}
        <div className="relative overflow-hidden border-b border-indigo-100/60">
          <img
            src="/hero-banner.png"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#ede9fe]/92 via-[#f3efff]/72 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#f5f3ff] via-transparent to-[#e0e7ff]/40" />

          <div className="relative mx-auto max-w-7xl px-4 pt-4 pb-24 sm:px-8 sm:pb-28">
            {/* Top bar inside hero */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/80 text-[#1e1b4b] shadow-xs backdrop-blur-sm lg:hidden"
                  aria-label="Open menu"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/80 px-3.5 py-1 text-[11px] font-semibold text-indigo-900 shadow-xs backdrop-blur-sm">
                  <span aria-hidden="true">✦</span>
                  India&apos;s Multimodal Split-Journey Planner
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setNavSection("freshness")}
                  title="Data freshness guide"
                  className="hidden rounded-full border border-white/80 bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-indigo-900 shadow-xs backdrop-blur-sm transition hover:bg-white sm:inline-flex"
                >
                  Freshness Info
                </button>
                {isGuest ? (
                  <button
                    type="button"
                    onClick={() => setLoginOpen(true)}
                    className="rounded-full bg-[#252459] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1e1b4b]"
                  >
                    Sign in
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span
                      title={displayName}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[#252459] text-xs font-bold text-white shadow-md"
                    >
                      {userInitial}
                    </span>
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="rounded-full border border-white/80 bg-white/85 px-3 py-1.5 text-[11px] font-semibold text-indigo-900 backdrop-blur-sm transition hover:bg-white"
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Hero heading */}
            <div className="mt-7 max-w-xl sm:mt-9">
              <h1 className="font-display text-3xl leading-tight font-bold tracking-tight text-[#1e1b4b] sm:text-5xl">
                Plan Your Journey{" "}
                <span className="italic text-[#5b50ec]">Smarter</span>
              </h1>
              <p className="mt-2.5 max-w-lg text-sm font-medium leading-relaxed text-[#2d2960]/90 sm:text-[15px]">
                Compare, verify, and split Train, Bus &amp; Flight travel — with honest freshness badges and safe transfer buffers.
              </p>
            </div>
          </div>
        </div>

        {/* Floating overlapping SearchBar */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-10 sm:px-8">
          <div className="-mt-16 relative z-20 sm:-mt-20">
            <SearchBar
              initialOrigin={activeRequest?.origin ?? ""}
              initialDestination={activeRequest?.destination ?? ""}
              initialDate={activeRequest?.travel_date ?? defaultDate}
              initialValueOfHour={activeRequest?.value_of_hour_inr ?? 150}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              loading={loading}
              onSearch={runSearch}
            />
          </div>

          {error && (
            <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Secondary nav views */}
          {navSection === "saved" && (
            <div className="mt-6">
              <SavedRoutesPanel
                activeSearch={activeRequest}
                bestFareInr={searchResult?.best_route?.total_fare_inr ?? null}
                bestDurationMins={searchResult?.best_route?.total_duration_mins ?? null}
                bestIsSplit={searchResult?.best_route?.is_split ?? false}
                onSelectRoute={(req) => void runSearch(req)}
              />
            </div>
          )}

          {navSection === "freshness" && (
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="font-display text-2xl font-bold text-[#1e1b4b]">Data Freshness &amp; Scope</h2>
              <p className="mt-1 text-sm text-slate-600">
                No free Indian transit API provides guaranteed live inventory across all three modes, so every leg displays its exact data age.
              </p>
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="text-xs font-bold text-emerald-800">● Live</p>
                  <p className="mt-1 text-xs text-emerald-900/80">
                    Fetched within the TTL window from an active source (Travelpayouts / RailRadar).
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                  <p className="text-xs font-bold text-amber-800">● Cached</p>
                  <p className="mt-1 text-xs text-amber-900/80">
                    Observed fare or availability older than the fresh TTL window.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-100/80 p-4">
                  <p className="text-xs font-bold text-slate-800">● Scheduled</p>
                  <p className="mt-1 text-xs text-slate-700">
                    Official static timetable (5,208 Indian Railways trains); confirm live seats on IRCTC.
                  </p>
                </div>
                <div className="rounded-2xl border border-dashed border-purple-300 bg-purple-50/60 p-4">
                  <p className="text-xs font-bold text-purple-800">Estimated</p>
                  <p className="mt-1 text-xs text-purple-900/80">
                    Distance/km estimate or crowd-reported bus/last-mile fare. Verify before booking.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Home & Corridors views */}
          {(navSection === "home" || navSection === "corridors") && (
            <div ref={resultsRef} className="mt-6 space-y-6">
              {(!searchResult || navSection === "corridors") && !loading && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#1e1b4b]">Popular Multimodal Corridors</h2>
                      <p className="text-xs text-slate-600">
                        Tap any corridor to test split routing, transfer buffers, and the corridor map.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {POPULAR_CORRIDORS.map((c) => (
                      <button
                        key={`${c.from}-${c.to}`}
                        type="button"
                        onClick={() =>
                          void runSearch({
                            origin: c.from,
                            destination: c.to,
                            travel_date: defaultDate,
                            value_of_hour_inr: 150,
                          })
                        }
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition hover:border-[#4f46e5] hover:bg-indigo-50/40"
                      >
                        <div>
                          <span className="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                            {c.tag}
                          </span>
                          <p className="mt-2 text-sm font-bold text-[#1e1b4b] group-hover:text-indigo-700">
                            {c.from} → {c.to}
                          </p>
                        </div>
                        <p className="mt-1.5 text-[11px] text-slate-600">{c.note}</p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {searchResult && navSection === "home" && (
                <>
                  {/* Sort bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-[#1e1b4b]">
                        {searchResult.origin} → {searchResult.destination}{" "}
                        <span className="font-medium text-slate-500">· {searchResult.travel_date}</span>
                      </h2>
                      <p className="text-xs text-slate-500">
                        Ranked at V = ₹{searchResult.value_of_hour_inr}/hr (C = Fare + V × Time + Risk)
                      </p>
                    </div>
                    <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-2xs">
                      {(
                        [
                          { id: "balanced", label: "Balanced" },
                          { id: "time", label: "Fastest" },
                          { id: "cost", label: "Cheapest" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSortMode(opt.id)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                            sortMode === opt.id
                              ? "bg-[#4f46e5] text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4-column comparison row matching mockup (NO Pareto graph) */}
                  {activeTab === "all" ? (
                    <>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                        {modeColumns.map((col) => {
                          const limit = visibleCounts[col.key] ?? PAGE_SIZE;
                          const shown = col.journeys.slice(0, limit);
                          const best = col.journeys[0];
                          const remaining = col.journeys.length - shown.length;

                          return (
                            <section
                              key={col.key}
                              className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                            >
                              <div className="mb-3 flex items-center justify-between gap-2">
                                <h3 className="text-sm font-bold text-[#1e1b4b]">{col.title}</h3>
                                {best ? (
                                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${col.badge}`}>
                                    Best: ₹{best.total_fare_inr.toLocaleString("en-IN")} · {formatDuration(best.total_duration_mins)}
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                    0
                                  </span>
                                )}
                              </div>

                              {col.journeys.length === 0 ? (
                                <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                                  {col.empty}
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {shown.map((j, idx) => (
                                    <JourneyCard
                                      key={`${col.key}-${j.journey_id}`}
                                      journey={j}
                                      compact
                                      highlight={idx === 0}
                                      isSelectedOnMap={selectedJourney?.journey_id === j.journey_id}
                                      onSelectMap={setSelectedJourney}
                                      onReportFare={setReportLeg}
                                    />
                                  ))}
                                  {remaining > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setVisibleCounts((prev) => ({
                                          ...prev,
                                          [col.key]: limit + PAGE_SIZE,
                                        }))
                                      }
                                      className="w-full rounded-xl border border-indigo-100 bg-indigo-50/60 py-1.5 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-100"
                                    >
                                      Show {remaining} more
                                    </button>
                                  )}
                                </div>
                              )}
                            </section>
                          );
                        })}

                        <RouteMapPanel
                          journey={selectedJourney ?? searchResult.best_route}
                          onOpenSavedRoutes={() => setNavSection("saved")}
                        />
                      </div>

                      {/* Split Journeys detailed cards below */}
                      {sortedSplits.length > 0 && (
                        <section className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-[#1e1b4b]">
                              Recommended Split Journeys ({sortedSplits.length})
                            </h3>
                            <span className="text-xs text-slate-500">
                              Separate tickets · check layover buffers carefully
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {sortedSplits.slice(0, visibleCounts.splits ?? 4).map((j, idx) => (
                              <JourneyCard
                                key={`split-${j.journey_id}`}
                                journey={j}
                                highlight={idx === 0}
                                isSelectedOnMap={selectedJourney?.journey_id === j.journey_id}
                                onSelectMap={setSelectedJourney}
                                onReportFare={setReportLeg}
                              />
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  ) : (
                    /* Single mode focused view */
                    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                      <div className="space-y-3.5 xl:col-span-7">
                        {focusedList.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/90 p-8 text-center text-sm text-slate-600">
                            No {activeTab} routes found for {searchResult.origin} → {searchResult.destination}.
                          </div>
                        ) : (
                          focusedList.slice(0, 8).map((j, idx) => (
                            <JourneyCard
                              key={`${activeTab}-${j.journey_id}`}
                              journey={j}
                              highlight={idx === 0}
                              isSelectedOnMap={selectedJourney?.journey_id === j.journey_id}
                              onSelectMap={setSelectedJourney}
                              onReportFare={setReportLeg}
                            />
                          ))
                        )}
                      </div>
                      <div className="xl:col-span-5">
                        <div className="sticky top-6">
                          <RouteMapPanel
                            journey={selectedJourney ?? focusedList[0] ?? searchResult.best_route}
                            onOpenSavedRoutes={() => setNavSection("saved")}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                    {searchResult.disclaimer} Train running days are treated as daily from open timetable data; bus and flight fares may be estimated.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Bottom honest trust bar */}
          <div className="mt-8 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-4">
            {[
              { title: "5,208 Real IR Trains", desc: "417,080 timetable stops" },
              { title: "Safe Transfer Buffers", desc: "Night & mode-pair rules" },
              { title: "Nearest-Hub Road Drop", desc: "Last-mile town fallback" },
              { title: "Honest Freshness Badges", desc: "Live, Cached & Estimated" },
            ].map((item) => (
              <div key={item.title} className="flex items-center gap-2.5 px-1">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-700 shadow-2xs">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <div>
                  <p className="text-xs font-bold text-[#1e1b4b]">{item.title}</p>
                  <p className="text-[10px] text-slate-600">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>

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