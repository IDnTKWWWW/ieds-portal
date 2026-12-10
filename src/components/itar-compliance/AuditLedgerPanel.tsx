"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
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
import { buildAuditPreimage } from "@/lib/sha256";
import {
  formatPlural,
  formatShortId,
  formatUtcTimestamp,
} from "@/lib/format";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import { inputStyles } from "@/components/ui/Field";
import {
  SegmentedTabs,
  type SegmentedTabItem,
} from "@/components/ui/SegmentedTabs";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
import { toast } from "@/components/ui/ToastProvider";

type AuditSortKey = "timestamp" | "actor" | "action" | "entity";

const DEFAULT_SORT: SortState<AuditSortKey> = {
  key: "timestamp",
  direction: "desc",
};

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

const SEVERITY_WEIGHT: Record<AuditSeverity, number> = {
  INFO: 1,
  WARNING: 2,
  CRITICAL: 3,
};

function escapeCsvCell(value: string): string {
  // Neutralize spreadsheet formula injection (OWASP CSV Security) before RFC-4180 quoting
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildAuditCsv(records: AuditLogRecord[]): string {
  const headers = [
    "log_id",
    "created_at_utc",
    "actor_badge_id",
    "actor_role",
    "action",
    "severity",
    "entity_table",
    "entity_id",
    "details",
    "ip_source",
    "prev_hash",
    "entry_hash",
  ];
  const lines = [headers.join(",")];
  for (const log of records) {
    lines.push(
      [
        log.id,
        log.created_at,
        log.actor_badge_id,
        log.actor_role,
        log.action,
        log.severity,
        log.entity_table,
        log.entity_id,
        log.details,
        log.ip_source,
        log.prev_hash,
        log.entry_hash,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return lines.join("\r\n");
}

interface AuditLedgerPanelProps {
  logs: AuditLogRecord[];
  hsmAsset: EquipmentAssetRecord | null;
  verification: AuditChainVerificationResult | null;
  hasActiveTamperSim: boolean;
  canWrite: boolean;
  isBusy: boolean;
  severityFilter: "ALL" | AuditSeverity;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onSeverityChange: (severity: "ALL" | AuditSeverity) => void;
  onResetFilters?: () => void;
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
  searchQuery = "",
  onSearchQueryChange,
  onSeverityChange,
  onResetFilters,
  onVerifyChain,
  onSimulateTamper,
  onRestoreChain,
}: AuditLedgerPanelProps) {
  const [query, setQuery] = useState(searchQuery);
  const [prevPropQuery, setPrevPropQuery] = useState(searchQuery);
  const [sort, setSort] = useState<SortState<AuditSortKey>>(DEFAULT_SORT);
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);
  const [inspectedLog, setInspectedLog] = useState<AuditLogRecord | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (searchQuery.trim() !== prevPropQuery.trim()) {
    setPrevPropQuery(searchQuery);
    setQuery(searchQuery);
  }

  function handleQueryChange(nextValue: string) {
    setQuery(nextValue);
    setPrevPropQuery(nextValue);
    onSearchQueryChange?.(nextValue);
  }

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (severityFilter !== "ALL" && log.severity !== severityFilter) {
        return false;
      }
      if (trimmed) {
        return (
          log.id.toLowerCase().includes(trimmed) ||
          log.action.toLowerCase().includes(trimmed) ||
          log.actor_badge_id.toLowerCase().includes(trimmed) ||
          log.details.toLowerCase().includes(trimmed) ||
          log.entity_table.toLowerCase().includes(trimmed) ||
          log.entity_id.toLowerCase().includes(trimmed) ||
          log.entry_hash.toLowerCase().includes(trimmed)
        );
      }
      return true;
    });
  }, [logs, query, severityFilter]);

  const sorted = useMemo(() => {
    const dir = sort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === "timestamp") {
        const cmp = a.created_at.localeCompare(b.created_at);
        return (cmp !== 0 ? cmp : a.id.localeCompare(b.id)) * dir;
      }
      if (sort.key === "actor") {
        const cmp = a.actor_badge_id.localeCompare(b.actor_badge_id);
        return (cmp !== 0 ? cmp : a.id.localeCompare(b.id)) * dir;
      }
      if (sort.key === "action") {
        const sevCmp =
          SEVERITY_WEIGHT[a.severity] - SEVERITY_WEIGHT[b.severity];
        if (sevCmp !== 0) return sevCmp * dir;
        return a.action.localeCompare(b.action) * dir;
      }
      const entityA = `${a.entity_table} ${a.entity_id}`;
      const entityB = `${b.entity_table} ${b.entity_id}`;
      return entityA.localeCompare(entityB) * dir;
    });
  }, [filtered, sort]);

  const brokenLogId =
    verification && !verification.intact
      ? verification.first_broken_log_id
      : null;

  const isCustomSort =
    sort.key !== DEFAULT_SORT.key || sort.direction !== DEFAULT_SORT.direction;
  const hasActiveFilters =
    query.trim().length > 0 || severityFilter !== "ALL" || isCustomSort;

  function handleSort(key: AuditSortKey) {
    setSort((prev) =>
      toggleSort(prev, key, key === "timestamp" ? "desc" : "asc")
    );
  }

  function handleResetFiltersAndSort() {
    setQuery("");
    setPrevPropQuery("");
    setSort(DEFAULT_SORT);
    if (onResetFilters) {
      onResetFilters();
    } else {
      onSearchQueryChange?.("");
      onSeverityChange("ALL");
    }
  }

  function handleExportCsv() {
    if (sorted.length === 0) return;
    const csv = buildAuditCsv(sorted);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `ieds-audit-ledger-${stamp}.csv`;
    // Prepend UTF-8 BOM so Windows Excel renders Unicode symbols cleanly
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast.success(
      "Audit ledger CSV exported",
      `${formatPlural(sorted.length, "record")} · ${filename}`
    );
  }

  function handleCopyInspectorValue(
    key: string,
    label: string,
    value: string
  ) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
    }
    setCopiedField(key);
    toast.info(`${label} copied`, `${value.slice(0, 28)}…`);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === key ? null : prev));
    }, 1600);
  }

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
      {/* Continuous 3-Band Flush Dark HSM Verifier Deck (Zero Nested Cards / Stripes) */}
      <section
        aria-label="HSM cryptographic chain verifier"
        className="ieds-scope-deck divide-y divide-[var(--scope-hairline)]"
      >
        {/* Band 1: Instrument Header & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--scope-bg)] px-6 py-4">
          <div className="flex items-start gap-2.5">
            <Link2
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <div>
              <h2 className="ieds-h2 text-[var(--chrome-text-primary)]">
                Cryptographic audit ledger
              </h2>
              <p className="ieds-dark-copy mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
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
              loading={isBusy}
              onClick={onVerifyChain}
            >
              {!isBusy && (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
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

            <Button
              type="button"
              variant="chrome"
              size="sm"
              disabled={sorted.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          </div>
        </div>

        {/* Band 2: Flush Live Verification Strip */}
        {verification ? (
          verification.intact ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 bg-[var(--scope-card)] px-6 py-3.5 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <div>
                  <div className="font-medium text-[var(--status-pass-dark)]">
                    HSM verified · {verification.verified_count} of{" "}
                    {verification.total_records} records intact
                  </div>
                  <div className="ieds-dark-copy mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                    Every{" "}
                    <code
                      translate="no"
                      className="font-mono-tabular text-[var(--chrome-text-primary)]"
                    >
                      prev_hash → entry_hash
                    </code>{" "}
                    SHA-256 digest recomputed from genesis matched stored seals.
                  </div>
                </div>
              </div>
              <span className="shrink-0 font-mono-tabular text-[11px] font-medium text-[var(--status-pass-dark)]">
                FIPS 180-4 pass
              </span>
            </div>
          ) : (
            <div
              role="alert"
              className="flex flex-wrap items-start justify-between gap-3 bg-[#E5484D]/[0.12] px-6 py-3.5 text-xs"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail-dark)]"
                  strokeWidth={1.65}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="font-medium text-[#FCA5A5]">
                    Chain compromised · tampering detected at{" "}
                    <span translate="no" className="font-mono-tabular">
                      {verification.first_broken_log_id}
                    </span>
                  </div>
                  <div className="ieds-dark-copy mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                    {verification.reason} ({verification.verified_count} of{" "}
                    {verification.total_records} records verified before
                    mismatch).
                  </div>
                </div>
              </div>
              <span className="shrink-0 font-mono-tabular text-[11px] font-medium text-[#FCA5A5]">
                Integrity breach
              </span>
            </div>
          )
        ) : (
          <div className="flex items-center gap-2.5 bg-[var(--scope-card)] px-6 py-3.5 text-xs text-[var(--chrome-text-secondary)]">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-[var(--status-warn-dark)]"
              strokeWidth={1.65}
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

        {/* Band 3: Flush Aligned SHA-256 Tamper Diff Well */}
        {verification &&
          !verification.intact &&
          verification.expected_hash &&
          verification.actual_hash && (
            <div className="grid grid-cols-1 gap-2 bg-[var(--chrome-deep)] px-6 py-3.5 font-mono-tabular text-[11px]">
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
      </section>

      {/* Searchable, Sortable, URL-Synced Audit Table */}
      <section className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              name="audit_search"
              aria-label="Search cryptographic audit ledger"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Search log ID, badge, contract, action, or hash…"
              className={inputStyles({ className: "pl-9 pr-9" })}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => handleQueryChange("")}
                className="ieds-touch-target absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="min-w-0 max-w-full overflow-x-auto">
            <SegmentedTabs
              items={SEVERITY_TABS}
              value={severityFilter}
              onChange={onSeverityChange}
              ariaLabel="Filter audit logs by severity"
              size="sm"
            />
          </div>
        </div>

        {sorted.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-[var(--text-secondary)]">
              No audit records match your current search or severity filter.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={handleResetFiltersAndSort}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--hairline)] text-xs font-medium text-[var(--text-muted)]">
                    <SortableHeader
                      label="Log & UTC"
                      sortKey="timestamp"
                      activeSort={sort}
                      onSort={handleSort}
                      className="px-5 py-3"
                    />
                    <SortableHeader
                      label="Actor"
                      sortKey="actor"
                      activeSort={sort}
                      onSort={handleSort}
                      className="px-4 py-3"
                    />
                    <SortableHeader
                      label="Action & severity"
                      sortKey="action"
                      activeSort={sort}
                      onSort={handleSort}
                      className="px-4 py-3"
                    />
                    <SortableHeader
                      label="Entity & details"
                      sortKey="entity"
                      activeSort={sort}
                      onSort={handleSort}
                      className="px-4 py-3"
                    />
                    <th scope="col" className="px-5 py-3 font-medium whitespace-nowrap">
                      SHA-256 link
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)] text-sm">
                  {sorted.map((log) => {
                    const isBroken = brokenLogId === log.id;
                    const isCopied = copiedLogId === log.id;
                    const roleLabel =
                      ROLE_METADATA[log.actor_role]?.label ?? log.actor_role;

                    return (
                      <tr
                        key={log.id}
                        className={`align-top transition-colors ${
                          isBroken
                            ? "bg-[var(--status-fail-bg)]/45"
                            : "hover:bg-[var(--surface-page)]/70"
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setInspectedLog(log)}
                              title={`Inspect full cryptographic entry ${log.id}`}
                              className={`ieds-press rounded-[4px] font-mono-tabular text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                                isBroken
                                  ? "text-[var(--status-fail)]"
                                  : "text-[var(--accent)]"
                              }`}
                            >
                              <span translate="no">{log.id}</span>
                            </button>
                            {isBroken && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-fail)]">
                                <AlertTriangle
                                  className="h-3 w-3 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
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
                            title={`${log.entity_table} · ${log.entity_id}`}
                            className="font-mono-tabular text-xs text-[var(--text-muted)]"
                          >
                            {log.entity_table} · {formatShortId(log.entity_id)}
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
                            className={`ieds-press ieds-touch-target mt-0.5 inline-flex items-center gap-1 rounded px-1 -mx-1 py-0.5 font-mono-tabular text-xs font-medium transition-colors hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-page)]/50 px-5 py-2.5 text-xs text-[var(--text-muted)]">
              <span>
                Showing{" "}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  {sorted.length}
                </span>{" "}
                of {formatPlural(logs.length, "audit record")}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFiltersAndSort}
                  className="font-medium text-[var(--accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded cursor-pointer"
                >
                  Reset filters &amp; sort
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {/* Read-Only Cryptographic Audit Entry Detail Inspector Modal */}
      <TacticalModal
        open={Boolean(inspectedLog)}
        onClose={() => setInspectedLog(null)}
        badge={
          inspectedLog
            ? `DO5 · ${inspectedLog.id} (${inspectedLog.severity})`
            : undefined
        }
        title={
          inspectedLog
            ? `Audit entry ${inspectedLog.id}`
            : "Audit entry details"
        }
        subtitle="Full untruncated record metadata, FIPS 180-4 SHA-256 chain hashes, and canonical verification pre-image"
        maxWidthClass="max-w-2xl"
      >
        {inspectedLog &&
          (() => {
            const inspectedBroken = brokenLogId === inspectedLog.id;
            const roleLabel =
              ROLE_METADATA[inspectedLog.actor_role]?.label ??
              inspectedLog.actor_role;
            const preimage = buildAuditPreimage({
              prev_hash: inspectedLog.prev_hash,
              id: inspectedLog.id,
              actor_badge_id: inspectedLog.actor_badge_id,
              action: inspectedLog.action,
              entity_table: inspectedLog.entity_table,
              entity_id: inspectedLog.entity_id,
              details: inspectedLog.details,
              created_at: inspectedLog.created_at,
            });

            return (
              <div className="space-y-4 text-xs">
                {/* Structured Record Metadata Sheet */}
                <dl className="divide-y divide-[var(--hairline)] overflow-hidden rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-page)]">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5">
                    <dt className="sm:col-span-3 font-medium text-[var(--text-muted)]">
                      Action &amp; status
                    </dt>
                    <dd className="sm:col-span-9 flex flex-wrap items-center justify-between gap-2">
                      <span
                        translate="no"
                        className="font-mono-tabular font-medium text-[var(--text-primary)]"
                      >
                        {inspectedLog.action}
                      </span>
                      <StatusBadge
                        label={
                          inspectedBroken
                            ? "Tampered"
                            : SEVERITY_LABELS[inspectedLog.severity]
                        }
                        tone={
                          inspectedBroken ||
                          inspectedLog.severity === "CRITICAL"
                            ? "crimson"
                            : inspectedLog.severity === "WARNING"
                              ? "amber"
                              : "emerald"
                        }
                      />
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5">
                    <dt className="sm:col-span-3 font-medium text-[var(--text-muted)]">
                      Actor &amp; node
                    </dt>
                    <dd className="sm:col-span-9 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[var(--text-primary)]">
                      <span translate="no" className="font-mono-tabular font-medium">
                        {inspectedLog.actor_badge_id}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        ({roleLabel})
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">
                        ·
                      </span>
                      <span
                        translate="no"
                        className="font-mono-tabular text-[var(--text-muted)]"
                      >
                        {inspectedLog.ip_source}
                      </span>
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5">
                    <dt className="sm:col-span-3 font-medium text-[var(--text-muted)]">
                      UTC timestamp
                    </dt>
                    <dd
                      translate="no"
                      className="sm:col-span-9 font-mono-tabular text-[var(--text-primary)]"
                    >
                      {inspectedLog.created_at}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5">
                    <dt className="sm:col-span-3 font-medium text-[var(--text-muted)]">
                      Target entity
                    </dt>
                    <dd
                      translate="no"
                      className="sm:col-span-9 break-all font-mono-tabular text-[var(--text-primary)]"
                    >
                      {inspectedLog.entity_table} · {inspectedLog.entity_id}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5">
                    <dt className="sm:col-span-3 font-medium text-[var(--text-muted)]">
                      Event details
                    </dt>
                    <dd
                      className={`sm:col-span-9 leading-relaxed ${
                        inspectedBroken
                          ? "font-medium text-[var(--status-fail)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {inspectedLog.details}
                    </dd>
                  </div>
                </dl>

                {/* Cryptographic Hash Chain Verification Block */}
                <div className="divide-y divide-[var(--hairline)] overflow-hidden rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-card)]">
                  <div className="px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Previous link (prev_hash)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyInspectorValue(
                            "prev",
                            "prev_hash",
                            inspectedLog.prev_hash
                          )
                        }
                        className="ieds-press inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                      >
                        {copiedField === "prev" ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        {copiedField === "prev" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code
                      translate="no"
                      className="block break-all font-mono-tabular text-[11px] text-[var(--text-muted)]"
                    >
                      {inspectedLog.prev_hash}
                    </code>
                  </div>

                  <div className="px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Sealed digest (entry_hash)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyInspectorValue(
                            "entry",
                            "entry_hash",
                            inspectedLog.entry_hash
                          )
                        }
                        className="ieds-press inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                      >
                        {copiedField === "entry" ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        {copiedField === "entry" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code
                      translate="no"
                      className={`block break-all font-mono-tabular text-[11px] font-medium ${
                        inspectedBroken
                          ? "text-[var(--status-fail)]"
                          : "text-[var(--status-pass)]"
                      }`}
                    >
                      {inspectedLog.entry_hash}
                    </code>
                  </div>

                  <div className="bg-[var(--surface-page)]/70 px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Canonical SHA-256 pre-image
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyInspectorValue(
                            "preimage",
                            "Canonical pre-image",
                            preimage
                          )
                        }
                        className="ieds-press inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                      >
                        {copiedField === "preimage" ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        {copiedField === "preimage"
                          ? "Copied pre-image"
                          : "Copy canonical pre-image"}
                      </button>
                    </div>
                    <code
                      translate="no"
                      className="block max-h-24 overflow-y-auto break-all rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 py-2 font-mono-tabular text-[11px] text-[var(--text-secondary)]"
                    >
                      {preimage}
                    </code>
                  </div>
                </div>

                <div className="flex items-center justify-end border-t border-[var(--hairline)] pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setInspectedLog(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            );
          })()}
      </TacticalModal>
    </div>
  );
}
