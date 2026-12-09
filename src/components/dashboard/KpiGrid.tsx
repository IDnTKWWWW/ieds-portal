import React from "react";
import type { DashboardMetrics } from "@/types/ieds";
import {
  formatDecimal,
  formatInteger,
  formatPlural,
  formatUsd,
} from "@/lib/format";

export function KpiGrid({ metrics }: { metrics: DashboardMetrics }) {
  const passColorClass =
    metrics.as9100_pass_rate_pct >= 85
      ? "text-[var(--status-pass)]"
      : metrics.as9100_pass_rate_pct >= 75
        ? "text-[var(--status-warn)]"
        : "text-[var(--status-fail)]";

  const itarDeltaColorClass =
    metrics.itar_holds_count > 0
      ? "text-[var(--status-fail)]"
      : metrics.pending_itar_clearances_count > 0
        ? "text-[var(--status-warn)]"
        : "text-[var(--status-pass)]";

  return (
    <section
      aria-label="Key operational metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: Total Pipeline Value — Exact USD Accent Figure */}
      <div className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Total pipeline value
        </div>
        <div className="tabular-nums-sans whitespace-nowrap text-[22px] sm:text-[24px] 2xl:text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--accent)]">
          {formatUsd(metrics.total_pipeline_value_usd)}
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
            {formatInteger(metrics.total_contracts_count)}
          </span>{" "}
          tracked defense contracts
        </div>
      </div>

      {/* KPI 2: Active CNC Batches */}
      <div className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Active CNC batches
        </div>
        <div className="tabular-nums-sans text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
          {formatInteger(metrics.active_cnc_batches_count)}
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          <span
            className={`font-mono-tabular font-medium ${
              metrics.total_cnc_units_busy > 0
                ? "text-[var(--status-warn)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            {formatInteger(metrics.total_cnc_units_busy)} of{" "}
            {formatInteger(metrics.total_cnc_units_count)}
          </span>{" "}
          5-axis CNC cells running
        </div>
      </div>

      {/* KPI 3: AS9100 Pass Rate */}
      <div className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          AS9100 pass rate
        </div>
        <div className="tabular-nums-sans text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
          {formatDecimal(metrics.as9100_pass_rate_pct, 1)}%
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          <span className={`font-mono-tabular font-medium ${passColorClass}`}>
            {formatInteger(metrics.as9100_passed_count)} of{" "}
            {formatInteger(metrics.as9100_total_tests)}
          </span>{" "}
          live-fire tests · 85% target
        </div>
      </div>

      {/* KPI 4: Pending ITAR Clearances */}
      <div className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Pending ITAR clearances
        </div>
        <div className="tabular-nums-sans text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
          {formatInteger(metrics.pending_itar_clearances_count)}
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          {metrics.itar_holds_count > 0 ? (
            <>
              <span
                className={`font-mono-tabular font-medium ${itarDeltaColorClass}`}
              >
                {formatPlural(metrics.itar_holds_count, "partner hold")}
              </span>{" "}
              · DDTC required
            </>
          ) : (
            <span className={`font-medium ${itarDeltaColorClass}`}>
              All partners DDTC verified
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
