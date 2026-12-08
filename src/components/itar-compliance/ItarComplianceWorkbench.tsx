"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  Copy,
  FileDown,
  Fingerprint,
  Link2,
  Lock,
  ShieldAlert,
  ShieldCheck,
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
import { formatUsd } from "@/lib/format";
import type {
  AuditChainVerificationResult,
  AuditSeverity,
  ClearAndDispatchItarInput,
  ItarClearanceItem,
  ItarComplianceModuleData,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { DispatchClearanceModal } from "@/components/itar-compliance/DispatchClearanceModal";
import { AuditLedgerPanel } from "@/components/itar-compliance/AuditLedgerPanel";
import { Button } from "@/components/ui/Button";
import {
  SegmentedTabs,
  type SegmentedTabItem,
} from "@/components/ui/SegmentedTabs";
import { toast } from "@/components/ui/ToastProvider";

type ActiveTab = "clearance" | "audit";

const VALID_SEVERITIES = new Set<AuditSeverity>([
  "INFO",
  "WARNING",
  "CRITICAL",
]);

function ItarComplianceWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<ItarComplianceModuleData | null>(null);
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

  const updateParams = useCallback(
    (patch: { tab?: ActiveTab; severity?: "ALL" | AuditSeverity | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.tab !== undefined) {
        if (patch.tab === "clearance") {
          params.delete("tab");
          params.delete("severity");
        } else {
          params.set("tab", patch.tab);
        }
      }
      if (patch.severity !== undefined) {
        if (!patch.severity || patch.severity === "ALL") {
          params.delete("severity");
        } else {
          params.set("severity", patch.severity);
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
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([getItarComplianceModuleData(), verifyAuditChain()]).then(
      ([next, chainStatus]) => {
        if (!active) return;
        setData(next);
        setVerification(chainStatus);
      }
    );
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  if (!user || !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-4 w-48 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-8 w-80 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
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
    } finally {
      setBusyId(null);
    }
  }

  async function handleDispatch(
    input: ClearAndDispatchItarInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await clearAndDispatchItar(user.badge_id, input);
    if (!res.ok) return res.error;
    toast.success(
      `Dispatch ${res.data.dispatch_code} sealed by HSM-SEC-01`,
      `${res.data.export_license_number} · ${res.data.transport_manifest_id} — contract permanently locked (Audit ${res.audit_id})`
    );
    await reloadData();
    return null;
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
    } finally {
      setAuditBusy(false);
    }
  }

  function handleCopySignature(dispatchId: string, signatureHash: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(signatureHash);
    }
    setCopiedSigId(dispatchId);
    toast.info(
      "HSM signature copied",
      `${signatureHash.slice(0, 22)}…`
    );
    window.setTimeout(() => {
      setCopiedSigId((prev) => (prev === dispatchId ? null : prev));
    }, 1600);
  }

  const chainCompromised = Boolean(verification && !verification.intact);

  return (
    <div className="space-y-6">
      {/* Open Canvas Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular">
              BP5 · ITAR compliance &amp; audit
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  chainCompromised
                    ? "bg-[var(--status-fail)]"
                    : "bg-[var(--status-pass)]"
                }`}
              />
              {chainCompromised ? (
                <span className="text-[var(--status-fail)]">
                  Chain compromised ({verification?.first_broken_log_id})
                </span>
              ) : (
                <span>
                  HSM-SEC-01 sealed ({data.audit_logs.length} logs)
                </span>
              )}
            </span>
          </div>
          <h1 className="mt-1.5 text-[26px] font-medium leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
            ITAR export clearance &amp; audit vault
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Enforce DDTC partner verification holds, apply HSM-SEC-01 FIPS
            140-2 export seals, issue BO5 manifests, and audit tamper-evident
            SHA-256 logs.
          </p>
        </div>

        <SegmentedTabs
          items={tabItems}
          value={activeTab}
          onChange={(next) => updateParams({ tab: next })}
          ariaLabel="ITAR compliance sections"
        />
      </header>

      {/* Compact 3-Metric Strip */}
      <section
        aria-label="ITAR clearance summary"
        className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
      >
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Pending clearance
          </div>
          <div className="mt-1.5 font-mono-tabular text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {pendingCount}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            AS9100 certified lots awaiting seal
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Sealed dispatches
          </div>
          <div className="mt-1.5 font-mono-tabular text-[26px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {dispatchedCount}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-muted)]">
            Permanently locked with HSM signatures
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Partner holds
          </div>
          <div
            className={`mt-1.5 font-mono-tabular text-[26px] font-medium leading-none tracking-[-0.02em] ${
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
        </div>
      </section>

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
          {data.clearance_items.map((item) => {
            const { contract, partner, dispatch } = item;
            const isDispatched = contract.stage === "ITAR_DISPATCHED";
            const isCertifiedPending = contract.stage === "AS9100_CERTIFIED";
            const isHold = !partner.itar_verified;

            const leftBarClass =
              isHold && !isDispatched
                ? "border-l-[var(--status-fail)]"
                : isDispatched
                  ? "border-l-[var(--status-pass)]"
                  : isCertifiedPending
                    ? "border-l-[var(--accent)]"
                    : "border-l-[var(--hairline-strong)]";

            return (
              <section
                key={contract.id}
                className={`rounded-[14px] border border-[var(--hairline)] border-l-[3px] ${leftBarClass} bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)] space-y-3.5`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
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
                    </div>

                    <h2 className="mt-1.5 text-[15px] font-medium text-[var(--text-primary)]">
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
                      <span aria-hidden="true" className="text-[var(--text-muted)]">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[var(--text-primary)]">
                        {formatUsd(contract.contract_value_usd)}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">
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
                      <span aria-hidden="true" className="text-[var(--text-muted)]">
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
                        <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Sealed
                        </span>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busyId === `pdf-${contract.id}`}
                          onClick={() => handleDownloadManifestPdf(contract.id)}
                        >
                          <FileDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {busyId === `pdf-${contract.id}`
                            ? "Generating PDF…"
                            : "Download ITAR manifest PDF"}
                        </Button>
                      </>
                    ) : isCertifiedPending ? (
                      <Button
                        type="button"
                        variant={isHold ? "danger" : "success"}
                        size="md"
                        disabled={!canWrite}
                        onClick={() => setModalContractId(contract.id)}
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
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
                          disabled={
                            !canWrite || busyId === `verify-${partner.id}`
                          }
                          onClick={() => handleVerifyPartner(partner.id)}
                        >
                          <ShieldCheck
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {busyId === `verify-${partner.id}`
                            ? "Verifying…"
                            : "Verify partner DDTC"}
                        </Button>
                      )
                    )}
                  </div>
                </div>

                {/* Compliance Hold Banner */}
                {isHold && !isDispatched && (
                  <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-3.5 py-2.5 text-xs text-[var(--status-fail)]">
                    <ShieldAlert
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-medium">ITAR hold active:</span>{" "}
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

                {/* Sealed Custody Strip with Copyable HSM Signature */}
                {isDispatched && dispatch && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-page)] px-4 py-3 text-xs">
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
                          className="ieds-press inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 font-mono-tabular text-xs text-[var(--status-pass)] transition-colors hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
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
          })}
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
          onSeverityChange={(sev) =>
            updateParams({ tab: "audit", severity: sev === "ALL" ? null : sev })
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
            <div className="h-4 w-48 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
            <div className="h-8 w-80 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          </div>
          <div className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        </div>
      }
    >
      <ItarComplianceWorkbenchInner />
    </Suspense>
  );
}
