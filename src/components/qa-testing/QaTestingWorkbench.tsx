"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  FileDown,
  History,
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
import type { QaTestingModuleData } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { LiveFireTelemetryHud } from "@/components/qa-testing/LiveFireTelemetryHud";

export function QaTestingWorkbench() {
  const { user } = useAuth();
  const [data, setData] = useState<QaTestingModuleData | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string>("");
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [isRunningCapture, setIsRunningCapture] = useState(false);
  const [isCertifying, setIsCertifying] = useState(false);
  const [downloadingTestId, setDownloadingTestId] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "amber" | "crimson";
    text: string;
  } | null>(null);

  const pickDefaultContract = useCallback(
    (qa: QaTestingModuleData, currentId: string): string => {
      if (
        currentId &&
        qa.eligible_contracts.some((c) => c.contract.id === currentId)
      ) {
        return currentId;
      }
      const fabricated = qa.eligible_contracts.find(
        (c) => c.contract.stage === "FABRICATED"
      );
      if (fabricated) return fabricated.contract.id;
      const certified = qa.eligible_contracts.find(
        (c) => c.contract.stage === "AS9100_CERTIFIED"
      );
      return certified?.contract.id ?? qa.eligible_contracts[0]?.contract.id ?? "";
    },
    []
  );

  const reloadData = useCallback(
    async (preferredTestId?: string) => {
      const next = await getQaTestingModuleData();
      setData(next);
      setSelectedContractId((prev) => pickDefaultContract(next, prev));
      if (preferredTestId) {
        setSelectedTestId(preferredTestId);
      }
    },
    [pickDefaultContract]
  );

  useEffect(() => {
    let active = true;
    void getQaTestingModuleData().then((next) => {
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
        <div className="h-96 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const canWrite = user.role === "QA_INSPECTOR" || user.role === "ADMIN";
  const activeOption =
    data.eligible_contracts.find((c) => c.contract.id === selectedContractId) ??
    data.eligible_contracts[0] ??
    null;

  const contractTests = activeOption
    ? data.tests.filter((t) => t.test.contract_id === activeOption.contract.id)
    : [];

  const activeTestView =
    contractTests.find((t) => t.test.id === selectedTestId) ??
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
    setFeedback(null);
    try {
      const res = await runLiveFireTelemetryCapture(user.badge_id, {
        contract_id: activeOption.contract.id,
        batch_id: activeOption.completed_batch.id,
        rounds_fired: opts.rounds_fired,
        inject_fault: opts.inject_fault,
        notes: opts.notes,
      });
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: res.data.as9100_pass ? "emerald" : "crimson",
        text: res.data.as9100_pass
          ? `Live-fire capture ${res.data.test_code} PASSED (${res.data.peak_pressure_mpa} MPa, ${res.data.dispersion_moa} MOA) — Certificate ${res.data.certificate_number} issued (Audit ${res.audit_id}).`
          : `Live-fire capture ${res.data.test_code} FAILED AS9100 (${res.data.peak_pressure_mpa} MPa, ${res.data.dispersion_moa} MOA) — Certification & dispatch blocked (Audit ${res.audit_id}).`,
      });
      await reloadData(res.data.id);
    } finally {
      setIsRunningCapture(false);
    }
  }

  async function handleCertifyAs9100() {
    if (!user || !activeOption) return;
    setIsCertifying(true);
    setFeedback(null);
    try {
      const res = await certifyAs9100AndUnlockItar(
        user.badge_id,
        activeOption.contract.id
      );
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: "emerald",
        text: `Contract ${res.data.contract_number} certified AS9100_CERTIFIED — unlocked BP5 ITAR Compliance Gateway (Audit ${res.audit_id}).`,
      });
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
        setFeedback({ tone: "crimson", text: "Unable to build AS9100 certificate PDF." });
        return;
      }
      const filename = await exportAs9100CertificatePdf(payload);
      setFeedback({
        tone: "emerald",
        text: `Generated official BO4 AS9100 Ballistic Certificate PDF: ${filename}.`,
      });
    } finally {
      setDownloadingTestId(null);
    }
  }

  const fabricatedCount = data.eligible_contracts.filter(
    (c) => c.contract.stage === "FABRICATED"
  ).length;

  return (
    <div className="space-y-5">
      {/* Header & Contract Selector */}
      <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {"BP4 // AC4 LIVE-FIRE BALLISTICS & AS9100 QA"}
              </span>
              <StatusBadge
                label={`${fabricatedCount} AWAITING QA`}
                tone={fabricatedCount > 0 ? "amber" : "emerald"}
              />
              {data.rig_asset && (
                <StatusBadge
                  label={`${data.rig_asset.asset_code} ${data.rig_asset.status}`}
                  tone={data.rig_asset.status === "ONLINE" ? "emerald" : "amber"}
                />
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              Live-Fire Telemetry &amp; AS9100 QA Certification
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Capture high-frequency chamber pressure and bore velocity waveforms
              on RIG-BAL-01, validate AS9100D tolerances, and release certified
              lots to BP5 ITAR Compliance.
            </p>
          </div>

          <div className="min-w-[290px] max-w-md w-full sm:w-auto">
            <label
              htmlFor="qa-contract-select"
              className="block font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
            >
              Fabricated &amp; Downstream Contracts
            </label>
            <select
              id="qa-contract-select"
              value={activeOption?.contract.id ?? ""}
              onChange={(e) => {
                setSelectedContractId(e.target.value);
                setSelectedTestId(null);
              }}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-tabular font-semibold text-[#0B1354] focus:border-[#0B1354] focus:bg-white focus:outline-none"
            >
              {data.eligible_contracts.map((opt) => (
                <option key={opt.contract.id} value={opt.contract.id}>
                  {opt.contract.contract_number} — {opt.contract.stage} (
                  {opt.partner.organization_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stage-Gate Sign-Off Strip */}
        {activeOption && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold text-[#0B1354]">
                  {activeOption.contract.contract_number}
                </span>
                <span className="text-xs font-semibold text-slate-800">
                  {activeOption.contract.title}
                </span>
                <StatusBadge
                  label={CONTRACT_STAGE_META[activeOption.contract.stage].shortLabel}
                  tone={CONTRACT_STAGE_META[activeOption.contract.stage].tone}
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 font-mono-tabular text-[11px]">
                <span className="text-slate-700">
                  Completed Lot:{" "}
                  <strong className="text-[#0B1354]">
                    {activeOption.completed_batch?.batch_code ?? "None"}
                  </strong>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    activeOption.passed_tests_count > 0
                      ? "text-emerald-700 font-semibold"
                      : "text-slate-500"
                  }`}
                >
                  {activeOption.passed_tests_count > 0 ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Circle className="h-3.5 w-3.5" />
                  )}
                  Passing AS9100 Runs ({activeOption.passed_tests_count})
                </span>
                {activeOption.failed_tests_count > 0 && (
                  <span className="text-red-700 font-semibold">
                    Failed Runs: {activeOption.failed_tests_count}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isFabricated ? (
                <button
                  type="button"
                  disabled={!canCertify || isCertifying}
                  onClick={handleCertifyAs9100}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-mono-tabular text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {isCertifying
                    ? "Certifying AS9100..."
                    : "Certify AS9100 & Unlock ITAR"}
                </button>
              ) : isSealed ? (
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-emerald-800">
                  <Lock className="h-3.5 w-3.5" />
                  Contract Sealed (ITAR_DISPATCHED)
                </span>
              ) : (
                <Link
                  href="/itar-compliance"
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3.5 py-2 font-mono-tabular text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  AS9100 Certified — Open BP5 ITAR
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
          requiredRoles={["QA_INSPECTOR"]}
          moduleLabel="BP4 Live-Fire Telemetry & AS9100 Certification"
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

      {/* Obsidian Live-Fire Telemetry Runner + ComposedChart */}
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

      {/* Live-Fire Test History Table */}
      <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
            <History className="h-4 w-4 text-[#0B1354]" />
            Live-Fire Test History —{" "}
            {activeOption?.contract.contract_number ?? "Contract"} (
            {contractTests.length})
          </div>
          <span className="font-mono-tabular text-[10px] text-slate-500">
            CLICK ANY RUN TO PLOT WAVEFORM · TABLE: live_fire_tests
          </span>
        </div>

        {contractTests.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No live-fire tests logged for this contract yet. Run a capture on
            RIG-BAL-01 above to generate AS9100 telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">Test Code &amp; Lot</th>
                  <th className="px-4 py-2.5 text-right">Rounds</th>
                  <th className="px-4 py-2.5 text-right">Mean Velocity</th>
                  <th className="px-4 py-2.5 text-right">Peak Pressure</th>
                  <th className="px-4 py-2.5 text-right">Dispersion</th>
                  <th className="px-4 py-2.5">AS9100 Status</th>
                  <th className="px-5 py-2.5 text-right">BO4 Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {contractTests.map((view) => {
                  const { test } = view;
                  const isSelected = activeTestView?.test.id === test.id;
                  return (
                    <tr
                      key={test.id}
                      onClick={() => setSelectedTestId(test.id)}
                      className={`cursor-pointer transition-colors align-middle ${
                        isSelected
                          ? "bg-[#0B1354]/[0.05]"
                          : "hover:bg-slate-50/90"
                      }`}
                    >
                      <td className="px-5 py-3">
                        <div className="font-mono-tabular font-bold text-[#0B1354]">
                          {test.test_code}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          Lot {view.batch_code} · {test.tested_at.slice(0, 16).replace("T", " ")}Z
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-800">
                        {test.rounds_fired}
                      </td>

                      <td className="px-4 py-3 text-right font-mono-tabular text-slate-800">
                        {test.mean_velocity_mps.toFixed(1)} m/s
                      </td>

                      <td
                        className={`px-4 py-3 text-right font-mono-tabular font-semibold ${
                          test.peak_pressure_mpa > 580
                            ? "text-red-700"
                            : "text-slate-900"
                        }`}
                      >
                        {test.peak_pressure_mpa.toFixed(1)} MPa
                      </td>

                      <td
                        className={`px-4 py-3 text-right font-mono-tabular font-semibold ${
                          test.dispersion_moa > 1.25
                            ? "text-red-700"
                            : "text-slate-900"
                        }`}
                      >
                        {test.dispersion_moa.toFixed(2)} MOA
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge
                          label={test.as9100_pass ? "AS9100 PASS" : "AS9100 FAIL"}
                          tone={test.as9100_pass ? "emerald" : "crimson"}
                        />
                      </td>

                      <td
                        className="px-5 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {test.as9100_pass && test.certificate_number ? (
                          <button
                            type="button"
                            disabled={downloadingTestId === test.id}
                            onClick={() => handleDownloadAs9100Pdf(test.id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            Download AS9100 PDF
                          </button>
                        ) : (
                          <span className="font-mono-tabular text-[10px] font-semibold text-red-600 uppercase">
                            Not Issued (Fail)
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
