import React, { useEffect, useMemo, useRef, useState } from "react";

interface PlaceOption {
  place_id: string;
  name: string;
  state: string;
  place_type: string;
  coverage: string;
}

interface SearchBarProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialDate?: string;
  initialTimeValue?: number;
  initialValueOfHour?: number;
  loading: boolean;
  onValueOfHourChange?: (value: number) => void;
  onSearch: (params: {
    origin: string;
    destination: string;
    travel_date: string;
    value_of_hour_inr: number;
  }) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  initialOrigin = "",
  initialDestination = "",
  initialDate = "2026-12-20",
  initialTimeValue,
  initialValueOfHour,
  loading,
  onValueOfHourChange,
  onSearch,
}) => {
  const [origin, setOrigin] = useState(initialOrigin);
  const [destination, setDestination] = useState(initialDestination);
  const [travelDate, setTravelDate] = useState(initialDate);
  const [timeValue, setTimeValue] = useState(initialValueOfHour ?? initialTimeValue ?? 100);
  const [places, setPlaces] = useState<PlaceOption[]>([]);
  const [activeField, setActiveField] = useState<"origin" | "destination" | null>(null);
  const wrapperRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setOrigin(initialOrigin);
    setDestination(initialDestination);
    setTravelDate(initialDate);
    setTimeValue(initialValueOfHour ?? initialTimeValue ?? 100);
  }, [initialOrigin, initialDestination, initialDate, initialTimeValue, initialValueOfHour]);

  useEffect(() => {
    fetch("/api/places")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: PlaceOption[]) => {
        const seen = new Set<string>();
        const unique: PlaceOption[] = [];
        for (const item of data) {
          const key = item.name.trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            unique.push(item);
          }
        }
        unique.sort((a, b) => a.name.localeCompare(b.name));
        setPlaces(unique);
      })
      .catch(() => setPlaces([]));
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setActiveField(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filterSuggestions = (query: string): PlaceOption[] => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const startsWith = places.filter((p) => p.name.toLowerCase().startsWith(q));
    const contains = places.filter(
      (p) => !p.name.toLowerCase().startsWith(q) && p.name.toLowerCase().includes(q)
    );
    return [...startsWith, ...contains].slice(0, 8);
  };

  const originSuggestions = useMemo(() => filterSuggestions(origin), [origin, places]);
  const destSuggestions = useMemo(() => filterSuggestions(destination), [destination, places]);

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

  return (
    <form
      ref={wrapperRef}
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_1fr_210px]">
        <div className="relative">
          <label className="block text-xs font-bold tracking-wider text-slate-800 uppercase">
            ORIGIN
          </label>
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
            placeholder="Origin"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-medium placeholder:text-slate-700 focus:border-indigo-600 focus:outline-none"
          />
          {activeField === "origin" && originSuggestions.length > 0 && (
            <ul className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {originSuggestions.map((p) => (
                <li key={p.place_id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOrigin(p.name);
                      setActiveField(null);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-indigo-50"
                  >
                    <span className="font-semibold text-slate-900">{p.name}</span>
                    <span className="text-xs text-slate-500">{p.state}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={handleSwap}
          title="Swap Origin and Destination"
          className="flex h-10 w-10 items-center justify-center self-end rounded-xl border border-slate-300 bg-slate-50 text-base font-bold text-slate-800 hover:bg-slate-100"
        >
          {"\u21C4"}
        </button>

        <div className="relative">
          <label className="block text-xs font-bold tracking-wider text-slate-800 uppercase">
            DESTINATION
          </label>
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
            placeholder="Destination"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-medium placeholder:text-slate-700 focus:border-indigo-600 focus:outline-none"
          />
          {activeField === "destination" && destSuggestions.length > 0 && (
            <ul className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {destSuggestions.map((p) => (
                <li key={p.place_id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setDestination(p.name);
                      setActiveField(null);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-indigo-50"
                  >
                    <span className="font-semibold text-slate-900">{p.name}</span>
                    <span className="text-xs text-slate-500">{p.state}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold tracking-wider text-slate-800 uppercase">
            TRAVEL DATE
          </label>
          <input
            type="date"
            required
            value={travelDate}
            onChange={(e) => setTravelDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-col justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
        <div className="flex-1 max-w-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-slate-800 uppercase">
              TIME VALUE (V)
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-900">
              {"\u20B9"}{timeValue}/hr
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1000}
            step={25}
            value={timeValue}
            onChange={(e) => {
              const next = Number(e.target.value);
              setTimeValue(next);
              onValueOfHourChange?.(next);
            }}
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600"
          />
          <div className="mt-1 flex justify-between text-[11px] font-medium text-slate-600">
            <span>{"\u20B9"}0/hr (Cheapest)</span>
            <span>{"\u20B9"}500/hr (Balanced)</span>
            <span>{"\u20B9"}1000/hr (Fastest)</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !origin.trim() || !destination.trim()}
          className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Searching..." : "Find Split & Direct Routes"}
        </button>
      </div>
    </form>
  );
};