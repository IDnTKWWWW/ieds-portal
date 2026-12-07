import React from "react";

export type BadgeTone = "emerald" | "amber" | "crimson" | "navy" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald:
    "bg-emerald-50 text-emerald-800 border-emerald-200 ring-emerald-500/20",
  amber: "bg-amber-50 text-amber-800 border-amber-200 ring-amber-500/20",
  crimson: "bg-red-50 text-red-800 border-red-200 ring-red-500/20",
  navy: "bg-[#0B1354]/10 text-[#0B1354] border-[#0B1354]/25 ring-[#0B1354]/15",
  slate: "bg-slate-100 text-slate-700 border-slate-200 ring-slate-400/20",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  crimson: "bg-red-600",
  navy: "bg-[#0B1354]",
  slate: "bg-slate-400",
};

export function StatusBadge({
  label,
  tone = "slate",
  pulse = false,
  className = "",
}: {
  label: string;
  tone?: BadgeTone;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider font-mono-tabular whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone]} ${pulse ? "animate-pulse" : ""}`}
      />
      {label}
    </span>
  );
}
