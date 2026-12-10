"use client";

import React, { useState } from "react";
import { FilePlus2, ShieldAlert } from "lucide-react";
import type {
  PartnerRecord,
  SecurityClassification,
  SubmitBidInput,
} from "@/types/ieds";
import { extractErrorMessage, formatUsd } from "@/lib/format";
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

  const errorId = "submit-bid-error";
  const hasError = Boolean(error);

  const selectedPartner = partners.find(
    (p) => p.id === (partnerId || partners[0]?.id)
  );

  const parsedValue = Number(valueUsd);
  const parsedQty = Number(quantityUnits);
  const valuePreview =
    Number.isFinite(parsedValue) && parsedValue > 0
      ? Number.isFinite(parsedQty) && parsedQty > 0
        ? `${formatUsd(parsedValue)} · ${formatUsd(Math.round(parsedValue / parsedQty))}/unit`
        : formatUsd(parsedValue)
      : undefined;

  function clearError() {
    if (error) setError(null);
  }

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
    } catch (err) {
      setError(
        extractErrorMessage(err, "Unable to submit bid due to a database error.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge="BP1 · Procurement"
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
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={contractNumber}
              onChange={(e) => {
                setContractNumber(e.target.value);
                clearError();
              }}
              placeholder="W56HZV-26-C-0215…"
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bid-partner">Defense partner</FieldLabel>
            <select
              id="bid-partner"
              name="partner_id"
              value={partnerId || partners[0]?.id || ""}
              onChange={(e) => {
                setPartnerId(e.target.value);
                clearError();
              }}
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
          <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <ShieldAlert
              aria-hidden="true"
              className="h-4 w-4 shrink-0 mt-0.5 text-[var(--status-warn)]"
              strokeWidth={1.6}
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
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              clearError();
            }}
            placeholder="e.g., 120mm Programmable Airburst Munition Assembly…"
            className={inputStyles({ invalid: hasError })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="bid-value" hint={valuePreview}>
              Contract value (USD)
            </FieldLabel>
            <input
              id="bid-value"
              name="contract_value_usd"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={valueUsd}
              onChange={(e) => {
                setValueUsd(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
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
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={quantityUnits}
              onChange={(e) => {
                setQuantityUnits(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="bid-date">Target delivery</FieldLabel>
            <input
              id="bid-date"
              name="target_delivery_date"
              type="date"
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={targetDate}
              onChange={(e) => {
                setTargetDate(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bid-class">Security classification</FieldLabel>
            <select
              id="bid-class"
              name="classification"
              value={classification}
              onChange={(e) => {
                setClassification(e.target.value as SecurityClassification);
                clearError();
              }}
              className={selectStyles({ mono: true })}
            >
              <option value="CUI">CUI</option>
              <option value="SECRET">Secret</option>
              <option value="TOP_SECRET">Top Secret</option>
            </select>
          </div>
        </div>

        <label className="flex min-h-10 sm:h-9 items-center gap-2.5 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20">
          <input
            type="checkbox"
            name="itar_controlled"
            checked={itarControlled}
            onChange={(e) => setItarControlled(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--hairline-strong)] accent-[var(--accent)] focus:outline-none"
          />
          <span>USML / ITAR controlled article</span>
        </label>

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
