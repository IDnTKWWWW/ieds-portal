"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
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
  formatDecimal,
  formatInteger,
  formatUtcTimestamp,
} from "@/lib/format";
import {
  AS9100_MAX_DISPERSION_MOA,
  AS9100_MAX_PEAK_PRESSURE_MPA,
} from "@/lib/live-fire-telemetry";
import type { QaTestingModuleData } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { LiveFireTelemetryHud } from "@/components/qa-testing/LiveFireTelemetryHud";
import { Button, buttonStyles } from "@/components/ui/Button";
import { FieldLabel, selectStyles } from "@/components/ui/Field";
import { toast } from "@/components/ui/ToastProvider";

function QaTestingWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<QaTestingModuleData | null>(null);
  const [isRunningCapture, setIsRunningCapture] = useState(false);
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
    const next = await getQaTestingModuleData();
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;
    void getQaTestingModuleData().then((next) => {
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
        <div className="h-96 rounded-[16px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "QA_INSPECTOR" || user.role === "ADMIN";
  const activeOption =
    data.eligible_contracts.find((c) => c.contract.id === urlContractId) ??
    data.eligible_contracts.find((c) => c.contract.stage === "FABRICATED") ??
    data.eligible_contracts.find(
      (c) => c.contract.stage === "AS9100_CERTIFIED"
    ) ??
    data.eligible_contracts[0] ??
    null;

  const contractTests = activeOption
    ? data.tests.filter((t) => t.test.contract_id === activeOption.contract.id)
    : [];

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
      await reloadData();
      updateParams({
        contract: activeOption.contract.id,
        run: res.data.id,
      });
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
    } finally {
      setDownloadingTestId(null);
    }
  }

  const fabricatedCount = data.eligible_contracts.filter(
    (c) => c.contract.stage === "FABRICATED"
  ).length;
  const rigOnline = !data.rig_asset || data.rig_asset.status === "ONLINE";

  return (
    <div className="space-y-6">
      {/* Open Canvas Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular">
              BP4 · Live-fire QA &amp; AS9100
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {fabricatedCount} awaiting QA
            </span>
            {data.rig_asset && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      rigOnline
                        ? "bg-[var(--status-pass)]"
                        : "bg-[var(--status-warn)]"
                    }`}
                  />
                  <span translate="no">{data.rig_asset.asset_code}</span>{" "}
                  {data.rig_asset.status.toLowerCase()}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1.5 text-[26px] font-medium leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
            Live-fire telemetry &amp; AS9100 QA
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Capture high-frequency chamber pressure and bore velocity waveforms
            on RIG-BAL-01, verify AS9100D tolerances, and release certified lots
            to ITAR compliance.
          </p>
        </div>

        <div className="w-full sm:w-auto sm:min-w-[300px] sm:max-w-md">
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
      </header>

      {/* Stage-Gate Sign-Off Strip */}
      {activeOption && (
        <section
          aria-label="AS9100 certification gate"
          className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] px-5 py-4 shadow-[var(--shadow-sm)]"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                translate="no"
                className="font-mono-tabular text-sm font-medium text-[var(--accent)]"
              >
                {activeOption.contract.contract_number}
              </span>
              <span className="text-sm font-medium text-[var(--text-primary)]">
                {activeOption.contract.title}
              </span>
              <StatusBadge
                label={
                  CONTRACT_STAGE_META[activeOption.contract.stage].shortLabel
                }
                tone={CONTRACT_STAGE_META[activeOption.contract.stage].tone}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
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
                    ? "text-[var(--status-pass)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {activeOption.passed_tests_count > 0 ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Passing AS9100 runs ({activeOption.passed_tests_count})
              </span>
              {activeOption.failed_tests_count > 0 && (
                <span className="font-mono-tabular text-[var(--status-fail)]">
                  Failed runs: {activeOption.failed_tests_count}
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
                disabled={!canCertify || isCertifying}
                onClick={handleCertifyAs9100}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {isCertifying
                  ? "Certifying AS9100…"
                  : "Certify AS9100 & unlock ITAR"}
              </Button>
            ) : isSealed ? (
              <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Contract sealed
              </span>
            ) : (
              <Link
                href="/itar-compliance"
                className={buttonStyles({ variant: "secondary", size: "md" })}
              >
                Open ITAR Compliance
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      )}

      {!canWrite && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["QA_INSPECTOR"]}
          moduleLabel="BP4 Live-Fire Telemetry & AS9100 Certification"
        />
      )}

      {/* Calibrated Ink Dark Live-Fire Oscilloscope */}
      {activeOption && (
        <LiveFireTelemetryHud
          rigAsset={data.rig_asset}
          activeTestView={activeTestView}
          contractNumber={activeOption.contract.contract_number}
          batchCode={activeOption.completed_batch?.batch_code ?? null}
          canRunCapture={canRunCapture}
          isRunning={isRunningCapture}
          onRunCapture={handleRunCapture}
          onDownloadPdf={handleDownloadAs9100Pdf}
          downloadingTestId={downloadingTestId}
        />
      )}

      {/* Accessible Live-Fire Test History Table */}
      <section className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium text-[var(--text-primary)]">
              Live-fire test history
            </h2>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {activeOption?.contract.contract_number ?? "Contract"} ·{" "}
              {contractTests.length}{" "}
              {contractTests.length === 1 ? "run" : "runs"}
            </span>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            Select any test code to plot its waveform
          </span>
        </div>

        {contractTests.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[var(--text-secondary)]">
            No live-fire tests logged for this contract yet. Run a capture on
            RIG-BAL-01 above to generate AS9100 telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--hairline)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="px-5 py-3 font-medium whitespace-nowrap">
                    Test &amp; lot
                  </th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">
                    Rounds
                  </th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">
                    Mean velocity
                  </th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">
                    Peak pressure
                  </th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">
                    Dispersion
                  </th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">
                    AS9100 status
                  </th>
                  <th className="px-5 py-3 text-right font-medium whitespace-nowrap">
                    BO4 certificate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {contractTests.map((view) => {
                  const { test } = view;
                  const isSelected = activeTestView?.test.id === test.id;
                  const pressureExceeded =
                    test.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA;
                  const dispersionExceeded =
                    test.dispersion_moa > AS9100_MAX_DISPERSION_MOA;

                  return (
                    <tr
                      key={test.id}
                      className={`align-middle transition-colors ${
                        isSelected
                          ? "bg-[var(--accent-soft)] shadow-[inset_3px_0_0_var(--accent)]"
                          : "hover:bg-[var(--surface-page)]/70"
                      }`}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            updateParams({
                              contract: activeOption?.contract.id ?? null,
                              run: test.id,
                            })
                          }
                          className="ieds-press group block w-full rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span
                              translate="no"
                              className="font-mono-tabular text-sm font-medium text-[var(--accent)] whitespace-nowrap group-hover:underline"
                            >
                              {test.test_code}
                            </span>
                            {isSelected && (
                              <span className="shrink-0 rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                                Plotted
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

                      <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-primary)] whitespace-nowrap">
                        {formatInteger(test.rounds_fired)}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDecimal(test.mean_velocity_mps, 1)} m/s
                      </td>

                      <td
                        className={`px-4 py-3.5 text-right font-mono-tabular text-xs font-medium whitespace-nowrap ${
                          pressureExceeded
                            ? "text-[var(--status-fail)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {formatDecimal(test.peak_pressure_mpa, 1)} MPa
                      </td>

                      <td
                        className={`px-4 py-3.5 text-right font-mono-tabular text-xs font-medium whitespace-nowrap ${
                          dispersionExceeded
                            ? "text-[var(--status-fail)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {formatDecimal(test.dispersion_moa, 2)} MOA
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          label={test.as9100_pass ? "AS9100 pass" : "AS9100 fail"}
                          tone={test.as9100_pass ? "emerald" : "crimson"}
                        />
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {test.as9100_pass && test.certificate_number ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={downloadingTestId === test.id}
                            onClick={() => handleDownloadAs9100Pdf(test.id)}
                          >
                            <FileDown
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            {downloadingTestId === test.id
                              ? "Generating PDF…"
                              : "Download AS9100 PDF"}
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
    </div>
  );
}

export function QaTestingWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="h-4 w-48 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
            <div className="h-8 w-80 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          </div>
          <div className="h-20 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        </div>
      }
    >
      <QaTestingWorkbenchInner />
    </Suspense>
  );
}
