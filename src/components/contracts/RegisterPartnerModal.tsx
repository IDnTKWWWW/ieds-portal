"use client";

import React, { useState } from "react";
import { AlertTriangle, Building2 } from "lucide-react";
import type { PartnerType, RegisterPartnerInput } from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";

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
  const [partnerType, setPartnerType] = useState<PartnerType>("PRIME_CONTRACTOR");
  const [ddtcCode, setDdtcCode] = useState("");
  const [contactOfficer, setContactOfficer] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge="BP1 // PARTNER DIRECTORY"
      title="Register Defense Partner"
      subtitle="New partners start ITAR Unverified until cleared by an ITAR Compliance Officer."
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label
              htmlFor="prt-org"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Organization Name
            </label>
            <input
              id="prt-org"
              type="text"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g., Raytheon Missiles & Defense"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="prt-cage"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              CAGE Code
            </label>
            <input
              id="prt-cage"
              type="text"
              required
              maxLength={6}
              value={cageCode}
              onChange={(e) => setCageCode(e.target.value)}
              placeholder="49956"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="prt-type"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Partner Category
            </label>
            <select
              id="prt-type"
              value={partnerType}
              onChange={(e) => setPartnerType(e.target.value as PartnerType)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            >
              <option value="US_ARMED_FORCES">US Armed Forces</option>
              <option value="DEFENSE_AGENCY">Defense Agency</option>
              <option value="PRIME_CONTRACTOR">Prime Contractor</option>
              <option value="PRIVATE_RESEARCH">Private Research</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="prt-ddtc"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              DDTC Code (Optional)
            </label>
            <input
              id="prt-ddtc"
              type="text"
              value={ddtcCode}
              onChange={(e) => setDdtcCode(e.target.value)}
              placeholder="M-20410-RTN"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="prt-country"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Country
            </label>
            <input
              id="prt-country"
              type="text"
              maxLength={3}
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="prt-officer"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Contact Officer
            </label>
            <input
              id="prt-officer"
              type="text"
              required
              value={contactOfficer}
              onChange={(e) => setContactOfficer(e.target.value)}
              placeholder="Col. J. Ramirez"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="prt-email"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Official Email
            </label>
            <input
              id="prt-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="j.ramirez@defense-prime.us"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800"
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
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-4 py-2 font-mono-tabular font-semibold text-white hover:bg-[#131F73] disabled:opacity-50 cursor-pointer"
          >
            <Building2 className="h-3.5 w-3.5" />
            {submitting ? "Registering..." : "Register Partner"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
