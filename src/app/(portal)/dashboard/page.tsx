"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getDashboardSnapshot } from "@/lib/ieds-service";
import { PORTAL_ROUTES, ROLE_METADATA, type PortalRoutePath } from "@/lib/rbac";
import { formatUtcTimestamp } from "@/lib/format";
import type { DashboardSnapshot } from "@/types/ieds";
import { KpiGrid } from "@/components/dashboard/KpiGrid";
import { ActiveContractsTable } from "@/components/dashboard/ActiveContractsTable";
import { InfrastructureHud } from "@/components/dashboard/InfrastructureHud";
import { CommandAlertsBar } from "@/components/dashboard/CommandAlertsBar";
import { buttonStyles } from "@/components/ui/Button";

export default function DashboardPage() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    void getDashboardSnapshot().then((data) => {
      if (active) {
        setSnapshot(data);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  if (!snapshot || !user) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-4 w-48 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-8 w-72 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const roleMeta = ROLE_METADATA[user.role];
  const ctaRoute: PortalRoutePath =
    user.role === "ADMIN" ? "/contracts" : roleMeta.primaryRoute;
  const ctaRouteMeta = PORTAL_ROUTES.find((r) => r.path === ctaRoute);
  const ctaLabel = ctaRouteMeta
    ? `Open ${ctaRouteMeta.label}`
    : "Open primary module";

  return (
    <div className="space-y-6">
      {/* Open Canvas Executive Header (No Box-in-Box Chrome) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Infinitech Military Division · Operations
          </div>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)] [text-wrap:balance]">
            Command dashboard
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            {roleMeta.scopeSummary}
          </p>
        </div>

        <Link
          href={ctaRoute}
          className={buttonStyles({ variant: "primary", size: "md" })}
        >
          <span>{ctaLabel}</span>
          <ArrowUpRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
            strokeWidth={1.5}
          />
        </Link>
      </header>

      {/* Compact Operational Alerts Strip */}
      <CommandAlertsBar alerts={snapshot.alerts} />

      {/* 4 Pure-Number KPI Cards */}
      <KpiGrid metrics={snapshot.metrics} />

      {/* Active Contracts Pipeline Matrix */}
      <ActiveContractsTable rows={snapshot.contracts} />

      {/* Calibrated Ink Dark Telemetry & Infrastructure Instrument Moment */}
      <InfrastructureHud
        nodes={snapshot.infrastructure}
        equipment={snapshot.equipment}
      />

      {/* Compact Recent Audit Activity Strip */}
      <section
        aria-label="Recent audit activity"
        className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
          <h2 className="text-[15px] font-medium text-[var(--text-primary)]">
            Recent audit activity
          </h2>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {snapshot.audit_chain_status.intact ? (
              <span className="inline-flex items-center gap-1.5 font-mono-tabular font-medium text-[var(--status-pass)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--status-pass-dot)]"
                />
                Chain verified · {snapshot.audit_chain_status.total_records} of{" "}
                {snapshot.audit_chain_status.total_records}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono-tabular font-medium text-[var(--status-fail)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--status-fail-dot)]"
                />
                Chain compromised ·{" "}
                <span translate="no">
                  {snapshot.audit_chain_status.first_broken_log_id}
                </span>
              </span>
            )}

            <Link
              href="/itar-compliance?tab=audit"
              className="group inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <span>Full audit ledger</span>
              <ArrowRight
                aria-hidden="true"
                className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150 ease-[var(--ease-out)]"
                strokeWidth={1.5}
              />
            </Link>
          </div>
        </div>

        <div className="divide-y divide-[var(--hairline)]">
          {snapshot.recent_audits.map((log) => {
            const dotColor =
              log.severity === "CRITICAL"
                ? "bg-[var(--status-fail-dot)]"
                : log.severity === "WARNING"
                  ? "bg-[var(--status-warn-dot)]"
                  : "bg-[var(--text-muted)]";

            return (
              <div
                key={log.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`}
                  />
                  <span
                    translate="no"
                    className="shrink-0 font-mono-tabular font-medium text-[var(--text-primary)]"
                  >
                    {log.action}
                  </span>
                  <span
                    translate="no"
                    className="shrink-0 font-mono-tabular text-[var(--accent)]"
                  >
                    {log.actor_badge_id}
                  </span>
                  <span className="min-w-0 truncate text-[var(--text-secondary)]">
                    {log.details}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2.5 font-mono-tabular text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  <span translate="no" title={`SHA-256: ${log.entry_hash}`}>
                    {log.entry_hash.slice(0, 10)}…
                  </span>
                  <span aria-hidden="true">·</span>
                  <span translate="no">{formatUtcTimestamp(log.created_at)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
