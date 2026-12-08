"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Link2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type {
  AuditChainVerificationResult,
  AuditLogRecord,
  AuditSeverity,
  EquipmentAssetRecord,
} from "@/types/ieds";
import { ROLE_METADATA } from "@/lib/rbac";
import { formatUtcTimestamp } from "@/lib/format";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/Button";
import {
  SegmentedTabs,
  type SegmentedTabItem,
} from "@/components/ui/SegmentedTabs";
import { toast } from "@/components/ui/ToastProvider";

const SEVERITY_TABS: readonly SegmentedTabItem<"ALL" | AuditSeverity>[] = [
  { value: "ALL", label: "All" },
  { value: "INFO", label: "Info" },
  { value: "WARNING", label: "Warning" },
  { value: "CRITICAL", label: "Critical" },
];

const SEVERITY_LABELS: Record<AuditSeverity, string> = {
  INFO: "Info",
  WARNING: "Warning",
  CRITICAL: "Critical",
};

interface AuditLedgerPanelProps {
  logs: AuditLogRecord[];
  hsmAsset: EquipmentAssetRecord | null;
  verification: AuditChainVerificationResult | null;
  hasActiveTamperSim: boolean;
  canWrite: boolean;
  isBusy: boolean;
  severityFilter: "ALL" | AuditSeverity;
  onSeverityChange: (severity: "ALL" | AuditSeverity) => void;
  onVerifyChain: () => Promise<void>;
  onSimulateTamper: () => Promise<void>;
  onRestoreChain: () => Promise<void>;
}

