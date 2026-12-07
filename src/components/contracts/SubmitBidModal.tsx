"use client";

import React, { useState } from "react";
import { AlertTriangle, FilePlus2, ShieldAlert } from "lucide-react";
import type {
  PartnerRecord,
  SecurityClassification,
  SubmitBidInput,
} from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";

interface SubmitBidModalProps {
  open: boolean;
  onClose: () => void;
  partners: PartnerRecord[];
  onSubmit: (input: SubmitBidInput) => Promise<string | null>;
}

export function SubmitBidModal({
  open,
  onClose,
  partners,
  onSubmit,
}: SubmitBidModalProps) {
  const [contractNumber, setContractNumber] = useState("W56HZV-26-C-0215");
  const [title, setTitle] = useState("");
  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? "");
  const [valueUsd, setValueUsd] = useState("12500000");
  const [quantityUnits, setQuantityUnits] = useState("400");
  const [classification, setClassification] =
    useState<SecurityClassification>("SECRET");
  const [itarControlled, setItarControlled] = useState(true);
  const [targetDate, setTargetDate] = useState("2027-06-15");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPartner = partners.find(
    (p) => p.id === (partnerId || partners[0]?.id)
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onSubmit({
        contract_number: contractNumber,
        title,
        partner_id: partnerId || partners[0]?.id || "",
        contract_value_usd: Number(valueUsd),
        quantity_units: Number(quantityUnits),
        classification,
        itar_controlled: itarControlled,
        target_delivery_date: targetDate,
      });
      if (errMsg) {
        setError(errMsg);
      } else {
        setTitle("");
        setContractNumber(
          `W56HZV-26-C-${String(Math.floor(300 + Math.random() * 699))}`
        );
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
      badge="BP1 // DEFENSE PROCUREMENT"
      title="Submit New Defense Bid"
      subtitle="Creates a federal procurement contract record at stage BID_SUBMITTED."
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="bid-contract-num"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Contract Number
            </label>
            <input
              id="bid-contract-num"
              type="text"
              required
              value={contractNumber}
              onChange={(e) => setContractNumber(e.target.value)}
              placeholder="W56HZV-26-C-0215"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bid-partner"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Defense Partner
            </label>
            <select
              id="bid-partner"
              value={partnerId || partners[0]?.id || ""}
              onChange={(e) => setPartnerId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.organization_name} ({p.cage_code}){" "}
                  {p.itar_verified ? "✓ ITAR" : "⚠ UNVERIFIED"}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedPartner && !selectedPartner.itar_verified && (
          <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
            <span>
              <strong>{selectedPartner.organization_name}</strong> is currently{" "}
              <strong>ITAR UNVERIFIED</strong>. Bidding and R&amp;D/Fabrication
              are permitted, but final BP5 ITAR export dispatch will remain
              blocked until cleared by an ITAR Officer.
            </span>
          </div>
        )}

        <div>
          <label
            htmlFor="bid-title"
            className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
          >
            Program / Ordnance Title
          </label>
          <input
            id="bid-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., 120mm Programmable Airburst Munition Assembly"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="bid-value"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Contract Value (USD)
            </label>
            <input
              id="bid-value"
              type="number"
              min={1}
              step={1}
              required
              value={valueUsd}
              onChange={(e) => setValueUsd(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bid-qty"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Quantity (Units)
            </label>
            <input
              id="bid-qty"
              type="number"
              min={1}
              required
              value={quantityUnits}
              onChange={(e) => setQuantityUnits(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bid-date"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Target Delivery
            </label>
            <input
              id="bid-date"
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
          <div>
            <label
              htmlFor="bid-class"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Security Classification
            </label>
            <select
              id="bid-class"
              value={classification}
              onChange={(e) =>
                setClassification(e.target.value as SecurityClassification)
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            >
              <option value="CUI">CUI</option>
              <option value="SECRET">SECRET</option>
              <option value="TOP_SECRET">TOP SECRET</option>
            </select>
          </div>

          <label className="flex items-center gap-2 pt-4 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={itarControlled}
              onChange={(e) => setItarControlled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#0B1354] focus:ring-[#0B1354]"
            />
            <span className="font-semibold">
              USML / ITAR Controlled Munitions Article
            </span>
          </label>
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
            <FilePlus2 className="h-3.5 w-3.5" />
            {submitting ? "Submitting Bid..." : "Submit Bid (BP1)"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
