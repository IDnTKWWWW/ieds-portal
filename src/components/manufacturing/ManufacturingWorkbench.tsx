"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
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
import type {
  InventoryItemRecord,
  LaunchBatchInput,
  ManufacturingModuleData,
  RestockMaterialInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { LaunchBatchModal } from "@/components/manufacturing/LaunchBatchModal";
import { RestockInventoryModal } from "@/components/manufacturing/RestockInventoryModal";

type ActiveTab = "BATCHES" | "INVENTORY" | "EQUIPMENT";

export function ManufacturingWorkbench() {
  const { user } = useAuth();
  const [data, setData] = useState<ManufacturingModuleData | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("BATCHES");
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [restockTarget, setRestockTarget] =
    useState<InventoryItemRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "amber" | "crimson";
    text: string;
  } | null>(null);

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
      <div className="space-y-4">
        <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="h-80 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "MFG_TECH" || user.role === "ADMIN";
  const lowStockItems = data.inventory.filter(
    (i) => i.quantity_on_hand <= i.reorder_level
  );
  const onlineCncCount = data.equipment.filter(
    (e) => e.asset_type === "CNC_MILL" && e.status === "ONLINE"
  ).length;

  async function handleLaunchBatch(
    input: LaunchBatchInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await launchProductionBatch(user.badge_id, input);
    if (!res.ok) return res.error;
    setFeedback({
      tone: "emerald",
      text: `Batch ${res.data.batch_code} launched on SCADA floor with atomic BOM deduction (Audit ${res.audit_id}).`,
    });
    await reloadData();
    return null;
  }

  async function handleRestock(
    input: RestockMaterialInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await restockInventoryItem(user.badge_id, input);
    if (!res.ok) return res.error;
    setFeedback({
      tone: "emerald",
      text: `Restocked ${res.data.item_name} to ${res.data.quantity_on_hand} ${res.data.unit_of_measure} (Audit ${res.audit_id}).`,
    });
    await reloadData();
    return null;
  }

  async function runAction(
    id: string,
    fn: () => Promise<
      { ok: true; message: string; tone?: "emerald" | "amber" } | { ok: false; error: string }
    >
  ) {
    setBusyId(id);
    setFeedback(null);
    try {
      const outcome = await fn();
      if (!outcome.ok) {
        setFeedback({ tone: "crimson", text: outcome.error });
      } else {
        setFeedback({
          tone: outcome.tone ?? "emerald",
          text: outcome.message,
        });
        await reloadData();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {"BP3 // AC2 PRECISION MUNITIONS ERP & SCADA"}
              </span>
              <StatusBadge
                label={`${onlineCncCount} CNC ONLINE`}
                tone={onlineCncCount > 0 ? "emerald" : "amber"}
              />
              {lowStockItems.length > 0 && (
                <StatusBadge
                  label={`${lowStockItems.length} LOW STOCK ALERT`}
                  tone="crimson"
                  pulse
                />
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              Defense ERP, Ordnance BOM &amp; Equipment Floor
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Execute 5-Axis CNC production batches with atomic non-negative BOM
              deductions, monitor SCADA equipment load, and release FABRICATED
              lots to BP4 Live-Fire QA.
            </p>
          </div>

          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setLaunchModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-3.5 py-2 text-xs font-mono-tabular font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Launch Production Batch
          </button>
        </div>
      </div>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["MFG_TECH"]}
          moduleLabel="BP3 Manufacturing Floor, BOM Stock & Equipment"
        />
      )}

      {lowStockItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50/90 px-4 py-3 text-xs text-red-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <div>
              <span className="font-mono-tabular font-bold uppercase text-red-700 mr-2">
                ERP-STOCK-LOW
              </span>
              <strong>{lowStockItems[0].item_name}</strong> is at{" "}
              <strong className="font-mono-tabular">
                {lowStockItems[0].quantity_on_hand}{" "}
                {lowStockItems[0].unit_of_measure}
              </strong>{" "}
              (reorder threshold: {lowStockItems[0].reorder_level}{" "}
              {lowStockItems[0].unit_of_measure}).
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("INVENTORY")}
            className="rounded border border-red-300 bg-white px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
          >
            Inspect BOM Ledger →
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            feedback.tone === "emerald"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.tone === "amber"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.tone === "emerald" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono-tabular text-[10px] uppercase font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3-Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 pb-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "BATCHES"}
          onClick={() => setActiveTab("BATCHES")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
            activeTab === "BATCHES"
              ? "bg-[#0B1354] text-white border-[#0B1354]"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          }`}
        >
          <Factory className="h-3.5 w-3.5" />
          Production Batches ({data.batches.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "INVENTORY"}
          onClick={() => setActiveTab("INVENTORY")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
            activeTab === "INVENTORY"
              ? "bg-[#0B1354] text-white border-[#0B1354]"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          }`}
        >
          <Boxes className="h-3.5 w-3.5" />
          Ordnance BOM &amp; Inventory ({data.inventory.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "EQUIPMENT"}
          onClick={() => setActiveTab("EQUIPMENT")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
            activeTab === "EQUIPMENT"
              ? "bg-[#0B1354] text-white border-[#0B1354]"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          Equipment &amp; Assets Registry ({data.equipment.length})
        </button>
      </div>

      {/* TAB 1: PRODUCTION BATCHES & STAGE-GATE RELEASE */}
      {activeTab === "BATCHES" && (
        <div className="space-y-5">
          {/* DESIGN_VERIFIED Stage-Gate Release Queue */}
          {data.design_verified_contracts.length > 0 && (
            <section className="rounded-lg border border-slate-300 bg-white overflow-hidden shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3">
                <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  BP3 Fabrication Stage-Gate Release Queue (DESIGN_VERIFIED → FABRICATED)
                </div>
                <span className="font-mono-tabular text-[10px] text-slate-500">
                  REQUIRES ≥ 1 COMPLETED BATCH &amp; 0 IN_PROGRESS
                </span>
              </div>

              <div className="divide-y divide-slate-200">
                {data.design_verified_contracts.map((item) => (
                  <div
                    key={item.contract.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-bold text-[#0B1354]">
                          {item.contract.contract_number}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {item.contract.title}
                        </span>
                        <span className="text-slate-500">
                          ({item.partner.organization_name})
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] text-slate-600">
                        <span className="text-emerald-700 font-semibold">
                          Completed Lots: {item.completed_batches_count}
                        </span>
                        <span>·</span>
                        <span className="text-amber-700">
                          In Progress: {item.in_progress_batches_count}
                        </span>
                        <span>·</span>
                        <span>Queued: {item.queued_batches_count}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={
                        !canWrite ||
                        !item.can_mark_fabricated ||
                        busyId === item.contract.id
                      }
                      onClick={() =>
                        runAction(item.contract.id, async () => {
                          const res = await markContractFabricated(
                            user.badge_id,
                            item.contract.id
                          );
                          if (!res.ok) return { ok: false, error: res.error };
                          return {
                            ok: true,
                            message: `Contract ${res.data.contract_number} marked FABRICATED — unlocked BP4 Live-Fire QA (Audit ${res.audit_id}).`,
                          };
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Contract Fabricated (Unlock QA)
                    </button>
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
                Math.round((batch.completed_quantity / batch.target_quantity) * 100)
              );
              const tone =
                batch.status === "COMPLETED"
                  ? "emerald"
                  : batch.status === "HALTED"
                    ? "crimson"
                    : batch.status === "IN_PROGRESS"
                      ? "amber"
                      : "slate";

              return (
                <div
                  key={batch.id}
                  className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-sm font-bold text-[#0B1354]">
                            {batch.batch_code}
                          </span>
                          <StatusBadge
                            label={batch.status.replaceAll("_", " ")}
                            tone={tone}
                            pulse={batch.status === "IN_PROGRESS"}
                          />
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-900">
                          {view.contract_number} — {view.contract_title}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
                          Blueprint {view.blueprint_code} · Asset{" "}
                          <strong className="text-slate-700">
                            {view.equipment_code}
                          </strong>
                        </div>
                      </div>

                      {batch.defect_count > 0 && (
                        <StatusBadge
                          label={`${batch.defect_count} DEFECT${batch.defect_count > 1 ? "S" : ""}`}
                          tone="crimson"
                        />
                      )}
                    </div>

                    {/* Progress & SCADA Strip */}
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex items-center justify-between font-mono-tabular text-xs">
                        <span className="text-slate-600">
                          Machining Progress
                        </span>
                        <span className="font-bold text-slate-900">
                          {batch.completed_quantity} / {batch.target_quantity}{" "}
                          units ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            batch.status === "COMPLETED"
                              ? "bg-emerald-600"
                              : batch.status === "HALTED"
                                ? "bg-red-500"
                                : "bg-amber-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {batch.status === "IN_PROGRESS" && (
                        <div className="flex flex-wrap items-center gap-4 pt-1 font-mono-tabular text-[11px] text-slate-700">
                          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                            <Gauge className="h-3.5 w-3.5" />
                            Spindle: {batch.scada_spindle_rpm?.toLocaleString() ?? 0} RPM
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <Activity className="h-3.5 w-3.5 text-emerald-600" />
                            Thermal: {batch.scada_temp_c ?? 0}°C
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
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono-tabular text-[10px] text-slate-700"
                          >
                            <strong>{alloc.sku}</strong>: {alloc.item_name} (
                            {alloc.usage.quantity_consumed}/
                            {alloc.usage.quantity_allocated}{" "}
                            {alloc.unit_of_measure})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    {batch.status === "QUEUED" && (
                      <button
                        type="button"
                        disabled={!canWrite || busyId === batch.id}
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
                              message: `Started queued batch ${res.data.batch_code} (Audit ${res.audit_id}).`,
                            };
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#0B1354] bg-[#0B1354] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        Start Batch
                      </button>
                    )}

                    {batch.status === "IN_PROGRESS" && (
                      <>
                        <button
                          type="button"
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
                                message: `Advanced ${res.data.batch_code} to ${res.data.completed_quantity}/${res.data.target_quantity} units (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                        >
                          +25% Machining
                        </button>

                        <button
                          type="button"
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
                                tone: "amber",
                                message: `Logged tolerance defect #${res.data.defect_count} on ${res.data.batch_code} (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
                        >
                          Log Defect
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite || busyId === batch.id}
                          onClick={() =>
                            runAction(batch.id, async () => {
                              const res = await setBatchStatus(
                                user.badge_id,
                                batch.id,
                                "HALTED"
                              );
                              if (!res.ok) return { ok: false, error: res.error };
                              return {
                                ok: true,
                                tone: "amber",
                                message: `Halted batch ${res.data.batch_code}; equipment released to ONLINE (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-red-800 hover:bg-red-100 disabled:opacity-45 cursor-pointer"
                        >
                          <Pause className="h-3 w-3" />
                          Halt
                        </button>

                        <button
                          type="button"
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
                                message: `Completed batch ${res.data.batch_code}; freed ${view.equipment_code} to ONLINE (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete Batch
                        </button>
                      </>
                    )}

                    {batch.status === "HALTED" && (
                      <>
                        <button
                          type="button"
                          disabled={!canWrite || busyId === batch.id}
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
                                message: `Resumed batch ${res.data.batch_code} on ${view.equipment_code} (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-[#0B1354] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 cursor-pointer"
                        >
                          <Play className="h-3 w-3" />
                          Resume
                        </button>
                        <button
                          type="button"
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
                                message: `Completed batch ${res.data.batch_code} (Audit ${res.audit_id}).`,
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                        >
                          Complete Batch
                        </button>
                      </>
                    )}

                    {batch.status === "COMPLETED" && (
                      <span className="font-mono-tabular text-[11px] text-emerald-700 font-semibold">
                        Completed {batch.completed_at?.slice(0, 10) ?? ""}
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
      {activeTab === "INVENTORY" && (
        <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div>
              <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
                Ordnance BOM &amp; Munitions Inventory Ledger (BO3 / DO2)
              </h2>
              <p className="text-[11px] text-slate-500">
                Crimson LOW STOCK alert triggers whenever quantity_on_hand ≤
                reorder_level.
              </p>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold text-slate-600">
              {data.inventory.length} Registered SKUs · {lowStockItems.length}{" "}
              Below Reorder
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">SKU &amp; Material</th>
                  <th className="px-4 py-2.5">Category / Lot</th>
                  <th className="px-4 py-2.5">Storage Vault</th>
                  <th className="px-4 py-2.5 text-right">On Hand</th>
                  <th className="px-4 py-2.5 text-right">Reorder Floor</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">ERP Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {data.inventory.map((item) => {
                  const isLow = item.quantity_on_hand <= item.reorder_level;
                  return (
                    <tr
                      key={item.id}
                      className={`align-middle transition-colors ${
                        isLow ? "bg-red-50/75 hover:bg-red-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-bold text-[#0B1354]">
                            {item.sku}
                          </span>
                          {item.itar_controlled && (
                            <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-[#0B1354]">
                              ITAR
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-semibold text-slate-900">
                          {item.item_name}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono-tabular">
                        <div className="text-slate-800">{item.category}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.lot_number}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-slate-700">
                        <div>{item.storage_vault}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          ${item.unit_cost_usd.toLocaleString()} /{" "}
                          {item.unit_of_measure}
                        </div>
                      </td>

                      <td
                        className={`px-4 py-3.5 text-right font-mono-tabular font-bold whitespace-nowrap ${
                          isLow ? "text-red-700" : "text-slate-900"
                        }`}
                      >
                        {item.quantity_on_hand.toLocaleString()}{" "}
                        {item.unit_of_measure}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {item.reorder_level.toLocaleString()}{" "}
                        {item.unit_of_measure}
                      </td>

                      <td className="px-4 py-3.5">
                        {isLow ? (
                          <StatusBadge label="LOW STOCK" tone="crimson" pulse />
                        ) : (
                          <StatusBadge label="NOMINAL" tone="emerald" />
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setRestockTarget(item)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[#0B1354] hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          Restock Material
                        </button>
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
      {activeTab === "EQUIPMENT" && (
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
                ? "bg-amber-500"
                : asset.status === "ONLINE"
                  ? "bg-emerald-500"
                  : "bg-red-500";

            return (
              <div
                key={asset.id}
                className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-tabular text-sm font-bold text-[#0B1354]">
                        {asset.asset_code}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-slate-900">
                        {asset.asset_name}
                      </div>
                    </div>
                    <StatusBadge
                      label={asset.status}
                      tone={statusTone}
                      pulse={asset.status === "BUSY"}
                    />
                  </div>

                  <div className="space-y-1.5 font-mono-tabular text-[11px] text-slate-600">
                    <div>Node: {asset.location_node}</div>
                    <div>Firmware: {asset.firmware_version}</div>
                    <div>
                      Last Calibrated: {asset.last_calibration_at.slice(0, 10)}
                    </div>
                    <div>
                      Next Maint: {asset.next_maintenance_at.slice(0, 10)}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-mono-tabular text-[11px] mb-1">
                      <span className="text-slate-600">SCADA Utilization</span>
                      <strong className="text-slate-900">
                        {asset.utilization_pct}%
                      </strong>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${asset.utilization_pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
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
                              ? "amber"
                              : "emerald",
                          message: `${res.data.asset_code} switched to ${res.data.status} (Audit ${res.audit_id}).`,
                        };
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Wrench className="h-3 w-3" />
                    {asset.status === "MAINTENANCE"
                      ? "Return Online"
                      : "Set Maintenance"}
                  </button>

                  <button
                    type="button"
                    disabled={!canWrite || busyId === asset.id}
                    onClick={() =>
                      runAction(asset.id, async () => {
                        const res = await logEquipmentCalibration(
                          user.badge_id,
                          asset.id
                        );
                        if (!res.ok) return { ok: false, error: res.error };
                        return {
                          ok: true,
                          message: `Logged calibration timestamp for ${res.data.asset_code} (Audit ${res.audit_id}).`,
                        };
                      })
                    }
                    className="inline-flex items-center gap-1 rounded bg-[#0B1354] px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Log Calibration
                  </button>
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
    </div>
  );
}
