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
import { Button } from "@/components/ui/Button";
import { FieldError, FieldLabel, inputStyles } from "@/components/ui/Field";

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
      badge={`BP5 · HSM-SEC-01 export clearance (${item.contract.contract_number})`}
      title="ITAR export clearance & HSM seal"
      subtitle="All 3 federal compliance gates must pass before permanently sealing this contract."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 3-Point Compliance Gate Checklist */}
        <div className="space-y-2.5 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-page)] p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            3-point ITAR compliance checklist
          </div>

          {/* Gate 1: Partner DDTC/ITAR Verification */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--hairline)] border-l-[3px] bg-[var(--surface-card)] px-3.5 py-2.5 ${
              gate1PartnerOk
                ? "border-l-[var(--status-pass)]"
                : "border-l-[var(--status-fail)]"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {gate1PartnerOk ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                  aria-hidden="true"
                />
              ) : (
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  {gate1PartnerOk
                    ? "1. Partner DDTC standing verified"
                    : "1. ITAR hold — unverified partner"}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {item.partner.organization_name} (CAGE{" "}
                  <span translate="no" className="font-mono-tabular">
                    {item.partner.cage_code}
                  </span>
                  ) —{" "}
                  {gate1PartnerOk ? (
                    <span translate="no" className="font-mono-tabular">
                      {item.partner.ddtc_registration_code ?? "DDTC verified"}
                    </span>
                  ) : (
                    "Dispatch stays blocked until an ITAR officer verifies DDTC registration."
                  )}
                </div>
              </div>
            </div>

            {!gate1PartnerOk && canWrite && (
              <Button
                type="button"
                variant="success"
                size="sm"
                disabled={verifyingPartner}
                onClick={handleInlineVerify}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {verifyingPartner ? "Verifying…" : "Verify partner DDTC"}
              </Button>
            )}
          </div>

          {/* Gate 2: Valid AS9100 Certificate */}
          <div
            className={`flex items-start gap-2.5 rounded-[10px] border border-[var(--hairline)] border-l-[3px] bg-[var(--surface-card)] px-3.5 py-2.5 ${
              gate2As9100Ok
                ? "border-l-[var(--status-pass)]"
                : "border-l-[var(--status-fail)]"
            }`}
          >
            {gate2As9100Ok ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                aria-hidden="true"
              />
            ) : (
              <XCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                aria-hidden="true"
              />
            )}
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                2. Valid AS9100 ballistic certificate
              </div>
              <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {gate2As9100Ok ? (
                  <>
                    Verified certificate{" "}
                    <span translate="no" className="font-mono-tabular">
                      {item.as9100_certificate_number}
                    </span>{" "}
                    (Lot{" "}
                    <span translate="no" className="font-mono-tabular">
                      {item.batch_code ?? "Linked"}
                    </span>
                    ).
                  </>
                ) : (
                  "Missing a passing AS9100 live-fire certificate for this contract."
                )}
              </div>
            </div>
          </div>

          {/* Gate 3: Export License & Manifest */}
          <div
            className={`flex items-start gap-2.5 rounded-[10px] border border-[var(--hairline)] border-l-[3px] bg-[var(--surface-card)] px-3.5 py-2.5 ${
              gate3InputsOk
                ? "border-l-[var(--status-pass)]"
                : "border-l-[var(--status-warn)]"
            }`}
          >
            {gate3InputsOk ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
                aria-hidden="true"
              />
            )}
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                3. Export license &amp; transport manifest
              </div>
              <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Enter the DDTC export license number and SIPRNet transport
                manifest identifier below.
              </div>
            </div>
          </div>
        </div>

        {/* License & Manifest Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="itar-license">
              Export license number
            </FieldLabel>
            <input
              id="itar-license"
              name="export_license_number"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              translate="no"
              value={exportLicense}
              onChange={(e) => setExportLicense(e.target.value)}
              placeholder="DSP-5-2026-5109"
              className={inputStyles({ mono: true })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="itar-manifest">
              Transport manifest ID
            </FieldLabel>
            <input
              id="itar-manifest"
              name="transport_manifest_id"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              translate="no"
              value={transportManifest}
              onChange={(e) => setTransportManifest(e.target.value)}
              placeholder="SIPR-MNF-90412"
              className={inputStyles({ mono: true })}
            />
          </div>
        </div>

        <div className="rounded-[10px] border border-[var(--hairline)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          <span className="font-medium text-[var(--text-primary)]">
            HSM-SEC-01 seal notice:
          </span>{" "}
          Sealing dispatch signs a FIPS 140-2 SHA-256 hash and permanently locks{" "}
          <span
            translate="no"
            className="font-mono-tabular font-medium text-[var(--text-primary)]"
          >
            {item.contract.contract_number}
          </span>{" "}
          at ITAR Dispatched.
        </div>

        <FieldError message={error} />

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--hairline)] pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="success"
            disabled={!allGatesMet || submitting}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting
              ? "Signing with HSM-SEC-01…"
              : "Seal & dispatch ITAR"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
