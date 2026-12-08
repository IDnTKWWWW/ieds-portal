"use client";

import React, { useState, useSyncExternalStore } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  CheckCircle2,
  Crosshair,
  FileDown,
  Flame,
  ShieldAlert,
} from "lucide-react";
import type {
  EquipmentAssetRecord,
  LiveFireTelemetryPoint,
  LiveFireTestView,
} from "@/types/ieds";
import {
  AS9100_MAX_DISPERSION_MOA,
  AS9100_MAX_PEAK_PRESSURE_MPA,
} from "@/lib/live-fire-telemetry";
import { formatDecimal, formatInteger } from "@/lib/format";
import { Button } from "@/components/ui/Button";

function subscribeNoop() {
  return () => {};
}

function OscilloscopeTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: LiveFireTelemetryPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-[10px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-deep)] px-3.5 py-2.5 font-mono-tabular text-xs shadow-[var(--shadow-float)]">
      <div className="font-medium text-[var(--chrome-text-primary)]">
        t = {formatDecimal(pt.t_ms, 2)} ms
      </div>
      <div className="mt-1.5 space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[var(--chrome-text-muted)]">
            Chamber pressure
          </span>
          <span className="text-[var(--status-warn-dark)]">
            {formatDecimal(pt.pressure_mpa, 1)} MPa
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[var(--chrome-text-muted)]">Bore velocity</span>
          <span className="text-[#38BDF8]">
            {formatDecimal(pt.velocity_mps, 1)} m/s
          </span>
        </div>
      </div>
    </div>
  );
}

interface LiveFireTelemetryHudProps {
  rigAsset: EquipmentAssetRecord | null;
  activeTestView: LiveFireTestView | null;
  contractNumber: string;
  batchCode: string | null;
  canRunCapture: boolean;
  isRunning: boolean;
  onRunCapture: (opts: {
    rounds_fired: number;
    inject_fault: boolean;
    notes: string;
  }) => Promise<void>;
  onDownloadPdf: (testId: string) => Promise<void>;
  downloadingTestId: string | null;
}

