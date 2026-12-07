"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  ClearAndDispatchItarInput,
  ItarClearanceItem,
} from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";

interface DispatchClearanceModalProps {
  open: boolean;
  onClose: () => void;
  item: ItarClearanceItem | null;
  canWrite: boolean;
  onVerifyPartner: (partnerId: string) => Promise<string | null>;
  onDispatch: (input: ClearAndDispatchItarInput) => Promise<string | null>;
}

export function DispatchClearanceModal({
  open,
  onClose,
  item,
  canWrite,
  onVerifyPartner,
  onDispatch,
}: DispatchClearanceModalProps) {
  const defaultSuffix = item?.contract.contract_number.slice(-4) ?? "0000";
  const [exportLicense, setExportLicense] = useState(
    item?.dispatch?.export_license_number ?? `DSP-5-2026-${defaultSuffix}`
  );
  const [transportManifest, setTransportManifest] = useState(
    item?.dispatch?.transport_manifest_id ?? `SIPR-MNF-${defaultSuffix}9`
  );
  const [verifyingPartner, setVerifyingPartner] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const gate1PartnerOk = item.partner.itar_verified;
  const gate2As9100Ok = Boolean(item.as9100_certificate_number);
  const gate3InputsOk =
    exportLicense.trim().length > 0 && transportManifest.trim().length > 0;
  const allGatesMet =
    canWrite &&
    item.contract.stage === "AS9100_CERTIFIED" &&
    gate1PartnerOk &&
    gate2As9100Ok &&
    gate3InputsOk;

  async function handleInlineVerify() {
    if (!item) return;
    setError(null);
    setVerifyingPartner(true);
    try {
      const errMsg = await onVerifyPartner(item.partner.id);
      if (errMsg) setError(errMsg);
    } finally {
      setVerifyingPartner(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onDispatch({
        contract_id: item.contract.id,
        export_license_number: exportLicense,
        transport_manifest_id: transportManifest,
      });
      if (errMsg) {
        setError(errMsg);
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge={`BP5 // HSM-SEC-01 EXPORT CLEARANCE (${item.contract.contract_number})`}
      title="ITAR Export Clearance & HSM Cryptographic Seal"
      subtitle="All 3 federal compliance gates must pass before sealing ITAR_DISPATCHED (permanent lock)."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* 3-Point Automated Compliance Gate Checklist */}
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2.5">
          <div className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-slate-600">
            Automated 3-Point ITAR Compliance Gate Checklist
          </div>

          {/* Gate 1: Partner DDTC/ITAR Verification */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5 ${
              gate1PartnerOk
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-red-300 bg-red-50 text-red-950"
            }`}
          >
            <div className="flex items-start gap-2">
              {gate1PartnerOk ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              )}
              <div>
                <div className="font-mono-tabular font-bold uppercase">
                  {gate1PartnerOk
                    ? "1. Partner DDTC / ITAR Standing Verified"
                    : "1. ITAR HOLD: UNVERIFIED PARTNER"}
                </div>
                <div className="text-[11px] opacity-90">
                  {item.partner.organization_name} (CAGE {item.partner.cage_code}
                  ) —{" "}
                  {gate1PartnerOk
                    ? item.partner.ddtc_registration_code ?? "DDTC Verified"
                    : "Dispatch strictly blocked until ITAR Officer verifies DDTC registration."}
                </div>
              </div>
            </div>

            {!gate1PartnerOk && canWrite && (
              <button
                type="button"
                disabled={verifyingPartner}
                onClick={handleInlineVerify}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 font-mono-tabular text-[10px] font-bold uppercase text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {verifyingPartner ? "Verifying..." : "Verify Partner DDTC"}
              </button>
            )}
          </div>

          {/* Gate 2: Valid AS9100 Certificate */}
          <div
            className={`flex items-start gap-2 rounded-md border px-3 py-2.5 ${
              gate2As9100Ok
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-red-300 bg-red-50 text-red-950"
            }`}
          >
            {gate2As9100Ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            )}
            <div>
              <div className="font-mono-tabular font-bold uppercase">
                2. Valid AS9100 Ballistic Certificate
              </div>
              <div className="text-[11px] opacity-90">
                {gate2As9100Ok
                  ? `Verified Certificate ${item.as9100_certificate_number} (Lot ${item.batch_code ?? "Linked"}).`
                  : "Missing passing AS9100 live-fire test certificate on live_fire_tests."}
              </div>
            </div>
          </div>

          {/* Gate 3: Export License & Manifest */}
          <div
            className={`flex items-start gap-2 rounded-md border px-3 py-2.5 ${
              gate3InputsOk
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            {gate3InputsOk ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            )}
            <div>
              <div className="font-mono-tabular font-bold uppercase">
                3. Export License &amp; Transport Manifest
              </div>
              <div className="text-[11px] opacity-90">
                Enter official DDTC Export License # and SIPRNet Transport
                Manifest ID below.
              </div>
            </div>
          </div>
        </div>

        {/* License & Manifest Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="itar-license"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Export License Number
            </label>
            <input
              id="itar-license"
              type="text"
              required
              value={exportLicense}
              onChange={(e) => setExportLicense(e.target.value)}
              placeholder="DSP-5-2026-5109"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="itar-manifest"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Transport Manifest ID
            </label>
            <input
              id="itar-manifest"
              type="text"
              required
              value={transportManifest}
              onChange={(e) => setTransportManifest(e.target.value)}
              placeholder="SIPR-MNF-90412"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        <div className="rounded-md border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 font-mono-tabular text-[11px] text-[#0B1354]">
          <strong>HSM-SEC-01 Notice:</strong> Sealing dispatch generates a
          FIPS 140-2 SHA-256 signature hash and{" "}
          <strong>permanently locks</strong> {item.contract.contract_number} at{" "}
          <code>ITAR_DISPATCHED</code>.
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 font-mono-tabular font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!allGatesMet || submitting}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-mono-tabular font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Lock className="h-3.5 w-3.5" />
            {submitting
              ? "Signing with HSM-SEC-01..."
              : "Seal & Dispatch ITAR (Permanent Lock)"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
