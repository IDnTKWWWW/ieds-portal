"use client";

import React, { memo, useCallback, useMemo, useState, useSyncExternalStore } from "react";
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
  Check,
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
import {
  buildMsAxisTicks,
  getTelemetryDurationMs,
} from "@/lib/live-fire-range";
import { LiveFireRangeViewport } from "@/components/qa-testing/LiveFireRangeViewport";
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

interface OscilloscopeChartProps {
  chartData: LiveFireTelemetryPoint[];
  pressureColor: string;
  sweepTMs: number | null;
  tMax: number;
  ticks: number[];
}

const OscilloscopeChart = memo(function OscilloscopeChart({
  chartData,
  pressureColor,
  sweepTMs,
  tMax,
  ticks,
}: OscilloscopeChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={chartData}
        margin={{ top: 12, right: 10, left: -4, bottom: 4 }}
      >
        <defs>
          <linearGradient id="iedsPressGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={pressureColor} stopOpacity={0.34} />
            <stop offset="95%" stopColor={pressureColor} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="rgba(238,240,245,0.07)"
        />
        <XAxis
          dataKey="t_ms"
          type="number"
          domain={[0, Math.max(8, Math.ceil(tMax))]}
          ticks={ticks}
          allowDecimals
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
            (dataMax: number) => Math.max(660, Math.ceil(dataMax * 1.1)),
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
        {sweepTMs !== null && (
          <ReferenceLine
            yAxisId="pressure"
            x={sweepTMs}
            stroke="rgba(238,240,245,0.55)"
            strokeWidth={1}
            ifOverflow="hidden"
          />
        )}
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
  );
});

interface LiveFireTelemetryHudProps {
  rigAsset: EquipmentAssetRecord | null;
  activeTestView: LiveFireTestView | null;
  contractNumber: string;
  batchCode: string | null;
  caliberMm: number | null;
  projectileMassG: number | null;
  autoPlayTestId: string | null;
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
  caliberMm,
  projectileMassG,
  autoPlayTestId,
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
  const [sweepTMs, setSweepTMs] = useState<number | null>(null);

