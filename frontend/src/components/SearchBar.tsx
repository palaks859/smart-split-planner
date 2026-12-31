import React, { useEffect, useRef, useState } from "react";
import type { PlaceSuggestion } from "../types/transit";

export type ModeTab = "all" | "trains" | "buses" | "flights";

interface SearchBarProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialDate?: string;
  initialValueOfHour?: number;
  activeTab: ModeTab;
  onTabChange: (tab: ModeTab) => void;
  loading: boolean;
  onSearch: (params: {
    origin: string;
    destination: string;
    travel_date: string;
    value_of_hour_inr: number;
  }) => void;
}

const MODE_TABS: { id: ModeTab; label: string; icon: React.ReactNode }[] = [
  {
    id: "all",
    label: "Split Journey (All Modes)",
    icon: (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
      </svg>
    ),
  },
  {
    id: "trains",
    label: "Trains",
    icon: (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="5" y="3" width="14" height="14" rx="3" />
        <path strokeLinecap="round" d="M5 10h14M8 20l2-3M16 20l-2-3" />
      </svg>
    ),
  },
  {
    id: "buses",
    label: "Buses",
    icon: (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="4" y="3" width="16" height="14" rx="2.5" />
        <path strokeLinecap="round" d="M4 11h16M8 17v2M16 17v2" />
      </svg>
    ),
  },
  {
    id: "flights",
    label: "Flights",
    icon: (
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
        />
      </svg>
    ),
  },
];

