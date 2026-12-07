import React from "react";
import {
  Activity,
  DollarSign,
  ShieldAlert,
  Target,
} from "lucide-react";
import type { DashboardMetrics } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";

function formatUsdCompact(amount: number): string {
  if (amount >= 1_000_000) {
    return `$${(amount / 1_000_000).toFixed(2)}M`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function KpiGrid({ metrics }: { metrics: DashboardMetrics }) {
  const passTone =
    metrics.as9100_pass_rate_pct >= 85
      ? "emerald"
      : metrics.as9100_pass_rate_pct >= 75
        ? "amber"
        : "crimson";

  const itarTone =
    metrics.itar_holds_count > 0
      ? "crimson"
      : metrics.pending_itar_clearances_count > 0
        ? "amber"
        : "emerald";

  return (
    <section
      aria-label="Command Key Performance Indicators"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: Total Pipeline Value */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs border-t-2 border-t-[#0B1354]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
              Total Pipeline Value
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 font-mono-tabular">
              {formatUsdCompact(metrics.total_pipeline_value_usd)}
            </div>
          </div>
          <div className="rounded-md bg-[#0B1354]/10 p-2 text-[#0B1354]">
            <DollarSign className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span>{metrics.total_contracts_count} tracked defense contracts</span>
          <StatusBadge label="BO1 LEDGER" tone="navy" />
        </div>
      </div>

      {/* KPI 2: Active CNC Batches */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs border-t-2 border-t-amber-500">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
              Active CNC Batches
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 font-mono-tabular">
              {metrics.active_cnc_batches_count}
              <span className="ml-1.5 text-xs font-medium text-slate-500">
                IN PROGRESS
              </span>
            </div>
          </div>
          <div className="rounded-md bg-amber-500/15 p-2 text-amber-700">
            <Activity className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span>{metrics.total_cnc_units_busy} 5-Axis CNC cells active</span>
          <StatusBadge label="SCADA LIVE" tone="amber" pulse />
        </div>
      </div>

      {/* KPI 3: AS9100 Pass Rate */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs border-t-2 border-t-emerald-600">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
              AS9100 Pass Rate
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 font-mono-tabular">
              {metrics.as9100_pass_rate_pct.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-md bg-emerald-500/15 p-2 text-emerald-700">
            <Target className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span>
            {metrics.as9100_passed_count} / {metrics.as9100_total_tests} live-fire tests
          </span>
          <StatusBadge label="AS9100D PASS" tone={passTone} />
        </div>
      </div>

      {/* KPI 4: Pending ITAR Clearances */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs border-t-2 border-t-red-600">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
              Pending ITAR Clearances
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 font-mono-tabular">
              {metrics.pending_itar_clearances_count}
              <span className="ml-1.5 text-xs font-medium text-red-700">
                ({metrics.itar_holds_count} HOLD)
              </span>
            </div>
          </div>
          <div className="rounded-md bg-red-500/15 p-2 text-red-700">
            <ShieldAlert className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span>DDTC &amp; HSM seal queue</span>
          <StatusBadge
            label={metrics.itar_holds_count > 0 ? "ITAR HOLD" : "CLEAR"}
            tone={itarTone}
            pulse={metrics.itar_holds_count > 0}
          />
        </div>
      </div>
    </section>
  );
}
