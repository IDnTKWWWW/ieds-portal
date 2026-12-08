"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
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
import { formatInteger } from "@/lib/format";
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
import { Button } from "@/components/ui/Button";
import { FieldLabel, selectStyles } from "@/components/ui/Field";
import { toast } from "@/components/ui/ToastProvider";

function EngineeringWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<EngineeringModuleData | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [isSavingSim, setIsSavingSim] = useState(false);
  const [isVerifyingGate, setIsVerifyingGate] = useState(false);

  const urlContractId = searchParams.get("contract") ?? "";
  const urlBlueprintId = searchParams.get("blueprint") ?? "";

  const updateParams = useCallback(
    (patch: { contract?: string | null; blueprint?: string | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.contract !== undefined) {
        if (patch.contract) {
          params.set("contract", patch.contract);
        } else {
          params.delete("contract");
        }
      }
      if (patch.blueprint !== undefined) {
        if (patch.blueprint) {
          params.set("blueprint", patch.blueprint);
        } else {
          params.delete("blueprint");
        }
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const reloadData = useCallback(async () => {
    const next = await getEngineeringModuleData();
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;
    void getEngineeringModuleData().then((next) => {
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
          <div className="h-8 w-80 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="h-20 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 h-96 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
          <div className="xl:col-span-7 h-96 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        </div>
      </div>
    );
  }

  const canWrite = user.role === "LEAD_ENGINEER" || user.role === "ADMIN";

  const activeContractRow =
    data.eligible_contracts.find((r) => r.contract.id === urlContractId) ??
    data.eligible_contracts.find(
      (r) => r.contract.stage === "CONTRACT_AWARDED"
    ) ??
    data.eligible_contracts.find(
      (r) => r.contract.stage === "DESIGN_VERIFIED"
    ) ??
    data.eligible_contracts[0] ??
    null;

  const contractBlueprints = activeContractRow
    ? data.blueprints.filter(
        (b) => b.contract_id === activeContractRow.contract.id
      )
    : [];

  const activeBlueprint =
    contractBlueprints.find((b) => b.id === urlBlueprintId) ??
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
  const isAwardedStage =
    activeContractRow?.contract.stage === "CONTRACT_AWARDED";
  const hasBlueprint = contractBlueprints.length > 0;
  const hasPassingSim = contractPassingSims.length > 0;
  const canVerifyDesign =
    canWrite &&
    Boolean(activeContractRow) &&
    isAwardedStage &&
    hasBlueprint &&
    hasPassingSim;

  const cadAsset = data.cad_assets[0] ?? null;

  async function handleRegisterBlueprint(
    input: RegisterBlueprintInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await registerBlueprint(user.badge_id, input);
    if (!res.ok) return res.error;
    toast.success(
      `Registered blueprint ${res.data.blueprint_code} (${res.data.revision})`,
      `SHA-256 verified · Audit ${res.audit_id}`
    );
    await reloadData();
    updateParams({
      contract: input.contract_id,
      blueprint: res.data.id,
    });
    return null;
  }

  async function handleSaveSimulation(input: SaveSimulationInput) {
    if (!user) return;
    setIsSavingSim(true);
    try {
      const res = await saveBallisticSimulation(user.badge_id, input);
      if (!res.ok) {
        toast.error("Simulation save failed", res.error);
        return;
      }
      if (res.data.passed_threshold) {
        toast.success(
          `Simulation ${res.data.id.toUpperCase()} passed`,
          `${formatInteger(res.data.effective_range_m)} m range · Stress ${res.data.structural_stress_factor.toFixed(2)} · Audit ${res.audit_id}`
        );
      } else {
        toast.warning(
          `Simulation ${res.data.id.toUpperCase()} failed yield check`,
          `Stress ${res.data.structural_stress_factor.toFixed(2)} exceeds 1.00 limit · Audit ${res.audit_id}`
        );
      }
      await reloadData();
    } finally {
      setIsSavingSim(false);
    }
  }

  async function handleVerifyDesign() {
    if (!user || !activeContractRow) return;
    setIsVerifyingGate(true);
    try {
      const res = await verifyDesignAndUnlockFabrication(
        user.badge_id,
        activeContractRow.contract.id
      );
      if (!res.ok) {
        toast.error("Design sign-off failed", res.error);
        return;
      }
      toast.success(
        `Verified ${res.data.contract_number} for fabrication`,
        `Advanced to Design verified · Unlocked BP3 CNC Floor (Audit ${res.audit_id})`
      );
      await reloadData();
    } finally {
      setIsVerifyingGate(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Open Canvas Module Header + URL-Synced Contract Selector */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-medium">BP2 · Weapons R&amp;D &amp; CAD</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[var(--status-pass)]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--status-pass-dot)]"
              />
              <span translate="no">
                {cadAsset ? cadAsset.asset_code : "CAD-AIR-01"}
              </span>{" "}
              online
            </span>
          </div>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)] [text-wrap:balance]">
            Blueprint vault &amp; ballistic simulator
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Author SHA-256 verified CAD schematics, model aerodynamic drag
            trajectories, and sign off designs for fabrication
          </p>
        </div>

        <div className="w-full sm:w-auto sm:min-w-[320px] max-w-md">
          <FieldLabel htmlFor="eng-contract-select">
            Active engineering contract
          </FieldLabel>
          <select
            id="eng-contract-select"
            name="contract_id"
            value={activeContractRow?.contract.id ?? ""}
            onChange={(e) => {
              updateParams({ contract: e.target.value, blueprint: null });
            }}
            className={selectStyles({ mono: true })}
          >
            {data.eligible_contracts.map((row) => (
              <option key={row.contract.id} value={row.contract.id}>
                {row.contract.contract_number} —{" "}
                {CONTRACT_STAGE_META[row.contract.stage].shortLabel} (
                {row.partner.organization_name})
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Calm Stage-Gate Sign-Off Bar */}
      {activeContractRow && (
        <section
          aria-label="BP2 stage-gate readiness"
          className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-5 py-4 shadow-[var(--shadow-sm)]"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                translate="no"
                className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
              >
                {activeContractRow.contract.contract_number}
              </span>
              <span className="text-sm font-medium text-[var(--text-primary)]">
                {activeContractRow.contract.title}
              </span>
              <StatusBadge
                label={
                  CONTRACT_STAGE_META[activeContractRow.contract.stage]
                    .shortLabel
                }
                tone={
                  CONTRACT_STAGE_META[activeContractRow.contract.stage].tone
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 ${
                  hasBlueprint
                    ? "font-medium text-[var(--status-pass)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {hasBlueprint ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.5}
                  />
                )}
                Blueprint registered ({formatInteger(contractBlueprints.length)})
              </span>
              <span
                className={`inline-flex items-center gap-1.5 ${
                  hasPassingSim
                    ? "font-medium text-[var(--status-pass)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {hasPassingSim ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.5}
                  />
                )}
                Passing ballistic simulation (
                {formatInteger(contractPassingSims.length)})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAwardedStage ? (
              <Button
                variant="success"
                size="md"
                disabled={!canVerifyDesign}
                loading={isVerifyingGate}
                onClick={handleVerifyDesign}
              >
                {!isVerifyingGate && (
                  <ShieldCheck
                    aria-hidden="true"
                    className="h-4 w-4"
                    strokeWidth={1.5}
                  />
                )}
                {isVerifyingGate
                  ? "Signing off…"
                  : "Verify design & unlock fabrication"}
              </Button>
            ) : isSealed ? (
              <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-3 py-1.5 text-xs font-medium text-[var(--status-pass)]">
                <Lock
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                />
                Contract sealed
              </span>
            ) : (
              <Link
                href="/manufacturing"
                className="group inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
              >
                <span>Open CNC &amp; Munitions ERP</span>
                <ArrowRight
                  aria-hidden="true"
                  className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150"
                  strokeWidth={1.5}
                />
              </Link>
            )}
          </div>
        </section>
      )}

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["LEAD_ENGINEER"]}
          moduleLabel="BP2 Weapons Engineering & Ballistic Simulations"
        />
      )}

      {/* Split Workspace: 5-Col Blueprint Vault | 7-Col Ballistic Simulator */}
      {activeContractRow && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <BlueprintVaultPanel
              contractNumber={activeContractRow.contract.contract_number}
              blueprints={contractBlueprints}
              selectedBlueprintId={activeBlueprint?.id ?? null}
              onSelectBlueprint={(bpId) =>
                updateParams({
                  contract: activeContractRow.contract.id,
                  blueprint: bpId,
                })
              }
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

export function EngineeringWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="h-96 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)]" />
      }
    >
      <EngineeringWorkbenchInner />
    </Suspense>
  );
}
