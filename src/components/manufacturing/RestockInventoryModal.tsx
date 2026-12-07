"use client";

import React, { useState } from "react";
import { AlertTriangle, PackagePlus } from "lucide-react";
import type { InventoryItemRecord, RestockMaterialInput } from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";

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

  const projectedBalance =
    item.quantity_on_hand + (Number(addQuantity) > 0 ? Number(addQuantity) : 0);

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
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge={`BP3 // ORDNANCE BOM RESTOCK (${item.sku})`}
      title={`Restock ${item.item_name}`}
      subtitle={`Current stock: ${item.quantity_on_hand} ${item.unit_of_measure} · Reorder floor: ${item.reorder_level} ${item.unit_of_measure}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="restock-qty"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Quantity to Add ({item.unit_of_measure})
            </label>
            <input
              id="restock-qty"
              type="number"
              min={1}
              required
              value={addQuantity}
              onChange={(e) => setAddQuantity(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="restock-lot"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Supplier Lot Number
            </label>
            <input
              id="restock-lot"
              type="text"
              value={lotNumber}
              onChange={(e) => setLotNumber(e.target.value)}
              placeholder={item.lot_number}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 font-mono-tabular text-emerald-950 flex items-center justify-between">
          <span>Projected Stock Balance:</span>
          <strong className="text-sm">
            {projectedBalance.toLocaleString()} {item.unit_of_measure}
          </strong>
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
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-mono-tabular font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <PackagePlus className="h-3.5 w-3.5" />
            {submitting ? "Recording Receipt..." : "Confirm Restock"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
