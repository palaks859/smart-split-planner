import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Journey } from "../types/transit";

interface StopCoord {
  stop_code: string;
  stop_name: string;
  mode: string;
  lat: number;
  lon: number;
  city: string;
}

interface RouteMapPanelProps {
  journey: Journey | null;
}

const MODE_COLORS: Record<string, string> = {
  train: "#4f46e5",
  flight: "#0284c7",
  bus: "#059669",
  road_drop: "#d97706",
};

const RASTER_OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export const RouteMapPanel: React.FC<RouteMapPanelProps> = ({ journey }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [coordsMap, setCoordsMap] = useState<Record<string, StopCoord>>({});

  useEffect(() => {
    fetch("/api/stops/coords")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => setCoordsMap(data))
      .catch(() => setCoordsMap({}));
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: RASTER_OSM_STYLE,
      center: [78.9629, 21.5937],
      zoom: 4.3,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !journey) return;

    const renderRoute = () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const style = map.getStyle();
      if (style?.layers) {
        style.layers.forEach((layer: { id: string }) => {
          if (layer.id.startsWith("leg-line-")) {
            map.removeLayer(layer.id);
          }
        });
      }
      if (style?.sources) {
        Object.keys(style.sources).forEach((srcId) => {
          if (srcId.startsWith("leg-src-")) {
            map.removeSource(srcId);
          }
        });
      }

      const bounds = new maplibregl.LngLatBounds();
      let pointCount = 0;

      const findCityCoord = (cityName: string): StopCoord | undefined => {
        return Object.values(coordsMap).find(
          (c) => c.city.toLowerCase() === cityName.toLowerCase()
        );
      };

      journey.legs.forEach((leg, idx) => {
        const from = coordsMap[leg.origin_code] ?? findCityCoord(leg.origin_city);
        const to = coordsMap[leg.dest_code] ?? findCityCoord(leg.dest_city);
        if (!from || !to) return;

        const srcId = `leg-src-${idx}`;
        const layerId = `leg-line-${idx}`;
        const color = MODE_COLORS[leg.mode] ?? "#4f46e5";

        map.addSource(srcId, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: [
                [from.lon, from.lat],
                [to.lon, to.lat],
              ],
            },
          },
        });

        map.addLayer({
          id: layerId,
          type: "line",
          source: srcId,
          paint: {
            "line-color": color,
            "line-width": 4.5,
            "line-dasharray": leg.mode === "road_drop" ? [2, 2] : [1, 0],
          },
        });

        [
          { stop: from, label: `${leg.origin_city} (${leg.origin_code})` },
          { stop: to, label: `${leg.dest_city} (${leg.dest_code})` },
        ].forEach(({ stop, label }) => {
          const el = document.createElement("div");
          el.className = "h-4 w-4 rounded-full border-2 border-white shadow-md";
          el.style.backgroundColor = color;

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([stop.lon, stop.lat])
            .setPopup(
              new maplibregl.Popup({ offset: 12 }).setHTML(
                `<div style="font-family:sans-serif;font-size:12px;color:#0f172a;">
                  <strong>${label}</strong><br/>
                  <span>${stop.stop_name}</span>
                </div>`
              )
            )
            .addTo(map);
          markersRef.current.push(marker);
          bounds.extend([stop.lon, stop.lat]);
          pointCount += 1;
        });
      });

      if (pointCount > 0) {
        map.fitBounds(bounds, { padding: 55, maxZoom: 7.5, duration: 650 });
      }
    };

    if (map.isStyleLoaded()) {
      renderRoute();
    } else {
      map.once("load", renderRoute);
    }
  }, [journey, coordsMap]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Interactive Corridor & Hub Transfer Map
          </h3>
          <p className="text-xs text-slate-700">
            {journey
              ? `Showing ${journey.legs.map((l) => `${l.origin_city} (${l.origin_code})`).join(" \u2192 ")} \u2192 ${
                  journey.legs[journey.legs.length - 1]?.dest_city
                }`
              : "Select Origin and Destination to plot stations, airports & transfer hubs"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-800">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-indigo-600" /> Train
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-600" /> Flight
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" /> Bus
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-600" /> Road Drop
          </span>
        </div>
      </div>

      <div ref={containerRef} className="h-72 w-full overflow-hidden rounded-xl border border-slate-200" />

      {journey && journey.layovers.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {journey.layovers.map((lay, i) => (
            <span
              key={i}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
            >
              Transfer Hub: <strong>{lay.hub_city}</strong> ({lay.wait_mins}m layover · min {lay.min_required_mins}m)
            </span>
          ))}
        </div>
      )}
    </section>
  );
};