"use client";

import React, { useState } from "react";
import { AlertTriangle, Play, Plus, Trash2 } from "lucide-react";
import type {
  EquipmentAssetRecord,
  InventoryItemRecord,
  LaunchBatchInput,
  ManufacturingContractSummary,
} from "@/types/ieds";
import { TacticalModal } from "@/components/shared/TacticalModal";

interface LaunchBatchModalProps {
  open: boolean;
  onClose: () => void;
  contracts: ManufacturingContractSummary[];
  equipment: EquipmentAssetRecord[];
  inventory: InventoryItemRecord[];
  onSubmit: (input: LaunchBatchInput) => Promise<string | null>;
}

interface BomLineDraft {
  id: number;
  inventory_item_id: string;
  quantity_allocated: string;
}

export function LaunchBatchModal({
  open,
  onClose,
  contracts,
  equipment,
  inventory,
  onSubmit,
}: LaunchBatchModalProps) {
  const availableAssets = equipment.filter(
    (e) =>
      e.status === "ONLINE" &&
      (e.asset_type === "CNC_MILL" || e.asset_type === "BALLISTIC_RIG")
  );
  const allOnlineAssets =
    availableAssets.length > 0
      ? availableAssets
      : equipment.filter((e) => e.status === "ONLINE");

  const [contractId, setContractId] = useState(
    contracts[0]?.contract.id ?? ""
  );
  const [blueprintId, setBlueprintId] = useState(
    contracts[0]?.verified_blueprints[0]?.id ?? ""
  );
  const [equipmentId, setEquipmentId] = useState(allOnlineAssets[0]?.id ?? "");
  const [targetQuantity, setTargetQuantity] = useState("100");
  const [bomLines, setBomLines] = useState<BomLineDraft[]>([
    {
      id: 1,
      inventory_item_id: inventory[0]?.id ?? "",
      quantity_allocated: "50",
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedContract =
    contracts.find((c) => c.contract.id === contractId) ?? contracts[0] ?? null;

  const effectiveBlueprintId =
    selectedContract?.verified_blueprints.some((b) => b.id === blueprintId)
      ? blueprintId
      : selectedContract?.verified_blueprints[0]?.id ?? "";

  const effectiveEquipmentId = allOnlineAssets.some((e) => e.id === equipmentId)
    ? equipmentId
    : allOnlineAssets[0]?.id ?? "";

  function addBomLine() {
    const nextItem =
      inventory.find(
        (inv) => !bomLines.some((line) => line.inventory_item_id === inv.id)
      ) ?? inventory[0];
    setBomLines((prev) => [
      ...prev,
      {
        id: Date.now() + prev.length,
        inventory_item_id: nextItem?.id ?? "",
        quantity_allocated: "25",
      },
    ]);
  }

  function updateBomLine(
    lineId: number,
    patch: Partial<Pick<BomLineDraft, "inventory_item_id" | "quantity_allocated">>
  ) {
    setBomLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l))
    );
  }

  function removeBomLine(lineId: number) {
    setBomLines((prev) => prev.filter((l) => l.id !== lineId));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!selectedContract || !effectiveBlueprintId) {
      setError("Select a DESIGN_VERIFIED contract with a verified blueprint.");
      return;
    }
    if (!effectiveEquipmentId) {
      setError(
        "No ONLINE manufacturing equipment is currently available. Complete or halt an active CNC batch first."
      );
      return;
    }

    setSubmitting(true);
    try {
      const errMsg = await onSubmit({
        contract_id: selectedContract.contract.id,
        blueprint_id: effectiveBlueprintId,
        equipment_asset_id: effectiveEquipmentId,
        target_quantity: Number(targetQuantity),
        bom_allocations: bomLines.map((l) => ({
          inventory_item_id: l.inventory_item_id,
          quantity_allocated: Number(l.quantity_allocated),
        })),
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
      badge="BP3 // SCADA CNC DISPATCH & ATOMIC BOM"
      title="Launch Production Batch"
      subtitle="Atomically deducts allocated BOM inventory (CHECK quantity_on_hand >= 0) and engages an ONLINE asset."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {contracts.length === 0 ? (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
            No contracts are currently at <strong>DESIGN_VERIFIED</strong>.
            Sign off a contract in BP2 Weapons R&amp;D first.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="batch-contract"
                  className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
                >
                  DESIGN_VERIFIED Contract
                </label>
                <select
                  id="batch-contract"
                  value={selectedContract?.contract.id ?? ""}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setContractId(nextId);
                    const found = contracts.find(
                      (c) => c.contract.id === nextId
                    );
                    setBlueprintId(found?.verified_blueprints[0]?.id ?? "");
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
                >
                  {contracts.map((c) => (
                    <option key={c.contract.id} value={c.contract.id}>
                      {c.contract.contract_number} — {c.partner.organization_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="batch-blueprint"
                  className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
                >
                  Verified Blueprint
                </label>
                <select
                  id="batch-blueprint"
                  value={effectiveBlueprintId}
                  onChange={(e) => setBlueprintId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
                >
                  {(selectedContract?.verified_blueprints ?? []).map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {bp.blueprint_code} ({bp.revision})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="batch-equipment"
                  className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
                >
                  Available (ONLINE) Equipment Asset
                </label>
                <select
                  id="batch-equipment"
                  value={effectiveEquipmentId}
                  onChange={(e) => setEquipmentId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
                >
                  {allOnlineAssets.length === 0 ? (
                    <option value="">No ONLINE assets available</option>
                  ) : (
                    allOnlineAssets.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.asset_code} — {eq.asset_name} (ONLINE)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="batch-target-qty"
                  className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
                >
                  Target Quantity (Units)
                </label>
                <input
                  id="batch-target-qty"
                  type="number"
                  min={1}
                  required
                  value={targetQuantity}
                  onChange={(e) => setTargetQuantity(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
                />
              </div>
            </div>

            {/* Multi-item BOM Allocation Section */}
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono-tabular font-bold uppercase text-slate-800">
                    Ordnance BOM Material Allocations
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Strictly enforces non-negative stock across all selected SKUs.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={addBomLine}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-[#0B1354] hover:bg-slate-100 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Add Material
                </button>
              </div>

              <div className="space-y-2">
                {bomLines.map((line, idx) => {
                  const inv = inventory.find(
                    (i) => i.id === line.inventory_item_id
                  );
                  const qtyNum = Number(line.quantity_allocated);
                  const exceeds =
                    inv !== undefined &&
                    Number.isFinite(qtyNum) &&
                    qtyNum > inv.quantity_on_hand;

                  return (
                    <div
                      key={line.id}
                      className={`grid grid-cols-12 gap-2 items-center rounded border p-2 bg-white ${
                        exceeds ? "border-red-300 bg-red-50/40" : "border-slate-200"
                      }`}
                    >
                      <div className="col-span-7">
                        <select
                          aria-label={`BOM material ${idx + 1}`}
                          value={line.inventory_item_id}
                          onChange={(e) =>
                            updateBomLine(line.id, {
                              inventory_item_id: e.target.value,
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-[#0B1354] focus:outline-none"
                        >
                          {inventory.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.item_name} ({item.quantity_on_hand}{" "}
                              {item.unit_of_measure} on hand)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-4 flex items-center gap-1.5">
                        <input
                          aria-label={`BOM quantity ${idx + 1}`}
                          type="number"
                          min={1}
                          step={1}
                          required
                          value={line.quantity_allocated}
                          onChange={(e) =>
                            updateBomLine(line.id, {
                              quantity_allocated: e.target.value,
                            })
                          }
                          className={`w-full rounded border px-2 py-1.5 font-mono-tabular text-xs text-right ${
                            exceeds
                              ? "border-red-400 text-red-800 bg-red-50"
                              : "border-slate-300 text-slate-900 bg-white"
                          }`}
                        />
                        <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                          {inv?.unit_of_measure ?? "qty"}
                        </span>
                      </div>

                      <div className="col-span-1 text-right">
                        {bomLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeBomLine(line.id)}
                            aria-label="Remove BOM line"
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <div>
              <div className="font-mono-tabular font-bold uppercase text-red-700">
                Transaction Aborted — Constraint Violation
              </div>
              <div className="mt-0.5">{error}</div>
            </div>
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
            disabled={submitting || contracts.length === 0 || allOnlineAssets.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-4 py-2 font-mono-tabular font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {submitting ? "Dispatching SCADA Lot..." : "Launch CNC Batch"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
