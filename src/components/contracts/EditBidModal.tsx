"use client";

import React, { useState } from "react";
import { Save, ShieldAlert } from "lucide-react";
import type {
  ContractRecord,
  PartnerRecord,
  SecurityClassification,
  UpdateBidInput,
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

interface EditBidModalProps {
  open: boolean;
  onClose: () => void;
  contract: ContractRecord | null;
  partners: PartnerRecord[];
  onSubmit: (
    contractId: string,
    input: UpdateBidInput
  ) => Promise<string | null>;
}

export function EditBidModal({
  open,
  onClose,
  contract,
  partners,
  onSubmit,
}: EditBidModalProps) {
  const [contractNumber, setContractNumber] = useState(
    contract?.contract_number ?? ""
  );
  const [title, setTitle] = useState(contract?.title ?? "");
  const [partnerId, setPartnerId] = useState(
    contract?.partner_id ?? partners[0]?.id ?? ""
  );
  const [valueUsd, setValueUsd] = useState(
    contract ? String(contract.contract_value_usd) : ""
  );
  const [quantityUnits, setQuantityUnits] = useState(
    contract ? String(contract.quantity_units) : ""
  );
  const [classification, setClassification] = useState<SecurityClassification>(
    contract?.classification ?? "SECRET"
  );
  const [itarControlled, setItarControlled] = useState(
    contract?.itar_controlled ?? true
  );
  const [targetDate, setTargetDate] = useState(
    contract?.target_delivery_date ?? "2027-06-15"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!contract) return null;

  const errorId = "edit-bid-error";
  const hasError = Boolean(error);

  const selectedPartner = partners.find((p) => p.id === partnerId);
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
    if (!contract) return;
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onSubmit(contract.id, {
        contract_number: contractNumber,
        title,
        partner_id: partnerId,
        contract_value_usd: Number(valueUsd),
        quantity_units: Number(quantityUnits),
        classification,
        itar_controlled: itarControlled,
        target_delivery_date: targetDate,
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
          "Unable to update bid due to a database error."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={submitting ? () => {} : onClose}
      badge={`BP1 · Pre-award edit (${contract.contract_number})`}
      title="Edit submitted defense bid"
      subtitle="Editable strictly before contract award; all revisions are recorded in the SHA-256 audit chain"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="edit-bid-contract-num">
              Contract number
            </FieldLabel>
            <input
              id="edit-bid-contract-num"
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
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="edit-bid-partner">Defense partner</FieldLabel>
            <select
              id="edit-bid-partner"
              name="partner_id"
              value={partnerId}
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
              is currently ITAR unverified. Final BP5 export dispatch stays
              blocked until cleared by an ITAR Officer.
            </span>
          </div>
        )}

        <div>
          <FieldLabel htmlFor="edit-bid-title">
            Program or ordnance title
          </FieldLabel>
          <input
            id="edit-bid-title"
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
            className={inputStyles({ invalid: hasError })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="edit-bid-value" hint={valuePreview}>
              Contract value (USD)
            </FieldLabel>
            <input
              id="edit-bid-value"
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
            <FieldLabel htmlFor="edit-bid-qty">Quantity (units)</FieldLabel>
            <input
              id="edit-bid-qty"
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
            <FieldLabel htmlFor="edit-bid-date">Target delivery</FieldLabel>
            <input
              id="edit-bid-date"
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
            <FieldLabel htmlFor="edit-bid-class">
              Security classification
            </FieldLabel>
            <select
              id="edit-bid-class"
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
              <Save aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            )}
            {submitting ? "Saving changes…" : "Save bid changes"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
