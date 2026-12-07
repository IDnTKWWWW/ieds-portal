"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Link2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getDashboardSnapshot } from "@/lib/ieds-service";
import { ROLE_METADATA } from "@/lib/rbac";
import type { DashboardSnapshot } from "@/types/ieds";
import { KpiGrid } from "@/components/dashboard/KpiGrid";
import { ActiveContractsTable } from "@/components/dashboard/ActiveContractsTable";
import { InfrastructureHud } from "@/components/dashboard/InfrastructureHud";
import { CommandAlertsBar } from "@/components/dashboard/CommandAlertsBar";
import { StatusBadge } from "@/components/shared/StatusBadge";

export default function DashboardPage() {
  const { user, resetDemo } = useAuth();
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

  const handleResetDemo = useCallback(async () => {
    await resetDemo();
    const data = await getDashboardSnapshot();
    setSnapshot(data);
  }, [resetDemo]);

  if (!snapshot || !user) {
    return (
      <div className="space-y-4">
        <div className="h-16 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-lg bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const roleMeta = ROLE_METADATA[user.role];

  return (
    <div className="space-y-5">
      {/* Executive Command Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B1354]">
              Command Overview // IEDS-CORE
            </span>
            <StatusBadge label={roleMeta.label} tone="navy" />
            <StatusBadge
              label={`Clearance: ${user.clearance_level.replaceAll("_", " ")}`}
              tone="emerald"
            />
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
            Infinitech Military Division — Enterprise Operations Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-600">{roleMeta.scopeSummary}</p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={roleMeta.primaryRoute}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-3 py-2 text-xs font-mono-tabular font-semibold text-white hover:bg-[#131F73] transition-colors"
          >
            Open Primary Module
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleResetDemo}
            title="Reset mock seed database"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-tabular font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Seed
          </button>
        </div>
      </div>

      {/* Pre-seeded Operational Alerts (Low Propellant + ITAR Hold) */}
      <CommandAlertsBar alerts={snapshot.alerts} />

      {/* 4 Tactical KPI Cards */}
      <KpiGrid metrics={snapshot.metrics} />

      {/* Active Contracts Pipeline Table w/ 5-Stage Visual Stepper */}
      <ActiveContractsTable rows={snapshot.contracts} />

      {/* Dark Obsidian Infrastructure & SCADA Health HUD + Recharts */}
      <InfrastructureHud
        nodes={snapshot.infrastructure}
        equipment={snapshot.equipment}
      />

      {/* Compact SHA-256 Hash-Chained Audit Activity Strip */}
      <section className="rounded-lg border border-slate-300 bg-white overflow-hidden shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#0B1354]" />
            <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
              Recent SHA-256 Hash-Chained Audit Trail (DO5)
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {snapshot.audit_chain_status.intact ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                CHAIN VERIFIED ({snapshot.audit_chain_status.total_records}/
                {snapshot.audit_chain_status.total_records})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-mono-tabular font-bold text-red-700 animate-pulse">
                <AlertTriangle className="h-3.5 w-3.5" />
                CHAIN COMPROMISED ({snapshot.audit_chain_status.first_broken_log_id})
              </span>
            )}
            <Link
              href="/itar-compliance"
              className="text-[11px] font-mono-tabular font-semibold text-[#0B1354] hover:underline"
            >
              Full Audit Ledger →
            </Link>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {snapshot.recent_audits.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <StatusBadge
                  label={log.action}
                  tone={
                    log.severity === "CRITICAL"
                      ? "crimson"
                      : log.severity === "WARNING"
                        ? "amber"
                        : "slate"
                  }
                />
                <span className="font-mono-tabular text-[11px] font-semibold text-[#0B1354]">
                  {log.actor_badge_id}
                </span>
                <span className="text-slate-700 truncate">{log.details}</span>
              </div>
              <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-slate-500 shrink-0">
                <span title={`entry_hash: ${log.entry_hash}`}>
                  SHA256:{log.entry_hash.slice(0, 10)}…
                </span>
                <span>·</span>
                <span>{log.created_at.slice(0, 19).replace("T", " ")}Z</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
