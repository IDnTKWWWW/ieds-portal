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
import { AlertTriangle, Save } from "lucide-react";
import type {
  BallisticSimulationRecord,
  BallisticTrajectoryPoint,
  BlueprintRecord,
  SaveSimulationInput,
} from "@/types/ieds";
import {
  computeBallisticSimulation,
  MAX_SAFE_CHAMBER_PRESSURE_MPA,
  MAX_SAFE_STRESS_FACTOR,
} from "@/lib/physics";
import { formatDecimal, formatInteger } from "@/lib/format";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/ToastProvider";

function subscribeNoop() {
  return () => {};
}

interface SimulatorPreset {
  id: string;
  label: string;
  muzzleVelocity: number;
  projectileMass: number;
  launchAngle: number;
  dragCoeff: number;
}

const SIMULATOR_PRESETS: readonly SimulatorPreset[] = [
  {
    id: "nominal",
    label: "Nominal",
    muzzleVelocity: 960,
    projectileMass: 185,
    launchAngle: 28,
    dragCoeff: 0.24,
  },
  {
    id: "long-range",
    label: "Long-range",
    muzzleVelocity: 1280,
    projectileMass: 240,
    launchAngle: 36,
    dragCoeff: 0.19,
  },
  {
    id: "overstress",
    label: "Overstress test",
    muzzleVelocity: 1680,
    projectileMass: 420,
    launchAngle: 22,
    dragCoeff: 0.22,
  },
];

function TrajectoryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: BallisticTrajectoryPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-[10px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-deep)] px-3.5 py-2.5 font-mono-tabular text-xs shadow-[var(--shadow-float)]">
      <div className="font-medium text-[var(--chrome-text-primary)]">
        Range {formatInteger(pt.distance_m)} m
      </div>
      <div className="mt-1.5 space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[var(--chrome-text-muted)]">Altitude</span>
          <span className="text-[var(--chrome-text-primary)]">
            {formatInteger(pt.altitude_m)} m
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[var(--chrome-text-muted)]">Velocity</span>
          <span className="text-[var(--chrome-text-primary)]">
            {formatInteger(pt.velocity_mps)} m/s
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[var(--chrome-text-muted)]">Flight time</span>
          <span className="text-[var(--chrome-text-secondary)]">
            {formatDecimal(pt.t_s, 2)} s
          </span>
        </div>
      </div>
    </div>
  );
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

  function applyPreset(preset: SimulatorPreset) {
    setMuzzleVelocity(preset.muzzleVelocity);
    setProjectileMass(preset.projectileMass);
    setLaunchAngle(preset.launchAngle);
    setDragCoeff(preset.dragCoeff);
  }

  function loadHistoryRun(run: BallisticSimulationRecord) {
    setMuzzleVelocity(Math.min(1800, Math.max(300, run.muzzle_velocity_mps)));
    setProjectileMass(Math.min(500, Math.max(5, run.projectile_mass_g)));
    setLaunchAngle(Math.min(45, Math.max(1, run.launch_angle_deg)));
    setDragCoeff(Math.min(0.55, Math.max(0.15, run.drag_coefficient)));
    toast.info(
      `Loaded run ${run.id.toUpperCase()}`,
      `${run.muzzle_velocity_mps} m/s · ${run.projectile_mass_g} g · ${run.launch_angle_deg}°`
    );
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

  const curveColor = liveSim.passed_threshold ? "#4CC38A" : "#E5484D";

  return (
    <section className="space-y-5">
      {/* Calibrated Ink Dark Ballistic Physics Scope (BP2 Primary Moment) */}
      <div className="overflow-hidden rounded-[16px] border border-[var(--scope-hairline)] bg-[var(--scope-bg)] text-[var(--chrome-text-primary)] shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--scope-hairline)] px-6 py-4">
          <div>
            <h2 className="text-[15px] font-medium text-[var(--chrome-text-primary)]">
              Ballistic physics simulator
            </h2>
            <p className="mt-0.5 text-xs text-[var(--chrome-text-secondary)]">
              {selectedBlueprint ? (
                <>
                  Bound to{" "}
                  <span
                    translate="no"
                    className="font-mono-tabular text-[var(--chrome-text-primary)]"
                  >
                    {selectedBlueprint.blueprint_code} (
                    {selectedBlueprint.revision})
                  </span>
                </>
              ) : (
                "Register or select a blueprint to bind saved runs"
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Ballistic test presets"
            >
              {SIMULATOR_PRESETS.map((preset) => {
                const isActive =
                  muzzleVelocity === preset.muzzleVelocity &&
                  projectileMass === preset.projectileMass &&
                  launchAngle === preset.launchAngle &&
                  dragCoeff === preset.dragCoeff;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => applyPreset(preset)}
                    className={`ieds-press rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer ${
                      isActive
                        ? "border-white/25 bg-white/[0.12] text-white"
                        : "border-[var(--scope-hairline)] bg-[var(--scope-card)] text-[var(--chrome-text-secondary)] hover:bg-[var(--scope-raised)] hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <span
              className={`inline-flex items-center gap-1.5 font-mono-tabular text-xs font-medium ${
                liveSim.passed_threshold
                  ? "text-[var(--status-pass-dark)]"
                  : "text-[var(--status-fail-dark)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  liveSim.passed_threshold
                    ? "bg-[var(--status-pass-dark)]"
                    : "bg-[var(--status-fail-dark)]"
                }`}
              />
              {liveSim.passed_threshold ? "Within yield" : "Overstress"}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Accessible Calibrated Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 rounded-[12px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-4">
            {/* Muzzle Velocity */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="sim-velocity"
                  className="text-xs font-medium text-[var(--chrome-text-secondary)]"
                >
                  Muzzle velocity (m/s)
                </label>
                <input
                  id="sim-velocity-num"
                  name="muzzle_velocity_mps"
                  aria-label="Muzzle velocity in meters per second"
                  type="number"
                  inputMode="numeric"
                  min={300}
                  max={1800}
                  step={1}
                  autoComplete="off"
                  value={muzzleVelocity}
                  onChange={(e) =>
                    setMuzzleVelocity(
                      Math.min(
                        1800,
                        Math.max(300, Number(e.target.value) || 300)
                      )
                    )
                  }
                  className="h-7 w-20 rounded-[6px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-2 text-right font-mono-tabular text-xs text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="ieds-range"
              />
              <div className="flex justify-between font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                <span>300 m/s</span>
                <span>1,800 m/s</span>
              </div>
            </div>

            {/* Projectile Mass */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="sim-mass"
                  className="text-xs font-medium text-[var(--chrome-text-secondary)]"
                >
                  Projectile mass (g)
                </label>
                <input
                  id="sim-mass-num"
                  name="projectile_mass_g"
                  aria-label="Projectile mass in grams"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={500}
                  step={1}
                  autoComplete="off"
                  value={projectileMass}
                  onChange={(e) =>
                    setProjectileMass(
                      Math.min(500, Math.max(5, Number(e.target.value) || 5))
                    )
                  }
                  className="h-7 w-20 rounded-[6px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-2 text-right font-mono-tabular text-xs text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="ieds-range"
              />
              <div className="flex justify-between font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                <span>5 g</span>
                <span>500 g</span>
              </div>
            </div>

            {/* Launch Angle */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="sim-angle"
                  className="text-xs font-medium text-[var(--chrome-text-secondary)]"
                >
                  Launch angle (deg)
                </label>
                <input
                  id="sim-angle-num"
                  name="launch_angle_deg"
                  aria-label="Launch angle in degrees"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={45}
                  step={1}
                  autoComplete="off"
                  value={launchAngle}
                  onChange={(e) =>
                    setLaunchAngle(
                      Math.min(45, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="h-7 w-20 rounded-[6px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-2 text-right font-mono-tabular text-xs text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="ieds-range"
              />
              <div className="flex justify-between font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                <span>1°</span>
                <span>45°</span>
              </div>
            </div>

            {/* Drag Coefficient */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="sim-drag"
                  className="text-xs font-medium text-[var(--chrome-text-secondary)]"
                >
                  Drag coefficient (Cd)
                </label>
                <input
                  id="sim-drag-num"
                  name="drag_coefficient"
                  aria-label="Aerodynamic drag coefficient"
                  type="number"
                  inputMode="decimal"
                  min={0.15}
                  max={0.55}
                  step={0.01}
                  autoComplete="off"
                  value={dragCoeff}
                  onChange={(e) =>
                    setDragCoeff(
                      Math.min(
                        0.55,
                        Math.max(0.15, Number(e.target.value) || 0.15)
                      )
                    )
                  }
                  className="h-7 w-20 rounded-[6px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-2 text-right font-mono-tabular text-xs text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
                className="ieds-range"
              />
              <div className="flex justify-between font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                <span>0.15 low drag</span>
                <span>0.55 high drag</span>
              </div>
            </div>
          </div>

          {/* 5 Calibrated Instrument Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-3">
              <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
                Effective range
              </div>
              <div className="mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap text-[var(--chrome-text-primary)]">
                {formatInteger(liveSim.effective_range_m)} m
              </div>
              <div className="mt-1.5 font-mono-tabular text-[11px] whitespace-nowrap text-[var(--chrome-text-muted)]">
                TOF {formatDecimal(liveSim.flight_time_s, 1)} s
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-3">
              <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
                Apex height
              </div>
              <div className="mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap text-[var(--chrome-text-primary)]">
                {formatInteger(liveSim.apex_height_m)} m
              </div>
              <div className="mt-1.5 font-mono-tabular text-[11px] whitespace-nowrap text-[var(--chrome-text-muted)]">
                Angle {launchAngle}°
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-3">
              <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
                Muzzle energy
              </div>
              <div className="mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap text-[var(--chrome-text-primary)]">
                {liveSim.muzzle_energy_j >= 1000
                  ? `${formatDecimal(liveSim.muzzle_energy_j / 1000, 1)} kJ`
                  : `${formatInteger(liveSim.muzzle_energy_j)} J`}
              </div>
              <div className="mt-1.5 font-mono-tabular text-[11px] whitespace-nowrap text-[var(--chrome-text-muted)]">
                {formatInteger(liveSim.muzzle_energy_j)} J
              </div>
            </div>

            <div
              className={`rounded-[10px] border p-3 ${
                liveSim.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA
                  ? "border-[var(--status-fail-dark)]/45 bg-[var(--status-fail-dark)]/10"
                  : "border-[var(--scope-hairline)] bg-[var(--scope-card)]"
              }`}
            >
              <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
                Pressure
              </div>
              <div
                className={`mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap ${
                  liveSim.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA
                    ? "text-[var(--status-fail-dark)]"
                    : "text-[var(--status-pass-dark)]"
                }`}
              >
                {formatDecimal(liveSim.chamber_pressure_mpa, 1)} MPa
              </div>
              <div className="mt-1.5 font-mono-tabular text-[11px] whitespace-nowrap text-[var(--chrome-text-muted)]">
                Cap ≤ {MAX_SAFE_CHAMBER_PRESSURE_MPA}
              </div>
            </div>

            <div
              className={`col-span-2 sm:col-span-1 rounded-[10px] border p-3 ${
                liveSim.structural_stress_factor > MAX_SAFE_STRESS_FACTOR
                  ? "border-[var(--status-fail-dark)]/45 bg-[var(--status-fail-dark)]/10"
                  : "border-[var(--scope-hairline)] bg-[var(--scope-card)]"
              }`}
            >
              <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
                Stress factor
              </div>
              <div
                className={`mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap ${
                  liveSim.structural_stress_factor > MAX_SAFE_STRESS_FACTOR
                    ? "text-[var(--status-fail-dark)]"
                    : "text-[var(--status-pass-dark)]"
                }`}
              >
                {formatDecimal(liveSim.structural_stress_factor, 2)}
              </div>
              <div className="mt-1.5 font-mono-tabular text-[11px] whitespace-nowrap text-[var(--chrome-text-muted)]">
                Limit ≤ {MAX_SAFE_STRESS_FACTOR.toFixed(2)}
              </div>
            </div>
          </div>

          {!liveSim.passed_threshold && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-fail-dark)]/45 bg-[var(--status-fail-dark)]/10 px-4 py-3 text-xs text-[#FCA5A5]"
            >
              <AlertTriangle
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[var(--status-fail-dark)] mt-0.5"
                strokeWidth={1.5}
              />
              <div>
                <div className="font-medium text-white">
                  Structural yield warning
                </div>
                <div className="mt-0.5 leading-relaxed">
                  {liveSim.failure_reasons.join(" · ")}
                </div>
              </div>
            </div>
          )}

          {/* Hero 260px Aerodynamic Trajectory Curve */}
          <div className="rounded-[12px] border border-[var(--scope-hairline)] bg-[var(--scope-card)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-xs font-medium text-[var(--chrome-text-secondary)]">
                2D aerodynamic drag trajectory (altitude vs range)
              </div>
              <span className="font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
                {formatInteger(liveSim.points.length)} RK2 samples
              </span>
            </div>

            <div className="h-[260px] w-full">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={liveSim.points}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="trajFill" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={curveColor}
                          stopOpacity={0.28}
                        />
                        <stop
                          offset="95%"
                          stopColor={curveColor}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(238, 240, 245, 0.07)"
                    />
                    <XAxis
                      dataKey="distance_m"
                      type="number"
                      domain={[0, "dataMax"]}
                      tick={{
                        fill: "#A3A9B8",
                        fontSize: 11,
                        fontFamily: "var(--font-ibm-plex-mono), monospace",
                      }}
                      axisLine={{ stroke: "rgba(238, 240, 245, 0.1)" }}
                      tickLine={false}
                      unit=" m"
                    />
                    <YAxis
                      tick={{
                        fill: "#7A8296",
                        fontSize: 11,
                        fontFamily: "var(--font-ibm-plex-mono), monospace",
                      }}
                      axisLine={false}
                      tickLine={false}
                      unit=" m"
                    />
                    <Tooltip
                      content={({ active, payload }) => (
                        <TrajectoryTooltip active={active} payload={payload} />
                      )}
                    />
                    <Area
                      type="monotone"
                      dataKey="altitude_m"
                      stroke={curveColor}
                      strokeWidth={2.2}
                      fill="url(#trajFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full w-full items-center justify-center font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
                  Initializing ballistic solver…
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--chrome-text-secondary)]">
              {selectedBlueprint ? (
                <>
                  Saves telemetry curve and yield check to{" "}
                  <span
                    translate="no"
                    className="font-mono-tabular text-[var(--chrome-text-primary)]"
                  >
                    {selectedBlueprint.blueprint_code}
                  </span>
                </>
              ) : (
                "Upload a blueprint before saving a simulation run"
              )}
            </div>

            <Button
              variant="success"
              size="md"
              disabled={!canWrite || isSealed || !selectedBlueprint}
              loading={isSaving}
              onClick={handleSave}
            >
              {!isSaving && (
                <Save aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              )}
              {isSaving ? "Saving run…" : "Save simulation run"}
            </Button>
          </div>
        </div>
      </div>

      {/* Saved Simulation Runs Table */}
      <div className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
          <h3 className="text-[15px] font-medium text-[var(--text-primary)]">
            Saved simulation runs
          </h3>
          <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
            {formatInteger(simulationsForBlueprint.length)} recorded
          </span>
        </div>

        {simulationsForBlueprint.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[var(--text-secondary)]">
            No saved ballistic runs for this blueprint yet. Adjust parameters
            above and select{" "}
            <span className="font-medium text-[var(--text-primary)]">
              Save simulation run
            </span>
            .
          </div>
        ) : (
          <div className="divide-y divide-[var(--hairline)]">
            {simulationsForBlueprint.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs transition-colors hover:bg-[var(--surface-page)]/70"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge
                    label={run.passed_threshold ? "Pass" : "Fail"}
                    tone={run.passed_threshold ? "emerald" : "crimson"}
                  />
                  <span
                    translate="no"
                    className="font-mono-tabular font-medium text-[var(--accent)]"
                  >
                    {run.id.toUpperCase()}
                  </span>
                  <span className="font-mono-tabular text-[var(--text-secondary)]">
                    {formatInteger(run.muzzle_velocity_mps)} m/s ·{" "}
                    {formatInteger(run.projectile_mass_g)} g ·{" "}
                    {run.launch_angle_deg}° · Cd {run.drag_coefficient}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 font-mono-tabular text-[var(--text-secondary)]">
                  <span>{formatInteger(run.effective_range_m)} m</span>
                  <span>{formatDecimal(run.chamber_pressure_mpa, 1)} MPa</span>
                  <span>
                    Stress {formatDecimal(run.structural_stress_factor, 2)}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => loadHistoryRun(run)}
                  >
                    Load
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