export function AuditLedgerPanel({
  logs,
  hsmAsset,
  verification,
  hasActiveTamperSim,
  canWrite,
  isBusy,
  severityFilter,
  onSeverityChange,
  onVerifyChain,
  onSimulateTamper,
  onRestoreChain,
}: AuditLedgerPanelProps) {
  const [query, setQuery] = useState("");
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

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
        log.entity_table.toLowerCase().includes(q) ||
        log.entry_hash.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const brokenLogId =
    verification && !verification.intact
      ? verification.first_broken_log_id
      : null;

  function handleCopyHash(log: AuditLogRecord) {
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

  return (
    <div className="space-y-5">
      {/* Calibrated Ink Dark HSM FIPS 140-2 Verification Header */}
      <section
        aria-label="HSM cryptographic chain verifier"
        className="overflow-hidden rounded-[16px] border border-[var(--scope-hairline)] bg-[var(--scope-bg)] text-[var(--chrome-text-primary)] shadow-[var(--shadow-sm)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--scope-hairline)] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] text-[var(--status-pass-dark)]">
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-[15px] font-medium text-[var(--chrome-text-primary)]">
                Cryptographic audit ledger
              </h2>
              <p className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                Sequential SHA-256 hash chain rooted at genesis{" "}
                <code
                  translate="no"
                  className="font-mono-tabular text-[#38BDF8]"
                >
                  0000…0000
                </code>{" "}
                ·{" "}
                <span translate="no" className="font-mono-tabular">
                  {hsmAsset
                    ? `${hsmAsset.asset_code} (${hsmAsset.firmware_version})`
                    : "HSM-SEC-01"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="success"
              size="sm"
              disabled={isBusy}
              onClick={onVerifyChain}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verify chain integrity
            </Button>

            <button
              type="button"
              disabled={!canWrite || isBusy || hasActiveTamperSim}
              onClick={onSimulateTamper}
              title="Alters one audit record out-of-band without rehashing to verify SHA-256 tamper detection"
              className="ieds-press inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[var(--status-fail-dark)]/40 bg-[#E5484D]/[0.14] px-3 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#E5484D]/[0.24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Simulate tamper test
            </button>

            {(hasActiveTamperSim || brokenLogId) && (
              <button
                type="button"
                disabled={!canWrite || isBusy}
                onClick={onRestoreChain}
                className="ieds-press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[var(--status-warn-dark)] px-3 text-xs font-medium text-[#0B0D14] transition-colors hover:bg-[#F7C660] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Restore clean chain
              </button>
            )}
          </div>
        </div>

        {/* Live Verification Readout */}
        <div className="p-5">
          {verification ? (
            verification.intact ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--scope-hairline)] border-l-[3px] border-l-[var(--status-pass-dark)] bg-[var(--scope-card)] px-4 py-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="font-medium text-[var(--status-pass-dark)]">
                      HSM verified · {verification.verified_count} of{" "}
                      {verification.total_records} records intact
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                      Every{" "}
                      <code
                        translate="no"
                        className="font-mono-tabular text-[var(--chrome-text-primary)]"
                      >
                        prev_hash → entry_hash
                      </code>{" "}
                      SHA-256 digest recomputed from genesis matched stored
                      seals.
                    </div>
                  </div>
                </div>
                <span className="rounded-[6px] border border-[var(--status-pass-dark)]/30 bg-[#4CC38A]/[0.12] px-2.5 py-1 font-mono-tabular text-[11px] font-medium text-[var(--status-pass-dark)]">
                  FIPS 180-4 pass
                </span>
              </div>
            ) : (
              <div
                role="alert"
                className="rounded-[10px] border border-[var(--status-fail-dark)]/40 border-l-[3px] border-l-[var(--status-fail-dark)] bg-[#E5484D]/[0.1] px-4 py-3.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ShieldAlert
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail-dark)]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-[#FCA5A5]">
                        Chain compromised · tampering detected at{" "}
                        <span translate="no" className="font-mono-tabular">
                          {verification.first_broken_log_id}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                        {verification.reason} ({verification.verified_count} of{" "}
                        {verification.total_records} records verified before
                        mismatch).
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[6px] border border-[var(--status-fail-dark)]/40 bg-[#E5484D]/[0.18] px-2.5 py-1 font-mono-tabular text-[11px] font-medium text-[#FCA5A5]">
                    Integrity breach
                  </span>
                </div>

                {verification.expected_hash && verification.actual_hash && (
                  <div className="mt-3 grid grid-cols-1 gap-2 rounded-[8px] border border-[var(--scope-hairline)] bg-[var(--chrome-deep)] p-3 font-mono-tabular text-[11px]">
                    <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                      <span className="w-36 shrink-0 text-[var(--chrome-text-muted)]">
                        Recomputed SHA-256
                      </span>
                      <code
                        translate="no"
                        className="break-all text-[var(--status-pass-dark)]"
                      >
                        {verification.expected_hash}
                      </code>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                      <span className="w-36 shrink-0 text-[var(--chrome-text-muted)]">
                        Stored entry_hash
                      </span>
                      <code
                        translate="no"
                        className="break-all text-[var(--status-fail-dark)]"
                      >
                        {verification.actual_hash}
                      </code>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] px-4 py-3 text-xs text-[var(--chrome-text-secondary)]">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--status-warn-dark)]"
                aria-hidden="true"
              />
              <span>
                Select{" "}
                <span className="font-medium text-[var(--chrome-text-primary)]">
                  Verify chain integrity
                </span>{" "}
                to recompute all {logs.length} SHA-256 digests from genesis.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Searchable, URL-Synced Audit Table */}
      <section className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              name="audit_search"
              aria-label="Search cryptographic audit ledger"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search log ID, badge, action, entity, or details…"
              className="h-9 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] pl-9 pr-8 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <SegmentedTabs
            items={SEVERITY_TABS}
            value={severityFilter}
            onChange={onSeverityChange}
            ariaLabel="Filter audit logs by severity"
            size="sm"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-[var(--text-secondary)]">
              No audit records match your current search or severity filter.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => {
                setQuery("");
                onSeverityChange("ALL");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--hairline)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="px-5 py-3 font-medium">Log &amp; UTC</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">
                    Action &amp; severity
                  </th>
                  <th className="px-4 py-3 font-medium">
                    Entity &amp; details
                  </th>
                  <th className="px-5 py-3 font-medium">SHA-256 link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {filtered.map((log) => {
                  const isBroken = brokenLogId === log.id;
                  const isCopied = copiedLogId === log.id;
                  const roleLabel =
                    ROLE_METADATA[log.actor_role]?.label ?? log.actor_role;

                  return (
                    <tr
                      key={log.id}
                      className={`align-top transition-colors ${
                        isBroken
                          ? "bg-[var(--status-fail-bg)] shadow-[inset_3px_0_0_var(--status-fail)]"
                          : "hover:bg-[var(--surface-page)]/70"
                      }`}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            translate="no"
                            className={`font-mono-tabular text-xs font-medium ${
                              isBroken
                                ? "text-[var(--status-fail)]"
                                : "text-[var(--accent)]"
                            }`}
                          >
                            {log.id}
                          </span>
                          {isBroken && (
                            <span className="rounded bg-[var(--status-fail)] px-1.5 py-0.5 text-[11px] font-medium text-white">
                              Tampered
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
                          {formatUtcTimestamp(log.created_at)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div
                          translate="no"
                          className="font-mono-tabular text-xs font-medium text-[var(--text-primary)]"
                        >
                          {log.actor_badge_id}
                        </div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {roleLabel}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div
                          translate="no"
                          className="font-mono-tabular text-xs font-medium text-[var(--text-primary)]"
                        >
                          {log.action}
                        </div>
                        <div className="mt-1">
                          <StatusBadge
                            label={SEVERITY_LABELS[log.severity]}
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

                      <td className="px-4 py-3.5 max-w-md">
                        <div
                          translate="no"
                          className="font-mono-tabular text-xs text-[var(--text-muted)]"
                        >
                          {log.entity_table} · {log.entity_id}
                        </div>
                        <div
                          className={`mt-0.5 text-xs leading-relaxed ${
                            isBroken
                              ? "font-medium text-[var(--status-fail)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {log.details}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 font-mono-tabular text-xs whitespace-nowrap">
                        <div
                          translate="no"
                          title={`prev_hash: ${log.prev_hash}`}
                          className="text-[var(--text-muted)]"
                        >
                          prev: {log.prev_hash.slice(0, 10)}…
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(log)}
                          aria-label={`Copy SHA-256 entry hash for ${log.id}`}
                          title={`Copy full SHA-256: ${log.entry_hash}`}
                          className={`ieds-press mt-0.5 inline-flex items-center gap-1 rounded px-1 -mx-1 py-0.5 font-mono-tabular text-xs font-medium transition-colors hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                            isBroken
                              ? "text-[var(--status-fail)]"
                              : "text-[var(--status-pass)]"
                          }`}
                        >
                          <span translate="no">
                            hash: {log.entry_hash.slice(0, 10)}…
                          </span>
                          {isCopied ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Copy
                              className="h-3 w-3 opacity-65"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
