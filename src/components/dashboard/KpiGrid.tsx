import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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

  const cellBase =
    "group flex flex-col justify-between gap-2.5 p-5 transition-colors duration-150 hover:bg-[var(--surface-page)]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]";

  return (
    <section
      aria-label="Key operational metrics"
      className="ieds-metric-rail grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* Cell 1: Total Pipeline Value — Exact USD Accent Figure */}
      <Link
        href="/contracts"
        className={`${cellBase} border-b border-[var(--hairline)] sm:border-r xl:border-b-0`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Total pipeline value
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            strokeWidth={1.5}
          />
        </div>
        <div className="tabular-nums-sans whitespace-nowrap text-[1.375rem] sm:text-[1.5rem] 2xl:text-[1.625rem] font-medium leading-none tracking-[-0.02em] text-[var(--accent)]">
          {formatUsd(metrics.total_pipeline_value_usd)}
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
            {formatInteger(metrics.total_contracts_count)}
          </span>{" "}
          tracked defense contracts
        </div>
      </Link>

      {/* Cell 2: Active CNC Batches */}
      <Link
        href="/manufacturing"
        className={`${cellBase} border-b border-[var(--hairline)] xl:border-b-0 xl:border-r`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Active CNC batches
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            strokeWidth={1.5}
          />
        </div>
        <div className="ieds-display text-[var(--text-primary)]">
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
      </Link>

      {/* Cell 3: AS9100 Pass Rate */}
      <Link
        href="/qa-testing"
        className={`${cellBase} border-b border-[var(--hairline)] sm:border-b-0 sm:border-r`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            AS9100 pass rate
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            strokeWidth={1.5}
          />
        </div>
        <div className="ieds-display text-[var(--text-primary)]">
          {formatDecimal(metrics.as9100_pass_rate_pct, 1)}%
        </div>
        <div className="text-xs text-[var(--text-muted)]">
          <span className={`font-mono-tabular font-medium ${passColorClass}`}>
            {formatInteger(metrics.as9100_passed_count)} of{" "}
            {formatInteger(metrics.as9100_total_tests)}
          </span>{" "}
          live-fire tests · 85% target
        </div>
      </Link>

      {/* Cell 4: Pending ITAR Clearances */}
      <Link href="/itar-compliance" className={cellBase}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Pending ITAR clearances
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            strokeWidth={1.5}
          />
        </div>
        <div className="ieds-display text-[var(--text-primary)]">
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
      </Link>
    </section>
  );
}
