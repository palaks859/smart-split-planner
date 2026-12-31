import type { Journey, Leg } from "../types/transit";
import { DropPointCard } from "./DropPointCard";

export function formatDuration(mins: number): string {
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

function freshnessStyle(freshness: Leg["freshness"]): string {
  switch (freshness) {
    case "live":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "cached":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "estimated":
      return "border-dashed border-purple-300 bg-purple-50 text-purple-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function freshnessDot(freshness: Leg["freshness"]): string {
  switch (freshness) {
    case "live":
      return "bg-emerald-500";
    case "cached":
      return "bg-amber-500";
    case "estimated":
      return "bg-purple-500";
    default:
      return "bg-slate-400";
  }
}

function ModeIcon({ mode }: { mode: Leg["mode"] }) {
  if (mode === "flight") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="4" y="3" width="16" height="14" rx="2.5" />
          <path strokeLinecap="round" d="M4 11h16M8 17v2M16 17v2" />
        </svg>
      </span>
    );
  }
  if (mode === "road_drop") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l2-5h10l2 5v5a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H8v1a1 1 0 01-1 1H6a1 1 0 01-1-1v-5z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80">
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="5" y="3" width="14" height="14" rx="3" />
        <path strokeLinecap="round" d="M5 10h14M8 20l2-3M16 20l-2-3" />
      </svg>
    </span>
  );
}

interface JourneyCardProps {
  journey: Journey;
  highlight?: boolean;
  compact?: boolean;
  isSelectedOnMap?: boolean;
  onSelectMap?: (journey: Journey) => void;
  onReportFare?: (leg: Leg) => void;
}

export function JourneyCard({
  journey,
  highlight = false,
  compact = false,
  isSelectedOnMap = false,
  onSelectMap,
  onReportFare,
}: JourneyCardProps) {
  const firstLeg = journey.legs[0];
  const lastLeg = journey.legs[journey.legs.length - 1];

  if (compact && firstLeg && lastLeg) {
    return (
      <article
        onClick={() => onSelectMap?.(journey)}
        className={`cursor-pointer rounded-2xl border bg-white p-3.5 transition ${
          isSelectedOnMap
            ? "border-indigo-500 ring-2 ring-indigo-200/80 shadow-md shadow-indigo-500/10"
            : highlight
            ? "border-indigo-200 bg-gradient-to-br from-indigo-50/50 to-white shadow-xs hover:border-indigo-400"
            : "border-slate-200/90 hover:border-indigo-300 hover:shadow-xs"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {highlight && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                  ★ {journey.match_score_pct}% Best
                </span>
              )}
              {!highlight && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {journey.match_score_pct}% Match
                </span>
              )}
              {journey.is_split && (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                  Split ({journey.legs.length})
                </span>
              )}
            </div>
            <p className="mt-1.5 truncate text-xs font-bold text-[#1e1b4b]">
              {journey.is_split
                ? `${firstLeg.origin_code} → ${lastLeg.dest_code}`
                : firstLeg.service_number}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              {formatDuration(journey.total_duration_mins)}
              {firstLeg.travel_class ? ` · ${firstLeg.travel_class}` : ""}
              {firstLeg.seat_status ? ` · ${firstLeg.seat_status}` : ""}
            </p>
          </div>
          <p className="shrink-0 text-sm font-extrabold text-[#1e1b4b]">
            ₹{journey.total_fare_inr.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
          <span>
            {firstLeg.origin_code} {formatTimeIST(firstLeg.departure_ist)}
          </span>
          <span className="h-px flex-1 bg-indigo-200" />
          <span>
            {lastLeg.dest_code} {formatTimeIST(lastLeg.arrival_ist)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${freshnessStyle(
              firstLeg.freshness
            )}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${freshnessDot(firstLeg.freshness)}`} />
            {firstLeg.freshness} · {firstLeg.freshness_label}
          </span>

          <div className="flex items-center gap-2">
            {onReportFare && firstLeg.mode !== "road_drop" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReportFare(firstLeg);
                }}
                className="text-[10px] font-semibold text-slate-600 hover:text-indigo-700 hover:underline"
              >
                Report fare
              </button>
            )}
            <a
              href={firstLeg.booking_url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[10px] font-bold text-indigo-700 hover:underline"
            >
              Check operator ↗
            </a>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`rounded-2xl border bg-white p-4 shadow-xs transition sm:p-5 ${
        isSelectedOnMap
          ? "border-indigo-500 ring-2 ring-indigo-200/80"
          : highlight
          ? "border-indigo-200 bg-gradient-to-br from-indigo-50/40 via-white to-white ring-1 ring-indigo-100"
          : "border-slate-200/90"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#252459] px-2.5 py-1 text-[11px] font-bold text-white">
            {journey.match_score_pct}% Match
          </span>
          {journey.is_split ? (
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800">
              Split ({journey.legs.length} legs)
            </span>
          ) : (
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              Direct
            </span>
          )}
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {journey.coverage_tag}
          </span>
          {onSelectMap && (
            <button
              type="button"
              onClick={() => onSelectMap(journey)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                isSelectedOnMap
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-50"
              }`}
            >
              {isSelectedOnMap ? "Viewing on Map" : "View on Map"}
            </button>
          )}
        </div>

        <div className="text-right">
          <p className="text-xl font-extrabold text-[#1e1b4b]">
            ₹{journey.total_fare_inr.toLocaleString("en-IN")}
          </p>
          <p className="text-xs font-medium text-slate-600">
            {formatDuration(journey.total_duration_mins)} · Score ₹{Math.round(journey.weighted_cost_score)}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {journey.legs.map((leg, idx) => (
          <div key={leg.leg_id} className="rounded-xl border border-indigo-100/80 bg-[#f8f7ff]/70 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <ModeIcon mode={leg.mode} />
                <div>
                  <p className="text-sm font-bold text-[#1e1b4b]">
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
                <p className="text-sm font-bold text-[#1e1b4b]">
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${freshnessStyle(
                    leg.freshness
                  )}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${freshnessDot(leg.freshness)}`} />
                  {leg.freshness}: {leg.freshness_label}
                </span>
                {leg.risk_tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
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
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
                  >
                    Report Fare
                  </button>
                )}
                <a
                  href={leg.booking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-indigo-700 hover:underline"
                >
                  Check operator ↗
                </a>
              </div>
            </div>

            {journey.layovers[idx] && (
              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-[11px] text-amber-900">
                Layover at <strong>{journey.layovers[idx].hub_city}</strong>:{" "}
                {journey.layovers[idx].wait_mins}m (min buffer {journey.layovers[idx].min_required_mins}m) —{" "}
                {journey.layovers[idx].protection_warning}
              </div>
            )}
          </div>
        ))}
      </div>

      {journey.drop_point && <DropPointCard dropPoint={journey.drop_point} />}
    </article>
  );
}
