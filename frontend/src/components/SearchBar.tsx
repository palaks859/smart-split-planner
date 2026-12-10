import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PlaceSuggestion, SearchRequest } from "../types/transit";

interface SearchBarProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialDate?: string;
  initialValueOfHour?: number;
  loading?: boolean;
  onSearch: (req: SearchRequest) => void;
}

interface PlaceInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (val: string) => void;
}

function PlaceAutocompleteInput({ id, label, placeholder, value, onChange }: PlaceInputProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/places?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data: PlaceSuggestion[] = await res.json();
        setSuggestions(data);
        setActiveIndex(-1);
      } catch {
        // Ignore aborted or offline autocomplete errors
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [value]);

  const selectSuggestion = (item: PlaceSuggestion) => {
    onChange(item.name);
    setOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
        {label}
      </label>
      <input
        id={id}
        type="text"
        required
        minLength={2}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open || suggestions.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((prev) => (prev + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
          } else if (e.key === "Enter" && activeIndex >= 0) {
            e.preventDefault();
            selectSuggestion(suggestions[activeIndex]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder-slate-400 shadow-2xs transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
      />

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg"
        >
          {suggestions.map((item, idx) => (
            <li
              key={item.place_id}
              role="option"
              aria-selected={idx === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                selectSuggestion(item);
              }}
              className={`flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-sm transition ${
                idx === activeIndex ? "bg-indigo-50 text-indigo-950" : "text-slate-900 hover:bg-slate-50"
              }`}
            >
              <div>
                <p className="font-semibold text-slate-900">{item.name}</p>
                <p className="text-xs text-slate-500">
                  {item.state} · {item.place_type}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1">
                {item.codes.slice(0, 3).map((code) => (
                  <span
                    key={code}
                    className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700"
                  >
                    {code}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SearchBar({
  initialOrigin = "Bhopal",
  initialDestination = "Chennai",
  initialDate = "2026-12-20",
  initialValueOfHour = 100,
  loading = false,
  onSearch,
}: SearchBarProps) {
  const [origin, setOrigin] = useState(initialOrigin);
  const [destination, setDestination] = useState(initialDestination);
  const [travelDate, setTravelDate] = useState(initialDate);
  const [valueOfHour, setValueOfHour] = useState(initialValueOfHour);

  useEffect(() => {
    setOrigin(initialOrigin);
  }, [initialOrigin]);

  useEffect(() => {
    setDestination(initialDestination);
  }, [initialDestination]);

  useEffect(() => {
    setTravelDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    setValueOfHour(initialValueOfHour);
  }, [initialValueOfHour]);

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim() || !travelDate) return;
    onSearch({
      origin: origin.trim(),
      destination: destination.trim(),
      travel_date: travelDate,
      value_of_hour_inr: valueOfHour,
      max_transfers: 2,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
        <div className="md:col-span-4">
          <PlaceAutocompleteInput
            id="search-origin"
            label="Origin"
            placeholder="e.g. Bhopal, BPL"
            value={origin}
            onChange={setOrigin}
          />
        </div>

        <div className="flex items-center justify-center md:col-span-1 md:pb-1">
          <button
            type="button"
            onClick={handleSwap}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 16l-4-4m0 0l4-4m-4 4h18m-4 4l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </button>
        </div>

        <div className="md:col-span-4">
          <PlaceAutocompleteInput
            id="search-destination"
            label="Destination"
            placeholder="e.g. Chennai, Banda"
            value={destination}
            onChange={setDestination}
          />
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="search-date"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Travel Date
          </label>
          <input
            id="search-date"
            type="date"
            required
            value={travelDate}
            onChange={(e) => setTravelDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 shadow-2xs transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex-1 sm:max-w-md">
          <div className="flex items-center justify-between">
            <label htmlFor="time-value-slider" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Time Value (v)
            </label>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
              ₹{valueOfHour}/hr
            </span>
          </div>
          <input
            id="time-value-slider"
            type="range"
            min={0}
            max={1000}
            step={25}
            value={valueOfHour}
            onChange={(e) => setValueOfHour(Number(e.target.value))}
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600"
          />
          <div className="mt-1 flex justify-between text-[11px] font-medium text-slate-500">
            <span>₹0/hr (Cheapest)</span>
            <span>₹500/hr (Balanced)</span>
            <span>₹1000/hr (Fastest)</span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-600/30 focus:outline-none disabled:cursor-not-allowed disabled:bg-indigo-300"
        >
          {loading ? "Searching..." : "Find Split & Direct Routes"}
        </button>
      </div>
    </form>
  );
}
