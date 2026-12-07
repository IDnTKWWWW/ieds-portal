"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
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
import type {
  AuditChainVerificationResult,
  ClearAndDispatchItarInput,
  ItarClearanceItem,
  ItarComplianceModuleData,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { DispatchClearanceModal } from "@/components/itar-compliance/DispatchClearanceModal";
import { AuditLedgerPanel } from "@/components/itar-compliance/AuditLedgerPanel";

type ActiveTab = "CLEARANCE" | "AUDIT";

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function ItarComplianceWorkbench() {
  const { user, resetDemo } = useAuth();
  const [data, setData] = useState<ItarComplianceModuleData | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("CLEARANCE");
  const [modalContractId, setModalContractId] = useState<string | null>(null);
  const [verification, setVerification] =
    useState<AuditChainVerificationResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "amber" | "crimson";
    text: string;
  } | null>(null);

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
      <div className="space-y-4">
        <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="h-80 rounded-lg bg-white border border-slate-200 animate-pulse" />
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
      setFeedback({
        tone: "emerald",
        text: `DDTC/ITAR verification granted for ${res.data.organization_name} (${res.data.ddtc_registration_code}, Audit ${res.audit_id}).`,
      });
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
    setFeedback({
      tone: "emerald",
      text: `ITAR Dispatch ${res.data.dispatch_code} sealed by HSM-SEC-01 (${res.data.export_license_number} / ${res.data.transport_manifest_id}) — contract permanently locked (Audit ${res.audit_id}).`,
    });
    await reloadData();
    return null;
  }

  async function handleDownloadManifestPdf(contractId: string) {
    setBusyId(`pdf-${contractId}`);
    try {
      const payload = await getItarManifestPdfPayload(contractId);
      if (!payload) {
        setFeedback({
          tone: "crimson",
          text: "Unable to build ITAR Manifest PDF payload.",
        });
        return;
      }
      const filename = await exportItarManifestPdf(payload);
      setFeedback({
        tone: "emerald",
        text: `Generated official BO5 ITAR Export Manifest PDF: ${filename}.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerifyChain() {
    setAuditBusy(true);
    try {
      const res = await verifyAuditChain();
      setVerification(res);
      setFeedback({
        tone: res.intact ? "emerald" : "crimson",
        text: res.intact
          ? `HSM VERIFIED — ${res.verified_count}/${res.total_records} audit records intact (0 tampered).`
          : `CHAIN COMPROMISED — Tampering detected at log ${res.first_broken_log_id}.`,
      });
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
        setFeedback({ tone: "amber", text: res.error });
        return;
      }
      const nextData = await getItarComplianceModuleData();
      setData(nextData);
      setVerification(null);
      setFeedback({
        tone: "amber",
        text: `Simulated out-of-band tampering on audit record ${res.data.tampered_log_id} without updating SHA-256 hashes. Click "Verify Chain Integrity" to test detection.`,
      });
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
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: "emerald",
        text: `Restored clean untampered audit record — HSM verified ${res.data.verified_count}/${res.data.total_records} records intact.`,
      });
      await reloadData();
    } finally {
      setAuditBusy(false);
    }
  }

  async function handleResetDemo() {
    setAuditBusy(true);
    try {
      await resetDemo();
      await reloadData();
      setFeedback({
        tone: "emerald",
        text: "Demo database restored to clean seeded state.",
      });
    } finally {
      setAuditBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {"BP5 // AC5 ITAR GATEWAY & HSM AUDIT VAULT"}
              </span>
              <StatusBadge
                label={`${pendingCount} PENDING CLEARANCE`}
                tone={pendingCount > 0 ? "amber" : "emerald"}
              />
              <StatusBadge
                label={`${dispatchedCount} DISPATCHED`}
                tone="emerald"
              />
              {holdCount > 0 && (
                <StatusBadge
                  label={`${holdCount} UNVERIFIED PARTNER HOLD`}
                  tone="crimson"
                  pulse
                />
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              ITAR Export Clearance &amp; Cryptographic Audit Trail
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Enforce DDTC partner verification holds, apply HSM-SEC-01 FIPS
              140-2 export seals, issue BO5 chain-of-custody manifests, and
              audit tamper-evident SHA-256 logs.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {verification && !verification.intact ? (
              <StatusBadge
                label={`CHAIN COMPROMISED (${verification.first_broken_log_id})`}
                tone="crimson"
                pulse
              />
            ) : (
              <StatusBadge
                label={`HSM-SEC-01 SEALED (${data.audit_logs.length} LOGS)`}
                tone="emerald"
              />
            )}
          </div>
        </div>
      </div>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["ITAR_OFFICER"]}
          moduleLabel="BP5 ITAR Export Clearance & HSM Audit Controls"
        />
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            feedback.tone === "emerald"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.tone === "amber"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.tone === "emerald" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono-tabular text-[10px] uppercase font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2-Tab Switcher */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-slate-300 pb-2"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "CLEARANCE"}
          onClick={() => setActiveTab("CLEARANCE")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
            activeTab === "CLEARANCE"
              ? "bg-[#0B1354] text-white border-[#0B1354]"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Export Clearance &amp; Dispatch ({data.clearance_items.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "AUDIT"}
          onClick={() => setActiveTab("AUDIT")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
            activeTab === "AUDIT"
              ? "bg-[#0B1354] text-white border-[#0B1354]"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          Cryptographic Audit Ledger ({data.audit_logs.length})
        </button>
      </div>

      {/* TAB 1: EXPORT CLEARANCE & DISPATCH */}
      {activeTab === "CLEARANCE" && (
        <div className="space-y-4">
          {data.clearance_items.map((item) => {
            const { contract, partner, dispatch } = item;
            const isDispatched = contract.stage === "ITAR_DISPATCHED";
            const isCertifiedPending = contract.stage === "AS9100_CERTIFIED";
            const isHold = !partner.itar_verified;

            return (
              <section
                key={contract.id}
                className={`rounded-lg border bg-white p-5 shadow-xs space-y-3 ${
                  isHold && !isDispatched
                    ? "border-red-300 ring-1 ring-red-200"
                    : isDispatched
                      ? "border-emerald-300"
                      : "border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-sm font-bold text-[#0B1354]">
                        {contract.contract_number}
                      </span>
                      <StatusBadge
                        label={CONTRACT_STAGE_META[contract.stage].shortLabel}
                        tone={CONTRACT_STAGE_META[contract.stage].tone}
                      />
                      {partner.itar_verified ? (
                        <StatusBadge label="DDTC VERIFIED" tone="emerald" />
                      ) : (
                        <StatusBadge
                          label="ITAR HOLD: UNVERIFIED PARTNER"
                          tone="crimson"
                          pulse
                        />
                      )}
                    </div>

                    <h2 className="mt-1 text-sm font-bold text-slate-900">
                      {contract.title}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[11px] text-slate-600">
                      <span>
                        Partner: <strong>{partner.organization_name}</strong>{" "}
                        (CAGE {partner.cage_code})
                      </span>
                      <span>·</span>
                      <span>{formatUsd(contract.contract_value_usd)}</span>
                      <span>·</span>
                      <span>
                        Lot: <strong>{item.batch_code ?? "Pending BP3"}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        AS9100:{" "}
                        <strong>
                          {item.as9100_certificate_number ?? "Pending BP4"}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isDispatched && dispatch ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-emerald-800">
                          <Lock className="h-3.5 w-3.5" />
                          LOCKED &amp; DISPATCHED
                        </span>
                        <button
                          type="button"
                          disabled={busyId === `pdf-${contract.id}`}
                          onClick={() => handleDownloadManifestPdf(contract.id)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-[#131F73] disabled:opacity-50 cursor-pointer"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          {busyId === `pdf-${contract.id}`
                            ? "Generating PDF..."
                            : "Download ITAR Manifest (PDF)"}
                        </button>
                      </>
                    ) : isCertifiedPending ? (
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => setModalContractId(contract.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 font-mono-tabular text-xs font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors ${
                          isHold
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-emerald-600 hover:bg-emerald-700"
                        }`}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {isHold
                          ? "Inspect ITAR Hold / Clear"
                          : "Clear & Dispatch (HSM Seal)"}
                      </button>
                    ) : (
                      isHold && (
                        <button
                          type="button"
                          disabled={
                            !canWrite || busyId === `verify-${partner.id}`
                          }
                          onClick={() => handleVerifyPartner(partner.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-600 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verify Partner DDTC
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Compliance Hold Banner OR HSM Seal Box */}
                {isHold && !isDispatched && (
                  <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                    <div>
                      <strong className="font-mono-tabular uppercase">
                        ITAR HOLD ACTIVE:
                      </strong>{" "}
                      {partner.organization_name} does not have active DDTC
                      verification on file. Export clearance and HSM sealing are
                      blocked until verified by an ITAR Compliance Officer.
                      {!isCertifiedPending && (
                        <span className="block mt-0.5 text-[11px] text-red-800">
                          Contract stage is currently{" "}
                          <code>{contract.stage}</code> — upstream stage gates
                          must also reach <code>AS9100_CERTIFIED</code> before
                          dispatch.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {isDispatched && dispatch && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 font-mono-tabular text-[11px] text-emerald-950">
                    <div>
                      <span className="text-emerald-700">Dispatch / License:</span>{" "}
                      <strong>
                        {dispatch.dispatch_code} ·{" "}
                        {dispatch.export_license_number}
                      </strong>
                    </div>
                    <div>
                      <span className="text-emerald-700">Manifest:</span>{" "}
                      <strong>{dispatch.transport_manifest_id}</strong>
                    </div>
                    <div
                      title={`HSM Signature: ${dispatch.hsm_signature_hash ?? ""}`}
                      className="inline-flex items-center gap-1 truncate"
                    >
                      <Fingerprint className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      <span className="truncate">
                        HSM: {dispatch.hsm_signature_hash?.slice(0, 18) ?? ""}…
                      </span>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 2: CRYPTOGRAPHIC AUDIT LEDGER */}
      {activeTab === "AUDIT" && (
        <AuditLedgerPanel
          logs={data.audit_logs}
          hsmAsset={data.hsm_asset}
          verification={verification}
          hasActiveTamperSim={data.has_active_tamper_sim}
          canWrite={canWrite}
          isBusy={auditBusy}
          onVerifyChain={handleVerifyChain}
          onSimulateTamper={handleSimulateTamper}
          onRestoreChain={handleRestoreChain}
          onResetDemo={handleResetDemo}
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
