import React from "react";

export const SplitBeamBanner: React.FC = () => {
  return (
    <div
      className="my-4 rounded-xl border border-slate-200/90 bg-gradient-to-r from-indigo-50/60 via-amber-50/50 to-sky-50/60 px-4 py-3"
      aria-label="Split journey illustration: Bhopal train to Hyderabad hub to Chennai flight"
    >
      <div className="flex items-center justify-between gap-1.5">
        {/* Origin Node: BPL Train */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 shadow-xs">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="5" y="3" width="14" height="14" rx="3" />
              <path strokeLinecap="round" d="M5 10h14M8 20l2-3M16 20l-2-3M9 6h6" />
              <circle cx="8.5" cy="13.5" r="1" fill="currentColor" />
              <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
            </svg>
          </div>
          <span className="text-[11px] font-bold tracking-wide text-indigo-900">BPL</span>
        </div>

        {/* Beam 1: Indigo -> Amber */}
        <div className="relative flex-1 pb-4">
          <svg className="h-5 w-full overflow-visible" viewBox="0 0 100 20" preserveAspectRatio="none">
            <defs>
              <linearGradient id="beam-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#4f46e5" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
            </defs>
            <path
              d="M 2 10 Q 50 2 98 10"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M 2 10 Q 50 2 98 10"
              fill="none"
              stroke="url(#beam-grad-1)"
              strokeWidth="2.5"
              strokeLinecap="round"
              className="animate-beam-flow"
            />
          </svg>
        </div>

        {/* Center Pulsing Node: HYB Split Hub */}
        <div className="flex flex-col items-center gap-1">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-700 shadow-sm">
            <span
              className="absolute inset-0 rounded-full border border-amber-400/70 animate-ping motion-reduce:animate-none"
              style={{ animationDuration: "2.4s" }}
            />
            <svg className="relative h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path strokeLinecap="round" d="M12 3v3M12 18v3M3 12h3M18 12h3" />
            </svg>
          </div>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-900">
            HYB Split
          </span>
        </div>

        {/* Beam 2: Amber -> Sky */}
        <div className="relative flex-1 pb-4">
          <svg className="h-5 w-full overflow-visible" viewBox="0 0 100 20" preserveAspectRatio="none">
            <defs>
              <linearGradient id="beam-grad-2" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>
            <path
              d="M 2 10 Q 50 18 98 10"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M 2 10 Q 50 18 98 10"
              fill="none"
              stroke="url(#beam-grad-2)"
              strokeWidth="2.5"
              strokeLinecap="round"
              className="animate-beam-flow-delayed"
            />
          </svg>
        </div>

        {/* Destination Node: MAA Flight */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 shadow-xs">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
              />
            </svg>
          </div>
          <span className="text-[11px] font-bold tracking-wide text-sky-900">MAA</span>
        </div>
      </div>
    </div>
  );
};
