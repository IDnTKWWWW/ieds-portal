"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
  Copy,
  FileDown,
  Fingerprint,
  Link2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  clearAndDispatchItar,
  getItarComplianceModuleData,
  getItarManifestPdfPayload,
  restoreCleanAuditChain,
  simulateAuditTamper,
  togglePartnerItarVerification,
  verifyAuditChain,
} from "@/lib/ieds-service";
import { exportItarManifestPdf } from "@/lib/pdf-export";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import { extractErrorMessage, formatPlural, formatUsd } from "@/lib/format";
import type {
  AuditChainVerificationResult,
  AuditSeverity,
  ClearAndDispatchItarInput,
  ItarClearanceItem,
  ItarComplianceModuleData,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { ProgramCustodyRail } from "@/components/shared/ProgramCustodyRail";
import { DispatchClearanceModal } from "@/components/itar-compliance/DispatchClearanceModal";
import { AuditLedgerPanel } from "@/components/itar-compliance/AuditLedgerPanel";
import { Button } from "@/components/ui/Button";
import {
  SegmentedTabs,
  type SegmentedTabItem,
} from "@/components/ui/SegmentedTabs";
import { toast } from "@/components/ui/ToastProvider";

type ActiveTab = "clearance" | "audit";
type ClearanceFilter = "ALL" | "PENDING" | "SEALED" | "HOLD";

const VALID_SEVERITIES = new Set<AuditSeverity>([
  "INFO",
  "WARNING",
  "CRITICAL",
]);

const VALID_FILTERS = new Set<ClearanceFilter>([
  "ALL",
  "PENDING",
  "SEALED",
  "HOLD",
]);

const FILTER_LABELS: Record<Exclude<ClearanceFilter, "ALL">, string> = {
  PENDING: "Pending clearance",
  SEALED: "Sealed dispatches",
  HOLD: "Partner holds",
};

function ItarComplianceWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<ItarComplianceModuleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [modalContractId, setModalContractId] = useState<string | null>(null);
  const [verification, setVerification] =
    useState<AuditChainVerificationResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [copiedSigId, setCopiedSigId] = useState<string | null>(null);

  const rawTab = searchParams.get("tab");
  const activeTab: ActiveTab = rawTab === "audit" ? "audit" : "clearance";

  const rawSeverity = searchParams.get("severity") ?? "ALL";
  const severityFilter: "ALL" | AuditSeverity = VALID_SEVERITIES.has(
    rawSeverity as AuditSeverity
  )
    ? (rawSeverity as AuditSeverity)
    : "ALL";

  const rawFilter = (searchParams.get("filter") ?? "ALL").toUpperCase();
  const clearanceFilter: ClearanceFilter = VALID_FILTERS.has(
    rawFilter as ClearanceFilter
  )
    ? (rawFilter as ClearanceFilter)
    : "ALL";

  const spotlightContractId = searchParams.get("contract");
  const auditQuery = searchParams.get("q") ?? "";

  const updateParams = useCallback(
    (patch: {
      tab?: ActiveTab;
      severity?: "ALL" | AuditSeverity | null;
      filter?: ClearanceFilter | null;
      contract?: string | null;
      q?: string | null;
    }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.tab !== undefined) {
        if (patch.tab === "clearance") {
          params.delete("tab");
          params.delete("severity");
          params.delete("q");
        } else {
          params.set("tab", patch.tab);
          params.delete("filter");
          params.delete("contract");
        }
      }
      if (patch.severity !== undefined) {
        if (!patch.severity || patch.severity === "ALL") {
          params.delete("severity");
        } else {
          params.set("severity", patch.severity);
        }
      }
      if (patch.filter !== undefined) {
        if (!patch.filter || patch.filter === "ALL") {
          params.delete("filter");
        } else {
          params.set("filter", patch.filter.toLowerCase());
        }
      }
      if (patch.contract !== undefined) {
        if (!patch.contract) {
          params.delete("contract");
        } else {
          params.set("contract", patch.contract);
        }
      }
      if (patch.q !== undefined) {
        if (!patch.q || !patch.q.trim()) {
          params.delete("q");
        } else {
          params.set("q", patch.q.trim());
        }
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const reloadData = useCallback(async () => {
    const [next, chainStatus] = await Promise.all([
      getItarComplianceModuleData(),
      verifyAuditChain(),
    ]);
    setData(next);
    setVerification(chainStatus);
    setLoadError(null);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([getItarComplianceModuleData(), verifyAuditChain()])
      .then(([next, chainStatus]) => {
        if (!active) return;
        setData(next);
        setVerification(chainStatus);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load ITAR clearance records and HSM audit chain."
        );
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  const handleRetry = useCallback(async () => {
    setIsRetrying(true);
    try {
      await reloadData();
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load ITAR clearance records and HSM audit chain."
      );
    } finally {
      setIsRetrying(false);
    }
  }, [reloadData]);

  const visibleClearanceItems = useMemo(() => {
    if (!data) return [];
    const filtered = data.clearance_items.filter((item) => {
      if (clearanceFilter === "PENDING") {
        return item.contract.stage === "AS9100_CERTIFIED";
      }
      if (clearanceFilter === "SEALED") {
        return item.contract.stage === "ITAR_DISPATCHED";
      }
      if (clearanceFilter === "HOLD") {
        return !item.partner.itar_verified;
      }
      return true;
    });

    if (spotlightContractId) {
      const focusedIndex = filtered.findIndex(
        (item) => item.contract.id === spotlightContractId
      );
      if (focusedIndex > 0) {
        const next = [...filtered];
        const [focused] = next.splice(focusedIndex, 1);
        next.unshift(focused);
        return next;
      }
    }

    return filtered;
  }, [clearanceFilter, data, spotlightContractId]);

  if (loadError && !data) {
    return (
      <DataLoadError
        title="Unable to load ITAR compliance data"
        message={loadError}
        onRetry={() => void handleRetry()}
        retrying={isRetrying}
      />
    );
  }

  if (!user || !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-72 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "ITAR_OFFICER" || user.role === "ADMIN";
  const modalItem: ItarClearanceItem | null = modalContractId
    ? data.clearance_items.find((i) => i.contract.id === modalContractId) ??
      null
    : null;

  const spotlightItem = spotlightContractId
    ? data.clearance_items.find((i) => i.contract.id === spotlightContractId) ??
      null
    : null;

  const pendingCount = data.clearance_items.filter(
    (i) => i.contract.stage === "AS9100_CERTIFIED"
  ).length;
  const dispatchedCount = data.clearance_items.filter(
    (i) => i.contract.stage === "ITAR_DISPATCHED"
  ).length;
  const holdCount = data.clearance_items.filter(
    (i) => !i.partner.itar_verified
  ).length;

  const tabItems: readonly SegmentedTabItem<ActiveTab>[] = [
    {
      value: "clearance",
      label: "Export clearance",
      count: data.clearance_items.length,
      icon: ShieldCheck,
    },
    {
      value: "audit",
      label: "Cryptographic audit ledger",
      count: data.audit_logs.length,
      icon: Link2,
    },
  ];

  function toggleClearanceFilter(nextFilter: Exclude<ClearanceFilter, "ALL">) {
    const isSameActive =
      activeTab === "clearance" && clearanceFilter === nextFilter;
    updateParams({
      tab: "clearance",
      filter: isSameActive ? null : nextFilter,
      contract: null,
    });
  }

  async function handleVerifyPartner(partnerId: string): Promise<string | null> {
    if (!user) return "Session missing.";
    setBusyId(`verify-${partnerId}`);
    try {
      const res = await togglePartnerItarVerification(
        user.badge_id,
        partnerId,
        true
      );
      if (!res.ok) return res.error;
      toast.success(
        `DDTC standing verified for ${res.data.organization_name}`,
        `${res.data.ddtc_registration_code ?? "Verified"} (Audit ${res.audit_id})`
      );
      await reloadData();
      return null;
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        "Unable to verify partner DDTC standing."
      );
      toast.error("Verification failed", msg);
      return msg;
    } finally {
      setBusyId(null);
    }
  }

  async function handleDispatch(
    input: ClearAndDispatchItarInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await clearAndDispatchItar(user.badge_id, input);
      if (!res.ok) return res.error;
      toast.success(
        `Dispatch ${res.data.dispatch_code} sealed by HSM-SEC-01`,
        `${res.data.export_license_number} · ${res.data.transport_manifest_id} — contract permanently locked (Audit ${res.audit_id})`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to seal ITAR dispatch due to a database error."
      );
    }
  }

  async function handleDownloadManifestPdf(contractId: string) {
    setBusyId(`pdf-${contractId}`);
    try {
      const payload = await getItarManifestPdfPayload(contractId);
      if (!payload) {
        toast.error(
          "Manifest export unavailable",
          "Unable to assemble the ITAR export manifest PDF payload."
        );
        return;
      }
      const filename = await exportItarManifestPdf(payload);
      toast.success("ITAR export manifest exported", filename);
    } catch (err) {
      toast.error(
        "Manifest export failed",
        extractErrorMessage(
          err,
          "Unable to generate the BO5 ITAR manifest PDF."
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerifyChain() {
    setAuditBusy(true);
    try {
      const res = await verifyAuditChain();
      setVerification(res);
      if (res.intact) {
        toast.success(
          `HSM verified · ${res.verified_count} of ${res.total_records} records intact`,
          "Zero mismatches detected across the SHA-256 chain."
        );
      } else {
        toast.error(
          `Chain compromised at ${res.first_broken_log_id}`,
          res.reason ?? "SHA-256 verification failed."
        );
      }
    } catch (err) {
      toast.error(
        "Chain verification failed",
        extractErrorMessage(
          err,
          "Unable to verify the cryptographic audit chain."
        )
      );
    } finally {
      setAuditBusy(false);
    }
  }

  async function handleSimulateTamper() {
    if (!user) return;
    setAuditBusy(true);
    try {
      const res = await simulateAuditTamper(user.badge_id);
      if (!res.ok) {
        toast.warning("Tamper test unavailable", res.error);
        return;
      }
      const nextData = await getItarComplianceModuleData();
      setData(nextData);
      setVerification(null);
      toast.warning(
        `Out-of-band tamper simulated on ${res.data.tampered_log_id}`,
        'Run "Verify chain integrity" to test SHA-256 detection.'
      );
    } catch (err) {
      toast.error(
        "Tamper test failed",
        extractErrorMessage(err, "Unable to execute tamper simulation.")
      );
    } finally {
      setAuditBusy(false);
    }
  }

  async function handleRestoreChain() {
    if (!user) return;
    setAuditBusy(true);
    try {
      const res = await restoreCleanAuditChain(user.badge_id);
      if (!res.ok) {
        toast.error("Chain restore failed", res.error);
        return;
      }
      toast.success(
        "Clean audit chain restored",
        `HSM verified ${res.data.verified_count} of ${res.data.total_records} records intact.`
      );
      await reloadData();
    } catch (err) {
      toast.error(
        "Chain restore failed",
        extractErrorMessage(err, "Unable to restore clean audit chain.")
      );
    } finally {
      setAuditBusy(false);
    }
  }

  function handleCopySignature(dispatchId: string, signatureHash: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(signatureHash);
    }
    setCopiedSigId(dispatchId);
    toast.info("HSM signature copied", `${signatureHash.slice(0, 22)}…`);
    window.setTimeout(() => {
      setCopiedSigId((prev) => (prev === dispatchId ? null : prev));
    }, 1600);
  }

  const chainCompromised = Boolean(verification && !verification.intact);
  const pendingActive =
    activeTab === "clearance" && clearanceFilter === "PENDING";
  const sealedActive =
    activeTab === "clearance" && clearanceFilter === "SEALED";
  const holdActive = activeTab === "clearance" && clearanceFilter === "HOLD";

  return (
    <div className="space-y-6">
      {/* Open Canvas Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            ITAR &amp; Secure Dispatch
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
            Enforce DDTC partner verification holds, apply HSM-SEC-01 FIPS
            140-3 export seals, issue BO5 manifests, and audit tamper-evident
            SHA-256 logs.
          </p>
        </div>

        <div className="max-w-full overflow-x-auto">
          <SegmentedTabs
            items={tabItems}
            value={activeTab}
            onChange={(next) => updateParams({ tab: next })}
            ariaLabel="ITAR compliance sections"
          />
        </div>
      </header>

      {/* Interactive Flush 3-Column Telemetry Rail */}
      <section
        aria-label="ITAR clearance summary"
        className="ieds-metric-rail grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hairline)]"
      >
        <button
          type="button"
          aria-pressed={pendingActive}
          onClick={() => toggleClearanceFilter("PENDING")}
          className={`px-5 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
            pendingActive
              ? "bg-[var(--accent-soft)]"
              : "hover:bg-[var(--surface-page)]/70"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                pendingActive
                  ? "text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Pending clearance
            </span>
            {pendingActive && (
              <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                Filtered
              </span>
            )}
          </div>
          <div className="ieds-display mt-1.5 font-mono-tabular text-[var(--text-primary)]">
            {pendingCount}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            AS9100 certified lots awaiting seal
          </div>
        </button>

        <button
          type="button"
          aria-pressed={sealedActive}
          onClick={() => toggleClearanceFilter("SEALED")}
          className={`px-5 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
            sealedActive
              ? "bg-[var(--accent-soft)]"
              : "hover:bg-[var(--surface-page)]/70"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                sealedActive
                  ? "text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Sealed dispatches
            </span>
            {sealedActive && (
              <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                Filtered
              </span>
            )}
          </div>
          <div className="ieds-display mt-1.5 font-mono-tabular text-[var(--text-primary)]">
            {dispatchedCount}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            Permanently locked with HSM signatures
          </div>
        </button>

        <button
          type="button"
          aria-pressed={holdActive}
          onClick={() => toggleClearanceFilter("HOLD")}
          className={`px-5 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
            holdActive
              ? "bg-[var(--status-fail-bg)]/55"
              : "hover:bg-[var(--surface-page)]/70"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                holdActive
                  ? "text-[var(--status-fail)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Partner holds
            </span>
            {holdActive && (
              <span className="font-mono-tabular text-[11px] font-medium text-[var(--status-fail)]">
                Filtered
              </span>
            )}
          </div>
          <div
            className={`ieds-display mt-1.5 font-mono-tabular ${
              holdCount > 0
                ? "text-[var(--status-fail)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            {holdCount}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            {holdCount > 0
              ? "Unverified DDTC partner standing"
              : "All active partners DDTC verified"}
          </div>
        </button>
      </section>

      {chainCompromised && activeTab === "clearance" && (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--status-fail-border)] bg-[var(--surface-card)] px-5 py-3.5 shadow-[var(--shadow-sm)]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
              strokeWidth={1.65}
            />
            <div className="min-w-0 text-xs leading-relaxed text-[var(--text-secondary)]">
              <span
                translate="no"
                className="font-mono-tabular font-medium text-[var(--status-fail)]"
              >
                HSM-CHAIN-BREACH
              </span>{" "}
              · Cryptographic audit mismatch detected at{" "}
              <span
                translate="no"
                className="font-mono-tabular font-medium text-[var(--text-primary)]"
              >
                {verification?.first_broken_log_id}
              </span>
              . Inspect the SHA-256 ledger before issuing export seals.
            </div>
          </div>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={() => updateParams({ tab: "audit" })}
            className="group shrink-0"
          >
            Inspect audit ledger
            <ArrowRight
              aria-hidden="true"
              className="h-3.5 w-3.5 ieds-hover-arrow transition-transform"
            />
          </Button>
        </section>
      )}

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["ITAR_OFFICER"]}
          moduleLabel="BP5 ITAR Export Clearance & HSM Audit Controls"
        />
      )}

      {/* TAB 1: EXPORT CLEARANCE & DISPATCH */}
      {activeTab === "clearance" && (
        <div className="space-y-4">
          {(clearanceFilter !== "ALL" || spotlightItem) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">
                  Showing {visibleClearanceItems.length} of{" "}
                  {formatPlural(data.clearance_items.length, "contract")}
                </span>
                {clearanceFilter !== "ALL" && (
                  <>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">
                      ·
                    </span>
                    <span>
                      Filter:{" "}
                      <span className="font-medium text-[var(--text-primary)]">
                        {FILTER_LABELS[clearanceFilter]}
                      </span>
                    </span>
                  </>
                )}
                {spotlightItem && (
                  <>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">
                      ·
                    </span>
                    <span>
                      Focused:{" "}
                      <span
                        translate="no"
                        className="font-mono-tabular font-medium text-[var(--accent)]"
                      >
                        {spotlightItem.contract.contract_number}
                      </span>
                    </span>
                  </>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  updateParams({
                    tab: "clearance",
                    filter: null,
                    contract: null,
                  })
                }
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                Clear filter
              </Button>
            </div>
          )}

          {visibleClearanceItems.length === 0 ? (
            <section className="rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-6 py-10 text-center shadow-[var(--shadow-sm)]">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No contracts match this compliance triage filter.
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Reset the filter to view all{" "}
                {formatPlural(data.clearance_items.length, "defense contract")}{" "}
                tracked in BP5.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() =>
                  updateParams({
                    tab: "clearance",
                    filter: null,
                    contract: null,
                  })
                }
              >
                Show all records
              </Button>
            </section>
          ) : (
            visibleClearanceItems.map((item) => {
              const { contract, partner, dispatch } = item;
              const isDispatched = contract.stage === "ITAR_DISPATCHED";
              const isCertifiedPending = contract.stage === "AS9100_CERTIFIED";
              const isHold = !partner.itar_verified;
              const isSpotlighted = spotlightContractId === contract.id;
              const showCustodyRail =
                isSpotlighted ||
                isCertifiedPending ||
                (isHold && !isDispatched);

              const cardBorderClass = isSpotlighted
                ? "border-[var(--accent-border)]"
                : isHold && !isDispatched
                  ? "border-[var(--status-fail-border)]"
                  : "border-[var(--hairline)]";

              return (
                <section
                  key={contract.id}
                  className={`overflow-hidden rounded-[14px] border ${cardBorderClass} bg-[var(--surface-card)] shadow-[var(--shadow-sm)] divide-y divide-[var(--hairline)]`}
                >
                  {/* Band 1: Contract Clearance Header & Actions */}
                  <div
                    className={`flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 px-5 py-4 ${
                      isSpotlighted ? "bg-[var(--accent-soft)]" : ""
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          translate="no"
                          className="font-mono-tabular text-sm font-medium text-[var(--accent)]"
                        >
                          {contract.contract_number}
                        </span>
                        <StatusBadge
                          label={CONTRACT_STAGE_META[contract.stage].shortLabel}
                          tone={CONTRACT_STAGE_META[contract.stage].tone}
                        />
                        {partner.itar_verified ? (
                          <StatusBadge label="DDTC verified" tone="emerald" />
                        ) : (
                          <StatusBadge
                            label="ITAR hold: unverified partner"
                            tone="crimson"
                          />
                        )}
                        {isSpotlighted && (
                          <span className="font-mono-tabular text-xs font-medium text-[var(--accent)]">
                            · Selected
                          </span>
                        )}
                      </div>

                      <h2 className="ieds-h2 mt-1.5 text-[var(--text-primary)]">
                        {contract.title}
                      </h2>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <span>
                          Partner:{" "}
                          <span className="font-medium text-[var(--text-primary)]">
                            {partner.organization_name}
                          </span>{" "}
                          <span
                            translate="no"
                            className="font-mono-tabular text-[var(--text-muted)]"
                          >
                            (CAGE {partner.cage_code})
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[var(--text-muted)]"
                        >
                          ·
                        </span>
                        <span className="font-mono-tabular text-[var(--text-primary)]">
                          {formatUsd(contract.contract_value_usd)}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[var(--text-muted)]"
                        >
                          ·
                        </span>
                        <span className="font-mono-tabular">
                          Lot:{" "}
                          <span
                            translate="no"
                            className="font-medium text-[var(--text-primary)]"
                          >
                            {item.batch_code ?? "Pending fabrication"}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[var(--text-muted)]"
                        >
                          ·
                        </span>
                        <span className="font-mono-tabular">
                          AS9100:{" "}
                          <span
                            translate="no"
                            className="font-medium text-[var(--text-primary)]"
                          >
                            {item.as9100_certificate_number ?? "Pending QA"}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isDispatched && dispatch ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-[var(--text-secondary)]">
                            <Lock
                              className="h-3.5 w-3.5 text-[var(--status-pass)]"
                              aria-hidden="true"
                            />
                            Sealed
                          </span>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={busyId === `pdf-${contract.id}`}
                            onClick={() =>
                              handleDownloadManifestPdf(contract.id)
                            }
                          >
                            {busyId !== `pdf-${contract.id}` && (
                              <FileDown
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                            {busyId === `pdf-${contract.id}`
                              ? "Generating PDF…"
                              : "Download ITAR manifest PDF"}
                          </Button>
                        </>
                      ) : isCertifiedPending ? (
                        <Button
                          type="button"
                          variant={isHold ? "danger" : "success"}
                          size="sm"
                          disabled={!canWrite}
                          onClick={() => setModalContractId(contract.id)}
                        >
                          <ShieldCheck
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {isHold
                            ? "Inspect ITAR hold"
                            : "Clear & dispatch (HSM seal)"}
                        </Button>
                      ) : (
                        isHold && (
                          <Button
                            type="button"
                            variant="success"
                            size="sm"
                            loading={busyId === `verify-${partner.id}`}
                            disabled={!canWrite}
                            onClick={() => handleVerifyPartner(partner.id)}
                          >
                            {busyId !== `verify-${partner.id}` && (
                              <ShieldCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                            {busyId === `verify-${partner.id}`
                              ? "Verifying…"
                              : "Verify partner DDTC"}
                          </Button>
                        )
                      )}

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="group"
                        aria-label={`Inspect audit trail for ${contract.contract_number}`}
                        onClick={() =>
                          updateParams({
                            tab: "audit",
                            severity: null,
                            filter: null,
                            contract: null,
                            q: contract.contract_number,
                          })
                        }
                      >
                        Audit trail
                        <ArrowRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5 ieds-hover-arrow transition-transform"
                        />
                      </Button>
                    </div>
                  </div>

                  {/* Band 2: Seamless Flush 5-Gate Custody Rail */}
                  {showCustodyRail && (
                    <ProgramCustodyRail
                      contractId={contract.id}
                      contractNumber={contract.contract_number}
                      stage={contract.stage}
                      currentGate={5}
                      hasItarHold={isHold}
                      flush
                      className="border-t-0"
                    />
                  )}

                  {/* Band 3: Flush Compliance Hold Notice (Zero Pink Pastel Box) */}
                  {isHold && !isDispatched && (
                    <div className="flex items-start gap-2.5 bg-[var(--surface-page)]/80 px-5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <ShieldAlert
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                        strokeWidth={1.65}
                        aria-hidden="true"
                      />
                      <div>
                        <span className="font-medium text-[var(--status-fail)]">
                          ITAR hold active:
                        </span>{" "}
                        {partner.organization_name} does not have active DDTC
                        verification on file. Export clearance and HSM sealing
                        remain blocked until verified by an ITAR officer.
                        {!isCertifiedPending && (
                          <span className="mt-0.5 block text-[var(--text-secondary)]">
                            Contract is currently at{" "}
                            <span className="font-medium text-[var(--text-primary)]">
                              {CONTRACT_STAGE_META[contract.stage].shortLabel}
                            </span>{" "}
                            — upstream stage gates must also reach AS9100
                            Certified before dispatch.
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Band 4: Flush Sealed Custody Strip (Zero Nested Card) */}
                  {isDispatched && dispatch && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[var(--surface-page)]/65 px-5 py-3 text-xs">
                      <div className="min-w-0">
                        <span className="text-[var(--text-muted)]">
                          Dispatch / license:{" "}
                        </span>
                        <span
                          translate="no"
                          className="font-mono-tabular font-medium text-[var(--text-primary)]"
                        >
                          {dispatch.dispatch_code} ·{" "}
                          {dispatch.export_license_number}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <span className="text-[var(--text-muted)]">
                          Manifest:{" "}
                        </span>
                        <span
                          translate="no"
                          className="font-mono-tabular font-medium text-[var(--text-primary)]"
                        >
                          {dispatch.transport_manifest_id}
                        </span>
                      </div>

                      <div className="min-w-0 flex items-center sm:justify-end">
                        {dispatch.hsm_signature_hash ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopySignature(
                                dispatch.id,
                                dispatch.hsm_signature_hash ?? ""
                              )
                            }
                            aria-label={`Copy HSM signature for ${dispatch.dispatch_code}`}
                            title={`Copy full HSM signature: ${dispatch.hsm_signature_hash}`}
                            className="ieds-press ieds-touch-target inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 font-mono-tabular text-xs text-[var(--status-pass)] transition-colors hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                          >
                            <Fingerprint
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span translate="no" className="truncate">
                              HSM: {dispatch.hsm_signature_hash.slice(0, 18)}…
                            </span>
                            {copiedSigId === dispatch.id ? (
                              <Check
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy
                                className="h-3 w-3 shrink-0 opacity-65"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        ) : (
                          <span className="text-[var(--text-muted)]">
                            No signature
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: CRYPTOGRAPHIC AUDIT LEDGER */}
      {activeTab === "audit" && (
        <AuditLedgerPanel
          logs={data.audit_logs}
          hsmAsset={data.hsm_asset}
          verification={verification}
          hasActiveTamperSim={data.has_active_tamper_sim}
          canWrite={canWrite}
          isBusy={auditBusy}
          severityFilter={severityFilter}
          searchQuery={auditQuery}
          onSearchQueryChange={(nextQ) =>
            updateParams({ tab: "audit", q: nextQ || null })
          }
          onSeverityChange={(sev) =>
            updateParams({ tab: "audit", severity: sev === "ALL" ? null : sev })
          }
          onResetFilters={() =>
            updateParams({ tab: "audit", severity: null, q: null })
          }
          onVerifyChain={handleVerifyChain}
          onSimulateTamper={handleSimulateTamper}
          onRestoreChain={handleRestoreChain}
        />
      )}

      {/* 3-Point Export Clearance & HSM Seal Modal */}
      <DispatchClearanceModal
        key={modalItem?.contract.id ?? "none"}
        open={Boolean(modalItem)}
        onClose={() => setModalContractId(null)}
        item={modalItem}
        canWrite={canWrite}
        onVerifyPartner={handleVerifyPartner}
        onDispatch={handleDispatch}
      />
    </div>
  );
}

export function ItarComplianceWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="h-8 w-72 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          </div>
          <div className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        </div>
      }
    >
      <ItarComplianceWorkbenchInner />
    </Suspense>
  );
}