export const SearchBar: React.FC<SearchBarProps> = ({
  initialOrigin = "",
  initialDestination = "",
  initialDate = "2026-12-26",
  initialValueOfHour = 150,
  activeTab,
  onTabChange,
  loading,
  onSearch,
}) => {
  const [origin, setOrigin] = useState(initialOrigin);
  const [destination, setDestination] = useState(initialDestination);
  const [travelDate, setTravelDate] = useState(initialDate);
  const [timeValue, setTimeValue] = useState(initialValueOfHour);
  const [originSuggestions, setOriginSuggestions] = useState<PlaceSuggestion[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<PlaceSuggestion[]>([]);
  const [activeField, setActiveField] = useState<"origin" | "destination" | null>(null);
  const wrapperRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setOrigin(initialOrigin);
    setDestination(initialDestination);
    setTravelDate(initialDate);
    setTimeValue(initialValueOfHour);
  }, [initialOrigin, initialDestination, initialDate, initialValueOfHour]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setActiveField(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const today = new Date();
  const maxDateObj = new Date(today);
  maxDateObj.setDate(today.getDate() + 60); // IRCTC 60-day advance booking window
  const formatYMD = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const minDate = formatYMD(today);
  const maxDate = formatYMD(maxDateObj);

  // Live debounced backend autocomplete across all 8,110 places in smart_split.db
  useEffect(() => {
    if (activeField !== "origin") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const q = origin.trim();
      fetch(`/api/places?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : []))
        .then((data: PlaceSuggestion[]) => setOriginSuggestions(data))
        .catch((err) => {
          if (err?.name !== "AbortError") setOriginSuggestions([]);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [origin, activeField]);

  useEffect(() => {
    if (activeField !== "destination") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const q = destination.trim();
      fetch(`/api/places?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : []))
        .then((data: PlaceSuggestion[]) => setDestSuggestions(data))
        .catch((err) => {
          if (err?.name !== "AbortError") setDestSuggestions([]);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [destination, activeField]);

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
    setActiveField(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim()) return;
    setActiveField(null);
    onSearch({
      origin: origin.trim(),
      destination: destination.trim(),
      travel_date: travelDate,
      value_of_hour_inr: timeValue,
    });
  };

  const renderSuggestions = (
    items: PlaceSuggestion[],
    onSelect: (name: string) => void
  ) => (
    <ul className="absolute right-0 left-0 z-40 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
      {items.map((p) => (
        <li key={p.place_id}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(p.name);
              setActiveField(null);
            }}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-sm transition hover:bg-indigo-50"
          >
            <div className="min-w-0">
              <span className="font-semibold text-[#1e1b4b]">{p.name}</span>
              {p.codes.length > 0 && (
                <span className="ml-2 text-xs font-medium text-indigo-600">
                  {p.codes.slice(0, 3).join(" / ")}
                </span>
              )}
            </div>
            <span className="shrink-0 text-[11px] text-slate-500">{p.state}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <form
      ref={wrapperRef}
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      {/* Top mode tab row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {MODE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#4f46e5] text-white shadow-xs"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700">
          <svg className="h-3.5 w-3.5 text-[#4f46e5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          INR &amp; IST · Freshness-Tagged
        </span>
      </div>

      {/* Inputs row */}
      <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_1fr_200px]">
        <div className="relative">
          <label className="block text-[11px] font-semibold text-slate-600">From</label>
          <div className="relative mt-1">
            <svg
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-indigo-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-6-5.373-6-10a6 6 0 1112 0c0 4.627-6 10-6 10z" />
              <circle cx="12" cy="11" r="2.2" />
            </svg>
            <input
              type="text"
              autoComplete="off"
              required
              value={origin}
              onFocus={() => setActiveField("origin")}
              onChange={(e) => {
                setOrigin(e.target.value);
                setActiveField("origin");
              }}
              placeholder="City or station code (e.g. New Delhi)"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-9 text-sm font-semibold text-[#1e1b4b] placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            />
          </div>
          {activeField === "origin" &&
            originSuggestions.length > 0 &&
            renderSuggestions(originSuggestions, (name) => setOrigin(name))}
        </div>

        <button
          type="button"
          onClick={handleSwap}
          title="Swap Origin and Destination"
          className="flex h-10 w-10 items-center justify-center self-end rounded-full border border-indigo-100 bg-indigo-50/70 text-sm font-bold text-indigo-700 transition hover:bg-indigo-100"
        >
          {"\u21C4"}
        </button>

        <div className="relative">
          <label className="block text-[11px] font-semibold text-slate-600">To</label>
          <div className="relative mt-1">
            <svg
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-indigo-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-6-5.373-6-10a6 6 0 1112 0c0 4.627-6 10-6 10z" />
              <circle cx="12" cy="11" r="2.2" />
            </svg>
            <input
              type="text"
              autoComplete="off"
              required
              value={destination}
              onFocus={() => setActiveField("destination")}
              onChange={(e) => {
                setDestination(e.target.value);
                setActiveField("destination");
              }}
              placeholder="City, town, or station (e.g. Bhopal)"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-9 text-sm font-semibold text-[#1e1b4b] placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            />
          </div>
          {activeField === "destination" &&
            destSuggestions.length > 0 &&
            renderSuggestions(destSuggestions, (name) => setDestination(name))}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Departure Date</label>
          <input
            type="date"
          min={minDate}
          max={maxDate}
            required
            value={travelDate}
            onChange={(e) => setTravelDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1e1b4b] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
        </div>
      </div>

      {/* Time value slider + CTA row */}
      <div className="mt-4 flex flex-col justify-between gap-4 border-t border-slate-200 pt-4 sm:flex-row sm:items-center">
        <div className="max-w-md flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Time Value (V):{" "}
              <strong className="text-slate-900">₹{timeValue}/hr</strong>
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
              {timeValue <= 150
                ? "Cost-First Ranking"
                : timeValue >= 600
                ? "Speed-First Ranking"
                : "Balanced Value"}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1000}
            step={25}
            value={timeValue}
            onChange={(e) => setTimeValue(Number(e.target.value))}
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#4f46e5]"
          />
          <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500">
            <span>Cheapest ₹0/hr</span>
            <span>Balanced ₹500/hr</span>
            <span>Fastest ₹1000/hr</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !origin.trim() || !destination.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4f46e5] px-7 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#4338ca] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>{loading ? "Searching..." : "Find Split & Direct Routes"}</span>
          {!loading && <span aria-hidden="true">→</span>}
        </button>
      </div>
    </form>
  );
};