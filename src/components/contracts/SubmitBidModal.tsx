"use client";

import React, { useState } from "react";
import { FilePlus2, ShieldAlert } from "lucide-react";
import type {
  PartnerRecord,
  SecurityClassification,
  SubmitBidInput,
} from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import {
  FieldError,
  FieldLabel,
  inputStyles,
  selectStyles,
} from "@/components/ui/Field";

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
      badge="BP1 · Defense procurement"
      title="Submit new defense bid"
      subtitle="Creates a federal procurement contract record at the Bid submitted stage"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="bid-contract-num">Contract number</FieldLabel>
            <input
              id="bid-contract-num"
              name="contract_number"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              translate="no"
              value={contractNumber}
              onChange={(e) => setContractNumber(e.target.value)}
              placeholder="W56HZV-26-C-0215…"
              className={inputStyles({ mono: true, className: "uppercase" })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bid-partner">Defense partner</FieldLabel>
            <select
              id="bid-partner"
              name="partner_id"
              value={partnerId || partners[0]?.id || ""}
              onChange={(e) => setPartnerId(e.target.value)}
              className={selectStyles()}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.organization_name} ({p.cage_code}) —{" "}
                  {p.itar_verified ? "ITAR verified" : "ITAR unverified"}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedPartner && !selectedPartner.itar_verified && (
          <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warn)]">
            <ShieldAlert
              aria-hidden="true"
              className="h-4 w-4 shrink-0 mt-0.5"
              strokeWidth={1.5}
            />
            <span className="leading-relaxed">
              <strong className="font-medium text-[var(--text-primary)]">
                {selectedPartner.organization_name}
              </strong>{" "}
              is currently ITAR unverified. Bidding, R&amp;D, and fabrication
              are allowed, but final BP5 export dispatch stays blocked until
              cleared by an ITAR Officer.
            </span>
          </div>
        )}

        <div>
          <FieldLabel htmlFor="bid-title">Program or ordnance title</FieldLabel>
          <input
            id="bid-title"
            name="title"
            type="text"
            required
            autoComplete="off"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., 120mm Programmable Airburst Munition Assembly…"
            className={inputStyles()}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="bid-value">Contract value (USD)</FieldLabel>
            <input
              id="bid-value"
              name="contract_value_usd"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoComplete="off"
              value={valueUsd}
              onChange={(e) => setValueUsd(e.target.value)}
              className={inputStyles({ mono: true })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bid-qty">Quantity (units)</FieldLabel>
            <input
              id="bid-qty"
              name="quantity_units"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoComplete="off"
              value={quantityUnits}
              onChange={(e) => setQuantityUnits(e.target.value)}
              className={inputStyles({ mono: true })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bid-date">Target delivery</FieldLabel>
            <input
              id="bid-date"
              name="target_delivery_date"
              type="date"
              required
              autoComplete="off"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className={inputStyles({ mono: true })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <FieldLabel htmlFor="bid-class">Security classification</FieldLabel>
            <select
              id="bid-class"
              name="classification"
              value={classification}
              onChange={(e) =>
                setClassification(e.target.value as SecurityClassification)
              }
              className={selectStyles({ mono: true })}
            >
              <option value="CUI">CUI</option>
              <option value="SECRET">Secret</option>
              <option value="TOP_SECRET">Top Secret</option>
            </select>
          </div>

          <label className="flex h-9 items-center gap-2.5 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
            <input
              type="checkbox"
              name="itar_controlled"
              checked={itarControlled}
              onChange={(e) => setItarControlled(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--hairline-strong)] accent-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
            <span>USML / ITAR controlled article</span>
          </label>
        </div>

        <FieldError message={error} />

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
          <Button variant="secondary" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={submitting}
          >
            {!submitting && (
              <FilePlus2
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            )}
            {submitting ? "Submitting bid…" : "Submit bid"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
