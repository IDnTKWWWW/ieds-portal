"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  Cpu,
  Factory,
  Gauge,
  PackagePlus,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  advanceBatchMachining,
  completeProductionBatch,
  getManufacturingModuleData,
  launchProductionBatch,
  logBatchDefect,
  logEquipmentCalibration,
  markContractFabricated,
  restockInventoryItem,
  setBatchStatus,
  toggleEquipmentMaintenance,
} from "@/lib/ieds-service";
import {
  extractErrorMessage,
  formatDate,
  formatInteger,
  formatPlural,
  formatUsd,
} from "@/lib/format";
import type {
  EquipmentStatus,
  InventoryItemRecord,
  LaunchBatchInput,
  ManufacturingModuleData,
  ProductionBatchStatus,
  ProductionBatchView,
  RestockMaterialInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { LaunchBatchModal } from "@/components/manufacturing/LaunchBatchModal";
import { RestockInventoryModal } from "@/components/manufacturing/RestockInventoryModal";
import { Button } from "@/components/ui/Button";
import { inputStyles, selectStyles } from "@/components/ui/Field";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
import { toast } from "@/components/ui/ToastProvider";

const TAB_KEYS = ["batches", "inventory", "equipment"] as const;
type ActiveTab = (typeof TAB_KEYS)[number];

type BomStockFilter = "ALL" | "LOW" | "NOMINAL";
type BomSortKey = "sku" | "on_hand" | "reorder" | "cost" | "status";
type EquipmentSortKey = "asset" | "node" | "calibration" | "utilization" | "status";

const BATCH_STATUS_LABELS: Record<ProductionBatchStatus, string> = {
  QUEUED: "Queued",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  HALTED: "Halted",
};

const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  ONLINE: "Online",
  BUSY: "Busy",
  MAINTENANCE: "Maintenance",
  OFFLINE: "Offline",
  ALERT: "Alert",
};

const EQUIPMENT_STATUS_ORDER: Record<EquipmentStatus, number> = {
  BUSY: 0,
  ONLINE: 1,
  MAINTENANCE: 2,
  ALERT: 3,
  OFFLINE: 4,
};

function ManufacturingWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<ManufacturingModuleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const rawTab = searchParams.get("tab");
  const activeTab: ActiveTab =
    rawTab && (TAB_KEYS as readonly string[]).includes(rawTab)
      ? (rawTab as ActiveTab)
      : "batches";

  const spotlightContractId = searchParams.get("contract") ?? "";

  const [bomQuery, setBomQuery] = useState("");
  const [bomFilter, setBomFilter] = useState<BomStockFilter>("ALL");
  const [bomSort, setBomSort] = useState<SortState<BomSortKey> | null>(null);
  const [equipmentSort, setEquipmentSort] =
    useState<SortState<EquipmentSortKey> | null>(null);

  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [restockTarget, setRestockTarget] =
    useState<InventoryItemRecord | null>(null);
  const [haltTarget, setHaltTarget] = useState<ProductionBatchView | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateUrlParams = useCallback(
    (patch: { tab?: ActiveTab | null; contract?: string | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.tab !== undefined) {
        if (!patch.tab || patch.tab === "batches") {
          params.delete("tab");
        } else {
          params.set("tab", patch.tab);
        }
      }
      if (patch.contract !== undefined) {
        if (!patch.contract) {
          params.delete("contract");
        } else {
          params.set("contract", patch.contract);
        }
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const reloadData = useCallback(async () => {
    setIsRetrying(true);
    setLoadError(null);
    try {
      const next = await getManufacturingModuleData();
      setData(next);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load CNC production batches, BOM inventory, and SCADA assets."
      );
    } finally {
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getManufacturingModuleData()
      .then((next) => {
        if (active) {
          setData(next);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load CNC production batches, BOM inventory, and SCADA assets."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  const sortedInventory = useMemo(() => {
    if (!data) return [];
    const filtered = data.inventory.filter((item) => {
      const isLow = item.quantity_on_hand <= item.reorder_level;
      if (bomFilter === "LOW" && !isLow) return false;
      if (bomFilter === "NOMINAL" && isLow) return false;
      if (bomQuery.trim()) {
        const q = bomQuery.toLowerCase();
        return (
          item.sku.toLowerCase().includes(q) ||
          item.item_name.toLowerCase().includes(q) ||
          item.storage_vault.toLowerCase().includes(q) ||
          item.lot_number.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (!bomSort) return filtered;
    const dir = bomSort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (bomSort.key) {
        case "sku":
          return a.sku.localeCompare(b.sku) * dir;
        case "on_hand":
          return (a.quantity_on_hand - b.quantity_on_hand) * dir;
        case "reorder":
          return (a.reorder_level - b.reorder_level) * dir;
        case "cost":
          return (a.unit_cost_usd - b.unit_cost_usd) * dir;
        case "status": {
          const aLow = a.quantity_on_hand <= a.reorder_level ? 0 : 1;
          const bLow = b.quantity_on_hand <= b.reorder_level ? 0 : 1;
          return (aLow - bLow) * dir;
        }
      }
    });
  }, [data, bomFilter, bomQuery, bomSort]);

  const sortedEquipment = useMemo(() => {
    if (!data) return [];
    if (!equipmentSort) return data.equipment;
    const dir = equipmentSort.direction === "asc" ? 1 : -1;
    return [...data.equipment].sort((a, b) => {
      switch (equipmentSort.key) {
        case "asset":
          return a.asset_code.localeCompare(b.asset_code) * dir;
        case "node":
          return a.location_node.localeCompare(b.location_node) * dir;
        case "calibration":
          return (
            a.next_maintenance_at.localeCompare(b.next_maintenance_at) * dir
          );
        case "utilization":
          return (a.utilization_pct - b.utilization_pct) * dir;
        case "status":
          return (
            (EQUIPMENT_STATUS_ORDER[a.status] -
              EQUIPMENT_STATUS_ORDER[b.status]) *
            dir
          );
      }
    });
  }, [data, equipmentSort]);

  if (loadError && !data) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            CNC &amp; Munitions ERP
          </h1>
        </header>
        <DataLoadError
          title="Unable to load CNC & Munitions ERP"
          message={loadError}
          onRetry={reloadData}
          retrying={isRetrying}
        />
      </div>
    );
  }

  if (!user || !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "MFG_TECH" || user.role === "ADMIN";
  const lowStockItems = data.inventory.filter(
    (i) => i.quantity_on_hand <= i.reorder_level
  );
  const nominalStockCount = data.inventory.length - lowStockItems.length;
  const cncAssets = data.equipment.filter((e) => e.asset_type === "CNC_MILL");
  const onlineCncCount = cncAssets.filter((e) => e.status === "ONLINE").length;
  const activeBatchesCount = data.batches.filter(
    (b) => b.batch.status === "IN_PROGRESS" || b.batch.status === "QUEUED"
  ).length;
  const completedBatchesCount = data.batches.filter(
    (b) => b.batch.status === "COMPLETED"
  ).length;

  const spotlightContractNumber = spotlightContractId
    ? data.design_verified_contracts.find(
        (c) => c.contract.id === spotlightContractId
      )?.contract.contract_number ??
      data.batches.find((b) => b.batch.contract_id === spotlightContractId)
        ?.contract_number ??
      null
    : null;

  const hasActiveBomControls =
    bomFilter !== "ALL" || bomQuery.trim().length > 0 || bomSort !== null;

  async function handleLaunchBatch(
    input: LaunchBatchInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await launchProductionBatch(user.badge_id, input);
      if (!res.ok) return res.error;
      toast.success(
        `Launched batch ${res.data.batch_code}`,
        `Atomic BOM deduction completed · Audit ${res.audit_id}`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to launch CNC production batch due to a database error."
      );
    }
  }

  async function handleRestock(
    input: RestockMaterialInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await restockInventoryItem(user.badge_id, input);
      if (!res.ok) return res.error;
      toast.success(
        `Restocked ${res.data.item_name}`,
        `Balance now ${formatInteger(res.data.quantity_on_hand)} ${res.data.unit_of_measure} · Audit ${res.audit_id}`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to record inventory restock due to a database error."
      );
    }
  }

  async function runAction(
    id: string,
    fn: () => Promise<
      | {
          ok: true;
          title: string;
          description?: string;
          tone?: "success" | "warning";
        }
      | { ok: false; error: string }
    >
  ) {
    setBusyId(id);
    try {
      const outcome = await fn();
      if (!outcome.ok) {
        toast.error("Action failed", outcome.error);
      } else {
        if (outcome.tone === "warning") {
          toast.warning(outcome.title, outcome.description);
        } else {
          toast.success(outcome.title, outcome.description);
        }
        await reloadData();
      }
    } catch (err) {
      toast.error(
        "Action failed",
        extractErrorMessage(
          err,
          "Unable to complete manufacturing action due to a database error."
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Open Canvas Header (Direct Headline, Zero Eyebrow Kicker) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            CNC &amp; Munitions ERP
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Execute 5-axis CNC production lots with atomic BOM deductions,
            monitor SCADA utilization, and release fabricated lots to QA
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          disabled={!canWrite}
          onClick={() => setLaunchModalOpen(true)}
        >
          <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          Launch production batch
        </Button>
      </header>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["MFG_TECH"]}
          moduleLabel="BP3 Manufacturing Floor, BOM Stock & Equipment"
        />
      )}

      {/* Flush 3-Column Interactive Floor Telemetry Rail */}
      <section
        aria-label="Manufacturing floor summary"
        className="ieds-metric-rail"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hairline)]">
          <button
            type="button"
            aria-pressed={activeTab === "batches"}
            onClick={() => updateUrlParams({ tab: "batches" })}
            className={`group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
              activeTab === "batches"
                ? "bg-[var(--accent-soft)]/50"
                : "hover:bg-[var(--surface-page)]/70"
            }`}
          >
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Active batches
            </div>
            <div className="ieds-display text-[var(--text-primary)]">
              {formatInteger(activeBatchesCount)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {formatInteger(completedBatchesCount)}
              </span>{" "}
              {completedBatchesCount === 1
                ? "completed lot recorded"
                : "completed lots recorded"}
            </div>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === "equipment"}
            onClick={() => updateUrlParams({ tab: "equipment" })}
            className={`group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
              activeTab === "equipment"
                ? "bg-[var(--accent-soft)]"
                : "hover:bg-[var(--surface-page)]/70"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>CNC cell availability</span>
              {activeTab === "equipment" && (
                <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
                  Viewing
                </span>
              )}
            </div>
            <div className="ieds-display text-[var(--text-primary)]">
              {formatInteger(onlineCncCount)} of{" "}
              {formatInteger(cncAssets.length)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {onlineCncCount > 0 ? (
                <span className="text-[var(--text-secondary)]">
                  Ready for immediate batch dispatch
                </span>
              ) : (
                <span className="font-medium text-[var(--status-warn)]">
                  All CNC cells currently occupied
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === "inventory"}
            onClick={() => updateUrlParams({ tab: "inventory" })}
            className={`group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
              activeTab === "inventory"
                ? "bg-[var(--accent-soft)]"
                : "hover:bg-[var(--surface-page)]/70"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>BOM inventory health</span>
              {activeTab === "inventory" && (
                <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
                  Viewing
                </span>
              )}
            </div>
            <div className="ieds-display text-[var(--text-primary)]">
              {formatInteger(nominalStockCount)} of{" "}
              {formatInteger(data.inventory.length)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {lowStockItems.length > 0 ? (
                <span className="font-mono-tabular font-medium text-[var(--status-fail)]">
                  {formatPlural(lowStockItems.length, "SKU")} below reorder
                  floor
                </span>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  All ordnance SKUs nominal
                </span>
              )}
            </div>
          </button>
        </div>
      </section>

      {/* Stripe-Free Low-Stock Operational Alert Row (Hidden when already inspecting BOM stock) */}
      {lowStockItems.length > 0 && activeTab !== "inventory" && (
        <div
          role="status"
          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-5 py-3.5 shadow-[var(--shadow-sm)]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
              strokeWidth={1.6}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-[13px] font-medium text-[var(--text-primary)]">
                  {lowStockItems[0].item_name} below reorder floor
                  {lowStockItems.length > 1
                    ? ` (+${formatInteger(lowStockItems.length - 1)} more)`
                    : ""}
                </span>
                <span
                  translate="no"
                  className="font-mono-tabular text-[11px] text-[var(--text-muted)]"
                >
                  ERP-STOCK-LOW
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                <span className="font-mono-tabular font-medium text-[var(--status-fail)]">
                  {formatInteger(lowStockItems[0].quantity_on_hand)}{" "}
                  {lowStockItems[0].unit_of_measure}
                </span>{" "}
                on hand vs{" "}
                <span className="font-mono-tabular">
                  {formatInteger(lowStockItems[0].reorder_level)}{" "}
                  {lowStockItems[0].unit_of_measure}
                </span>{" "}
                minimum ({lowStockItems[0].storage_vault})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => updateUrlParams({ tab: "inventory" })}
            className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer transition-colors"
          >
            <span>Inspect BOM stock</span>
            <ArrowRight
              aria-hidden="true"
              className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150"
              strokeWidth={1.5}
            />
          </button>
        </div>
      )}

      {/* URL-Synced 3-Tab clip-path Switcher */}
      <div className="max-w-full overflow-x-auto">
        <SegmentedTabs<ActiveTab>
          ariaLabel="Manufacturing views"
          value={activeTab}
          onChange={(next) => updateUrlParams({ tab: next })}
          items={[
            {
              value: "batches",
              label: "Production batches",
              count: data.batches.length,
              icon: Factory,
            },
            {
              value: "inventory",
              label: "Ordnance BOM",
              count: data.inventory.length,
              icon: Boxes,
            },
            {
              value: "equipment",
              label: "Equipment assets",
              count: data.equipment.length,
              icon: Cpu,
            },
          ]}
        />
      </div>

      {/* TAB 1: PRODUCTION BATCHES & STAGE-GATE RELEASE */}
      {activeTab === "batches" && (
        <div className="space-y-5">
          {spotlightContractNumber && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
              <span>
                Focused on contract{" "}
                <span
                  translate="no"
                  className="font-mono-tabular font-medium text-[var(--accent)]"
                >
                  {spotlightContractNumber}
                </span>
              </span>
              <button
                type="button"
                onClick={() => updateUrlParams({ contract: null })}
                className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Clear focus
              </button>
            </div>
          )}

          {/* Fabrication Gate Release Queue */}
          {data.design_verified_contracts.length > 0 && (
            <section
              aria-label="Fabrication gate release queue"
              className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    aria-hidden="true"
                    className="h-4 w-4 text-[var(--status-pass)]"
                    strokeWidth={1.6}
                  />
                  <h2 className="ieds-h2 text-[var(--text-primary)]">
                    Fabrication gate release
                  </h2>
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  Requires at least 1 completed batch and 0 in progress
                </span>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                {data.design_verified_contracts.map((item) => {
                  const isFocused = spotlightContractId === item.contract.id;
                  return (
                    <div
                      key={item.contract.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors ${
                        isFocused ? "bg-[var(--accent-soft)]" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span
                            translate="no"
                            className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                          >
                            {item.contract.contract_number}
                          </span>
                          <span className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            {item.contract.title}
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            · {item.partner.organization_name}
                          </span>
                          {isFocused && (
                            <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                              · Selected
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tabular text-xs text-[var(--text-secondary)]">
                          <span>
                            Completed:{" "}
                            <span className="font-medium text-[var(--text-primary)]">
                              {formatInteger(item.completed_batches_count)}
                            </span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.in_progress_batches_count > 0
                                ? "font-medium text-[var(--status-warn)]"
                                : ""
                            }
                          >
                            In progress:{" "}
                            {formatInteger(item.in_progress_batches_count)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Queued: {formatInteger(item.queued_batches_count)}
                          </span>
                        </div>
                      </div>

                      <Button
                        variant="success"
                        size="sm"
                        disabled={!canWrite || !item.can_mark_fabricated}
                        loading={busyId === item.contract.id}
                        onClick={() =>
                          runAction(item.contract.id, async () => {
                            const res = await markContractFabricated(
                              user.badge_id,
                              item.contract.id
                            );
                            if (!res.ok) return { ok: false, error: res.error };
                            return {
                              ok: true,
                              title: `Marked ${res.data.contract_number} fabricated`,
                              description: `Unlocked BP4 Live-Fire QA · Audit ${res.audit_id}`,
                            };
                          })
                        }
                      >
                        {busyId !== item.contract.id && (
                          <Check
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                          />
                        )}
                        Mark fabricated &amp; unlock QA
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Flattened Hairline-Divided Production Sheets (Zero Nested Progress Boxes or Pill Chips) */}
          {data.batches.length === 0 ? (
            <section className="rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-6 py-10 text-center shadow-[var(--shadow-sm)]">
              <h2 className="ieds-h2 text-[var(--text-primary)]">
                No production batches scheduled yet
              </h2>
              <p className="mt-1.5 mx-auto max-w-md text-sm text-[var(--text-secondary)]">
                Launch a 5-axis CNC production lot against any design-verified
                contract to begin fabrication and atomic BOM allocation.
              </p>
              <div className="mt-4">
                <Button
                  variant="primary"
                  size="md"
                  disabled={!canWrite}
                  onClick={() => setLaunchModalOpen(true)}
                >
                  <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                  Launch production batch
                </Button>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {data.batches.map((view) => {
                const { batch } = view;
                const pct = Math.min(
                  100,
                  Math.round(
                    (batch.completed_quantity / batch.target_quantity) * 100
                  )
                );
                const isReadyToComplete = pct >= 100;
                const isFocused = spotlightContractId === batch.contract_id;
                const tone =
                  batch.status === "COMPLETED"
                    ? "emerald"
                    : batch.status === "HALTED"
                      ? "crimson"
                      : batch.status === "IN_PROGRESS"
                        ? "amber"
                        : "slate";
                const barColor =
                  batch.status === "COMPLETED"
                    ? "bg-[var(--status-pass-dot)]"
                    : batch.status === "HALTED"
                      ? "bg-[var(--status-fail-dot)]"
                      : "bg-[var(--status-warn-dot)]";

                return (
                  <article
                    key={batch.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)] divide-y divide-[var(--hairline)]"
                  >
                    {/* Band 1: Batch Header */}
                    <div
                      className={`px-5 py-4 ${
                        isFocused ? "bg-[var(--accent-soft)]" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span
                              translate="no"
                              className="font-mono-tabular text-sm font-medium text-[var(--accent)]"
                            >
                              {batch.batch_code}
                            </span>
                            <StatusBadge
                              label={BATCH_STATUS_LABELS[batch.status]}
                              tone={tone}
                              live={batch.status === "IN_PROGRESS"}
                            />
                            {isFocused && (
                              <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                                · Selected
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                            <span translate="no">{view.contract_number}</span> —{" "}
                            {view.contract_title}
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
                            Blueprint{" "}
                            <span translate="no">{view.blueprint_code}</span> ·
                            Asset{" "}
                            <span
                              translate="no"
                              className="font-medium text-[var(--text-primary)]"
                            >
                              {view.equipment_code}
                            </span>
                          </div>
                        </div>

                        {batch.defect_count > 0 && (
                          <StatusBadge
                            label={formatPlural(
                              batch.defect_count,
                              "defect",
                              "defects"
                            )}
                            tone="crimson"
                          />
                        )}
                      </div>
                    </div>

                    {/* Band 2: Flush Machining Progress & SCADA Telemetry */}
                    <div className="bg-[var(--surface-page)]/65 px-5 py-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--text-secondary)]">
                          Machining progress
                        </span>
                        <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                          {formatInteger(batch.completed_quantity)} /{" "}
                          {formatInteger(batch.target_quantity)} units ({pct}%)
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]"
                      >
                        <div
                          className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)] ${barColor}`}
                          style={{ transform: `scaleX(${pct / 100})` }}
                        />
                      </div>

                      {batch.status === "IN_PROGRESS" && (
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5 font-mono-tabular text-xs text-[var(--text-secondary)]">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-warn)]">
                            <Gauge
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                            />
                            Spindle{" "}
                            {formatInteger(batch.scada_spindle_rpm ?? 0)} RPM
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                            <Activity
                              aria-hidden="true"
                              className="h-3.5 w-3.5 text-[var(--status-pass)]"
                              strokeWidth={1.5}
                            />
                            Thermal {batch.scada_temp_c ?? 0} °C
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Band 3: Clean Hairline BOM Consumption Lines (Zero Pill Chips) */}
                    {view.bom_allocations.length > 0 && (
                      <div className="px-5 py-3 space-y-1.5">
                        {view.bom_allocations.map((alloc) => (
                          <div
                            key={alloc.usage.id}
                            className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 truncate">
                              <span
                                translate="no"
                                className="font-mono-tabular font-medium text-[var(--text-primary)]"
                              >
                                {alloc.sku}
                              </span>
                              <span className="text-[var(--text-secondary)]">
                                {" · "}
                                {alloc.item_name}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              {formatInteger(alloc.usage.quantity_consumed)} /{" "}
                              {formatInteger(alloc.usage.quantity_allocated)}{" "}
                              {alloc.unit_of_measure}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Band 4: Clear Action Hierarchy (Halt separated left; primary progression right) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <div>
                        {batch.status === "IN_PROGRESS" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!canWrite || busyId === batch.id}
                            onClick={() => setHaltTarget(view)}
                            className="text-[var(--status-fail)] hover:bg-[var(--status-fail-bg)] hover:text-[var(--status-fail)]"
                          >
                            <Pause
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                            />
                            Halt
                          </Button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {batch.status === "QUEUED" && (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!canWrite}
                            loading={busyId === batch.id}
                            onClick={() =>
                              runAction(batch.id, async () => {
                                const res = await setBatchStatus(
                                  user.badge_id,
                                  batch.id,
                                  "IN_PROGRESS"
                                );
                                if (!res.ok)
                                  return { ok: false, error: res.error };
                                return {
                                  ok: true,
                                  title: `Started batch ${res.data.batch_code}`,
                                  description: `Engaged ${view.equipment_code} · Audit ${res.audit_id}`,
                                };
                              })
                            }
                          >
                            {busyId !== batch.id && (
                              <Play
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={1.5}
                              />
                            )}
                            Start batch
                          </Button>
                        )}

                        {batch.status === "IN_PROGRESS" && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={!canWrite || busyId === batch.id}
                              onClick={() =>
                                runAction(batch.id, async () => {
                                  const res = await logBatchDefect(
                                    user.badge_id,
                                    batch.id
                                  );
                                  if (!res.ok)
                                    return { ok: false, error: res.error };
                                  return {
                                    ok: true,
                                    tone: "warning",
                                    title: `Logged defect #${res.data.defect_count} on ${res.data.batch_code}`,
                                    description: `Recorded tolerance exception · Audit ${res.audit_id}`,
                                  };
                                })
                              }
                            >
                              Log defect
                            </Button>

                            {!isReadyToComplete && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={!canWrite || busyId === batch.id}
                                onClick={() =>
                                  runAction(batch.id, async () => {
                                    const res = await completeProductionBatch(
                                      user.badge_id,
                                      batch.id
                                    );
                                    if (!res.ok)
                                      return { ok: false, error: res.error };
                                    return {
                                      ok: true,
                                      title: `Completed batch ${res.data.batch_code}`,
                                      description: `Released ${view.equipment_code} to online · Audit ${res.audit_id}`,
                                    };
                                  })
                                }
                              >
                                Complete batch
                              </Button>
                            )}

                            {!isReadyToComplete ? (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={!canWrite}
                                loading={busyId === batch.id}
                                onClick={() =>
                                  runAction(batch.id, async () => {
                                    const res = await advanceBatchMachining(
                                      user.badge_id,
                                      batch.id
                                    );
                                    if (!res.ok)
                                      return { ok: false, error: res.error };
                                    return {
                                      ok: true,
                                      title: `Advanced ${res.data.batch_code}`,
                                      description: `${formatInteger(res.data.completed_quantity)} of ${formatInteger(res.data.target_quantity)} units machined · Audit ${res.audit_id}`,
                                    };
                                  })
                                }
                              >
                                +25% machining
                              </Button>
                            ) : (
                              <Button
                                variant="success"
                                size="sm"
                                disabled={!canWrite}
                                loading={busyId === batch.id}
                                onClick={() =>
                                  runAction(batch.id, async () => {
                                    const res = await completeProductionBatch(
                                      user.badge_id,
                                      batch.id
                                    );
                                    if (!res.ok)
                                      return { ok: false, error: res.error };
                                    return {
                                      ok: true,
                                      title: `Completed batch ${res.data.batch_code}`,
                                      description: `Released ${view.equipment_code} to online · Audit ${res.audit_id}`,
                                    };
                                  })
                                }
                              >
                                {busyId !== batch.id && (
                                  <Check
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                  />
                                )}
                                Complete batch
                              </Button>
                            )}
                          </>
                        )}

                        {batch.status === "HALTED" && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={!canWrite || busyId === batch.id}
                              onClick={() =>
                                runAction(batch.id, async () => {
                                  const res = await completeProductionBatch(
                                    user.badge_id,
                                    batch.id
                                  );
                                  if (!res.ok)
                                    return { ok: false, error: res.error };
                                  return {
                                    ok: true,
                                    title: `Completed batch ${res.data.batch_code}`,
                                    description: `Audit ${res.audit_id}`,
                                  };
                                })
                              }
                            >
                              Complete batch
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={!canWrite}
                              loading={busyId === batch.id}
                              onClick={() =>
                                runAction(batch.id, async () => {
                                  const res = await setBatchStatus(
                                    user.badge_id,
                                    batch.id,
                                    "IN_PROGRESS"
                                  );
                                  if (!res.ok)
                                    return { ok: false, error: res.error };
                                  return {
                                    ok: true,
                                    title: `Resumed batch ${res.data.batch_code}`,
                                    description: `Re-engaged ${view.equipment_code} · Audit ${res.audit_id}`,
                                  };
                                })
                              }
                            >
                              {busyId !== batch.id && (
                                <Play
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.5}
                                />
                              )}
                              Resume
                            </Button>
                          </>
                        )}

                        {batch.status === "COMPLETED" && (
                          <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                            Completed {formatDate(batch.completed_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ORDNANCE BOM & INVENTORY (Searchable & Sortable, Zero Full-Row Pink Wash) */}
      {activeTab === "inventory" && (
        <section
          aria-label="Ordnance BOM and munitions inventory"
          className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                name="bom_search"
                aria-label="Search ordnance SKUs, materials, lots, or storage vaults"
                autoComplete="off"
                spellCheck={false}
                value={bomQuery}
                onChange={(e) => setBomQuery(e.target.value)}
                placeholder="Search SKU, material, or vault…"
                className={inputStyles({ className: "pl-9 pr-8" })}
              />
              {bomQuery && (
                <button
                  type="button"
                  onClick={() => setBomQuery("")}
                  aria-label="Clear BOM search"
                  className="ieds-press ieds-touch-target absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div className="flex w-full sm:w-auto items-center gap-2">
              <label
                htmlFor="bp3-bom-status-filter"
                className="shrink-0 text-xs font-medium text-[var(--text-muted)]"
              >
                Stock
              </label>
              <select
                id="bp3-bom-status-filter"
                name="bom_stock_filter"
                value={bomFilter}
                onChange={(e) => setBomFilter(e.target.value as BomStockFilter)}
                className={selectStyles({ className: "w-full sm:w-48" })}
              >
                <option value="ALL">
                  All SKUs ({formatInteger(data.inventory.length)})
                </option>
                <option value="LOW">
                  Low stock ({formatInteger(lowStockItems.length)})
                </option>
                <option value="NOMINAL">
                  Nominal ({formatInteger(nominalStockCount)})
                </option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <SortableHeader<BomSortKey>
                    label="SKU & material"
                    sortKey="sku"
                    activeSort={bomSort}
                    onSort={(k) => setBomSort((cur) => toggleSort(cur, k))}
                    className="px-5 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-4 py-2.5 font-medium whitespace-nowrap"
                  >
                    Category &amp; vault
                  </th>
                  <SortableHeader<BomSortKey>
                    label="On hand"
                    sortKey="on_hand"
                    align="right"
                    activeSort={bomSort}
                    onSort={(k) => setBomSort((cur) => toggleSort(cur, k))}
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<BomSortKey>
                    label="Reorder floor"
                    sortKey="reorder"
                    align="right"
                    activeSort={bomSort}
                    onSort={(k) =>
                      setBomSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<BomSortKey>
                    label="Unit cost"
                    sortKey="cost"
                    align="right"
                    activeSort={bomSort}
                    onSort={(k) =>
                      setBomSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<BomSortKey>
                    label="Status"
                    sortKey="status"
                    activeSort={bomSort}
                    onSort={(k) => setBomSort((cur) => toggleSort(cur, k))}
                    className="px-4 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-right font-medium whitespace-nowrap"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {sortedInventory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No ordnance materials match your filter
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Clear your search or switch stock status to inspect all
                        vault balances
                      </p>
                      {hasActiveBomControls && (
                        <div className="mt-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setBomQuery("");
                              setBomFilter("ALL");
                              setBomSort(null);
                            }}
                          >
                            Reset filters &amp; sort
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  sortedInventory.map((item) => {
                    const isLow = item.quantity_on_hand <= item.reorder_level;
                    return (
                      <tr
                        key={item.id}
                        className="align-middle transition-colors duration-150 hover:bg-[var(--surface-page)]/70"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-baseline gap-2 whitespace-nowrap">
                            <span
                              translate="no"
                              className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                            >
                              {item.sku}
                            </span>
                            {item.itar_controlled && (
                              <span
                                translate="no"
                                className="text-xs text-[var(--text-muted)]"
                              >
                                · ITAR
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                            {item.item_name}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="text-[13px] text-[var(--text-primary)] whitespace-nowrap">
                            {item.category.charAt(0) +
                              item.category.slice(1).toLowerCase()}{" "}
                            · {item.storage_vault}
                          </div>
                          <div
                            translate="no"
                            className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]"
                          >
                            Lot {item.lot_number}
                          </div>
                        </td>

                        <td
                          className={`px-4 py-3.5 text-right font-mono-tabular text-[13.5px] font-medium whitespace-nowrap ${
                            isLow
                              ? "text-[var(--status-fail)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {formatInteger(item.quantity_on_hand)}{" "}
                          {item.unit_of_measure}
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {formatInteger(item.reorder_level)}{" "}
                          {item.unit_of_measure}
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {formatUsd(item.unit_cost_usd)} /{" "}
                          {item.unit_of_measure}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {isLow ? (
                            <StatusBadge label="Low stock" tone="crimson" />
                          ) : (
                            <StatusBadge label="Nominal" tone="emerald" />
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!canWrite}
                            onClick={() => setRestockTarget(item)}
                          >
                            <PackagePlus
                              aria-hidden="true"
                              className="h-3.5 w-3.5 text-[var(--text-muted)]"
                              strokeWidth={1.5}
                            />
                            Restock
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-page)]/50 px-5 py-2.5 text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular">
              Showing {formatInteger(sortedInventory.length)} of{" "}
              {formatPlural(data.inventory.length, "SKU")}
            </span>
            {hasActiveBomControls && (
              <button
                type="button"
                onClick={() => {
                  setBomQuery("");
                  setBomFilter("ALL");
                  setBomSort(null);
                }}
                className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Reset filters &amp; sort
              </button>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: HIGH-DENSITY SORTABLE EQUIPMENT & SCADA ASSETS LEDGER */}
      {activeTab === "equipment" && (
        <section
          aria-label="Equipment and SCADA assets registry"
          className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
            <div>
              <h2 className="ieds-h2 text-[var(--text-primary)]">
                Equipment &amp; SCADA assets
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {formatInteger(onlineCncCount)} of{" "}
                {formatInteger(cncAssets.length)} 5-axis CNC cells online ·{" "}
                {formatPlural(data.equipment.length, "managed asset", "managed assets")}
              </p>
            </div>
            {equipmentSort && (
              <button
                type="button"
                onClick={() => setEquipmentSort(null)}
                className="text-xs font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Reset sort
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <SortableHeader<EquipmentSortKey>
                    label="Asset & firmware"
                    sortKey="asset"
                    activeSort={equipmentSort}
                    onSort={(k) =>
                      setEquipmentSort((cur) => toggleSort(cur, k))
                    }
                    className="px-5 py-2.5"
                  />
                  <SortableHeader<EquipmentSortKey>
                    label="Node"
                    sortKey="node"
                    activeSort={equipmentSort}
                    onSort={(k) =>
                      setEquipmentSort((cur) => toggleSort(cur, k))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<EquipmentSortKey>
                    label="Calibration"
                    sortKey="calibration"
                    activeSort={equipmentSort}
                    onSort={(k) =>
                      setEquipmentSort((cur) => toggleSort(cur, k))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<EquipmentSortKey>
                    label="Utilization"
                    sortKey="utilization"
                    align="right"
                    activeSort={equipmentSort}
                    onSort={(k) =>
                      setEquipmentSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<EquipmentSortKey>
                    label="Status"
                    sortKey="status"
                    activeSort={equipmentSort}
                    onSort={(k) =>
                      setEquipmentSort((cur) => toggleSort(cur, k))
                    }
                    className="px-4 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-right font-medium whitespace-nowrap"
                  >
                    Controls
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {sortedEquipment.map((asset) => {
                  const statusTone =
                    asset.status === "ONLINE"
                      ? "emerald"
                      : asset.status === "BUSY"
                        ? "amber"
                        : "crimson";
                  const barColor =
                    asset.status === "BUSY"
                      ? "bg-[var(--status-warn-dot)]"
                      : asset.status === "ONLINE"
                        ? "bg-[var(--status-pass-dot)]"
                        : "bg-[var(--status-fail-dot)]";
                  const scaleRatio = Math.max(
                    0,
                    Math.min(1, asset.utilization_pct / 100)
                  );
                  const isMaintenance = asset.status === "MAINTENANCE";

                  return (
                    <tr
                      key={asset.id}
                      className="align-middle transition-colors duration-150 hover:bg-[var(--surface-page)]/70"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-baseline gap-2 whitespace-nowrap">
                          <span
                            translate="no"
                            className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                          >
                            {asset.asset_code}
                          </span>
                          <span
                            translate="no"
                            className="font-mono-tabular text-xs text-[var(--text-muted)]"
                          >
                            · {asset.firmware_version}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                          {asset.asset_name}
                        </div>
                      </td>

                      <td
                        translate="no"
                        className="px-4 py-3.5 font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap"
                      >
                        {asset.location_node}
                      </td>

                      <td className="px-4 py-3.5 font-mono-tabular text-xs whitespace-nowrap">
                        <div className="text-[var(--text-primary)]">
                          Last {formatDate(asset.last_calibration_at)}
                        </div>
                        <div className="mt-0.5 text-[var(--text-muted)]">
                          Next {formatDate(asset.next_maintenance_at)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2.5">
                          <div
                            aria-hidden="true"
                            className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--hairline-strong)]"
                          >
                            <div
                              className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)] ${barColor}`}
                              style={{ transform: `scaleX(${scaleRatio})` }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono-tabular text-xs font-medium text-[var(--text-primary)]">
                            {asset.utilization_pct}%
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          label={EQUIPMENT_STATUS_LABELS[asset.status]}
                          tone={statusTone}
                          live={asset.status === "BUSY"}
                        />
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            variant={isMaintenance ? "primary" : "secondary"}
                            size="sm"
                            disabled={
                              !canWrite ||
                              asset.status === "BUSY" ||
                              busyId === asset.id
                            }
                            onClick={() =>
                              runAction(asset.id, async () => {
                                const res = await toggleEquipmentMaintenance(
                                  user.badge_id,
                                  asset.id
                                );
                                if (!res.ok)
                                  return { ok: false, error: res.error };
                                return {
                                  ok: true,
                                  tone:
                                    res.data.status === "MAINTENANCE"
                                      ? "warning"
                                      : "success",
                                  title: `${res.data.asset_code} switched to ${EQUIPMENT_STATUS_LABELS[res.data.status]}`,
                                  description: `Audit ${res.audit_id}`,
                                };
                              })
                            }
                          >
                            <Wrench
                              aria-hidden="true"
                              className={`h-3.5 w-3.5 ${
                                isMaintenance
                                  ? ""
                                  : "text-[var(--text-muted)]"
                              }`}
                              strokeWidth={1.5}
                            />
                            {isMaintenance
                              ? "Return online"
                              : "Set maintenance"}
                          </Button>

                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!canWrite}
                            loading={busyId === asset.id}
                            onClick={() =>
                              runAction(asset.id, async () => {
                                const res = await logEquipmentCalibration(
                                  user.badge_id,
                                  asset.id
                                );
                                if (!res.ok)
                                  return { ok: false, error: res.error };
                                return {
                                  ok: true,
                                  title: `Logged calibration for ${res.data.asset_code}`,
                                  description: `Updated calibration schedule · Audit ${res.audit_id}`,
                                };
                              })
                            }
                          >
                            {busyId !== asset.id && (
                              <Check
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-[var(--status-pass)]"
                                strokeWidth={1.75}
                              />
                            )}
                            Log calibration
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modals */}
      <LaunchBatchModal
        key={`launch-${data.design_verified_contracts.length}-${onlineCncCount}`}
        open={launchModalOpen}
        onClose={() => setLaunchModalOpen(false)}
        contracts={data.design_verified_contracts}
        equipment={data.equipment}
        inventory={data.inventory}
        onSubmit={handleLaunchBatch}
      />

      <RestockInventoryModal
        key={restockTarget?.id ?? "none"}
        open={Boolean(restockTarget)}
        onClose={() => setRestockTarget(null)}
        item={restockTarget}
        onSubmit={handleRestock}
      />

      {/* Destructive Halt CNC Batch Confirmation Modal */}
      <TacticalModal
        open={Boolean(haltTarget)}
        onClose={() => setHaltTarget(null)}
        badge="BP3 · SCADA interlock"
        title="Halt active CNC batch?"
        subtitle="Stops spindle machining immediately and releases the CNC cell back to online standby"
        maxWidthClass="max-w-md"
      >
        {haltTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--surface-page)] p-3.5 text-xs">
              <AlertTriangle
                aria-hidden="true"
                className="h-4 w-4 shrink-0 mt-0.5 text-[var(--status-fail)]"
                strokeWidth={1.6}
              />
              <div className="space-y-1 min-w-0">
                <div
                  translate="no"
                  className="font-mono-tabular font-medium text-[var(--text-primary)]"
                >
                  {haltTarget.batch.batch_code} · {haltTarget.equipment_code}
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Current progress is{" "}
                  {formatInteger(haltTarget.batch.completed_quantity)} of{" "}
                  {formatInteger(haltTarget.batch.target_quantity)} units. The
                  batch can be resumed later once the cell is free.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
              <Button
                variant="secondary"
                size="md"
                disabled={busyId === haltTarget.batch.id}
                onClick={() => setHaltTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={busyId === haltTarget.batch.id}
                onClick={async () => {
                  const target = haltTarget;
                  await runAction(target.batch.id, async () => {
                    const res = await setBatchStatus(
                      user.badge_id,
                      target.batch.id,
                      "HALTED"
                    );
                    if (!res.ok) return { ok: false, error: res.error };
                    setHaltTarget(null);
                    return {
                      ok: true,
                      tone: "warning",
                      title: `Halted batch ${res.data.batch_code}`,
                      description: `Released ${target.equipment_code} to online · Audit ${res.audit_id}`,
                    };
                  });
                }}
              >
                {busyId === haltTarget.batch.id ? "Halting…" : "Confirm halt"}
              </Button>
            </div>
          </div>
        )}
      </TacticalModal>
    </div>
  );
}

export function ManufacturingWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="h-96 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)]" />
      }
    >
      <ManufacturingWorkbenchInner />
    </Suspense>
  );
}
