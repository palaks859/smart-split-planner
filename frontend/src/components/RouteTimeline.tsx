import React from "react";
import type { Journey, Leg } from "../types/transit";

function formatShortDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function legBadgeStyle(mode: Leg["mode"]): string {
  switch (mode) {
    case "flight":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "bus":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "road_drop":
      return "border-purple-200 bg-purple-50 text-purple-800";
    default:
      return "border-indigo-200 bg-indigo-50 text-indigo-800";
  }
}

function legModeLabel(mode: Leg["mode"]): string {
  switch (mode) {
    case "flight":
      return "Air";
    case "bus":
      return "Bus";
    case "road_drop":
      return "Cab";
    default:
      return "Rail";
  }
}

export const RouteTimeline: React.FC<{ journey: Journey }> = ({ journey }) => {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2">
      {journey.legs.map((leg, idx) => {
        const layover = journey.layovers[idx];
        return (
          <React.Fragment key={leg.leg_id}>
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${legBadgeStyle(
                leg.mode
              )}`}
            >
              <span className="uppercase opacity-75">{legModeLabel(leg.mode)}</span>
              <span>
                {leg.origin_code} → {leg.dest_code}
              </span>
              <span className="opacity-75">· {formatShortDuration(leg.duration_mins)}</span>
            </div>

            {layover && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  layover.is_safe
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-rose-200 bg-rose-50 text-rose-800"
                }`}
                title={layover.protection_warning}
              >
                {layover.hub_code} · {formatShortDuration(layover.wait_mins)} wait
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
