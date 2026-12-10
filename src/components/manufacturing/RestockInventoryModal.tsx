"use client";

import React, { useState } from "react";
import { PackagePlus } from "lucide-react";
import type { InventoryItemRecord, RestockMaterialInput } from "@/types/ieds";
import { extractErrorMessage, formatInteger } from "@/lib/format";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldLabel, inputStyles } from "@/components/ui/Field";

interface RestockInventoryModalProps {
  open: boolean;
  onClose: () => void;
  item: InventoryItemRecord | null;
  onSubmit: (input: RestockMaterialInput) => Promise<string | null>;
}

export function RestockInventoryModal({
  open,
  onClose,
  item,
  onSubmit,
}: RestockInventoryModalProps) {
  const [addQuantity, setAddQuantity] = useState("250");
  const [lotNumber, setLotNumber] = useState(item?.lot_number ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const errorId = "restock-inventory-error";
  const hasError = Boolean(error);

  function clearError() {
    if (error) setError(null);
  }

  const parsedAdd = Number(addQuantity);
  const delta = Number.isFinite(parsedAdd) && parsedAdd > 0 ? parsedAdd : 0;
  const projectedBalance = item.quantity_on_hand + delta;
  const clearsReorderFloor = projectedBalance > item.reorder_level;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onSubmit({
        inventory_item_id: item.id,
        add_quantity: Number(addQuantity),
        lot_number: lotNumber.trim() || undefined,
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
          "Unable to record inventory restock due to a database error."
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
      badge={`BP3 · ${item.sku}`}
      title={`Restock ${item.item_name}`}
      subtitle={`Current stock ${formatInteger(item.quantity_on_hand)} ${item.unit_of_measure} · Reorder floor ${formatInteger(item.reorder_level)} ${item.unit_of_measure}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="restock-qty">
              Quantity to add ({item.unit_of_measure})
            </FieldLabel>
            <input
              id="restock-qty"
              name="add_quantity"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={addQuantity}
              onChange={(e) => {
                setAddQuantity(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="restock-lot">Supplier lot number</FieldLabel>
            <input
              id="restock-lot"
              name="lot_number"
              type="text"
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={lotNumber}
              onChange={(e) => {
                setLotNumber(e.target.value);
                clearError();
              }}
              placeholder={`${item.lot_number}…`}
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-4 py-3 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            Projected stock balance
          </span>
          <div className="flex items-baseline gap-2 font-mono-tabular">
            <span className="text-[var(--text-muted)]">
              {formatInteger(item.quantity_on_hand)} →
            </span>
            <span
              className={`text-sm font-medium ${
                clearsReorderFloor
                  ? "text-[var(--status-pass)]"
                  : "text-[var(--status-warn)]"
              }`}
            >
              {formatInteger(projectedBalance)} {item.unit_of_measure}
            </span>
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
            variant="success"
            size="md"
            loading={submitting}
          >
            {!submitting && (
              <PackagePlus
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            )}
            {submitting ? "Recording receipt…" : "Confirm restock"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
