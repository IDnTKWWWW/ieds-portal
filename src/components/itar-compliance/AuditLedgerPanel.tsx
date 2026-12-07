"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type {
  AuditChainVerificationResult,
  AuditLogRecord,
  AuditSeverity,
  EquipmentAssetRecord,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface AuditLedgerPanelProps {
  logs: AuditLogRecord[];
  hsmAsset: EquipmentAssetRecord | null;
  verification: AuditChainVerificationResult | null;
  hasActiveTamperSim: boolean;
  canWrite: boolean;
  isBusy: boolean;
  onVerifyChain: () => Promise<void>;
  onSimulateTamper: () => Promise<void>;
  onRestoreChain: () => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function AuditLedgerPanel({
  logs,
  hsmAsset,
  verification,
  hasActiveTamperSim,
  canWrite,
  isBusy,
  onVerifyChain,
  onSimulateTamper,
  onRestoreChain,
  onResetDemo,
}: AuditLedgerPanelProps) {
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | AuditSeverity>(
    "ALL"
  );

  const filtered = logs.filter((log) => {
    if (severityFilter !== "ALL" && log.severity !== severityFilter) {
      return false;
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        log.id.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.actor_badge_id.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.entity_table.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const brokenLogId =
    verification && !verification.intact
      ? verification.first_broken_log_id
      : null;

  return (
    <div className="space-y-4">
      {/* Dark Obsidian HSM FIPS 140-2 Chain Verification HUD */}
      <section className="rounded-lg border border-indigo-900/70 bg-[#090E2A] text-slate-100 shadow-sm overflow-hidden scada-grid-bg">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-400/20 bg-[#070B20]/90 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Link2 className="h-4 w-4 text-emerald-400" />
            <div>
              <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-[0.14em] text-white">
                Cryptographic Audit Ledger (DO5 // HSM FIPS 140-2)
              </h2>
              <p className="text-[11px] text-indigo-200/70">
                Sequential SHA-256 hash chain rooted at genesis{" "}
                <code className="text-sky-300">0000…0000</code> ·{" "}
                {hsmAsset
                  ? `${hsmAsset.asset_code} (${hsmAsset.firmware_version})`
                  : "HSM-SEC-01"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onVerifyChain}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 font-mono-tabular text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verify Chain Integrity
            </button>

            <button
              type="button"
              disabled={!canWrite || isBusy || hasActiveTamperSim}
              onClick={onSimulateTamper}
              title="Alters one audit record out-of-band without rehashing to demonstrate SHA-256 tamper detection"
              className="inline-flex items-center gap-1.5 rounded-md border border-red-400/45 bg-red-600/20 px-3 py-2 font-mono-tabular text-xs font-semibold text-red-200 hover:bg-red-600/35 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Zap className="h-3.5 w-3.5 text-red-400" />
              Simulate Tamper Test
            </button>

            {(hasActiveTamperSim || brokenLogId) && (
              <button
                type="button"
                disabled={!canWrite || isBusy}
                onClick={onRestoreChain}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500 px-3 py-2 font-mono-tabular text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45 cursor-pointer transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Clean Chain
              </button>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={onResetDemo}
              className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/8 px-2.5 py-2 font-mono-tabular text-[11px] font-semibold text-slate-200 hover:bg-white/15 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Demo Data
            </button>
          </div>
        </div>

        {/* Live Verification Banner */}
        <div className="p-4">
          {verification ? (
            verification.intact ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-400/45 bg-emerald-950/60 px-4 py-3 text-xs text-emerald-100"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                  <div>
                    <div className="font-mono-tabular font-bold uppercase tracking-wider text-emerald-300">
                      HSM VERIFIED — {verification.verified_count}/
                      {verification.total_records} RECORDS INTACT (0 TAMPERED)
                    </div>
                    <div className="mt-0.5 text-[11px] text-emerald-100/85">
                      Every <code>prev_hash → entry_hash</code> SHA-256 digest
                      recomputed from genesis block matched stored cryptographic
                      seals.
                    </div>
                  </div>
                </div>
                <span className="rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-emerald-200">
                  FIPS 180-4 PASS
                </span>
              </div>
            ) : (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-red-400/65 bg-red-950/75 px-4 py-3.5 text-xs text-red-100"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="h-5 w-5 shrink-0 text-red-400 mt-0.5 animate-pulse" />
                  <div className="space-y-1">
                    <div className="font-mono-tabular font-bold uppercase tracking-wider text-red-300">
                      CHAIN COMPROMISED — TAMPERING DETECTED AT LOG{" "}
                      {verification.first_broken_log_id?.toUpperCase()}
                    </div>
                    <div className="text-[11px] text-red-100/90">
                      {verification.reason} ({verification.verified_count}/
                      {verification.total_records} records verified before
                      mismatch).
                    </div>
                    {verification.expected_hash && verification.actual_hash && (
                      <div className="font-mono-tabular text-[10px] text-red-200/85 pt-1 space-y-0.5">
                        <div>
                          Recomputed SHA-256:{" "}
                          <code>{verification.expected_hash}</code>
                        </div>
                        <div>
                          Stored entry_hash :{" "}
                          <code>{verification.actual_hash}</code>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <span className="rounded border border-red-400/50 bg-red-600/30 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-red-200">
                  INTEGRITY BREACH
                </span>
              </div>
            )
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-indigo-400/20 bg-[#0F163B]/70 px-4 py-2.5 text-xs text-indigo-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                Click <strong>Verify Chain Integrity</strong> to recompute all{" "}
                {logs.length} SHA-256 hashes from genesis.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Searchable, Filterable Audit Table */}
      <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search log ID, badge, action, entity, or details..."
              className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B1354] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "INFO", "WARNING", "CRITICAL"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`rounded px-2.5 py-1 text-[10px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                  severityFilter === sev
                    ? "bg-[#0B1354] text-white border-[#0B1354]"
                    : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Log / UTC</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action &amp; Severity</th>
                <th className="px-4 py-2.5">Entity &amp; Details</th>
                <th className="px-4 py-2.5">SHA-256 Chain Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filtered.map((log) => {
                const isBroken = brokenLogId === log.id;
                return (
                  <tr
                    key={log.id}
                    className={`align-top transition-colors ${
                      isBroken
                        ? "bg-red-50 ring-1 ring-inset ring-red-400"
                        : "hover:bg-slate-50/80"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-bold ${
                            isBroken ? "text-red-700" : "text-[#0B1354]"
                          }`}
                        >
                          {log.id}
                        </span>
                        {isBroken && (
                          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                            TAMPERED
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {log.created_at.slice(0, 19).replace("T", " ")}Z
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {log.actor_badge_id}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {log.actor_role}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono-tabular text-[11px] font-bold text-slate-800">
                        {log.action}
                      </div>
                      <div className="mt-1">
                        <StatusBadge
                          label={log.severity}
                          tone={
                            log.severity === "CRITICAL"
                              ? "crimson"
                              : log.severity === "WARNING"
                                ? "amber"
                                : "slate"
                          }
                        />
                      </div>
                    </td>

                    <td className="px-4 py-3 max-w-md">
                      <div className="font-mono-tabular text-[10px] font-semibold text-slate-500">
                        {`${log.entity_table} :: ${log.entity_id}`}
                      </div>
                      <div
                        className={`mt-0.5 text-xs leading-relaxed ${
                          isBroken
                            ? "font-semibold text-red-800"
                            : "text-slate-700"
                        }`}
                      >
                        {log.details}
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono-tabular text-[10px] whitespace-nowrap">
                      <div
                        title={`prev_hash: ${log.prev_hash}`}
                        className="text-slate-500"
                      >
                        prev: {log.prev_hash.slice(0, 10)}…
                      </div>
                      <div
                        title={`entry_hash: ${log.entry_hash}`}
                        className={`font-semibold mt-0.5 ${
                          isBroken ? "text-red-700" : "text-emerald-700"
                        }`}
                      >
                        hash: {log.entry_hash.slice(0, 10)}…
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
