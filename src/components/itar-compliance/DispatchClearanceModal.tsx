"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  ClearAndDispatchItarInput,
  ItarClearanceItem,
} from "@/types/ieds";
import { extractErrorMessage } from "@/lib/format";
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

const ERROR_ID = "dispatch-clearance-error";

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
  const gatesCleared = [gate1PartnerOk, gate2As9100Ok, gate3InputsOk].filter(
    Boolean
  ).length;
  const allGatesMet =
    canWrite &&
    item.contract.stage === "AS9100_CERTIFIED" &&
    gate1PartnerOk &&
    gate2As9100Ok &&
    gate3InputsOk;
  const isBusy = submitting || verifyingPartner;

  async function handleInlineVerify() {
    if (!item) return;
    setError(null);
    setVerifyingPartner(true);
    try {
      const errMsg = await onVerifyPartner(item.partner.id);
      if (errMsg) setError(errMsg);
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to verify partner DDTC standing due to a database error."
        )
      );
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
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to seal ITAR dispatch due to a database error."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={isBusy ? () => {} : onClose}
      badge={`BP5 · HSM-SEC-01 export clearance (${item.contract.contract_number})`}
      title="ITAR export clearance & HSM seal"
      subtitle="All 3 federal compliance gates must pass before permanently sealing this contract."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Flat 3-Point Compliance Gate Sheet (Zero Nested Cards / Stripes) */}
        <div className="overflow-hidden rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-card)] divide-y divide-[var(--hairline)]">
          <div className="flex items-center justify-between gap-3 bg-[var(--surface-page)]/70 px-4 py-2.5 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              3-point ITAR compliance checklist
            </span>
            <span
              className={`font-mono-tabular font-medium ${
                gatesCleared === 3
                  ? "text-[var(--status-pass)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {gatesCleared} of 3 cleared
            </span>
          </div>

          {/* Gate 1: Partner DDTC/ITAR Verification */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {gate1PartnerOk ? (
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                  strokeWidth={1.65}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <div
                  className={`text-xs font-medium ${
                    gate1PartnerOk
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--status-fail)]"
                  }`}
                >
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
                loading={verifyingPartner}
                disabled={submitting}
                onClick={handleInlineVerify}
              >
                {!verifyingPartner && (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {verifyingPartner ? "Verifying…" : "Verify partner DDTC"}
              </Button>
            )}
          </div>

          {/* Gate 2: Valid AS9100 Certificate */}
          <div className="flex items-start gap-2.5 px-4 py-3">
            {gate2As9100Ok ? (
              <Check
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <ShieldAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                strokeWidth={1.65}
                aria-hidden="true"
              />
            )}
            <div>
              <div
                className={`text-xs font-medium ${
                  gate2As9100Ok
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--status-fail)]"
                }`}
              >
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
          <div className="flex items-start gap-2.5 px-4 py-3">
            {gate3InputsOk ? (
              <Check
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass)]"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
                strokeWidth={1.65}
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
              aria-invalid={Boolean(error)}
              aria-describedby={error ? ERROR_ID : undefined}
              value={exportLicense}
              onChange={(e) => {
                setExportLicense(e.target.value);
                if (error) setError(null);
              }}
              placeholder="DSP-5-2026-5109…"
              className={inputStyles({ mono: true, invalid: Boolean(error) })}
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
              aria-invalid={Boolean(error)}
              aria-describedby={error ? ERROR_ID : undefined}
              value={transportManifest}
              onChange={(e) => {
                setTransportManifest(e.target.value);
                if (error) setError(null);
              }}
              placeholder="SIPR-MNF-90412…"
              className={inputStyles({ mono: true, invalid: Boolean(error) })}
            />
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <Lock
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
            strokeWidth={1.65}
            aria-hidden="true"
          />
          <div>
            <span className="font-medium text-[var(--text-primary)]">
              HSM-SEC-01 seal notice:
            </span>{" "}
            Sealing dispatch signs a FIPS 140-2 SHA-256 hash and permanently
            locks{" "}
            <span
              translate="no"
              className="font-mono-tabular font-medium text-[var(--text-primary)]"
            >
              {item.contract.contract_number}
            </span>{" "}
            at ITAR Dispatched.
          </div>
        </div>

        <FieldError id={ERROR_ID} message={error} />

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--hairline)] pt-4">
          <Button
            type="button"
            variant="secondary"
            disabled={isBusy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="success"
            loading={submitting}
            disabled={!allGatesMet || verifyingPartner}
          >
            {!submitting && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
            {submitting
              ? "Signing with HSM-SEC-01…"
              : "Seal & dispatch ITAR"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
