import React, { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import type { Journey } from "../types/transit";

interface FareDurationChartProps {
  journeys: Journey[];
  bestRouteId?: string | null;
  valueOfHour: number;
  onSelectJourney?: (journey: Journey) => void;
}

function computeParetoFrontier(journeys: Journey[]): Journey[] {
  const sorted = [...journeys].sort((a, b) =>
    a.total_duration_mins !== b.total_duration_mins
      ? a.total_duration_mins - b.total_duration_mins
      : a.total_fare_inr - b.total_fare_inr
  );

  const frontier: Journey[] = [];
  let minFare = Infinity;

  for (const j of sorted) {
    if (j.total_fare_inr < minFare) {
      frontier.push(j);
      minFare = j.total_fare_inr;
    }
  }
  return frontier;
}

function categoryOf(j: Journey): "Split" | "Train" | "Flight" | "Bus" {
  if (j.is_split) return "Split";
  const m = j.legs[0]?.mode;
  if (m === "flight") return "Flight";
  if (m === "bus") return "Bus";
  return "Train";
}

const CATEGORY_COLORS: Record<"Split" | "Train" | "Flight" | "Bus", string> = {
  Split: "#4f46e5",
  Train: "#334155",
  Flight: "#0284c7",
  Bus: "#059669",
};

export const FareDurationChart: React.FC<FareDurationChartProps> = ({
  journeys,
  bestRouteId,
  valueOfHour,
  onSelectJourney,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const frontier = useMemo(() => computeParetoFrontier(journeys), [journeys]);

  useEffect(() => {
    if (!containerRef.current) return;
    const instance = echarts.init(containerRef.current);
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const byCat: Record<"Split" | "Train" | "Flight" | "Bus", Array<{ value: [number, number]; journey: Journey }>> = {
      Split: [],
      Train: [],
      Flight: [],
      Bus: [],
    };

    let bestPoint: { value: [number, number]; journey: Journey } | null = null;

    for (const j of journeys) {
      const hours = Number((j.total_duration_mins / 60).toFixed(2));
      const fare = Math.round(j.total_fare_inr);
      if (bestRouteId && j.journey_id === bestRouteId) {
        bestPoint = { value: [hours, fare], journey: j };
      } else {
        byCat[categoryOf(j)].push({ value: [hours, fare], journey: j });
      }
    }

    const frontierCoords = frontier.map((j) => [
      Number((j.total_duration_mins / 60).toFixed(2)),
      Math.round(j.total_fare_inr),
    ]);

    const option: echarts.EChartsOption = {
      animationDuration: 300,
      grid: { top: 36, right: 20, bottom: 38, left: 56 },
      tooltip: {
        trigger: "item",
        backgroundColor: "#0f172a",
        borderColor: "#334155",
        textStyle: { color: "#f8fafc", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { journey?: Journey } };
          const j = p.data?.journey;
          if (!j) return "Pareto Frontier";
          const hrs = Math.floor(j.total_duration_mins / 60);
          const mins = j.total_duration_mins % 60;
          const liveScore = Math.round(
            j.total_fare_inr + (j.total_duration_mins / 60) * valueOfHour + j.risk_penalty_inr
          );
          const path = j.legs.map((l) => `${l.origin_code}→${l.dest_code}`).join(" · ");
          return [
            `<strong>${j.is_split ? "Split Journey" : categoryOf(j)}</strong> (${j.match_score_pct}% match)`,
            `${path}`,
            `Fare: ₹${j.total_fare_inr.toLocaleString("en-IN")} · Time: ${hrs}h ${mins}m`,
            `Weighted Score (@ ₹${valueOfHour}/hr): ₹${liveScore.toLocaleString("en-IN")}`,
          ].join("<br/>");
        },
      },
      legend: {
        top: 4,
        right: 8,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: "#475569", fontSize: 11 },
      },
      xAxis: {
        type: "value",
        name: "Duration (hrs)",
        nameLocation: "middle",
        nameGap: 24,
        nameTextStyle: { color: "#64748b", fontSize: 11, fontWeight: 600 },
        axisLabel: { color: "#64748b", fontSize: 11 },
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
      },
      yAxis: {
        type: "value",
        name: "Fare (₹)",
        nameTextStyle: { color: "#64748b", fontSize: 11, fontWeight: 600 },
        axisLabel: {
          color: "#64748b",
          fontSize: 11,
          formatter: (val: number) => `₹${val}`,
        },
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
      },
      series: [
        {
          name: "Pareto Frontier",
          type: "line",
          data: frontierCoords,
          smooth: false,
          symbol: "none",
          lineStyle: { color: "#6366f1", width: 2, type: "dashed" },
          silent: true,
          z: 1,
        },
        ...(["Split", "Train", "Flight", "Bus"] as const).map((cat) => ({
          name: cat,
          type: "scatter" as const,
          symbolSize: 10,
          itemStyle: { color: CATEGORY_COLORS[cat], opacity: 0.82 },
          data: byCat[cat],
          z: 2,
        })),
        ...(bestPoint
          ? [
              {
                name: "Best Pick",
                type: "scatter" as const,
                symbol: "diamond",
                symbolSize: 16,
                itemStyle: {
                  color: "#f59e0b",
                  borderColor: "#4f46e5",
                  borderWidth: 2,
                },
                data: [bestPoint],
                z: 4,
              },
            ]
          : []),
      ],
    };

    chart.setOption(option, true);

    chart.off("click");
    chart.on("click", (params: unknown) => {
      const p = params as { data?: { journey?: Journey } };
      if (p.data?.journey && onSelectJourney) {
        onSelectJourney(p.data.journey);
      }
    });
  }, [journeys, frontier, bestRouteId, valueOfHour, onSelectJourney]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Fare vs. Duration Pareto Frontier</h3>
          <p className="text-xs text-slate-500">
            Dashed line marks non-dominated routes · Diamond updates live with ₹{valueOfHour}/hr slider
          </p>
        </div>
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
          {frontier.length} Pareto-optimal
        </span>
      </div>
      <div ref={containerRef} className="h-64 w-full" />
    </div>
  );
};

export default FareDurationChart;
