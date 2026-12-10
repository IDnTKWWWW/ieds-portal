"use client";

import React, { useState } from "react";
import { Building2 } from "lucide-react";
import type { PartnerType, RegisterPartnerInput } from "@/types/ieds";
import { extractErrorMessage } from "@/lib/format";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import {
  FieldError,
  FieldLabel,
  inputStyles,
  selectStyles,
} from "@/components/ui/Field";

interface RegisterPartnerModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: RegisterPartnerInput) => Promise<string | null>;
}

export function RegisterPartnerModal({
  open,
  onClose,
  onSubmit,
}: RegisterPartnerModalProps) {
  const [orgName, setOrgName] = useState("");
  const [cageCode, setCageCode] = useState("");
  const [partnerType, setPartnerType] =
    useState<PartnerType>("PRIME_CONTRACTOR");
  const [ddtcCode, setDdtcCode] = useState("");
  const [contactOfficer, setContactOfficer] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorId = "register-partner-error";
  const hasError = Boolean(error);

  function clearError() {
    if (error) setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onSubmit({
        organization_name: orgName,
        cage_code: cageCode,
        partner_type: partnerType,
        ddtc_registration_code: ddtcCode.trim() || null,
        contact_officer: contactOfficer,
        contact_email: contactEmail,
        country_code: countryCode,
      });
      if (errMsg) {
        setError(errMsg);
      } else {
        setOrgName("");
        setCageCode("");
        setDdtcCode("");
        setContactOfficer("");
        setContactEmail("");
        onClose();
      }
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to register partner due to a database error."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge="BP1 · Partner directory"
      title="Register defense partner"
      subtitle="New partners start ITAR unverified until cleared by an ITAR Compliance Officer"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="prt-org">Organization name</FieldLabel>
            <input
              id="prt-org"
              name="organization_name"
              type="text"
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={orgName}
              onChange={(e) => {
                setOrgName(e.target.value);
                clearError();
              }}
              placeholder="e.g., Raytheon Missiles & Defense…"
              className={inputStyles({ invalid: hasError })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="prt-cage">CAGE code</FieldLabel>
            <input
              id="prt-cage"
              name="cage_code"
              type="text"
              required
              minLength={4}
              maxLength={5}
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={cageCode}
              onChange={(e) => {
                setCageCode(e.target.value);
                clearError();
              }}
              placeholder="49956…"
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="prt-type">Partner category</FieldLabel>
            <select
              id="prt-type"
              name="partner_type"
              value={partnerType}
              onChange={(e) => {
                setPartnerType(e.target.value as PartnerType);
                clearError();
              }}
              className={selectStyles()}
            >
              <option value="US_ARMED_FORCES">US Armed Forces</option>
              <option value="DEFENSE_AGENCY">Defense Agency</option>
              <option value="PRIME_CONTRACTOR">Prime Contractor</option>
              <option value="PRIVATE_RESEARCH">Private Research</option>
            </select>
          </div>

          <div>
            <FieldLabel htmlFor="prt-ddtc" hint="Optional">
              DDTC code
            </FieldLabel>
            <input
              id="prt-ddtc"
              name="ddtc_registration_code"
              type="text"
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={ddtcCode}
              onChange={(e) => {
                setDdtcCode(e.target.value);
                clearError();
              }}
              placeholder="M-20410-RTN…"
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="prt-country">Country</FieldLabel>
            <input
              id="prt-country"
              name="country_code"
              type="text"
              required
              minLength={2}
              maxLength={2}
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={countryCode}
              onChange={(e) => {
                setCountryCode(e.target.value);
                clearError();
              }}
              placeholder="US…"
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="prt-officer">Contact officer</FieldLabel>
            <input
              id="prt-officer"
              name="contact_officer"
              type="text"
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={contactOfficer}
              onChange={(e) => {
                setContactOfficer(e.target.value);
                clearError();
              }}
              placeholder="Col. J. Ramirez…"
              className={inputStyles({ invalid: hasError })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="prt-email">Official email</FieldLabel>
            <input
              id="prt-email"
              name="contact_email"
              type="email"
              inputMode="email"
              required
              autoComplete="off"
              spellCheck={false}
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={contactEmail}
              onChange={(e) => {
                setContactEmail(e.target.value);
                clearError();
              }}
              placeholder="j.ramirez@defense-prime.us…"
              className={inputStyles({ invalid: hasError })}
            />
          </div>
        </div>

        <FieldError id={errorId} message={error} />

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
          <Button
            variant="secondary"
            size="md"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={submitting}
          >
            {!submitting && (
              <Building2
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            )}
            {submitting ? "Registering…" : "Register partner"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
