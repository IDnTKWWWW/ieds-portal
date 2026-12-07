"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  History,
  Save,
  Sliders,
} from "lucide-react";
import type {
  BallisticSimulationRecord,
  BlueprintRecord,
  SaveSimulationInput,
} from "@/types/ieds";
import {
  computeBallisticSimulation,
  MAX_SAFE_CHAMBER_PRESSURE_MPA,
  MAX_SAFE_STRESS_FACTOR,
} from "@/lib/physics";
import { StatusBadge } from "@/components/shared/StatusBadge";

function subscribeNoop() {
  return () => {};
}

interface BallisticSimulatorPanelProps {
  selectedBlueprint: BlueprintRecord | null;
  simulationsForBlueprint: BallisticSimulationRecord[];
  canWrite: boolean;
  isSealed: boolean;
  onSaveSimulation: (input: SaveSimulationInput) => Promise<void>;
  isSaving: boolean;
}

export function BallisticSimulatorPanel({
  selectedBlueprint,
  simulationsForBlueprint,
  canWrite,
  isSealed,
  onSaveSimulation,
  isSaving,
}: BallisticSimulatorPanelProps) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const [muzzleVelocity, setMuzzleVelocity] = useState(960);
  const [projectileMass, setProjectileMass] = useState(185);
  const [launchAngle, setLaunchAngle] = useState(28);
  const [dragCoeff, setDragCoeff] = useState(0.24);

  const liveSim = useMemo(
    () =>
      computeBallisticSimulation({
        muzzle_velocity_mps: muzzleVelocity,
        projectile_mass_g: projectileMass,
        launch_angle_deg: launchAngle,
        drag_coefficient: dragCoeff,
      }),
    [muzzleVelocity, projectileMass, launchAngle, dragCoeff]
  );

  function loadHistoryRun(run: BallisticSimulationRecord) {
    setMuzzleVelocity(Math.min(1800, Math.max(300, run.muzzle_velocity_mps)));
    setProjectileMass(Math.min(500, Math.max(5, run.projectile_mass_g)));
    setLaunchAngle(Math.min(45, Math.max(1, run.launch_angle_deg)));
    setDragCoeff(Math.min(0.55, Math.max(0.15, run.drag_coefficient)));
  }

  async function handleSave() {
    if (!selectedBlueprint) return;
    await onSaveSimulation({
      blueprint_id: selectedBlueprint.id,
      muzzle_velocity_mps: muzzleVelocity,
      projectile_mass_g: projectileMass,
      launch_angle_deg: launchAngle,
      drag_coefficient: dragCoeff,
    });
  }

  const curveColor = liveSim.passed_threshold ? "#10B981" : "#EF4444";

  return (
    <section className="space-y-4">
      {/* Dark Obsidian Interactive Ballistics Telemetry Frame */}
      <div className="rounded-lg border border-indigo-900/70 bg-[#090E2A] text-slate-100 shadow-sm overflow-hidden scada-grid-bg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-400/20 bg-[#070B20]/90 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-[0.14em] text-white">
                Interactive Ballistic Physics Simulator (AC3)
              </h2>
              <p className="text-[11px] text-indigo-200/70">
                {selectedBlueprint
                  ? `Active Target: ${selectedBlueprint.blueprint_code} (${selectedBlueprint.revision}) on CAD-AIR-01`
                  : "Register or select a classified blueprint on the left to bind simulation runs"}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono-tabular text-[10px] font-bold uppercase ${
              liveSim.passed_threshold
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                : "border-red-400/45 bg-red-500/20 text-red-300"
            }`}
          >
            {liveSim.passed_threshold ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {liveSim.passed_threshold
              ? "THRESHOLD PASS (STRESS ≤ 1.00)"
              : "THRESHOLD FAIL — OVERSTRESS"}
          </span>
        </div>

        <div className="p-5 space-y-5">
          {/* Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-4">
            {/* Muzzle Velocity */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-1.5">
                <label htmlFor="sim-velocity" className="text-indigo-200">
                  Muzzle Velocity (m/s)
                </label>
                <input
                  id="sim-velocity-num"
                  type="number"
                  min={300}
                  max={1800}
                  step={1}
                  value={muzzleVelocity}
                  onChange={(e) =>
                    setMuzzleVelocity(
                      Math.min(1800, Math.max(300, Number(e.target.value) || 300))
                    )
                  }
                  className="w-20 rounded border border-indigo-400/35 bg-[#070B20] px-2 py-0.5 text-right text-white font-mono-tabular text-xs"
                />
              </div>
              <input
                id="sim-velocity"
                type="range"
                min={300}
                max={1800}
                step={10}
                value={muzzleVelocity}
                onChange={(e) => setMuzzleVelocity(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
              <div className="flex justify-between font-mono-tabular text-[9px] text-slate-400">
                <span>300 m/s</span>
                <span>1,800 m/s</span>
              </div>
            </div>

            {/* Projectile Mass */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-1.5">
                <label htmlFor="sim-mass" className="text-indigo-200">
                  Projectile Mass (g)
                </label>
                <input
                  id="sim-mass-num"
                  type="number"
                  min={5}
                  max={500}
                  step={1}
                  value={projectileMass}
                  onChange={(e) =>
                    setProjectileMass(
                      Math.min(500, Math.max(5, Number(e.target.value) || 5))
                    )
                  }
                  className="w-20 rounded border border-indigo-400/35 bg-[#070B20] px-2 py-0.5 text-right text-white font-mono-tabular text-xs"
                />
              </div>
              <input
                id="sim-mass"
                type="range"
                min={5}
                max={500}
                step={5}
                value={projectileMass}
                onChange={(e) => setProjectileMass(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
              <div className="flex justify-between font-mono-tabular text-[9px] text-slate-400">
                <span>5 g</span>
                <span>500 g</span>
              </div>
            </div>

            {/* Launch Angle */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-1.5">
                <label htmlFor="sim-angle" className="text-indigo-200">
                  Launch Angle (deg)
                </label>
                <input
                  id="sim-angle-num"
                  type="number"
                  min={1}
                  max={45}
                  step={1}
                  value={launchAngle}
                  onChange={(e) =>
                    setLaunchAngle(
                      Math.min(45, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="w-20 rounded border border-indigo-400/35 bg-[#070B20] px-2 py-0.5 text-right text-white font-mono-tabular text-xs"
                />
              </div>
              <input
                id="sim-angle"
                type="range"
                min={1}
                max={45}
                step={1}
                value={launchAngle}
                onChange={(e) => setLaunchAngle(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              <div className="flex justify-between font-mono-tabular text-[9px] text-slate-400">
                <span>1°</span>
                <span>45°</span>
              </div>
            </div>

            {/* Drag Coefficient */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular mb-1.5">
                <label htmlFor="sim-drag" className="text-indigo-200">
                  Drag Coefficient (Cd)
                </label>
                <input
                  id="sim-drag-num"
                  type="number"
                  min={0.15}
                  max={0.55}
                  step={0.01}
                  value={dragCoeff}
                  onChange={(e) =>
                    setDragCoeff(
                      Math.min(0.55, Math.max(0.15, Number(e.target.value) || 0.15))
                    )
                  }
                  className="w-20 rounded border border-indigo-400/35 bg-[#070B20] px-2 py-0.5 text-right text-white font-mono-tabular text-xs"
                />
              </div>
              <input
                id="sim-drag"
                type="range"
                min={0.15}
                max={0.55}
                step={0.01}
                value={dragCoeff}
                onChange={(e) => setDragCoeff(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              <div className="flex justify-between font-mono-tabular text-[9px] text-slate-400">
                <span>0.15 (Low Drag)</span>
                <span>0.55 (High Drag)</span>
              </div>
            </div>
          </div>

          {/* 5 Live Telemetry Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-2.5">
              <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                Effective Range
              </div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-white">
                {liveSim.effective_range_m.toLocaleString()} m
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-400">
                TOF {liveSim.flight_time_s}s
              </div>
            </div>

            <div className="rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-2.5">
              <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                Apex Height
              </div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-white">
                {liveSim.apex_height_m.toLocaleString()} m
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-400">
                Angle {launchAngle}°
              </div>
            </div>

            <div className="rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-2.5">
              <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                Muzzle Energy
              </div>
              <div className="mt-1 font-mono-tabular text-sm font-bold text-sky-300">
                {liveSim.muzzle_energy_j >= 1000
                  ? `${(liveSim.muzzle_energy_j / 1000).toFixed(1)} kJ`
                  : `${liveSim.muzzle_energy_j} J`}
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-400">
                {liveSim.muzzle_energy_j.toLocaleString()} J
              </div>
            </div>

            <div
              className={`rounded-md border p-2.5 ${
                liveSim.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA
                  ? "border-red-400/50 bg-red-950/50"
                  : "border-indigo-400/20 bg-[#0F163B]/90"
              }`}
            >
              <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                Chamber Pressure
              </div>
              <div
                className={`mt-1 font-mono-tabular text-sm font-bold ${
                  liveSim.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA
                    ? "text-red-300"
                    : "text-emerald-300"
                }`}
              >
                {liveSim.chamber_pressure_mpa} MPa
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-400">
                Cap ≤ {MAX_SAFE_CHAMBER_PRESSURE_MPA} MPa
              </div>
            </div>

            <div
              className={`rounded-md border p-2.5 col-span-2 sm:col-span-1 ${
                liveSim.structural_stress_factor > MAX_SAFE_STRESS_FACTOR
                  ? "border-red-400/50 bg-red-950/50"
                  : "border-indigo-400/20 bg-[#0F163B]/90"
              }`}
            >
              <div className="font-mono-tabular text-[9px] uppercase text-indigo-300/80">
                Stress Factor
              </div>
              <div
                className={`mt-1 font-mono-tabular text-sm font-bold ${
                  liveSim.structural_stress_factor > MAX_SAFE_STRESS_FACTOR
                    ? "text-red-300"
                    : "text-emerald-300"
                }`}
              >
                {liveSim.structural_stress_factor.toFixed(2)}
              </div>
              <div className="font-mono-tabular text-[10px] text-slate-400">
                Limit ≤ {MAX_SAFE_STRESS_FACTOR.toFixed(2)}
              </div>
            </div>
          </div>

          {!liveSim.passed_threshold && (
            <div className="flex items-start gap-2 rounded-md border border-red-400/45 bg-red-950/55 px-3.5 py-2.5 text-xs text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
              <div>
                <div className="font-mono-tabular font-bold uppercase text-red-300">
                  Structural Failure Warning
                </div>
                <div className="mt-0.5">{liveSim.failure_reasons.join(" · ")}</div>
              </div>
            </div>
          )}

          {/* Recharts Aerodynamic Trajectory Curve */}
          <div className="rounded-md border border-indigo-400/20 bg-[#070B20]/90 p-3.5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-indigo-200">
                <Sliders className="h-3.5 w-3.5 text-sky-400" />
                2D Aerodynamic Drag Trajectory (Altitude m vs Range m)
              </div>
              <span className="font-mono-tabular text-[10px] text-slate-400">
                {liveSim.points.length} RK2 Samples
              </span>
            </div>

            <div className="h-[220px] w-full">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={liveSim.points}
                    margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="trajFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={curveColor} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={curveColor} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148,163,184,0.16)"
                    />
                    <XAxis
                      dataKey="distance_m"
                      type="number"
                      domain={[0, "dataMax"]}
                      tick={{ fill: "#CBD5E1", fontSize: 10, fontFamily: "monospace" }}
                      axisLine={{ stroke: "rgba(148,163,184,0.25)" }}
                      tickLine={false}
                      unit="m"
                    />
                    <YAxis
                      tick={{ fill: "#94A3B8", fontSize: 10, fontFamily: "monospace" }}
                      axisLine={false}
                      tickLine={false}
                      unit="m"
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
                      labelFormatter={(label) => `Range: ${String(label)} m`}
                      formatter={(value, name, props) => {
                        if (name === "altitude_m") {
                          const pt = props?.payload as
                            | { velocity_mps?: number; t_s?: number }
                            | undefined;
                          return [
                            `${String(value)} m (v=${pt?.velocity_mps ?? 0} m/s, t=${pt?.t_s ?? 0}s)`,
                            "Altitude",
                          ];
                        }
                        return [String(value), String(name)];
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="altitude_m"
                      stroke={curveColor}
                      strokeWidth={2.5}
                      fill="url(#trajFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full flex items-center justify-center font-mono-tabular text-xs text-indigo-300/70">
                  Initializing ballistic solver canvas...
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono-tabular text-[11px] text-indigo-200/80">
              {selectedBlueprint
                ? `Saving persists dataset to ballistic_simulations for ${selectedBlueprint.blueprint_code}.`
                : "Upload a blueprint before saving a simulation run."}
            </div>

            <button
              type="button"
              disabled={!canWrite || isSealed || !selectedBlueprint || isSaving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 font-mono-tabular text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving ? "Saving Run..." : "Save Simulation Run"}
            </button>
          </div>
        </div>
      </div>

      {/* Saved Simulation History for Selected Blueprint */}
      <div className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
            <History className="h-3.5 w-3.5 text-[#0B1354]" />
            Saved Simulation Runs ({simulationsForBlueprint.length})
          </div>
          <span className="font-mono-tabular text-[10px] text-slate-500">
            TABLE: ballistic_simulations
          </span>
        </div>

        {simulationsForBlueprint.length === 0 ? (
          <div className="px-4 py-5 text-xs text-slate-500 text-center">
            No saved ballistic runs for this blueprint yet. Configure parameters
            above and click <strong>Save Simulation Run</strong>.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {simulationsForBlueprint.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge
                    label={run.passed_threshold ? "PASS" : "FAIL"}
                    tone={run.passed_threshold ? "emerald" : "crimson"}
                  />
                  <span className="font-mono-tabular font-bold text-[#0B1354]">
                    {run.id.toUpperCase()}
                  </span>
                  <span className="font-mono-tabular text-slate-700">
                    {run.muzzle_velocity_mps} m/s · {run.projectile_mass_g}g ·{" "}
                    {run.launch_angle_deg}° · Cd {run.drag_coefficient}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] text-slate-600">
                  <span>Range {run.effective_range_m.toLocaleString()}m</span>
                  <span>{run.chamber_pressure_mpa} MPa</span>
                  <span>Stress {run.structural_stress_factor.toFixed(2)}</span>
                  <button
                    type="button"
                    onClick={() => loadHistoryRun(run)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0B1354] hover:bg-slate-100 cursor-pointer"
                  >
                    Load
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