  const handlePlaybackTime = useCallback((tMs: number | null) => {
    setSweepTMs(tMs);
  }, []);

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    const parsedRounds = Math.min(100, Math.max(10, Number(roundsFired) || 20));
    try {
      await onRunCapture({
        rounds_fired: parsedRounds,
        inject_fault: injectFault,
        notes,
      });
      setNotes("");
    } catch {
      // Parent handler surfaces user-facing toast on failure
    }
  }

  const activeTest = activeTestView?.test ?? null;
  const chartData = useMemo(
    () => activeTest?.telemetry_series_json ?? [],
    [activeTest]
  );
  const tMax = useMemo(() => getTelemetryDurationMs(chartData), [chartData]);
  const xAxisTicks = useMemo(() => buildMsAxisTicks(tMax), [tMax]);
  const pressureColor = activeTest
    ? activeTest.as9100_pass
      ? "#F5B942"
      : "#E5484D"
    : "#F5B942";

  const rigOnline = !rigAsset || rigAsset.status === "ONLINE";
  const pressureBreach = Boolean(
    activeTest && activeTest.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA
  );
  const dispersionBreach = Boolean(
    activeTest && activeTest.dispersion_moa > AS9100_MAX_DISPERSION_MOA
  );

  return (
    <section
      aria-label="Live-fire chamber oscilloscope"
      className="ieds-scope-deck divide-y divide-[var(--scope-hairline)]"
    >
      {/* Band 1: Calibrated Instrument Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--scope-bg)] px-6 py-4">
        <div className="flex items-start gap-2.5 min-w-0">
          <Crosshair
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn-dark)]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="ieds-h2 text-[var(--chrome-text-primary)]">
              Live-fire chamber oscilloscope
            </h2>
            <p className="mt-0.5 text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
              {batchCode ? (
                <>
                  Target lot{" "}
                  <span
                    translate="no"
                    className="font-mono-tabular text-[var(--chrome-text-primary)]"
                  >
                    {batchCode}
                  </span>{" "}
                  (<span translate="no">{contractNumber}</span>) ·
                  high-frequency pressure &amp; velocity capture
                </>
              ) : (
                `No completed fabrication lot linked to ${contractNumber}`
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-mono-tabular text-xs">
          <span
            className={
              rigOnline
                ? "text-[var(--chrome-text-secondary)]"
                : "text-[var(--status-warn-dark)]"
            }
          >
            <span translate="no" className="text-[var(--chrome-text-primary)]">
              {rigAsset ? rigAsset.asset_code : "RIG-BAL-01"}
            </span>{" "}
            {rigAsset
              ? `${rigAsset.status.toLowerCase()} · ${rigAsset.utilization_pct}%`
              : "online"}
          </span>
          {rigAsset && (
            <>
              <span
                aria-hidden="true"
                className="text-[var(--chrome-text-muted)]"
              >
                ·
              </span>
              <span
                translate="no"
                className="text-[11px] text-[var(--chrome-text-muted)]"
              >
                {rigAsset.firmware_version}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Band 2: Flush Runner Control Strip */}
      <form
        onSubmit={handleRun}
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end bg-[var(--scope-card)] px-6 py-4"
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
            className="h-9 w-full rounded-[8px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-3 font-mono-tabular text-base sm:text-sm text-[var(--chrome-text-primary)] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
            className="h-9 w-full rounded-[8px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-3 text-base sm:text-sm text-[var(--chrome-text-primary)] placeholder:text-[var(--chrome-text-muted)] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                injectFault ? "bg-[var(--status-fail-dark)]" : "bg-white/[0.16]"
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
            disabled={!canRunCapture || !batchCode}
            loading={isRunning}
          >
            {!isRunning && (
              <Flame className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            )}
            {isRunning ? "Capturing telemetry…" : "Run live-fire capture"}
          </Button>
        </div>
      </form>

      {/* Bands 3–4: Active Pass/Fail & 4-Metric Readouts */}
      {activeTest && (
        <>
          {/* Band 3: Flush AS9100 Pass/Fail Strip (Zero Left Bar, Zero Inner Box) */}
          <div
            role={activeTest.as9100_pass ? "status" : "alert"}
            className={`flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-xs ${
              activeTest.as9100_pass
                ? "bg-[var(--scope-bg)]"
                : "bg-[#E5484D]/[0.12]"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {activeTest.as9100_pass ? (
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail-dark)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <div
                  className={`font-medium ${
                    activeTest.as9100_pass
                      ? "text-[var(--chrome-text-primary)]"
                      : "text-[#FCA5A5]"
                  }`}
                >
                  {activeTest.as9100_pass
                    ? `AS9100D pass · Certificate ${activeTest.certificate_number}`
                    : "AS9100D fail · Dispatch blocked"}
                </div>
                <div className="mt-0.5 text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
                  <span
                    translate="no"
                    className="font-mono-tabular text-[var(--chrome-text-primary)]"
                  >
                    {activeTest.test_code}
                  </span>
                  {activeTest.notes ? ` · ${activeTest.notes}` : ""}
                </div>
              </div>
            </div>

            {activeTest.as9100_pass && (
              <Button
                type="button"
                variant="success"
                size="sm"
                loading={downloadingTestId === activeTest.id}
                onClick={() => onDownloadPdf(activeTest.id)}
              >
                {downloadingTestId !== activeTest.id && (
                  <FileDown
                    className="h-3.5 w-3.5"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                {downloadingTestId === activeTest.id
                  ? "Generating PDF…"
                  : "Download AS9100 PDF"}
              </Button>
            )}
          </div>

          {/* Band 4: Flush 4-Metric Hairline-Divided Telemetry Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--scope-hairline)] bg-[var(--scope-bg)]">
            <div
              className={`px-5 py-3.5 ${
                pressureBreach ? "bg-[#E5484D]/[0.12]" : ""
              }`}
            >
              <div className="text-xs text-[var(--chrome-text-muted)]">
                Peak chamber pressure
              </div>
              <div
                className={`mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight whitespace-nowrap ${
                  pressureBreach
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

            <div className="px-5 py-3.5">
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
              className={`px-5 py-3.5 ${
                dispersionBreach ? "bg-[#E5484D]/[0.12]" : ""
              }`}
            >
              <div className="text-xs text-[var(--chrome-text-muted)]">
                Ballistic dispersion
              </div>
              <div
                className={`mt-1.5 font-mono-tabular text-[19px] font-medium leading-tight whitespace-nowrap ${
                  dispersionBreach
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

            <div className="px-5 py-3.5">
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
        </>
      )}

      {/* Band 5: Flush Split Instrument Deck (col-span-5 Range Cam + col-span-7 Oscilloscope) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--scope-hairline)]">
        <div className="lg:col-span-5 min-w-0">
          <LiveFireRangeViewport
            contractNumber={contractNumber}
            rigCode={rigAsset ? rigAsset.asset_code : "RIG-BAL-01"}
            caliberMm={caliberMm}
            projectileMassG={projectileMassG}
            test={activeTest}
            autoPlayTestId={autoPlayTestId}
            onPlaybackTime={handlePlaybackTime}
          />
        </div>

        <div className="lg:col-span-7 flex min-w-0 flex-col bg-[var(--chrome-deep)] px-5 py-4 overflow-hidden">
          {activeTest ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--chrome-text-secondary)]">
                  <Activity
                    className="h-3.5 w-3.5 shrink-0 text-[var(--status-warn-dark)]"
                    aria-hidden="true"
                  />
                  Chamber pressure (MPa) &amp; in-bore velocity (m/s) vs time
                  (ms)
                </div>
                <div className="flex items-center gap-4 font-mono-tabular text-[11px] text-[var(--chrome-text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-[2px]"
                      style={{ backgroundColor: pressureColor }}
                    />
                    Pressure (MPa)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-[2px] bg-[#38BDF8]"
                    />
                    Velocity (m/s)
                  </span>
                </div>
              </div>

              <div className="h-[240px] sm:h-[280px] w-full">
                {isClient ? (
                  <OscilloscopeChart
                    chartData={chartData}
                    pressureColor={pressureColor}
                    sweepTMs={sweepTMs}
                    tMax={tMax}
                    ticks={xAxisTicks}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
                    Connecting to RIG-BAL-01 telemetry bus…
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[240px] sm:min-h-[280px] flex-col items-center justify-center px-4 py-8 text-center">
              <Crosshair
                className="h-6 w-6 text-[var(--chrome-text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <div className="mt-2.5 text-sm font-medium text-[var(--chrome-text-primary)]">
                Awaiting first live-fire capture for{" "}
                <span translate="no" className="font-mono-tabular">
                  {contractNumber}
                </span>
              </div>
              <p className="mx-auto mt-1 max-w-md text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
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
      </div>
    </section>
  );
}
