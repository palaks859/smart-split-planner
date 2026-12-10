import type { DropPointInfo } from "../types/transit";

interface DropPointCardProps {
  dropPoint: DropPointInfo;
}

export function DropPointCard({ dropPoint }: DropPointCardProps) {
  return (
    <div className="mt-3.5 rounded-xl border border-indigo-200 bg-slate-50 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-white text-indigo-700">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 21s-6-5.373-6-10a6 6 0 1112 0c0 4.627-6 10-6 10z"
              />
              <circle cx="12" cy="11" r="2.2" />
            </svg>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
              Nearest-Hub Road Drop
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {dropPoint.drop_hub_city} ({dropPoint.drop_hub_code}) → {dropPoint.destination_place}
            </p>
            <p className="mt-1 text-xs text-slate-600">{dropPoint.disclaimer}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800">
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
            {dropPoint.road_distance_km} km
          </span>
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
            ~{dropPoint.estimated_drive_mins} mins
          </span>
          <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold text-indigo-900">
            Est. ₹{dropPoint.estimated_fare_inr.toLocaleString("en-IN")}
          </span>
        </div>
      </div>
    </div>
  );
}
