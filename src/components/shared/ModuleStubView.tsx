"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Layers,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getModuleStubSummary } from "@/lib/ieds-service";
import {
  getRouteAccessForRole,
  PORTAL_ROUTES,
  ROLE_METADATA,
  type PortalRoutePath,
} from "@/lib/rbac";
import type { ModuleStubSummary } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface ModuleStubViewProps {
  route: Exclude<PortalRoutePath, "/dashboard">;
  phaseTag: string;
  tables: string[];
  upcomingCapabilities: string[];
}

export function ModuleStubView({
  route,
  phaseTag,
  tables,
  upcomingCapabilities,
}: ModuleStubViewProps) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<ModuleStubSummary | null>(null);

  useEffect(() => {
    let mounted = true;
    void getModuleStubSummary(route).then((data) => {
      if (mounted) setSummary(data);
    });
    return () => {
      mounted = false;
    };
  }, [route, user?.badge_id]);

  const routeMeta = PORTAL_ROUTES.find((r) => r.path === route);
  if (!routeMeta || !user) return null;

  const access = getRouteAccessForRole(user.role, route);
  const roleMeta = ROLE_METADATA[user.role];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {`${routeMeta.bpCode} // ${routeMeta.acCode}`}
              </span>
              <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-600">
                DATA OBJECT: {routeMeta.doCode}
              </span>
              <StatusBadge label={phaseTag} tone="navy" />
            </div>

            <h1 className="mt-2 text-xl font-bold text-slate-900">
              {routeMeta.label}
            </h1>
            <p className="mt-1 text-xs text-slate-600 max-w-2xl">
              {routeMeta.description}
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            {access === "PRIMARY" ? (
              <StatusBadge
                label={`PRIMARY OWNER (${roleMeta.shortBadge})`}
                tone="emerald"
              />
            ) : access === "FULL" ? (
              <StatusBadge label="ADMIN COMMAND ACCESS" tone="navy" />
            ) : (
              <StatusBadge
                label={`READ-ONLY OBSERVER (${roleMeta.shortBadge})`}
                tone="amber"
              />
            )}

            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-mono-tabular font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Command Dashboard
            </Link>
          </div>
        </div>
      </div>

      {/* Active Module Alert (if any) */}
      {summary?.alert_summary && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <div className="font-mono-tabular font-bold uppercase text-amber-800">
              Active Module Condition ({summary.alert_count})
            </div>
            <p className="mt-0.5">{summary.alert_summary}</p>
          </div>
        </div>
      )}

      {/* Live Seed Metrics + Schema Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live Preview from ieds-service.ts */}
        <div className="lg:col-span-7 rounded-lg border border-slate-300 bg-white overflow-hidden shadow-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#0B1354]" />
              <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
                Live Seed Preview (via ieds-service.ts)
              </h2>
            </div>
            {summary && (
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-600">
                {summary.total_primary_records} {summary.primary_metric_label} ·{" "}
                <strong className="text-[#0B1354]">
                  {summary.secondary_metric_value}
                </strong>
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {summary ? (
              summary.recent_items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono-tabular font-bold text-[#0B1354]">
                      {item.code}
                    </div>
                    <div className="text-slate-700 truncate">{item.label}</div>
                  </div>
                  <StatusBadge label={item.status} tone={item.tone} />
                </div>
              ))
            ) : (
              <div className="p-5 font-mono-tabular text-xs text-slate-400">
                Loading seeded records via ieds-service.ts...
              </div>
            )}
          </div>
        </div>

        {/* Phase 2+ Readiness & RBAC Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
              <Layers className="h-4 w-4 text-[#0B1354]" />
              Queued Interactive Workflows
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Phase 1 verifies routing, RBAC clearance visibility, and typed service access. Interactive mutations activate in {phaseTag}:
            </p>
            <ul className="mt-3 space-y-2 text-xs text-slate-700">
              {upcomingCapabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-indigo-900/50 bg-[#090E2A] p-4 text-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] font-bold uppercase text-emerald-400">
                {access === "READ_ONLY" ? (
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                )}
                Supabase Tables Bound
              </span>
              <span className="font-mono-tabular text-[10px] text-indigo-300">
                snake_case
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {tables.map((tbl) => (
                <span
                  key={tbl}
                  className="rounded border border-indigo-400/30 bg-white/8 px-2 py-0.5 font-mono-tabular text-[11px] text-indigo-100"
                >
                  {tbl}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
