"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
  Circle,
  FileDown,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  certifyAs9100AndUnlockItar,
  getAs9100PdfPayload,
  getQaTestingModuleData,
  runLiveFireTelemetryCapture,
} from "@/lib/ieds-service";
import { exportAs9100CertificatePdf } from "@/lib/pdf-export";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import {
  extractErrorMessage,
  formatDecimal,
  formatInteger,
  formatPlural,
  formatUtcTimestamp,
} from "@/lib/format";
import {
  AS9100_MAX_DISPERSION_MOA,
  AS9100_MAX_PEAK_PRESSURE_MPA,
} from "@/lib/live-fire-telemetry";
import type { QaTestingModuleData } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { ProgramCustodyRail } from "@/components/shared/ProgramCustodyRail";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { LiveFireTelemetryHud } from "@/components/qa-testing/LiveFireTelemetryHud";
import { Button, buttonStyles } from "@/components/ui/Button";
import { FieldLabel, selectStyles } from "@/components/ui/Field";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
import { toast } from "@/components/ui/ToastProvider";

type QaSortKey =
  | "test"
  | "rounds"
  | "velocity"
  | "pressure"
  | "dispersion"
  | "status";

function QaTestingWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<QaTestingModuleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const [testSort, setTestSort] = useState<SortState<QaSortKey> | null>(null);
  const [isRunningCapture, setIsRunningCapture] = useState(false);
  const [lastCapturedTestId, setLastCapturedTestId] = useState<string | null>(
    null
  );
  const [isCertifying, setIsCertifying] = useState(false);
  const [downloadingTestId, setDownloadingTestId] = useState<string | null>(
    null
  );

  const urlContractId = searchParams.get("contract") ?? "";
  const urlRunId = searchParams.get("run") ?? "";

  const updateParams = useCallback(
    (patch: { contract?: string | null; run?: string | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.contract !== undefined) {
        if (patch.contract) {
          params.set("contract", patch.contract);
        } else {
          params.delete("contract");
        }
      }
      if (patch.run !== undefined) {
        if (patch.run) {
          params.set("run", patch.run);
        } else {
          params.delete("run");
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
      const next = await getQaTestingModuleData();
      setData(next);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load live-fire telemetry and AS9100 QA records."
      );
    } finally {
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getQaTestingModuleData()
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
              : "Unable to load live-fire telemetry and AS9100 QA records."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  const activeOption = useMemo(() => {
    if (!data) return null;
    return (
      data.eligible_contracts.find((c) => c.contract.id === urlContractId) ??
      data.eligible_contracts.find((c) => c.contract.stage === "FABRICATED") ??
      data.eligible_contracts.find(
        (c) => c.contract.stage === "AS9100_CERTIFIED"
      ) ??
      data.eligible_contracts[0] ??
      null
    );
  }, [data, urlContractId]);

  const contractTests = useMemo(() => {
    if (!data || !activeOption) return [];
    return data.tests.filter(
      (t) => t.test.contract_id === activeOption.contract.id
    );
  }, [data, activeOption]);

  const sortedTests = useMemo(() => {
    if (!testSort) return contractTests;
    const dir = testSort.direction === "asc" ? 1 : -1;
    return [...contractTests].sort((a, b) => {
      switch (testSort.key) {
        case "test":
          return a.test.test_code.localeCompare(b.test.test_code) * dir;
        case "rounds":
          return (a.test.rounds_fired - b.test.rounds_fired) * dir;
        case "velocity":
          return (a.test.mean_velocity_mps - b.test.mean_velocity_mps) * dir;
        case "pressure":
          return (a.test.peak_pressure_mpa - b.test.peak_pressure_mpa) * dir;
        case "dispersion":
          return (a.test.dispersion_moa - b.test.dispersion_moa) * dir;
        case "status":
          return (
            (Number(a.test.as9100_pass) - Number(b.test.as9100_pass)) * dir
          );
      }
    });
  }, [contractTests, testSort]);

  if (loadError && !data) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Live-Fire &amp; AS9100 QA
          </h1>
        </header>
        <DataLoadError
          title="Unable to load Live-Fire & AS9100 QA"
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
        <div className="h-96 rounded-[16px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "QA_INSPECTOR" || user.role === "ADMIN";

  const activeTestView =
    contractTests.find((t) => t.test.id === urlRunId) ??
    contractTests[0] ??
    null;

  const isFabricated = activeOption?.contract.stage === "FABRICATED";
  const isSealed = activeOption?.contract.stage === "ITAR_DISPATCHED";
  const canRunCapture =
    canWrite &&
    Boolean(activeOption) &&
    !isSealed &&
    Boolean(activeOption?.completed_batch);
  const canCertify =
    canWrite && Boolean(activeOption?.can_certify_as9100) && isFabricated;

  async function handleRunCapture(opts: {
    rounds_fired: number;
    inject_fault: boolean;
    notes: string;
  }) {
    if (!user || !activeOption?.completed_batch) return;
    setIsRunningCapture(true);
    try {
      const res = await runLiveFireTelemetryCapture(user.badge_id, {
        contract_id: activeOption.contract.id,
        batch_id: activeOption.completed_batch.id,
        rounds_fired: opts.rounds_fired,
        inject_fault: opts.inject_fault,
        notes: opts.notes,
      });
      if (!res.ok) {
        toast.error("Live-fire capture rejected", res.error);
        return;
      }
      if (res.data.as9100_pass) {
        toast.success(
          `Capture ${res.data.test_code} passed AS9100`,
          `${formatDecimal(res.data.peak_pressure_mpa, 1)} MPa · ${formatDecimal(res.data.dispersion_moa, 2)} MOA · Certificate ${res.data.certificate_number} (Audit ${res.audit_id})`
        );
      } else {
        toast.error(
          `Capture ${res.data.test_code} failed AS9100`,
          `${formatDecimal(res.data.peak_pressure_mpa, 1)} MPa · ${formatDecimal(res.data.dispersion_moa, 2)} MOA — certification blocked (Audit ${res.audit_id})`
        );
      }
      setLastCapturedTestId(res.data.id);
      await reloadData();
      updateParams({
        contract: activeOption.contract.id,
        run: res.data.id,
      });
    } catch (err) {
      toast.error(
        "Live-fire capture failed",
        extractErrorMessage(
          err,
          "Unable to record RIG-BAL-01 telemetry capture."
        )
      );
    } finally {
      setIsRunningCapture(false);
    }
  }

  async function handleCertifyAs9100() {
    if (!user || !activeOption) return;
    setIsCertifying(true);
    try {
      const res = await certifyAs9100AndUnlockItar(
        user.badge_id,
        activeOption.contract.id
      );
      if (!res.ok) {
        toast.error("AS9100 certification blocked", res.error);
        return;
      }
      toast.success(
        `Contract ${res.data.contract_number} AS9100 certified`,
        `Unlocked BP5 ITAR Compliance Gateway (Audit ${res.audit_id}).`
      );
      await reloadData();
    } catch (err) {
      toast.error(
        "AS9100 certification failed",
        extractErrorMessage(
          err,
          "Unable to certify AS9100 stage gate due to a database error."
        )
      );
    } finally {
      setIsCertifying(false);
    }
  }

  async function handleDownloadAs9100Pdf(testId: string) {
    setDownloadingTestId(testId);
    try {
      const payload = await getAs9100PdfPayload(testId);
      if (!payload) {
        toast.error(
          "Certificate export unavailable",
          "Unable to assemble the AS9100 ballistic certificate payload."
        );
        return;
      }
      const filename = await exportAs9100CertificatePdf(payload);
      toast.success("AS9100 certificate exported", filename);
    } catch (err) {
      toast.error(
        "Certificate export failed",
        extractErrorMessage(
          err,
          "Unable to generate the BO4 AS9100 PDF certificate."
        )
      );
    } finally {
      setDownloadingTestId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Open Canvas Header (Direct Headline, Zero Eyebrow Kicker) */}
      <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0 max-w-xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Live-Fire &amp; AS9100 QA
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Capture high-frequency chamber pressure and bore velocity waveforms
            on RIG-BAL-01, verify AS9100D tolerances, and release certified lots
            to ITAR compliance
          </p>
        </div>

        {data.eligible_contracts.length > 0 && (
          <div className="w-full sm:w-auto sm:min-w-[360px] max-w-md shrink-0">
            <FieldLabel htmlFor="qa-contract-select">
              Fabricated &amp; downstream contracts
            </FieldLabel>
            <select
              id="qa-contract-select"
              name="contract_id"
              value={activeOption?.contract.id ?? ""}
              onChange={(e) => {
                updateParams({ contract: e.target.value, run: null });
              }}
              className={selectStyles({ mono: true })}
            >
              {data.eligible_contracts.map((opt) => (
                <option key={opt.contract.id} value={opt.contract.id}>
                  {opt.contract.contract_number} —{" "}
                  {CONTRACT_STAGE_META[opt.contract.stage].shortLabel} (
                  {opt.partner.organization_name})
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["QA_INSPECTOR"]}
          moduleLabel="BP4 Live-Fire Telemetry & AS9100 Certification"
        />
      )}

      {/* Empty State Guard when No Fabricated Contracts Exist */}
      {!activeOption ? (
        <section
          aria-label="No fabricated contracts"
          className="rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-6 py-10 text-center shadow-[var(--shadow-sm)]"
        >
          <h2 className="ieds-h2 text-[var(--text-primary)]">
            No fabricated contracts awaiting QA yet
          </h2>
          <p className="mt-1.5 mx-auto max-w-md text-sm text-[var(--text-secondary)]">
            Complete a 5-axis CNC production batch and release the contract from
            BP3 CNC &amp; Munitions ERP to begin live-fire AS9100 testing.
          </p>
          <div className="mt-4">
            <Link
              href="/manufacturing"
              className={buttonStyles({ variant: "primary", size: "md" })}
            >
              <span>Open CNC &amp; Munitions ERP</span>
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
          {/* Unified AS9100 Certification Strip + Seamless Flush 5-Gate Custody Rail */}
          <section
            aria-label="AS9100 certification gate and custody progression"
            className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span
                    translate="no"
                    className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                  >
                    {activeOption.contract.contract_number}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {activeOption.contract.title}
                  </span>
                  <StatusBadge
                    label={
                      CONTRACT_STAGE_META[activeOption.contract.stage]
                        .shortLabel
                    }
                    tone={CONTRACT_STAGE_META[activeOption.contract.stage].tone}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <span className="font-mono-tabular">
                    Completed lot:{" "}
                    <span
                      translate="no"
                      className="font-medium text-[var(--text-primary)]"
                    >
                      {activeOption.completed_batch?.batch_code ?? "None"}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono-tabular ${
                      activeOption.passed_tests_count > 0
                        ? "font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {activeOption.passed_tests_count > 0 ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    Passing AS9100 runs ({formatInteger(activeOption.passed_tests_count)})
                  </span>
                  {activeOption.failed_tests_count > 0 && (
                    <span className="font-mono-tabular font-medium text-[var(--status-fail)]">
                      Failed runs: {formatInteger(activeOption.failed_tests_count)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isFabricated ? (
                  <Button
                    type="button"
                    variant="success"
                    size="md"
                    disabled={!canCertify}
                    loading={isCertifying}
                    onClick={handleCertifyAs9100}
                  >
                    {!isCertifying && (
                      <ShieldCheck
                        className="h-4 w-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    {isCertifying
                      ? "Certifying AS9100…"
                      : "Certify AS9100 & unlock ITAR"}
                  </Button>
                ) : isSealed ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                    <Lock
                      className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                    Contract sealed
                  </span>
                ) : (
                  <Link
                    href={`/itar-compliance?contract=${encodeURIComponent(activeOption.contract.id)}`}
                    className="group inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                  >
                    <span>Open ITAR &amp; Secure Dispatch</span>
                    <ArrowRight
                      className="ieds-hover-arrow h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </Link>
                )}
              </div>
            </div>

            <ProgramCustodyRail
              flush
              contractId={activeOption.contract.id}
              contractNumber={activeOption.contract.contract_number}
              stage={activeOption.contract.stage}
              currentGate={4}
              hasItarHold={!activeOption.partner.itar_verified}
            />
          </section>

          {/* Calibrated Flush 5-Band Ink Dark Live-Fire Oscilloscope */}
          <LiveFireTelemetryHud
            rigAsset={data.rig_asset}
            activeTestView={activeTestView}
            contractNumber={activeOption.contract.contract_number}
            batchCode={activeOption.completed_batch?.batch_code ?? null}
            caliberMm={activeOption.active_caliber_mm}
            projectileMassG={activeOption.active_projectile_mass_g}
            autoPlayTestId={lastCapturedTestId}
            canRunCapture={canRunCapture}
            isRunning={isRunningCapture}
            onRunCapture={handleRunCapture}
            onDownloadPdf={handleDownloadAs9100Pdf}
            downloadingTestId={downloadingTestId}
          />

          {/* Sortable Accessible Live-Fire Test History Table */}
          <section
            aria-label="Live-fire test history"
            className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2 className="ieds-h2 text-[var(--text-primary)]">
                  Live-fire test history
                </h2>
                <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                  <span translate="no">
                    {activeOption.contract.contract_number}
                  </span>{" "}
                  · {formatPlural(contractTests.length, "run", "runs")}
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="text-[var(--text-muted)]">
                  Select any test code to plot its waveform
                </span>
                {testSort && (
                  <button
                    type="button"
                    onClick={() => setTestSort(null)}
                    className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                  >
                    Reset sort
                  </button>
                )}
              </div>
            </div>

            {contractTests.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-[var(--text-secondary)]">
                No live-fire tests logged for this contract yet. Run a capture
                on RIG-BAL-01 above to generate AS9100 telemetry.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                      <SortableHeader<QaSortKey>
                        label="Test & lot"
                        sortKey="test"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k))
                        }
                        className="px-4 py-2.5"
                      />
                      <SortableHeader<QaSortKey>
                        label="Rounds"
                        sortKey="rounds"
                        align="right"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k, "desc"))
                        }
                        className="px-3 py-2.5"
                      />
                      <SortableHeader<QaSortKey>
                        label="Mean velocity"
                        sortKey="velocity"
                        align="right"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k, "desc"))
                        }
                        className="px-3 py-2.5"
                      />
                      <SortableHeader<QaSortKey>
                        label="Peak pressure"
                        sortKey="pressure"
                        align="right"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k, "desc"))
                        }
                        className="px-3 py-2.5"
                      />
                      <SortableHeader<QaSortKey>
                        label="Dispersion"
                        sortKey="dispersion"
                        align="right"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k))
                        }
                        className="px-3 py-2.5"
                      />
                      <SortableHeader<QaSortKey>
                        label="AS9100 status"
                        sortKey="status"
                        activeSort={testSort}
                        onSort={(k) =>
                          setTestSort((cur) => toggleSort(cur, k))
                        }
                        className="px-3 py-2.5"
                      />
                      <th
                        scope="col"
                        className="px-4 py-2.5 text-right font-medium whitespace-nowrap"
                      >
                        BO4 certificate
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)] text-sm">
                    {sortedTests.map((view) => {
                      const { test } = view;
                      const isSelected = activeTestView?.test.id === test.id;
                      const pressureExceeded =
                        test.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA;
                      const dispersionExceeded =
                        test.dispersion_moa > AS9100_MAX_DISPERSION_MOA;

                      return (
                        <tr
                          key={test.id}
                          className={`align-middle transition-colors duration-150 ${
                            isSelected
                              ? "bg-[var(--accent-soft)]"
                              : "hover:bg-[var(--surface-page)]/70"
                          }`}
                        >
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() =>
                                updateParams({
                                  contract: activeOption.contract.id,
                                  run: test.id,
                                })
                              }
                              className="ieds-press group block w-full rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
                            >
                              <div className="flex items-baseline gap-2 whitespace-nowrap">
                                <span
                                  translate="no"
                                  className="font-mono-tabular text-[13px] font-medium text-[var(--accent)] whitespace-nowrap group-hover:underline"
                                >
                                  {test.test_code}
                                </span>
                                {isSelected && (
                                  <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                                    · Plotted
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)] whitespace-nowrap">
                                Lot{" "}
                                <span translate="no">{view.batch_code}</span> ·{" "}
                                {formatUtcTimestamp(test.tested_at)}
                              </div>
                            </button>
                          </td>

                          <td className="px-3 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-primary)] whitespace-nowrap">
                            {formatInteger(test.rounds_fired)}
                          </td>

                          <td className="px-3 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap">
                            {formatDecimal(test.mean_velocity_mps, 1)} m/s
                          </td>

                          <td
                            className={`px-3 py-3.5 text-right font-mono-tabular text-xs font-medium whitespace-nowrap ${
                              pressureExceeded
                                ? "text-[var(--status-fail)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatDecimal(test.peak_pressure_mpa, 1)} MPa
                          </td>

                          <td
                            className={`px-3 py-3.5 text-right font-mono-tabular text-xs font-medium whitespace-nowrap ${
                              dispersionExceeded
                                ? "text-[var(--status-fail)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatDecimal(test.dispersion_moa, 2)} MOA
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <StatusBadge
                              label={
                                test.as9100_pass ? "AS9100 pass" : "AS9100 fail"
                              }
                              tone={test.as9100_pass ? "emerald" : "crimson"}
                            />
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {test.as9100_pass && test.certificate_number ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={downloadingTestId === test.id}
                                onClick={() => handleDownloadAs9100Pdf(test.id)}
                                title="Download Official BO4 AS9100 Certificate PDF"
                              >
                                {downloadingTestId !== test.id && (
                                  <FileDown
                                    className="h-3.5 w-3.5 text-[var(--text-muted)]"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                )}
                                {downloadingTestId === test.id
                                  ? "Generating…"
                                  : "AS9100 PDF"}
                              </Button>
                            ) : (
                              <span className="text-xs text-[var(--text-muted)]">
                                Not issued
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export function QaTestingWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="h-8 w-64 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          </div>
          <div className="h-32 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        </div>
      }
    >
      <QaTestingWorkbenchInner />
    </Suspense>
  );
}
