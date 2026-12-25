import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import type { SavedRoute, SearchRequest } from "../types/transit";

interface SavedRoutesPanelProps {
  activeSearch: SearchRequest | null;
  bestFareInr?: number | null;
  bestDurationMins?: number | null;
  onSelectRoute: (req: SearchRequest) => void;
}

export function SavedRoutesPanel({
  activeSearch,
  bestFareInr,
  bestDurationMins,
  onSelectRoute,
}: SavedRoutesPanelProps) {
  const { userId, session, isGuest } = useAuth();
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-User-Id": userId,
    };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    return headers;
  }, [session?.access_token, userId]);

  const fetchSavedRoutes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/saved-routes?user_id=${encodeURIComponent(userId)}`, {
        headers: authHeaders(),
      });
      if (!res.ok) {
        if (res.status === 404) {
          setRoutes([]);
          return;
        }
        throw new Error(`Failed to load saved routes (${res.status})`);
      }
      const data: SavedRoute[] = await res.json();
      setRoutes(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved routes");
    } finally {
      setLoading(false);
    }
  }, [authHeaders, userId]);

  useEffect(() => {
    void fetchSavedRoutes();
  }, [fetchSavedRoutes]);

  const handleBookmarkCurrent = async () => {
    if (!activeSearch) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/saved-routes", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          user_id: userId,
          label: `${activeSearch.origin} → ${activeSearch.destination}`,
          origin: activeSearch.origin,
          destination: activeSearch.destination,
          travel_date: activeSearch.travel_date,
          value_of_hour_inr: activeSearch.value_of_hour_inr,
          best_summary:
            bestFareInr != null || bestDurationMins != null
              ? {
                  best_fare_inr: bestFareInr ?? null,
                  best_duration_mins: bestDurationMins ?? null,
                }
              : null,
        }),
      });
      if (!res.ok) {
        throw new Error(`Could not save route (${res.status})`);
      }
      const created: SavedRoute = await res.json();
      setRoutes((prev) => [created, ...prev.filter((r) => String(r.route_id) !== String(created.route_id))]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save route");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (routeId: string | number) => {
    setError(null);
    try {
      const res = await fetch(
        `/api/saved-routes/${encodeURIComponent(String(routeId))}?user_id=${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: authHeaders(),
        }
      );
      if (!res.ok) {
        throw new Error(`Could not delete route (${res.status})`);
      }
      setRoutes((prev) => prev.filter((r) => String(r.route_id) !== String(routeId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete route");
    }
  };

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Saved Routes</h2>
          <p className="text-xs text-slate-500">
            {isGuest ? "Stored under your local guest ID" : "Synced to your account"}
          </p>
        </div>

        <button
          type="button"
          onClick={handleBookmarkCurrent}
          disabled={!activeSearch || saving}
          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
            <path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z" />
          </svg>
          {saving ? "Saving..." : "Bookmark Search"}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <div className="mt-4 space-y-2.5">
        {loading ? (
          <p className="text-xs text-slate-500">Loading saved routes...</p>
        ) : routes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-600">
            No saved routes yet. Search for a journey and click{" "}
            <span className="font-semibold text-slate-800">Bookmark Search</span>.
          </div>
        ) : (
          routes.map((route) => {
            const fare =
              route.best_fare_inr ??
              (route as unknown as { best_summary?: { best_fare_inr?: number | null } }).best_summary?.best_fare_inr;
            return (
              <div
                key={route.route_id}
                className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 transition hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <button
                  type="button"
                  onClick={() =>
                    onSelectRoute({
                      origin: route.origin,
                      destination: route.destination,
                      travel_date: route.travel_date,
                      value_of_hour_inr: route.value_of_hour_inr,
                      max_transfers: 2,
                    })
                  }
                  className="flex-1 text-left"
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {route.origin} <span className="text-slate-400">→</span> {route.destination}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {route.travel_date} · ₹{route.value_of_hour_inr}/hr
                    {fare != null ? ` · ₹${fare.toLocaleString("en-IN")}` : ""}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(route.route_id)}
                  title="Remove saved route"
                  aria-label={`Delete saved route ${route.origin} to ${route.destination}`}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"
                >
                  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}