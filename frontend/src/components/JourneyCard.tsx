import { useEffect, useState } from "react";
import type { Journey, Leg } from "../types/transit";
import { DropPointCard } from "./DropPointCard";
import { RouteTimeline } from "./RouteTimeline";

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatTimeIST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

function ModeVectorIcon({ mode }: { mode: Leg["mode"] }) {
  if (mode === "flight") {
    return (
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700"
        title="Flight"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
          />
        </svg>
      </span>
    );
  }

  if (mode === "bus") {
    return (
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700"
        title="Bus"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="4" y="3" width="16" height="14" rx="2.5" />
          <path strokeLinecap="round" d="M4 11h16M8 17v2M16 17v2" />
          <circle cx="8" cy="14" r="1" fill="currentColor" />
          <circle cx="16" cy="14" r="1" fill="currentColor" />
        </svg>
      </span>
    );
  }

  if (mode === "road_drop") {
    return (
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-purple-200 bg-purple-50 text-purple-700"
        title="Last-mile Road Drop"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l2-5h10l2 5v5a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H8v1a1 1 0 01-1 1H6a1 1 0 01-1-1v-5z" />
          <circle cx="7.5" cy="14.5" r="1" fill="currentColor" />
          <circle cx="16.5" cy="14.5" r="1" fill="currentColor" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700"
      title="Train"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="5" y="3" width="14" height="14" rx="3" />
        <path strokeLinecap="round" d="M5 10h14M8 20l2-3M16 20l-2-3M9 6h6" />
        <circle cx="8.5" cy="13.5" r="1" fill="currentColor" />
        <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
      </svg>
    </span>
  );
}

function freshnessStyle(freshness: Leg["freshness"]): string {
  switch (freshness) {
    case "live":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "cached":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "estimated":
      return "bg-purple-50 text-purple-800 border-purple-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}


interface TrainDelayStats {
  train_number: string;
  avg_arrival_delay_mins: number | null;
  avg_departure_delay_mins: number | null;
  punctuality_pct: number | null;
  max_delay_station?: {
    stationCode?: string;
    stationName?: string;
    delayMinutes?: number;
  } | null;
}

const trainDelayCache = new Map<string, TrainDelayStats | null>();

function extractTrainNumber(serviceNumber: string): string | null {
  const match = serviceNumber.match(/\b(\d{4,5})\b/);
  return match ? match[1] : null;
}

function TrainDelayBadge({ serviceNumber, active }: { serviceNumber: string; active: boolean }) {
  const trainNo = extractTrainNumber(serviceNumber);
  const [stats, setStats] = useState<TrainDelayStats | null>(
    trainNo && trainDelayCache.has(trainNo) ? trainDelayCache.get(trainNo) ?? null : null
  );

  useEffect(() => {
    if (!active || !trainNo) return;
    if (trainDelayCache.has(trainNo)) {
      setStats(trainDelayCache.get(trainNo) ?? null);
      return;
    }

    let cancelled = false;
    const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
    fetch(`${base}/api/trains/${trainNo}/delay`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TrainDelayStats | null) => {
        trainDelayCache.set(trainNo, data);
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        trainDelayCache.set(trainNo, null);
        if (!cancelled) setStats(null);
      });

    return () => {
      cancelled = true;
    };
  }, [active, trainNo]);

  if (!stats || (stats.avg_arrival_delay_mins == null && stats.punctuality_pct == null)) {
    return null;
  }

  const avgDelay = stats.avg_arrival_delay_mins;
  const pct = stats.punctuality_pct;
  const maxSt = stats.max_delay_station;
  const tooltip = maxSt?.stationName
    ? `Worst avg delay: ${maxSt.stationName} (${maxSt.stationCode ?? ""}) ~${maxSt.delayMinutes ?? 0}m`
    : "Historical punctuality stats from RailRadar";

  const colorClass =
    avgDelay != null && avgDelay <= 15
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : avgDelay != null && avgDelay <= 45
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-rose-200 bg-rose-50 text-rose-800";

  return (
    <span
      title={tooltip}
      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${colorClass}`}
    >
      {avgDelay != null ? `Avg delay ${avgDelay}m` : "Delay stats"}
      {pct != null ? ` ? ${pct}% on-time` : ""}
    </span>
  );
}

interface JourneyCardProps {
  journey: Journey;
  highlight?: boolean;
  isSelectedOnMap?: boolean;
  onSelectMap?: (journey: Journey) => void;
  onReportFare?: (leg: Leg) => void;
}

export function JourneyCard({
  journey,
  highlight = false,
  isSelectedOnMap = false,
  onSelectMap,
  onReportFare,
}: JourneyCardProps) {
  const [expanded, setExpanded] = useState(highlight);
  const legCount = journey.legs.length;

  return (
    <article
      className={`rounded-2xl border bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${
        isSelectedOnMap
          ? "border-indigo-500 ring-2 ring-indigo-200"
          : highlight
            ? "border-indigo-300 ring-1 ring-indigo-200"
            : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            {journey.match_score_pct}% Match
          </span>
          {journey.is_split ? (
            <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
              Split ({journey.legs.length} legs)
            </span>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              Direct
            </span>
          )}
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600">
            {journey.coverage_tag}
          </span>
          {onSelectMap && (
            <button
              type="button"
              onClick={() => onSelectMap(journey)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                isSelectedOnMap
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
              }`}
            >
              {isSelectedOnMap ? "Viewing on Map" : "View on Map"}
            </button>
          )}
        </div>

        <div className="text-right">
          <p className="text-lg font-extrabold text-slate-900 sm:text-xl">
            ₹{journey.total_fare_inr.toLocaleString("en-IN")}
          </p>
          <p className="text-xs font-medium text-slate-600">
            {formatDuration(journey.total_duration_mins)} · Score ₹{Math.round(journey.weighted_cost_score)}
          </p>
        </div>
      </div>

      <RouteTimeline journey={journey} />

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50/70 hover:text-indigo-800"
        >
          <span>
            {expanded
              ? "Hide leg details"
              : `View ${legCount} ${legCount === 1 ? "leg" : "leg"} details & layovers`}
          </span>
          <svg
            className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${
              expanded ? "rotate-180" : ""
            }`}
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      </div>

      <div className="accordion-panel" data-open={expanded}>
        <div className="accordion-inner">
          <div className="mt-3.5 space-y-3">
            {journey.legs.map((leg, idx) => (
          <div key={leg.leg_id} className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <ModeVectorIcon mode={leg.mode} />
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {leg.origin_city} ({leg.origin_code}) → {leg.dest_city} ({leg.dest_code})
                  </p>
                  <p className="text-xs text-slate-600">
                    {leg.operator} · {leg.service_number}
                    {leg.travel_class ? ` · ${leg.travel_class}` : ""}
                    {leg.seat_status ? ` · ${leg.seat_status}` : ""}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p className="text-sm font-bold text-slate-900">
                  {formatTimeIST(leg.departure_ist)} – {formatTimeIST(leg.arrival_ist)} IST
                </p>
                <p className="text-xs text-slate-600">
                  {formatDuration(leg.duration_mins)} · ₹{leg.fare_inr.toLocaleString("en-IN")}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${freshnessStyle(
                    leg.freshness
                  )}`}
                >
                  {leg.freshness}: {leg.freshness_label}
                </span>
                {leg.mode === "train" && (
                  <TrainDelayBadge serviceNumber={leg.service_number} active={expanded} />
                )}
                {leg.risk_tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {tag.replace(/_/g, " ")}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-3">
                {onReportFare && leg.mode !== "road_drop" && (
                  <button
                    type="button"
                    onClick={() => onReportFare(leg)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
                  >
                    Report Fare
                  </button>
                )}
                <a
                  href={leg.booking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  Check operator →
                </a>
              </div>
            </div>

            {journey.layovers[idx] && (
              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                Layover at <span className="font-semibold">{journey.layovers[idx].hub_city}</span>:{" "}
                {journey.layovers[idx].wait_mins}m (min buffer {journey.layovers[idx].min_required_mins}m) —{" "}
                {journey.layovers[idx].protection_warning}
              </div>
            )}
          </div>
        ))}
          </div>

          {journey.drop_point && <DropPointCard dropPoint={journey.drop_point} />}
        </div>
      </div>
    </article>
  );
}