export function LiveFireTelemetryHud({
  rigAsset,
  activeTestView,
  contractNumber,
  batchCode,
  canRunCapture,
  isRunning,
  onRunCapture,
  onDownloadPdf,
  downloadingTestId,
}: LiveFireTelemetryHudProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const [roundsFired, setRoundsFired] = useState("20");
  const [notes, setNotes] = useState("");
  const [injectFault, setInjectFault] = useState(false);

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    const parsedRounds = Math.min(100, Math.max(10, Number(roundsFired) || 20));
    await onRunCapture({
      rounds_fired: parsedRounds,
      inject_fault: injectFault,
      notes,
    });
    setNotes("");
  }

  const activeTest = activeTestView?.test ?? null;
  const chartData = activeTest?.telemetry_series_json ?? [];
  const pressureColor = activeTest
    ? activeTest.as9100_pass
      ? "#F5B942"
      : "#E5484D"
    : "#F5B942";

  const rigOnline = !rigAsset || rigAsset.status === "ONLINE";

  return (
    <section
      aria-label="Live-fire chamber oscilloscope"
      className="overflow-hidden rounded-[16px] border border-[var(--scope-hairline)] bg-[var(--scope-bg)] text-[var(--chrome-text-primary)] shadow-[var(--shadow-sm)]"
    >
      {/* Calibrated Instrument Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--scope-hairline)] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] text-[var(--status-warn-dark)]">
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[15px] font-medium text-[var(--chrome-text-primary)]">
              Live-fire chamber oscilloscope
            </h2>
            <p className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
              {batchCode ? (
                <>
                  Target lot{" "}
                  <span
                    translate="no"
                    className="font-mono-tabular text-[var(--chrome-text-primary)]"
                  >
                    {batchCode}
                  </span>{" "}
                  ({contractNumber}) · high-frequency pressure &amp; velocity
                  capture
                </>
              ) : (
                `No completed fabrication lot linked to ${contractNumber}`
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-xs">
          <span className="inline-flex items-center gap-1.5 text-[var(--chrome-text-secondary)]">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                rigOnline
                  ? "bg-[var(--status-pass-dark)]"
                  : "bg-[var(--status-warn-dark)]"
              }`}
            />
            <span translate="no" className="text-[var(--chrome-text-primary)]">
              {rigAsset ? rigAsset.asset_code : "RIG-BAL-01"}
            </span>
            <span>
              {rigAsset
                ? `${rigAsset.status.toLowerCase()} · ${rigAsset.utilization_pct}%`
                : "online"}
            </span>
          </span>
          {rigAsset && (
            <span
              translate="no"
              className="rounded-[6px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] px-2 py-0.5 text-[11px] text-[var(--chrome-text-muted)]"
            >
              {rigAsset.firmware_version}
            </span>
          )}
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* Runner Control Bar */}
        <form
          onSubmit={handleRun}
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end rounded-[12px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-4"
        >
          <div className="lg:col-span-2">
            <label
              htmlFor="qa-rounds"
              className="mb-1.5 block text-xs font-medium text-[var(--chrome-text-secondary)]"
            >
              Rounds (10–100)
            </label>
            <input
              id="qa-rounds"
              name="rounds_fired"
              type="number"
              inputMode="numeric"
              min={10}
              max={100}
              step={1}
              autoComplete="off"
              value={roundsFired}
              onChange={(e) => setRoundsFired(e.target.value)}
              disabled={!canRunCapture || isRunning}
              className="h-9 w-full rounded-[8px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-3 font-mono-tabular text-sm text-[var(--chrome-text-primary)] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            />
          </div>

          <div className="lg:col-span-4">
            <label
              htmlFor="qa-notes"
              className="mb-1.5 block text-xs font-medium text-[var(--chrome-text-secondary)]"
            >
              Inspector notes (optional)
            </label>
            <input
              id="qa-notes"
              name="notes"
              type="text"
              autoComplete="off"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canRunCapture || isRunning}
              placeholder="e.g., Ambient 22°C acceptance series…"
              className="h-9 w-full rounded-[8px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-3 text-sm text-[var(--chrome-text-primary)] placeholder:text-[var(--chrome-text-muted)] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            />
          </div>

          {/* Tactile role="switch" Fault-Injection Control */}
          <div className="lg:col-span-3">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--chrome-text-secondary)]">
              <span id="qa-fault-label">Fault injection</span>
              <span
                className={`font-mono-tabular text-[11px] ${
                  injectFault
                    ? "text-[var(--status-fail-dark)]"
                    : "text-[var(--chrome-text-muted)]"
                }`}
              >
                {injectFault ? "Armed" : "Off"}
              </span>
            </div>
            <button
              id="qa-fault-switch"
              type="button"
              role="switch"
              aria-checked={injectFault}
              aria-labelledby="qa-fault-label"
              disabled={!canRunCapture || isRunning}
              onClick={() => setInjectFault((prev) => !prev)}
              className={`ieds-press flex h-9 w-full items-center justify-between gap-2.5 rounded-[8px] border px-3 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                injectFault
                  ? "border-[var(--status-fail-dark)]/50 bg-[#E5484D]/[0.14] text-[#FCA5A5]"
                  : "border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] text-[var(--chrome-text-secondary)] hover:bg-[var(--scope-raised)] hover:text-[var(--chrome-text-primary)]"
              }`}
            >
              <span className="truncate">
                {injectFault ? "Overpressure / MOA fault" : "Nominal calibration"}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors duration-[180ms] ${
                  injectFault
                    ? "bg-[var(--status-fail-dark)]"
                    : "bg-white/[0.16]"
                }`}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-[180ms] ease-[var(--ease-out)]"
                  style={{
                    transform: injectFault
                      ? "translateX(16px)"
                      : "translateX(2px)",
                  }}
                />
              </span>
            </button>
          </div>

          <div className="lg:col-span-3">
            <Button
              type="submit"
              variant={injectFault ? "danger" : "success"}
              size="md"
              className="w-full"
              disabled={!canRunCapture || isRunning || !batchCode}
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
              {isRunning ? "Capturing telemetry…" : "Run live-fire capture"}
            </Button>
          </div>
        </form>

        {/* Active Waveform Status Banner & Readouts */}
        {activeTest ? (
          <>
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--scope-hairline)] border-l-[3px] bg-[var(--scope-card)] px-4 py-3 text-xs ${
                activeTest.as9100_pass
                  ? "border-l-[var(--status-pass-dark)]"
                  : "border-l-[var(--status-fail-dark)]"
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {activeTest.as9100_pass ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail-dark)]"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <div
                    className={`font-medium ${
                      activeTest.as9100_pass
                        ? "text-[var(--status-pass-dark)]"
                        : "text-[var(--status-fail-dark)]"
                    }`}
                  >
                    {activeTest.as9100_pass
                      ? `AS9100D pass · Certificate ${activeTest.certificate_number}`
                      : "AS9100D fail · Dispatch blocked"}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
                    <span
                      translate="no"
                      className="font-mono-tabular text-[var(--chrome-text-primary)]"
                    >
                      {activeTest.test_code}
                    </span>
                    {" · "}
                    {activeTest.notes}
                  </div>
                </div>
              </div>

              {activeTest.as9100_pass && (
                <Button
                  type="button"
                  variant="success"
                  size="sm"
                  disabled={downloadingTestId === activeTest.id}
                  onClick={() => onDownloadPdf(activeTest.id)}
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  {downloadingTestId === activeTest.id
                    ? "Generating PDF…"
                    : "Download AS9100 PDF"}
                </Button>
              )}
            </div>

            {/* 4-Metric Single-Line Instrument Readout Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div
                className={`rounded-[10px] border p-3.5 ${
                  activeTest.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA
                    ? "border-[var(--status-fail-dark)]/45 bg-[#E5484D]/[0.1]"
                    : "border-[var(--scope-hairline)] bg-[var(--scope-card)]"
                }`}
              >
                <div className="text-xs text-[var(--chrome-text-muted)]">
                  Peak chamber pressure
                </div>
                <div
                  className={`mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight whitespace-nowrap ${
                    activeTest.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA
                      ? "text-[var(--status-fail-dark)]"
                      : "text-[var(--status-warn-dark)]"
                  }`}
                >
                  {formatDecimal(activeTest.peak_pressure_mpa, 1)} MPa
                </div>
                <div className="mt-1 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                  Limit ≤ {AS9100_MAX_PEAK_PRESSURE_MPA} MPa
                </div>
              </div>

              <div className="rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-3.5">
                <div className="text-xs text-[var(--chrome-text-muted)]">
                  Mean muzzle velocity
                </div>
                <div className="mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight text-[#38BDF8] whitespace-nowrap">
                  {formatDecimal(activeTest.mean_velocity_mps, 1)} m/s
                </div>
                <div className="mt-1 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                  Spec 750–1,850 m/s
                </div>
              </div>

              <div
                className={`rounded-[10px] border p-3.5 ${
                  activeTest.dispersion_moa > AS9100_MAX_DISPERSION_MOA
                    ? "border-[var(--status-fail-dark)]/45 bg-[#E5484D]/[0.1]"
                    : "border-[var(--scope-hairline)] bg-[var(--scope-card)]"
                }`}
              >
                <div className="text-xs text-[var(--chrome-text-muted)]">
                  Ballistic dispersion
                </div>
                <div
                  className={`mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight whitespace-nowrap ${
                    activeTest.dispersion_moa > AS9100_MAX_DISPERSION_MOA
                      ? "text-[var(--status-fail-dark)]"
                      : "text-[var(--status-pass-dark)]"
                  }`}
                >
                  {formatDecimal(activeTest.dispersion_moa, 2)} MOA
                </div>
                <div className="mt-1 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                  Limit ≤ {AS9100_MAX_DISPERSION_MOA} MOA
                </div>
              </div>

              <div className="rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-3.5">
                <div className="text-xs text-[var(--chrome-text-muted)]">
                  Sample size
                </div>
                <div className="mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight text-[var(--chrome-text-primary)] whitespace-nowrap">
                  {formatInteger(activeTest.rounds_fired)} rds
                </div>
                <div className="mt-1 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                  {formatInteger(chartData.length)} waveform points
                </div>
              </div>
            </div>

            {/* Dual-Axis 280px Calibrated ComposedChart */}
            <div className="rounded-[12px] border border-[var(--scope-hairline)] bg-[var(--chrome-deep)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--chrome-text-secondary)]">
                  <Activity
                    className="h-3.5 w-3.5 text-[var(--status-warn-dark)]"
                    aria-hidden="true"
                  />
                  Chamber pressure (MPa) &amp; in-bore velocity (m/s) vs time
                  (ms)
                </div>
                <div className="flex items-center gap-4 font-mono-tabular text-[11px] text-[var(--chrome-text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-xs"
                      style={{ backgroundColor: pressureColor }}
                    />
                    Pressure (MPa)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-xs bg-[#38BDF8]"
                    />
                    Velocity (m/s)
                  </span>
                </div>
              </div>

              <div className="h-[280px] w-full">
                {isClient ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={chartData}
                      margin={{ top: 12, right: 10, left: -4, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient
                          id="iedsPressGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor={pressureColor}
                            stopOpacity={0.34}
                          />
                          <stop
                            offset="95%"
                            stopColor={pressureColor}
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(238,240,245,0.07)"
                      />
                      <XAxis
                        dataKey="t_ms"
                        tick={{
                          fill: "#9CA3B4",
                          fontSize: 11,
                          fontFamily: "var(--font-ibm-plex-mono), monospace",
                        }}
                        axisLine={{ stroke: "rgba(238,240,245,0.12)" }}
                        tickLine={false}
                        unit=" ms"
                      />
                      <YAxis
                        yAxisId="pressure"
                        domain={[
                          0,
                          (dataMax: number) =>
                            Math.max(660, Math.ceil(dataMax * 1.1)),
                        ]}
                        tick={{
                          fill: "#F5B942",
                          fontSize: 11,
                          fontFamily: "var(--font-ibm-plex-mono), monospace",
                        }}
                        axisLine={false}
                        tickLine={false}
                        unit=" MPa"
                        width={74}
                      />
                      <YAxis
                        yAxisId="velocity"
                        orientation="right"
                        tick={{
                          fill: "#38BDF8",
                          fontSize: 11,
                          fontFamily: "var(--font-ibm-plex-mono), monospace",
                        }}
                        axisLine={false}
                        tickLine={false}
                        unit=" m/s"
                        width={78}
                      />
                      <Tooltip content={<OscilloscopeTooltip />} />
                      <ReferenceLine
                        yAxisId="pressure"
                        y={AS9100_MAX_PEAK_PRESSURE_MPA}
                        stroke="#E5484D"
                        strokeDasharray="5 4"
                        label={{
                          value: "580 MPa limit",
                          position: "insideTopRight",
                          fill: "#FCA5A5",
                          fontSize: 11,
                          fontFamily: "var(--font-ibm-plex-mono), monospace",
                        }}
                      />
                      <Area
                        yAxisId="pressure"
                        type="monotone"
                        dataKey="pressure_mpa"
                        stroke={pressureColor}
                        strokeWidth={2}
                        fill="url(#iedsPressGrad)"
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="velocity"
                        type="monotone"
                        dataKey="velocity_mps"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
                    Connecting to RIG-BAL-01 telemetry bus…
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-[12px] border border-dashed border-[var(--chrome-hairline-strong)] bg-[var(--chrome-deep)] px-6 py-10 text-center">
            <Crosshair
              className="mx-auto h-6 w-6 text-[var(--chrome-text-muted)]"
              aria-hidden="true"
            />
            <div className="mt-2.5 text-sm font-medium text-[var(--chrome-text-primary)]">
              Awaiting first live-fire capture for{" "}
              <span translate="no" className="font-mono-tabular">
                {contractNumber}
              </span>
            </div>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--chrome-text-secondary)]">
              Set the sample round count above (optionally arming fault
              injection to test automated AS9100 rejection) and click{" "}
              <span className="font-medium text-[var(--chrome-text-primary)]">
                Run live-fire capture
              </span>
              .
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
