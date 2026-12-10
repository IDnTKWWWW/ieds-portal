"use client";

import React, { useState } from "react";
import { AlertTriangle, Play, Plus, Trash2 } from "lucide-react";
import type {
  EquipmentAssetRecord,
  InventoryItemRecord,
  LaunchBatchInput,
  ManufacturingContractSummary,
} from "@/types/ieds";
import { extractErrorMessage, formatInteger } from "@/lib/format";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import {
  FieldError,
  FieldLabel,
  inputStyles,
  selectStyles,
} from "@/components/ui/Field";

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
  const allOnlineAssets = equipment.filter(
    (e) => e.status === "ONLINE" && e.asset_type === "CNC_MILL"
  );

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

  const errorId = "launch-batch-error";
  const hasError = Boolean(error);

  function clearError() {
    if (error) setError(null);
  }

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
    clearError();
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
    patch: Partial<
      Pick<BomLineDraft, "inventory_item_id" | "quantity_allocated">
    >
  ) {
    clearError();
    setBomLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l))
    );
  }

  function removeBomLine(lineId: number) {
    clearError();
    setBomLines((prev) => prev.filter((l) => l.id !== lineId));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!selectedContract || !effectiveBlueprintId) {
      setError("Select a design-verified contract with a verified blueprint.");
      return;
    }
    if (!effectiveEquipmentId) {
      setError(
        "No online 5-axis CNC mill is currently available. Complete or halt an active CNC batch first."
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
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to launch CNC production batch due to a database error."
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
      badge="BP3 · SCADA CNC dispatch"
      title="Launch production batch"
      subtitle="Atomically deducts allocated BOM stock and prevents negative balances while engaging an online asset"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {contracts.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] p-3.5 text-xs text-[var(--text-secondary)]">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
              strokeWidth={1.6}
            />
            <span className="leading-relaxed">
              No contracts are currently at{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Design verified
              </strong>
              . Sign off a contract in BP2 Weapons R&amp;D first.
            </span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="batch-contract">
                  Design-verified contract
                </FieldLabel>
                <select
                  id="batch-contract"
                  name="contract_id"
                  value={selectedContract?.contract.id ?? ""}
                  onChange={(e) => {
                    clearError();
                    const nextId = e.target.value;
                    setContractId(nextId);
                    const found = contracts.find(
                      (c) => c.contract.id === nextId
                    );
                    setBlueprintId(found?.verified_blueprints[0]?.id ?? "");
                  }}
                  className={selectStyles({ mono: true })}
                >
                  {contracts.map((c) => (
                    <option key={c.contract.id} value={c.contract.id}>
                      {c.contract.contract_number} —{" "}
                      {c.partner.organization_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <FieldLabel htmlFor="batch-blueprint">
                  Verified blueprint
                </FieldLabel>
                <select
                  id="batch-blueprint"
                  name="blueprint_id"
                  value={effectiveBlueprintId}
                  onChange={(e) => {
                    clearError();
                    setBlueprintId(e.target.value);
                  }}
                  className={selectStyles({ mono: true })}
                >
                  {(selectedContract?.verified_blueprints ?? []).map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {bp.blueprint_code} ({bp.revision})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="batch-equipment">
                  Available online asset
                </FieldLabel>
                <select
                  id="batch-equipment"
                  name="equipment_asset_id"
                  value={effectiveEquipmentId}
                  onChange={(e) => {
                    clearError();
                    setEquipmentId(e.target.value);
                  }}
                  className={selectStyles({ mono: true })}
                >
                  {allOnlineAssets.length === 0 ? (
                    <option value="">No online CNC mills available</option>
                  ) : (
                    allOnlineAssets.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.asset_code} — {eq.asset_name} (Online)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <FieldLabel htmlFor="batch-target-qty">
                  Target quantity (units)
                </FieldLabel>
                <input
                  id="batch-target-qty"
                  name="target_quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  required
                  autoComplete="off"
                  aria-invalid={hasError || undefined}
                  aria-describedby={hasError ? errorId : undefined}
                  value={targetQuantity}
                  onChange={(e) => {
                    clearError();
                    setTargetQuantity(e.target.value);
                  }}
                  className={inputStyles({ mono: true, invalid: hasError })}
                />
              </div>
            </div>

            {/* Flat Hairline-Divided BOM Allocation Sheet (Zero Nested Line Cards) */}
            <div className="overflow-hidden rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-card)] divide-y divide-[var(--hairline)]">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-page)]/70 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    Ordnance BOM material allocations
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Strictly prevents negative inventory balances across all
                    allocated SKUs
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={addBomLine}>
                  <Plus
                    aria-hidden="true"
                    className="h-3.5 w-3.5"
                    strokeWidth={1.5}
                  />
                  Add material
                </Button>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                {bomLines.map((line, idx) => {
                  const inv = inventory.find(
                    (i) => i.id === line.inventory_item_id
                  );
                  const summedQty = bomLines.reduce((sum, cur) => {
                    if (cur.inventory_item_id !== line.inventory_item_id) {
                      return sum;
                    }
                    const n = Number(cur.quantity_allocated);
                    return Number.isFinite(n) && n > 0 ? sum + n : sum;
                  }, 0);
                  const exceeds =
                    inv !== undefined && summedQty > inv.quantity_on_hand;

                  return (
                    <div key={line.id} className="px-4 py-3">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-7">
                          <select
                            name={`bom_item_${idx}`}
                            aria-label={`BOM material ${idx + 1}`}
                            value={line.inventory_item_id}
                            onChange={(e) =>
                              updateBomLine(line.id, {
                                inventory_item_id: e.target.value,
                              })
                            }
                            className={selectStyles({ className: "h-9 sm:h-8" })}
                          >
                            {inventory.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.item_name} (
                                {formatInteger(item.quantity_on_hand)}{" "}
                                {item.unit_of_measure} on hand)
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-4 flex items-center gap-1.5">
                          <input
                            name={`bom_qty_${idx}`}
                            aria-label={`BOM quantity ${idx + 1}`}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            required
                            autoComplete="off"
                            aria-invalid={exceeds || hasError || undefined}
                            aria-describedby={hasError ? errorId : undefined}
                            value={line.quantity_allocated}
                            onChange={(e) =>
                              updateBomLine(line.id, {
                                quantity_allocated: e.target.value,
                              })
                            }
                            className={inputStyles({
                              mono: true,
                              invalid: exceeds || hasError,
                              className: "h-9 sm:h-8 px-2 text-right",
                            })}
                          />
                          <span className="shrink-0 font-mono-tabular text-xs text-[var(--text-muted)]">
                            {inv?.unit_of_measure ?? "qty"}
                          </span>
                        </div>

                        <div className="col-span-1 text-right">
                          {bomLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeBomLine(line.id)}
                              aria-label="Remove BOM line"
                              className="ieds-press ieds-touch-target inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--status-fail-bg)] hover:text-[var(--status-fail)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                            >
                              <Trash2
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={1.5}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {exceeds && inv && (
                        <p className="mt-1.5 text-[11px] font-medium text-[var(--status-fail)]">
                          Exceeds on-hand balance of{" "}
                          {formatInteger(inv.quantity_on_hand)}{" "}
                          {inv.unit_of_measure} — reduce allocation or restock
                          first
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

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
            disabled={contracts.length === 0 || allOnlineAssets.length === 0}
            loading={submitting}
          >
            {!submitting && (
              <Play aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            )}
            {submitting ? "Dispatching SCADA lot…" : "Launch CNC batch"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
