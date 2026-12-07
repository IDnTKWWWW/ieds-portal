"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getEngineeringModuleData,
  registerBlueprint,
  saveBallisticSimulation,
  verifyDesignAndUnlockFabrication,
} from "@/lib/ieds-service";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import type {
  EngineeringModuleData,
  RegisterBlueprintInput,
  SaveSimulationInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { BlueprintVaultPanel } from "@/components/engineering/BlueprintVaultPanel";
import { UploadBlueprintModal } from "@/components/engineering/UploadBlueprintModal";
import { BallisticSimulatorPanel } from "@/components/engineering/BallisticSimulatorPanel";

export function EngineeringWorkbench() {
  const { user } = useAuth();
  const [data, setData] = useState<EngineeringModuleData | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string>("");
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string | null>(
    null
  );
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [isSavingSim, setIsSavingSim] = useState(false);
  const [isVerifyingGate, setIsVerifyingGate] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "amber" | "crimson";
    text: string;
  } | null>(null);

  const pickDefaultContract = useCallback(
    (eng: EngineeringModuleData, currentId: string): string => {
      if (
        currentId &&
        eng.eligible_contracts.some((r) => r.contract.id === currentId)
      ) {
        return currentId;
      }
      const awarded = eng.eligible_contracts.find(
        (r) => r.contract.stage === "CONTRACT_AWARDED"
      );
      if (awarded) return awarded.contract.id;
      const verified = eng.eligible_contracts.find(
        (r) => r.contract.stage === "DESIGN_VERIFIED"
      );
      return verified?.contract.id ?? eng.eligible_contracts[0]?.contract.id ?? "";
    },
    []
  );

  const reloadData = useCallback(
    async (preferredBlueprintId?: string) => {
      const next = await getEngineeringModuleData();
      setData(next);
      setSelectedContractId((prev) => pickDefaultContract(next, prev));
      if (preferredBlueprintId) {
        setSelectedBlueprintId(preferredBlueprintId);
      }
    },
    [pickDefaultContract]
  );

  useEffect(() => {
    let active = true;
    void getEngineeringModuleData().then((next) => {
      if (!active) return;
      setData(next);
      setSelectedContractId((prev) => pickDefaultContract(next, prev));
    });
    return () => {
      active = false;
    };
  }, [pickDefaultContract, user?.badge_id]);

  if (!user || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 h-96 rounded-lg bg-white border border-slate-200 animate-pulse" />
          <div className="xl:col-span-7 h-96 rounded-lg bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  const canWrite = user.role === "LEAD_ENGINEER" || user.role === "ADMIN";

  const activeContractRow =
    data.eligible_contracts.find((r) => r.contract.id === selectedContractId) ??
    data.eligible_contracts[0] ??
    null;

  const contractBlueprints = activeContractRow
    ? data.blueprints.filter(
        (b) => b.contract_id === activeContractRow.contract.id
      )
    : [];

  const activeBlueprint =
    contractBlueprints.find((b) => b.id === selectedBlueprintId) ??
    contractBlueprints[0] ??
    null;

  const contractBlueprintIds = new Set(contractBlueprints.map((b) => b.id));
  const contractPassingSims = data.simulations.filter(
    (s) => contractBlueprintIds.has(s.blueprint_id) && s.passed_threshold
  );

  const simsForActiveBlueprint = activeBlueprint
    ? data.simulations.filter((s) => s.blueprint_id === activeBlueprint.id)
    : [];

  const isSealed = activeContractRow?.contract.stage === "ITAR_DISPATCHED";
  const isAwardedStage = activeContractRow?.contract.stage === "CONTRACT_AWARDED";
  const hasBlueprint = contractBlueprints.length > 0;
  const hasPassingSim = contractPassingSims.length > 0;
  const canVerifyDesign =
    canWrite && Boolean(activeContractRow) && isAwardedStage && hasBlueprint && hasPassingSim;

  async function handleRegisterBlueprint(
    input: RegisterBlueprintInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await registerBlueprint(user.badge_id, input);
    if (!res.ok) return res.error;
    setFeedback({
      tone: "emerald",
      text: `Blueprint ${res.data.blueprint_code} (${res.data.revision}) registered with SHA-256 checksum (Audit ${res.audit_id}).`,
    });
    await reloadData(res.data.id);
    return null;
  }

  async function handleSaveSimulation(input: SaveSimulationInput) {
    if (!user) return;
    setIsSavingSim(true);
    setFeedback(null);
    try {
      const res = await saveBallisticSimulation(user.badge_id, input);
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: res.data.passed_threshold ? "emerald" : "amber",
        text: res.data.passed_threshold
          ? `Simulation ${res.data.id.toUpperCase()} PASSED (${res.data.effective_range_m.toLocaleString()}m range, stress ${res.data.structural_stress_factor.toFixed(2)}, Audit ${res.audit_id}).`
          : `Simulation ${res.data.id.toUpperCase()} recorded as FAIL (stress ${res.data.structural_stress_factor.toFixed(2)}, Audit ${res.audit_id}). Adjust parameters to satisfy threshold <= 1.00.`,
      });
      await reloadData();
    } finally {
      setIsSavingSim(false);
    }
  }

  async function handleVerifyDesign() {
    if (!user || !activeContractRow) return;
    setIsVerifyingGate(true);
    setFeedback(null);
    try {
      const res = await verifyDesignAndUnlockFabrication(
        user.badge_id,
        activeContractRow.contract.id
      );
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: "emerald",
        text: `Contract ${res.data.contract_number} advanced to DESIGN_VERIFIED — BP3 Manufacturing unlocked (Audit ${res.audit_id}).`,
      });
      await reloadData();
    } finally {
      setIsVerifyingGate(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Contract Selector */}
      <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {"BP2 // AC1 & AC3 WEAPONS R&D"}
              </span>
              <StatusBadge label="CAD-AIR-01 ONLINE" tone="emerald" />
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              Classified Blueprint Vault &amp; Ballistic Physics Simulator
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Author versioned CAD schematics, run aerodynamic drag trajectory
              simulations, and certify CONTRACT_AWARDED designs for BP3
              fabrication.
            </p>
          </div>

          <div className="min-w-[280px] max-w-md w-full sm:w-auto">
            <label
              htmlFor="eng-contract-select"
              className="block font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
            >
              Active Engineering Contract (Awarded &amp; Downstream)
            </label>
            <select
              id="eng-contract-select"
              value={activeContractRow?.contract.id ?? ""}
              onChange={(e) => {
                setSelectedContractId(e.target.value);
                setSelectedBlueprintId(null);
              }}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-tabular font-semibold text-[#0B1354] focus:border-[#0B1354] focus:bg-white focus:outline-none"
            >
              {data.eligible_contracts.map((row) => (
                <option key={row.contract.id} value={row.contract.id}>
                  {row.contract.contract_number} — {row.contract.stage} (
                  {row.partner.organization_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stage-Gate Sign-Off Strip */}
        {activeContractRow && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold text-[#0B1354]">
                  {activeContractRow.contract.contract_number}
                </span>
                <span className="text-xs font-semibold text-slate-800">
                  {activeContractRow.contract.title}
                </span>
                <StatusBadge
                  label={CONTRACT_STAGE_META[activeContractRow.contract.stage].shortLabel}
                  tone={CONTRACT_STAGE_META[activeContractRow.contract.stage].tone}
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-tabular">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    hasBlueprint ? "text-emerald-700 font-semibold" : "text-slate-500"
                  }`}
                >
                  {hasBlueprint ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Circle className="h-3.5 w-3.5" />
                  )}
                  Blueprint Registered ({contractBlueprints.length})
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    hasPassingSim ? "text-emerald-700 font-semibold" : "text-slate-500"
                  }`}
                >
                  {hasPassingSim ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Circle className="h-3.5 w-3.5" />
                  )}
                  Passing Ballistic Simulation ({contractPassingSims.length})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAwardedStage ? (
                <button
                  type="button"
                  disabled={!canVerifyDesign || isVerifyingGate}
                  onClick={handleVerifyDesign}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-mono-tabular text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {isVerifyingGate
                    ? "Signing Off..."
                    : "Verify Design & Unlock Fabrication"}
                </button>
              ) : isSealed ? (
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-emerald-800">
                  <Lock className="h-3.5 w-3.5" />
                  Contract Sealed (ITAR_DISPATCHED)
                </span>
              ) : (
                <Link
                  href="/manufacturing"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#0B1354]/30 bg-white px-3.5 py-2 font-mono-tabular text-xs font-semibold text-[#0B1354] hover:bg-[#0B1354]/5"
                >
                  Design Verified — Open BP3 Floor
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["LEAD_ENGINEER"]}
          moduleLabel="BP2 Weapons Engineering & Ballistic Simulations"
        />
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
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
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

      {/* Split Panel: Left Blueprint Vault (AC1) | Right Ballistic Simulator (AC3) */}
      {activeContractRow && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5">
            <BlueprintVaultPanel
              contractNumber={activeContractRow.contract.contract_number}
              blueprints={contractBlueprints}
              selectedBlueprintId={activeBlueprint?.id ?? null}
              onSelectBlueprint={setSelectedBlueprintId}
              onOpenUploadModal={() => setUploadModalOpen(true)}
              canWrite={canWrite}
              isSealed={isSealed}
            />
          </div>

          <div className="xl:col-span-7">
            <BallisticSimulatorPanel
              selectedBlueprint={activeBlueprint}
              simulationsForBlueprint={simsForActiveBlueprint}
              canWrite={canWrite}
              isSealed={isSealed}
              onSaveSimulation={handleSaveSimulation}
              isSaving={isSavingSim}
            />
          </div>
        </div>
      )}

      {activeContractRow && (
        <UploadBlueprintModal
          key={activeContractRow.contract.id}
          open={uploadModalOpen}
          onClose={() => setUploadModalOpen(false)}
          contractId={activeContractRow.contract.id}
          contractNumber={activeContractRow.contract.contract_number}
          onSubmit={handleRegisterBlueprint}
        />
      )}
    </div>
  );
}
