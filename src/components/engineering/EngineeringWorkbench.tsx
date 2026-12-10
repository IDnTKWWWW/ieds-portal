"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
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
import {
  extractErrorMessage,
  formatInteger,
  formatShortId,
} from "@/lib/format";
import type {
  BlueprintRecord,
  DeletedDraftBlueprintResult,
  EngineeringModuleData,
  RegisterBlueprintInput,
  SaveSimulationInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { ProgramCustodyRail } from "@/components/shared/ProgramCustodyRail";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { BlueprintVaultPanel } from "@/components/engineering/BlueprintVaultPanel";
import { UploadBlueprintModal } from "@/components/engineering/UploadBlueprintModal";
import { BallisticSimulatorPanel } from "@/components/engineering/BallisticSimulatorPanel";
import { Button, buttonStyles } from "@/components/ui/Button";
import { FieldLabel, selectStyles } from "@/components/ui/Field";
import { toast } from "@/components/ui/ToastProvider";

function EngineeringWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<EngineeringModuleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [deletingBlueprintId, setDeletingBlueprintId] = useState<string | null>(
    null
  );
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
    setIsRetrying(true);
    setLoadError(null);
    try {
      const next = await getEngineeringModuleData();
      setData(next);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load weapons engineering blueprints and simulations."
      );
    } finally {
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getEngineeringModuleData()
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
              : "Unable to load weapons engineering blueprints and simulations."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  if (loadError && !data) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Weapons R&amp;D &amp; CAD
          </h1>
        </header>
        <DataLoadError
          title="Unable to load Weapons R&D & CAD"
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
        <div className="h-32 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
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
    try {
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
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to register blueprint due to a database error."
      );
    }
  }

  async function handleDeleteDraftBlueprint(bp: BlueprintRecord) {
    if (!user) return;
    setDeletingBlueprintId(bp.id);
    try {
      const response = await fetch(
        `/api/blueprints/${encodeURIComponent(bp.id)}`,
        { method: "DELETE" }
      );
      const payload = (await response.json().catch(() => ({
        ok: false,
        error: "Invalid server response while removing draft blueprint.",
      }))) as
        | { ok: true; data: DeletedDraftBlueprintResult; audit_id: string }
        | { ok: false; error?: string };

      if (!response.ok || !payload.ok) {
        toast.error(
          "Unable to remove draft blueprint",
          (!payload.ok && payload.error) ||
            `Removal rejected (HTTP ${response.status}).`
        );
        return;
      }

      const wasActive =
        activeBlueprint?.id === bp.id || urlBlueprintId === bp.id;
      const next = await getEngineeringModuleData();

      if (wasActive) {
        // getEngineeringModuleData() orders blueprints by created_at ASC;
        // prefer VERIFIED, else pick newest remaining revision explicitly.
        const remaining = next.blueprints.filter(
          (item) => item.contract_id === bp.contract_id
        );
        const verifiedFallback = remaining.find(
          (item) => item.verification_status === "VERIFIED"
        );
        const newestFallback =
          remaining.length > 0
            ? remaining.reduce((latest, cur) =>
                Date.parse(cur.created_at) >= Date.parse(latest.created_at)
                  ? cur
                  : latest
              )
            : null;
        const nextSelection = verifiedFallback ?? newestFallback;
        updateParams({
          contract: bp.contract_id,
          blueprint: nextSelection?.id ?? null,
        });
      }

      setData(next);
      toast.success(
        `Removed draft ${payload.data.blueprint_code} (${payload.data.revision})`,
        `Audit ${payload.audit_id}`
      );
    } catch (err) {
      toast.error(
        "Unable to remove draft blueprint",
        extractErrorMessage(
          err,
          "Failed to remove draft blueprint due to a network or database error."
        )
      );
    } finally {
      setDeletingBlueprintId(null);
    }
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
      const simLabel = formatShortId(res.data.id, "SIM");
      if (res.data.passed_threshold) {
        toast.success(
          `Simulation ${simLabel} passed`,
          `${formatInteger(res.data.effective_range_m)} m range · Stress ${res.data.structural_stress_factor.toFixed(2)} · Audit ${res.audit_id}`
        );
      } else {
        toast.warning(
          `Simulation ${simLabel} failed yield check`,
          `Stress ${res.data.structural_stress_factor.toFixed(2)} exceeds 1.00 limit · Audit ${res.audit_id}`
        );
      }
      await reloadData();
    } catch (err) {
      toast.error(
        "Simulation save failed",
        extractErrorMessage(
          err,
          "Unable to save ballistic simulation due to a database error."
        )
      );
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
    } catch (err) {
      toast.error(
        "Design sign-off failed",
        extractErrorMessage(
          err,
          "Unable to verify design gate due to a database error."
        )
      );
    } finally {
      setIsVerifyingGate(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Open Canvas Module Header (Direct Headline, Zero Eyebrow Kicker) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Weapons R&amp;D &amp; CAD
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Author SHA-256 verified CAD schematics, model aerodynamic drag
            trajectories, and sign off designs for fabrication
          </p>
        </div>

        {data.eligible_contracts.length > 0 && (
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
        )}
      </header>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["LEAD_ENGINEER"]}
          moduleLabel="BP2 Weapons Engineering & Ballistic Simulations"
        />
      )}

      {/* Empty State Guard when No Awarded Contracts Exist */}
      {!activeContractRow ? (
        <section
          aria-label="No awarded contracts"
          className="rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-6 py-10 text-center shadow-[var(--shadow-sm)]"
        >
          <h2 className="ieds-h2 text-[var(--text-primary)]">
            No awarded contracts in engineering yet
          </h2>
          <p className="mt-1.5 mx-auto max-w-md text-sm text-[var(--text-secondary)]">
            Defense contracts unlock BP2 CAD schematics and ballistic modeling
            once awarded in BP1 Defense Contracts.
          </p>
          <div className="mt-4">
            <Link
              href="/contracts"
              className={buttonStyles({ variant: "primary", size: "md" })}
            >
              <span>Open Defense Contracts</span>
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Unified BP2 Stage-Gate Readiness Strip + Seamless 5-Gate Custody Rail */}
          <section
            aria-label="BP2 stage-gate readiness and custody progression"
            className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
                        ? "font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {hasBlueprint ? (
                      <Check
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                        strokeWidth={2}
                      />
                    ) : (
                      <Circle
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                        strokeWidth={1.5}
                      />
                    )}
                    Blueprint registered ({formatInteger(contractBlueprints.length)})
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      hasPassingSim
                        ? "font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {hasPassingSim ? (
                      <Check
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                        strokeWidth={2}
                      />
                    ) : (
                      <Circle
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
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
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                    <Lock
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                      strokeWidth={1.6}
                    />
                    Contract sealed
                  </span>
                ) : (
                  <Link
                    href={`/manufacturing?contract=${encodeURIComponent(activeContractRow.contract.id)}`}
                    className="group inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                  >
                    <span>Open CNC &amp; Munitions ERP</span>
                    <ArrowRight
                      aria-hidden="true"
                      className="ieds-hover-arrow h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150"
                      strokeWidth={1.5}
                    />
                  </Link>
                )}
              </div>
            </div>

            <ProgramCustodyRail
              flush
              contractId={activeContractRow.contract.id}
              contractNumber={activeContractRow.contract.contract_number}
              stage={activeContractRow.contract.stage}
              currentGate={2}
              hasItarHold={!activeContractRow.partner.itar_verified}
            />
          </section>

          {/* Split Workspace: 5-Col Blueprint Vault | 7-Col Ballistic Simulator */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5 min-w-0">
              <BlueprintVaultPanel
                contractNumber={activeContractRow.contract.contract_number}
                cadAssetCode={cadAsset?.asset_code ?? "CAD-AIR-01"}
                blueprints={contractBlueprints}
                selectedBlueprintId={activeBlueprint?.id ?? null}
                onSelectBlueprint={(bpId) =>
                  updateParams({
                    contract: activeContractRow.contract.id,
                    blueprint: bpId,
                  })
                }
                onOpenUploadModal={() => setUploadModalOpen(true)}
                onDeleteDraftBlueprint={handleDeleteDraftBlueprint}
                deletingBlueprintId={deletingBlueprintId}
                canWrite={canWrite}
                isSealed={isSealed}
              />
            </div>

            <div className="xl:col-span-7 min-w-0">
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

          <UploadBlueprintModal
            key={activeContractRow.contract.id}
            open={uploadModalOpen}
            onClose={() => setUploadModalOpen(false)}
            contractId={activeContractRow.contract.id}
            contractNumber={activeContractRow.contract.contract_number}
            onSubmit={handleRegisterBlueprint}
          />
        </>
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
