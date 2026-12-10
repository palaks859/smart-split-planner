import type { Journey, Leg } from "../types/transit";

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

function modeIcon(mode: Leg["mode"]): string {
  if (mode === "flight") return "/icons/plane.svg";
  if (mode === "bus") return "/icons/bus.svg";
  return "/icons/train.svg";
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

export function JourneyCard({ journey, highlight = false }: { journey: Journey; highlight?: boolean }) {
  return (
    <article
      className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
        highlight ? "border-indigo-300 ring-1 ring-indigo-200" : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            {journey.match_score_pct}% Match
          </span>
          {journey.is_split ? (
            <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
              Split Journey ({journey.legs.length} legs)
            </span>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              Direct
            </span>
          )}
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600">
            Coverage: {journey.coverage_tag}
          </span>
        </div>

        <div className="text-right">
          <p className="text-xl font-extrabold text-slate-900">
            ₹{journey.total_fare_inr.toLocaleString("en-IN")}
          </p>
          <p className="text-xs font-medium text-slate-600">
            Total {formatDuration(journey.total_duration_mins)} · Score ₹{Math.round(journey.weighted_cost_score)}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {journey.legs.map((leg, idx) => (
          <div key={leg.leg_id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img src={modeIcon(leg.mode)} alt={leg.mode} className="h-5 w-5 opacity-85" />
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
                {leg.risk_tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {tag.replace(/_/g, " ")}
                  </span>
                ))}
              </div>

              <a
                href={leg.booking_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-indigo-700 hover:underline"
              >
                Check operator →
              </a>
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

      {journey.drop_point && (
        <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs text-purple-900">
          Nearest-hub road drop from <span className="font-semibold">{journey.drop_point.drop_hub_city}</span> to{" "}
          <span className="font-semibold">{journey.drop_point.destination_place}</span> (~
          {journey.drop_point.road_distance_km} km, ~{journey.drop_point.estimated_drive_mins} mins, est. ₹
          {journey.drop_point.estimated_fare_inr}). {journey.drop_point.disclaimer}
        </div>
      )}
    </article>
  );
}
