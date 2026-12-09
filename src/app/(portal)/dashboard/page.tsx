"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getDashboardSnapshot } from "@/lib/ieds-service";
import { PORTAL_ROUTES, ROLE_METADATA, type PortalRoutePath } from "@/lib/rbac";
import { formatUtcTimestamp } from "@/lib/format";
import type { AuditLogRecord, DashboardSnapshot } from "@/types/ieds";
import { KpiGrid } from "@/components/dashboard/KpiGrid";
import { ActiveContractsTable } from "@/components/dashboard/ActiveContractsTable";
import { InfrastructureHud } from "@/components/dashboard/InfrastructureHud";
import { CommandAlertsBar } from "@/components/dashboard/CommandAlertsBar";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { buttonStyles } from "@/components/ui/Button";
import { toast } from "@/components/ui/ToastProvider";

export default function DashboardPage() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setIsRetrying(true);
    setLoadError(null);
    try {
      const data = await getDashboardSnapshot();
      setSnapshot(data);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load command dashboard telemetry."
      );
    } finally {
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getDashboardSnapshot()
      .then((data) => {
        if (active) {
          setSnapshot(data);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load command dashboard telemetry."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  function handleCopyDigest(log: AuditLogRecord) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(log.entry_hash);
    }
    setCopiedLogId(log.id);
    toast.info(
      "SHA-256 digest copied",
      `${log.id} · ${log.entry_hash.slice(0, 20)}…`
    );
    window.setTimeout(() => {
      setCopiedLogId((prev) => (prev === log.id ? null : prev));
    }, 1600);
  }

  if (loadError && !snapshot) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Command dashboard
          </h1>
        </header>
        <DataLoadError
          title="Unable to load command dashboard"
          message={loadError}
          onRetry={loadSnapshot}
          retrying={isRetrying}
        />
      </div>
    );
  }

  if (!snapshot || !user) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="h-28 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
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
      {/* Open Canvas Executive Header (Direct Headline, Zero Eyebrow Kicker) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Command dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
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

      {/* Compact Operational Alerts Strip (Including HSM Tamper Propagation) */}
      <CommandAlertsBar alerts={snapshot.alerts} />

      {/* Flush 4-Column Interactive Operational Telemetry Rail */}
      <KpiGrid metrics={snapshot.metrics} />

      {/* Sortable Active Contracts Pipeline Matrix */}
      <ActiveContractsTable rows={snapshot.contracts} />

      {/* Seamless Flush 8/4 Calibrated Ink Dark Metrology Deck */}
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
          <h2 className="ieds-h2 text-[var(--text-primary)]">
            Recent audit activity
          </h2>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {snapshot.audit_chain_status.intact ? (
              <span className="inline-flex items-center gap-1.5 font-mono-tabular font-medium text-[var(--text-secondary)]">
                <ShieldCheck
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                  strokeWidth={1.75}
                />
                Chain verified · {snapshot.audit_chain_status.total_records} of{" "}
                {snapshot.audit_chain_status.total_records}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono-tabular font-medium text-[var(--status-fail)]">
                <ShieldAlert
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--status-fail)]"
                  strokeWidth={1.75}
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
            const isCopied = copiedLogId === log.id;
            const severityTag =
              log.severity === "CRITICAL"
                ? { label: "CRIT", color: "text-[var(--status-fail)]" }
                : log.severity === "WARNING"
                  ? { label: "WARN", color: "text-[var(--status-warn)]" }
                  : { label: "INFO", color: "text-[var(--text-muted)]" };

            return (
              <div
                key={log.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    translate="no"
                    className={`w-10 shrink-0 font-mono-tabular text-[11px] font-medium ${severityTag.color}`}
                  >
                    {severityTag.label}
                  </span>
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
                  <button
                    type="button"
                    onClick={() => handleCopyDigest(log)}
                    aria-label={`Copy SHA-256 digest for ${log.id}`}
                    title={`Copy full SHA-256: ${log.entry_hash}`}
                    className="ieds-press ieds-touch-target inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                  >
                    <span translate="no">{log.entry_hash.slice(0, 10)}…</span>
                    {isCopied ? (
                      <Check
                        aria-hidden="true"
                        className="h-3 w-3 text-[var(--status-pass)]"
                        strokeWidth={2}
                      />
                    ) : (
                      <Copy
                        aria-hidden="true"
                        className="h-3 w-3 opacity-65"
                        strokeWidth={1.5}
                      />
                    )}
                  </button>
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
