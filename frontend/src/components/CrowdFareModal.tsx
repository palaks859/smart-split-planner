import { useEffect, useState, type FormEvent } from "react";
import type { Leg } from "../types/transit";

interface CrowdFareModalProps {
  leg: Leg | null;
  onClose: () => void;
  onSubmitted: () => void;
}

const SEAT_STATUS_OPTIONS = ["CNF", "RAC", "WL", "AVAILABLE"] as const;

export function CrowdFareModal({ leg, onClose, onSubmitted }: CrowdFareModalProps) {
  const [reportedFare, setReportedFare] = useState("");
  const [travelClass, setTravelClass] = useState("");
  const [reportedStatus, setReportedStatus] = useState("CNF");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leg) return;
    setReportedFare(String(leg.fare_inr));
    setTravelClass(leg.travel_class ?? "");
    setReportedStatus(leg.seat_status || "CNF");
    setError(null);
  }, [leg]);

  if (!leg) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const fareNum = Number(reportedFare);
    if (!Number.isFinite(fareNum) || fareNum <= 0) {
      setError("Please enter a valid fare in INR greater than 0.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/crowd-fare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin_code: leg.origin_code,
          dest_code: leg.dest_code,
          mode: leg.mode,
          travel_class: travelClass.trim() || null,
          reported_fare_inr: Math.round(fareNum),
          reported_status: reportedStatus.trim() || "CNF",
        }),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail || `Failed to submit fare (${res.status})`);
      }
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit crowd fare");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crowd-fare-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="crowd-fare-modal-title" className="text-lg font-bold text-slate-900">
              Report Live Fare
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {leg.origin_city} ({leg.origin_code}) → {leg.dest_city} ({leg.dest_code}) ·{" "}
              <span className="font-semibold uppercase">{leg.mode}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report fare modal"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="crowd-fare-inr" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
              Observed Fare (INR)
            </label>
            <input
              id="crowd-fare-inr"
              type="number"
              min={1}
              required
              value={reportedFare}
              onChange={(e) => setReportedFare(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="crowd-fare-class" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                Travel Class
              </label>
              <input
                id="crowd-fare-class"
                type="text"
                value={travelClass}
                onChange={(e) => setTravelClass(e.target.value)}
                placeholder="e.g. 3A, AC_SLEEPER"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="crowd-fare-status" className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                Seat Status
              </label>
              <select
                id="crowd-fare-status"
                value={reportedStatus}
                onChange={(e) => setReportedStatus(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
              >
                {SEAT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting ? "Submitting..." : "Submit & Refresh Routes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
