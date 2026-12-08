"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Cpu,
  Factory,
  Gauge,
  PackagePlus,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Wrench,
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
import { formatDate, formatInteger, formatUsd } from "@/lib/format";
import { useUrlParam } from "@/lib/use-url-param";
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
import { LaunchBatchModal } from "@/components/manufacturing/LaunchBatchModal";
import { RestockInventoryModal } from "@/components/manufacturing/RestockInventoryModal";
import { Button } from "@/components/ui/Button";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { toast } from "@/components/ui/ToastProvider";

const TAB_KEYS = ["batches", "inventory", "equipment"] as const;
type ActiveTab = (typeof TAB_KEYS)[number];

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

function ManufacturingWorkbenchInner() {
  const { user } = useAuth();
  const [data, setData] = useState<ManufacturingModuleData | null>(null);
  const [activeTab, setActiveTab] = useUrlParam<ActiveTab>(
    "tab",
    "batches",
    TAB_KEYS
  );
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [restockTarget, setRestockTarget] =
    useState<InventoryItemRecord | null>(null);
  const [haltTarget, setHaltTarget] = useState<ProductionBatchView | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const reloadData = useCallback(async () => {
    const next = await getManufacturingModuleData();
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;
    void getManufacturingModuleData().then((next) => {
      if (active) setData(next);
    });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  if (!user || !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-4 w-48 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-8 w-72 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "MFG_TECH" || user.role === "ADMIN";
  const lowStockItems = data.inventory.filter(
    (i) => i.quantity_on_hand <= i.reorder_level
  );
  const cncAssets = data.equipment.filter((e) => e.asset_type === "CNC_MILL");
  const onlineCncCount = cncAssets.filter((e) => e.status === "ONLINE").length;
  const activeBatchesCount = data.batches.filter(
    (b) => b.batch.status === "IN_PROGRESS" || b.batch.status === "QUEUED"
  ).length;
  const completedBatchesCount = data.batches.filter(
    (b) => b.batch.status === "COMPLETED"
  ).length;

  async function handleLaunchBatch(
    input: LaunchBatchInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await launchProductionBatch(user.badge_id, input);
    if (!res.ok) return res.error;
    toast.success(
      `Launched batch ${res.data.batch_code}`,
      `Atomic BOM deduction completed · Audit ${res.audit_id}`
    );
    await reloadData();
    return null;
  }

  async function handleRestock(
    input: RestockMaterialInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await restockInventoryItem(user.badge_id, input);
    if (!res.ok) return res.error;
    toast.success(
      `Restocked ${res.data.item_name}`,
      `Balance now ${formatInteger(res.data.quantity_on_hand)} ${res.data.unit_of_measure} · Audit ${res.audit_id}`
    );
    await reloadData();
    return null;
  }

  async function runAction(
    id: string,
    fn: () => Promise<
      | { ok: true; title: string; description?: string; tone?: "success" | "warning" }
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
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Open Canvas Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-medium">BP3 · Precision munitions ERP</span>
            <span aria-hidden="true">·</span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono-tabular ${
                onlineCncCount > 0
                  ? "text-[var(--status-pass)]"
                  : "text-[var(--status-warn)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  onlineCncCount > 0
                    ? "bg-[var(--status-pass-dot)]"
                    : "bg-[var(--status-warn-dot)]"
                }`}
              />
              {formatInteger(onlineCncCount)} of {formatInteger(cncAssets.length)}{" "}
              CNC cells online
            </span>
          </div>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)] [text-wrap:balance]">
            CNC fabrication &amp; munitions ERP
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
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

      {/* Compact 3-Metric Operational Strip */}
      <section
        aria-label="Manufacturing floor summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Active batches
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {formatInteger(activeBatchesCount)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular font-medium text-[var(--status-pass)]">
              {formatInteger(completedBatchesCount)}
            </span>{" "}
            completed lots recorded
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            CNC cell availability
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {formatInteger(onlineCncCount)} of {formatInteger(cncAssets.length)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {onlineCncCount > 0 ? (
              <span className="font-medium text-[var(--status-pass)]">
                Ready for immediate batch dispatch
              </span>
            ) : (
              <span className="font-medium text-[var(--status-warn)]">
                All CNC cells currently occupied
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            BOM inventory health
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {formatInteger(data.inventory.length - lowStockItems.length)} of{" "}
            {formatInteger(data.inventory.length)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {lowStockItems.length > 0 ? (
              <span className="font-mono-tabular font-medium text-[var(--status-fail)]">
                {formatInteger(lowStockItems.length)} SKU below reorder floor
              </span>
            ) : (
              <span className="font-medium text-[var(--status-pass)]">
                All ordnance SKUs nominal
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Compact Hairline Low-Stock Alert Row */}
      {lowStockItems.length > 0 && (
        <div
          role="status"
          className="relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] py-3 pl-4 pr-3.5 shadow-[var(--shadow-sm)]"
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-[3px] bg-[var(--status-fail-dot)]"
          />
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--status-fail)] mt-0.5"
              strokeWidth={1.5}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-[13px] font-medium text-[var(--text-primary)]">
                  {lowStockItems[0].item_name} below reorder floor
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
            onClick={() => setActiveTab("inventory")}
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
      <SegmentedTabs<ActiveTab>
        ariaLabel="Manufacturing views"
        value={activeTab}
        onChange={setActiveTab}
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

      {/* TAB 1: PRODUCTION BATCHES & STAGE-GATE RELEASE */}
      {activeTab === "batches" && (
        <div className="space-y-5">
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
                    strokeWidth={1.5}
                  />
                  <h2 className="text-[15px] font-medium text-[var(--text-primary)]">
                    Fabrication gate release
                  </h2>
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  Requires at least 1 completed batch and 0 in progress
                </span>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                {data.design_verified_contracts.map((item) => (
                  <div
                    key={item.contract.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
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
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tabular text-xs text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--status-pass)]">
                          Completed: {formatInteger(item.completed_batches_count)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--status-warn)]">
                          In progress:{" "}
                          {formatInteger(item.in_progress_batches_count)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Queued: {formatInteger(item.queued_batches_count)}</span>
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
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                        />
                      )}
                      Mark fabricated &amp; unlock QA
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Batch Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.batches.map((view) => {
              const { batch } = view;
              const pct = Math.min(
                100,
                Math.round(
                  (batch.completed_quantity / batch.target_quantity) * 100
                )
              );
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
                <div
                  key={batch.id}
                  className="flex flex-col justify-between space-y-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]"
                >
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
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
                          label={`${formatInteger(batch.defect_count)} ${
                            batch.defect_count === 1 ? "defect" : "defects"
                          }`}
                          tone="crimson"
                        />
                      )}
                    </div>

                    {/* Progress & SCADA Strip (GPU scaleX Bar) */}
                    <div className="rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-page)] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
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
                          <span className="inline-flex items-center gap-1.5">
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

                    {/* BOM Usage Chips */}
                    {view.bom_allocations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {view.bom_allocations.map((alloc) => (
                          <span
                            key={alloc.usage.id}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-page)] px-2 py-0.5 font-mono-tabular text-[11px] text-[var(--text-secondary)]"
                          >
                            <span
                              translate="no"
                              className="font-medium text-[var(--text-primary)]"
                            >
                              {alloc.sku}
                            </span>
                            <span>
                              {alloc.item_name} ({alloc.usage.quantity_consumed}
                              /{alloc.usage.quantity_allocated}{" "}
                              {alloc.unit_of_measure})
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--hairline)] pt-3.5">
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
                            if (!res.ok) return { ok: false, error: res.error };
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
                              const res = await advanceBatchMachining(
                                user.badge_id,
                                batch.id
                              );
                              if (!res.ok) return { ok: false, error: res.error };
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
                              if (!res.ok) return { ok: false, error: res.error };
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

                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!canWrite || busyId === batch.id}
                          onClick={() => setHaltTarget(view)}
                          className="text-[var(--status-fail)] hover:border-[var(--status-fail-border)]"
                        >
                          <Pause
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                          />
                          Halt
                        </Button>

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
                              if (!res.ok) return { ok: false, error: res.error };
                              return {
                                ok: true,
                                title: `Completed batch ${res.data.batch_code}`,
                                description: `Released ${view.equipment_code} to online · Audit ${res.audit_id}`,
                              };
                            })
                          }
                        >
                          {busyId !== batch.id && (
                            <CheckCircle2
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                            />
                          )}
                          Complete batch
                        </Button>
                      </>
                    )}

                    {batch.status === "HALTED" && (
                      <>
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
                              if (!res.ok) return { ok: false, error: res.error };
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
                        <Button
                          variant="success"
                          size="sm"
                          disabled={!canWrite || busyId === batch.id}
                          onClick={() =>
                            runAction(batch.id, async () => {
                              const res = await completeProductionBatch(
                                user.badge_id,
                                batch.id
                              );
                              if (!res.ok) return { ok: false, error: res.error };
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
                      </>
                    )}

                    {batch.status === "COMPLETED" && (
                      <span className="text-xs font-medium text-[var(--status-pass)]">
                        Completed {formatDate(batch.completed_at)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: ORDNANCE BOM & INVENTORY */}
      {activeTab === "inventory" && (
        <section
          aria-label="Ordnance BOM and munitions inventory"
          className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-4">
            <div>
              <h2 className="text-[15px] font-medium text-[var(--text-primary)]">
                Ordnance BOM &amp; inventory ledger
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Low stock alerts trigger automatically when on-hand balance
                reaches or drops below the reorder floor
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {formatInteger(data.inventory.length)} SKUs ·{" "}
              {formatInteger(lowStockItems.length)} below reorder
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <th scope="col" className="px-5 py-2.5 font-medium">
                    SKU &amp; material
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Category &amp; lot
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Storage vault
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    On hand
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Reorder floor
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {data.inventory.map((item) => {
                  const isLow = item.quantity_on_hand <= item.reorder_level;
                  return (
                    <tr
                      key={item.id}
                      className={`align-middle transition-colors duration-150 ${
                        isLow
                          ? "bg-[var(--status-fail-bg)]/60 hover:bg-[var(--status-fail-bg)]"
                          : "hover:bg-[var(--surface-page)]/70"
                      }`}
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

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-[13px] text-[var(--text-primary)]">
                          {item.category.charAt(0) +
                            item.category.slice(1).toLowerCase()}
                        </div>
                        <div
                          translate="no"
                          className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]"
                        >
                          {item.lot_number}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="text-[13px] text-[var(--text-primary)]">
                          {item.storage_vault}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
                          {formatUsd(item.unit_cost_usd)} /{" "}
                          {item.unit_of_measure}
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
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: EQUIPMENT & ASSETS REGISTRY */}
      {activeTab === "equipment" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.equipment.map((asset) => {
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

            return (
              <div
                key={asset.id}
                className="flex flex-col justify-between space-y-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        translate="no"
                        className="font-mono-tabular text-sm font-medium text-[var(--accent)]"
                      >
                        {asset.asset_code}
                      </div>
                      <div className="mt-0.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                        {asset.asset_name}
                      </div>
                    </div>
                    <StatusBadge
                      label={EQUIPMENT_STATUS_LABELS[asset.status]}
                      tone={statusTone}
                      live={asset.status === "BUSY"}
                    />
                  </div>

                  <dl className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Node</dt>
                      <dd
                        translate="no"
                        className="font-mono-tabular text-[var(--text-primary)] truncate"
                      >
                        {asset.location_node}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Firmware</dt>
                      <dd
                        translate="no"
                        className="font-mono-tabular text-[var(--text-primary)]"
                      >
                        {asset.firmware_version}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">
                        Last calibrated
                      </dt>
                      <dd className="font-mono-tabular text-[var(--text-secondary)]">
                        {formatDate(asset.last_calibration_at)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">
                        Next maintenance
                      </dt>
                      <dd className="font-mono-tabular text-[var(--text-secondary)]">
                        {formatDate(asset.next_maintenance_at)}
                      </dd>
                    </div>
                  </dl>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-[var(--text-secondary)]">
                        SCADA utilization
                      </span>
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {asset.utilization_pct}%
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]"
                    >
                      <div
                        className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)] ${barColor}`}
                        style={{ transform: `scaleX(${scaleRatio})` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-3.5">
                  <Button
                    variant="secondary"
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
                        if (!res.ok) return { ok: false, error: res.error };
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
                      className="h-3.5 w-3.5 text-[var(--text-muted)]"
                      strokeWidth={1.5}
                    />
                    {asset.status === "MAINTENANCE"
                      ? "Return online"
                      : "Set maintenance"}
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!canWrite}
                    loading={busyId === asset.id}
                    onClick={() =>
                      runAction(asset.id, async () => {
                        const res = await logEquipmentCalibration(
                          user.badge_id,
                          asset.id
                        );
                        if (!res.ok) return { ok: false, error: res.error };
                        return {
                          ok: true,
                          title: `Logged calibration for ${res.data.asset_code}`,
                          description: `Updated calibration schedule · Audit ${res.audit_id}`,
                        };
                      })
                    }
                  >
                    {busyId !== asset.id && (
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                      />
                    )}
                    Log calibration
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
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
        badge="BP3 · SCADA floor interlock"
        title="Halt active CNC batch?"
        subtitle="Stops spindle machining immediately and releases the CNC cell back to online standby"
        maxWidthClass="max-w-md"
      >
        {haltTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] p-3.5 text-xs text-[var(--status-fail)]">
              <AlertTriangle
                aria-hidden="true"
                className="h-4 w-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
              />
              <div className="space-y-1">
                <div
                  translate="no"
                  className="font-mono-tabular font-medium text-[var(--text-primary)]"
                >
                  {haltTarget.batch.batch_code} · {haltTarget.equipment_code}
                </div>
                <p className="leading-relaxed">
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
