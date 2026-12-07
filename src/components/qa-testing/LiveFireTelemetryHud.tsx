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
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FileDown,
  Flame,
  Radio,
  ShieldAlert,
} from "lucide-react";
import type {
  EquipmentAssetRecord,
  LiveFireTestView,
} from "@/types/ieds";
import {
  AS9100_MAX_DISPERSION_MOA,
  AS9100_MAX_PEAK_PRESSURE_MPA,
} from "@/lib/live-fire-telemetry";

function subscribeNoop() {
  return () => {};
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
      ? "#F59E0B"
      : "#EF4444"
    : "#F59E0B";

  return (
    <section className="rounded-lg border border-indigo-900/70 bg-[#090E2A] text-slate-100 shadow-sm overflow-hidden scada-grid-bg">
      {/* HUD Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-400/20 bg-[#070B20]/90 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <Crosshair className="h-4 w-4 text-amber-400" />
          <div>
            <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-[0.14em] text-white">
              Live-Fire Chamber Telemetry Runner (AC4 // RIG-BAL-01)
            </h2>
            <p className="text-[11px] text-indigo-200/70">
              {batchCode
                ? `Target Lot: ${batchCode} (${contractNumber}) · SCADA RTOS High-Frequency Pressure & Velocity Capture`
                : `No completed fabrication batch linked to ${contractNumber}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[10px]">
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-emerald-300 font-semibold">
            <Radio className="h-3 w-3 animate-pulse" />
            {rigAsset
              ? `${rigAsset.asset_code} ${rigAsset.status} (${rigAsset.utilization_pct}%)`
              : "RIG-BAL-01 ONLINE"}
          </span>
          {rigAsset && (
            <span className="rounded bg-white/8 px-2 py-0.5 text-indigo-200">
              {rigAsset.firmware_version}
            </span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Runner Control Bar */}
        <form
          onSubmit={handleRun}
          className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-4 text-xs"
        >
          <div className="lg:col-span-2">
            <label
              htmlFor="qa-rounds"
              className="block font-mono-tabular text-[10px] font-semibold uppercase text-indigo-200 mb-1"
            >
              Rounds Fired (10–100)
            </label>
            <input
              id="qa-rounds"
              type="number"
              min={10}
              max={100}
              step={1}
              value={roundsFired}
              onChange={(e) => setRoundsFired(e.target.value)}
              disabled={!canRunCapture || isRunning}
              className="w-full rounded border border-indigo-400/35 bg-[#070B20] px-2.5 py-2 font-mono-tabular text-white disabled:opacity-50 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-4">
            <label
              htmlFor="qa-notes"
              className="block font-mono-tabular text-[10px] font-semibold uppercase text-indigo-200 mb-1"
            >
              Inspector Notes (Optional)
            </label>
            <input
              id="qa-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canRunCapture || isRunning}
              placeholder="e.g., Ambient 22°C acceptance series..."
              className="w-full rounded border border-indigo-400/35 bg-[#070B20] px-2.5 py-2 text-white placeholder:text-slate-400 disabled:opacity-50 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              className={`flex items-center gap-2 rounded border px-3 py-2 cursor-pointer transition-colors ${
                injectFault
                  ? "border-red-400/60 bg-red-500/20 text-red-200"
                  : "border-amber-400/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15"
              } ${!canRunCapture ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              <input
                type="checkbox"
                checked={injectFault}
                disabled={!canRunCapture || isRunning}
                onChange={(e) => setInjectFault(e.target.checked)}
                className="h-3.5 w-3.5 accent-red-500"
              />
              <span className="font-mono-tabular text-[10px] font-bold uppercase leading-tight">
                Inject Fault (Overpressure / Dispersion)
              </span>
            </label>
          </div>

          <div className="lg:col-span-3">
            <button
              type="submit"
              disabled={!canRunCapture || isRunning || !batchCode}
              className={`flex w-full items-center justify-center gap-1.5 rounded-md px-3.5 py-2 font-mono-tabular text-xs font-bold uppercase text-white transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                injectFault
                  ? "bg-red-600 hover:bg-red-500"
                  : "bg-emerald-600 hover:bg-emerald-500"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              {isRunning
                ? "Capturing Telemetry..."
                : "Run Live-Fire Telemetry Capture"}
            </button>
          </div>
        </form>

        {/* Active Waveform Status Banner & Readouts */}
        {activeTest ? (
          <>
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-xs ${
                activeTest.as9100_pass
                  ? "border-emerald-400/45 bg-emerald-950/55 text-emerald-100"
                  : "border-red-400/55 bg-red-950/65 text-red-100"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {activeTest.as9100_pass ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                )}
                <div>
                  <div className="font-mono-tabular font-bold uppercase tracking-wider">
                    {activeTest.as9100_pass
                      ? `AS9100D PASS — CERTIFICATE ${activeTest.certificate_number}`
                      : "AS9100 FAIL — DISPATCH BLOCKED"}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-90">
                    {activeTest.test_code} · {activeTest.notes}
                  </div>
                </div>
              </div>

              {activeTest.as9100_pass && (
                <button
                  type="button"
                  disabled={downloadingTestId === activeTest.id}
                  onClick={() => onDownloadPdf(activeTest.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-600 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  {downloadingTestId === activeTest.id
                    ? "Generating PDF..."
                    : "Download AS9100 Certificate (PDF)"}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div
                className={`rounded-md border p-3 ${
                  activeTest.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA
                    ? "border-red-400/50 bg-red-950/45"
                    : "border-indigo-400/20 bg-[#0F163B]/90"
                }`}
              >
                <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                  Peak Chamber Pressure
                </div>
                <div
                  className={`mt-1 font-mono-tabular text-base font-bold ${
                    activeTest.peak_pressure_mpa > AS9100_MAX_PEAK_PRESSURE_MPA
                      ? "text-red-300"
                      : "text-amber-300"
                  }`}
                >
                  {activeTest.peak_pressure_mpa.toFixed(1)} MPa
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  Spec ≤ {AS9100_MAX_PEAK_PRESSURE_MPA} MPa
                </div>
              </div>

              <div className="rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-3">
                <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                  Mean Muzzle Velocity
                </div>
                <div className="mt-1 font-mono-tabular text-base font-bold text-sky-300">
                  {activeTest.mean_velocity_mps.toFixed(1)} m/s
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  Spec 750–1,850 m/s
                </div>
              </div>

              <div
                className={`rounded-md border p-3 ${
                  activeTest.dispersion_moa > AS9100_MAX_DISPERSION_MOA
                    ? "border-red-400/50 bg-red-950/45"
                    : "border-indigo-400/20 bg-[#0F163B]/90"
                }`}
              >
                <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                  Ballistic Dispersion
                </div>
                <div
                  className={`mt-1 font-mono-tabular text-base font-bold ${
                    activeTest.dispersion_moa > AS9100_MAX_DISPERSION_MOA
                      ? "text-red-300"
                      : "text-emerald-300"
                  }`}
                >
                  {activeTest.dispersion_moa.toFixed(2)} MOA
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  Spec ≤ {AS9100_MAX_DISPERSION_MOA} MOA
                </div>
              </div>

              <div className="rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-3">
                <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                  Sample Size / Telemetry
                </div>
                <div className="mt-1 font-mono-tabular text-base font-bold text-white">
                  {activeTest.rounds_fired} rds
                </div>
                <div className="font-mono-tabular text-[10px] text-slate-400">
                  {chartData.length} RTOS waveform pts
                </div>
              </div>
            </div>

            {/* Dual-Metric Recharts ComposedChart */}
            <div className="rounded-md border border-indigo-400/20 bg-[#070B20]/90 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 font-mono-tabular text-[10px] uppercase tracking-wider text-indigo-200">
                  <Activity className="h-3.5 w-3.5 text-amber-400" />
                  Chamber Pressure (MPa) &amp; In-Bore Velocity (m/s) vs Time (ms)
                </div>
                <div className="flex items-center gap-3 font-mono-tabular text-[10px] text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <span
                      className="h-2 w-2 rounded-xs"
                      style={{ backgroundColor: pressureColor }}
                    />
                    Pressure (MPa)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-sky-400" />
                    Velocity (m/s)
                  </span>
                </div>
              </div>

              <div className="h-[250px] w-full">
                {isClient ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={chartData}
                      margin={{ top: 10, right: 12, left: -10, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient id="pressGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={pressureColor}
                            stopOpacity={0.38}
                          />
                          <stop
                            offset="95%"
                            stopColor={pressureColor}
                            stopOpacity={0.03}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.16)"
                      />
                      <XAxis
                        dataKey="t_ms"
                        tick={{
                          fill: "#CBD5E1",
                          fontSize: 10,
                          fontFamily: "monospace",
                        }}
                        axisLine={{ stroke: "rgba(148,163,184,0.25)" }}
                        tickLine={false}
                        unit="ms"
                      />
                      <YAxis
                        yAxisId="pressure"
                        domain={[0, (dataMax: number) => Math.max(660, Math.ceil(dataMax * 1.1))]}
                        tick={{
                          fill: "#FBBF24",
                          fontSize: 10,
                          fontFamily: "monospace",
                        }}
                        axisLine={false}
                        tickLine={false}
                        unit=" MPa"
                        width={62}
                      />
                      <YAxis
                        yAxisId="velocity"
                        orientation="right"
                        tick={{
                          fill: "#38BDF8",
                          fontSize: 10,
                          fontFamily: "monospace",
                        }}
                        axisLine={false}
                        tickLine={false}
                        unit=" m/s"
                        width={64}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#070B20",
                          border: "1px solid rgba(129, 140, 248, 0.4)",
                          borderRadius: "6px",
                          fontSize: "11px",
                          color: "#F8FAFC",
                          fontFamily: "monospace",
                        }}
                        labelFormatter={(label) => `t = ${String(label)} ms`}
                        formatter={(value, name) => [
                          name === "pressure_mpa"
                            ? `${String(value)} MPa`
                            : `${String(value)} m/s`,
                          name === "pressure_mpa"
                            ? "Chamber Pressure"
                            : "Bore Velocity",
                        ]}
                      />
                      <ReferenceLine
                        yAxisId="pressure"
                        y={AS9100_MAX_PEAK_PRESSURE_MPA}
                        stroke="#EF4444"
                        strokeDasharray="5 4"
                        label={{
                          value: "580 MPa CAP",
                          position: "insideTopRight",
                          fill: "#FCA5A5",
                          fontSize: 10,
                          fontFamily: "monospace",
                        }}
                      />
                      <Area
                        yAxisId="pressure"
                        type="monotone"
                        dataKey="pressure_mpa"
                        stroke={pressureColor}
                        strokeWidth={2.2}
                        fill="url(#pressGrad)"
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="velocity"
                        type="monotone"
                        dataKey="velocity_mps"
                        stroke="#38BDF8"
                        strokeWidth={2.2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full w-full flex items-center justify-center font-mono-tabular text-xs text-indigo-300/70">
                    Connecting to RIG-BAL-01 sensor telemetry bus...
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-md border border-dashed border-indigo-400/30 bg-[#070B20]/70 px-6 py-10 text-center">
            <AlertTriangle className="mx-auto h-7 w-7 text-amber-400" />
            <div className="mt-2 font-mono-tabular text-xs font-bold uppercase text-white">
              Awaiting First Live-Fire Capture for {contractNumber}
            </div>
            <p className="mt-1 text-[11px] text-indigo-200/75 max-w-md mx-auto">
              Configure sample rounds above (optionally arming Fault Injection to
              test automated AS9100 rejection) and click{" "}
              <strong>Run Live-Fire Telemetry Capture</strong>.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
