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
import { AlertTriangle, Check, Save } from "lucide-react";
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
import {
  extractErrorMessage,
  formatDecimal,
  formatInteger,
  formatShortId,
} from "@/lib/format";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/Button";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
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

type SimSortKey = "run" | "range" | "pressure" | "stress";

function CalibratedParamControl({
  id,
  name,
  label,
  ariaLabel,
  min,
  max,
  rangeStep,
  numberStep,
  inputMode = "numeric",
  value,
  onChange,
  minLabel,
  maxLabel,
}: {
  id: string;
  name: string;
  label: string;
  ariaLabel: string;
  min: number;
  max: number;
  rangeStep: number;
  numberStep: number;
  inputMode?: "numeric" | "decimal";
  value: number;
  onChange: (next: number) => void;
  minLabel: string;
  maxLabel: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayed = draft ?? String(value);

  function commitDraft() {
    if (draft === null) return;
    const trimmed = draft.trim();
    const parsed = Number(trimmed);
    if (trimmed !== "" && Number.isFinite(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      onChange(
        numberStep < 1 ? Math.round(clamped * 100) / 100 : Math.round(clamped)
      );
    }
    setDraft(null);
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor={id}
          className="text-xs font-medium text-[var(--chrome-text-secondary)]"
        >
          {label}
        </label>
        <input
          id={`${id}-num`}
          name={name}
          aria-label={ariaLabel}
          type="number"
          inputMode={inputMode}
          min={min}
          max={max}
          step={numberStep}
          autoComplete="off"
          value={displayed}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const parsed = Number(raw);
            if (
              raw.trim() !== "" &&
              Number.isFinite(parsed) &&
              parsed >= min &&
              parsed <= max
            ) {
              onChange(parsed);
            }
          }}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitDraft();
            } else if (e.key === "Escape") {
              setDraft(null);
            }
          }}
          className="h-8 sm:h-7 w-20 rounded-[6px] border border-[var(--chrome-hairline-strong)] bg-[var(--scope-bg)] px-2 text-right font-mono-tabular text-base sm:text-xs text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={rangeStep}
        value={value}
        onChange={(e) => {
          setDraft(null);
          onChange(Number(e.target.value));
        }}
        className="ieds-range"
      />
      <div className="flex justify-between font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}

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
  const [runSort, setRunSort] = useState<SortState<SimSortKey> | null>(null);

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

  const sortedRuns = useMemo(() => {
    if (!runSort) return simulationsForBlueprint;
    const dir = runSort.direction === "asc" ? 1 : -1;
    return [...simulationsForBlueprint].sort((a, b) => {
      switch (runSort.key) {
        case "run":
          return a.id.localeCompare(b.id) * dir;
        case "range":
          return (a.effective_range_m - b.effective_range_m) * dir;
        case "pressure":
          return (a.chamber_pressure_mpa - b.chamber_pressure_mpa) * dir;
        case "stress":
          return (
            (a.structural_stress_factor - b.structural_stress_factor) * dir
          );
      }
    });
  }, [simulationsForBlueprint, runSort]);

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
      `Loaded run ${formatShortId(run.id, "SIM")}`,
      `${run.muzzle_velocity_mps} m/s · ${run.projectile_mass_g} g · ${run.launch_angle_deg}°`
    );
  }

  async function handleSave() {
    if (!selectedBlueprint) return;
    try {
      await onSaveSimulation({
        blueprint_id: selectedBlueprint.id,
        muzzle_velocity_mps: muzzleVelocity,
        projectile_mass_g: projectileMass,
        launch_angle_deg: launchAngle,
        drag_coefficient: dragCoeff,
      });
    } catch (err) {
      toast.error(
        "Simulation save failed",
        extractErrorMessage(err, "Unable to save simulation run.")
      );
    }
  }

  const curveColor = liveSim.passed_threshold ? "#4CC38A" : "#E5484D";
  const pressureBreach =
    liveSim.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA;
  const stressBreach = liveSim.structural_stress_factor > MAX_SAFE_STRESS_FACTOR;

  return (
    <section className="space-y-5">
      {/* Flush Calibrated Ink Dark Ballistic Physics Metrology Deck (Zero Nested Cards) */}
      <div className="ieds-scope-deck divide-y divide-[var(--scope-hairline)]">
        {/* Band 1: Instrument Header & Yield Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--scope-bg)] px-6 py-4">
          <div className="min-w-0">
            <h2 className="ieds-h2 text-[var(--chrome-text-primary)]">
              Ballistic physics simulator
            </h2>
            <p className="mt-0.5 text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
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
              className="flex flex-wrap items-center gap-1"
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
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 font-mono-tabular text-xs font-medium ${
                liveSim.passed_threshold
                  ? "text-[var(--chrome-text-primary)]"
                  : "text-[var(--status-fail-dark)]"
              }`}
            >
              {liveSim.passed_threshold ? (
                <Check
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass-dark)]"
                  strokeWidth={2}
                />
              ) : (
                <AlertTriangle
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--status-fail-dark)]"
                  strokeWidth={1.75}
                />
              )}
              {liveSim.passed_threshold ? "Within yield" : "Overstress"}
            </span>
          </div>
        </div>

        {/* Band 2: Flush Calibrated Controls Bench */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 bg-[var(--scope-card)] px-6 py-4">
          <CalibratedParamControl
            id="sim-velocity"
            name="muzzle_velocity_mps"
            label="Muzzle velocity (m/s)"
            ariaLabel="Muzzle velocity in meters per second"
            min={300}
            max={1800}
            rangeStep={10}
            numberStep={1}
            value={muzzleVelocity}
            onChange={setMuzzleVelocity}
            minLabel="300 m/s"
            maxLabel="1,800 m/s"
          />

          <CalibratedParamControl
            id="sim-mass"
            name="projectile_mass_g"
            label="Projectile mass (g)"
            ariaLabel="Projectile mass in grams"
            min={5}
            max={500}
            rangeStep={5}
            numberStep={1}
            value={projectileMass}
            onChange={setProjectileMass}
            minLabel="5 g"
            maxLabel="500 g"
          />

          <CalibratedParamControl
            id="sim-angle"
            name="launch_angle_deg"
            label="Launch angle (deg)"
            ariaLabel="Launch angle in degrees"
            min={1}
            max={45}
            rangeStep={1}
            numberStep={1}
            value={launchAngle}
            onChange={setLaunchAngle}
            minLabel="1°"
            maxLabel="45°"
          />

          <CalibratedParamControl
            id="sim-drag"
            name="drag_coefficient"
            label="Drag coefficient (Cd)"
            ariaLabel="Aerodynamic drag coefficient"
            min={0.15}
            max={0.55}
            rangeStep={0.01}
            numberStep={0.01}
            inputMode="decimal"
            value={dragCoeff}
            onChange={setDragCoeff}
            minLabel="0.15 low drag"
            maxLabel="0.55 high drag"
          />
        </div>

        {/* Band 3: Flush 5-Metric Hairline-Divided Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--scope-hairline)] bg-[var(--scope-bg)]">
          <div className="px-3.5 py-3.5">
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

          <div className="px-3.5 py-3.5">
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

          <div className="px-3.5 py-3.5">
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
            className={`px-3.5 py-3.5 ${
              pressureBreach ? "bg-[#E5484D]/[0.12]" : ""
            }`}
          >
            <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
              Pressure
            </div>
            <div
              className={`mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap ${
                pressureBreach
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
            className={`col-span-2 sm:col-span-1 px-3.5 py-3.5 ${
              stressBreach ? "bg-[#E5484D]/[0.12]" : ""
            }`}
          >
            <div className="text-[11px] text-[var(--chrome-text-muted)] whitespace-nowrap">
              Stress factor
            </div>
            <div
              className={`mt-1.5 font-mono-tabular text-[15px] font-medium leading-none whitespace-nowrap ${
                stressBreach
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

        {/* Band 4 (Conditional): Flush Structural Yield Warning */}
        {!liveSim.passed_threshold && (
          <div
            role="alert"
            className="flex items-start gap-2.5 bg-[#E5484D]/[0.12] px-6 py-3 text-xs text-[#FCA5A5]"
          >
            <AlertTriangle
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--status-fail-dark)] mt-0.5"
              strokeWidth={1.6}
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

        {/* Band 5: Full-Bleed 260px Aerodynamic Trajectory Plot Well */}
        <div className="bg-[var(--chrome-deep)] px-5 py-4 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="text-xs font-medium text-[var(--chrome-text-secondary)]">
              2D aerodynamic drag trajectory (altitude vs range)
            </div>
            <span className="font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
              Apex {formatInteger(liveSim.apex_height_m)} m ·{" "}
              {formatInteger(liveSim.points.length)} RK2 samples
            </span>
          </div>

          <div className="h-[260px] w-full">
            {isClient ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={liveSim.points}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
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
                    width={64}
                    tick={{
                      fill: "#8C95AA",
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

        {/* Band 6: Flush Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--scope-card)] px-6 py-3.5">
          <div className="text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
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

      {/* Sortable Saved Simulation Runs Table */}
      <div className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-5 py-3.5">
          <h3 className="ieds-h2 text-[var(--text-primary)]">
            Saved simulation runs
          </h3>
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono-tabular text-[var(--text-muted)]">
              {formatInteger(simulationsForBlueprint.length)} recorded
            </span>
            {runSort && (
              <button
                type="button"
                onClick={() => setRunSort(null)}
                className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Reset sort
              </button>
            )}
          </div>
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <SortableHeader<SimSortKey>
                    label="Run"
                    sortKey="run"
                    activeSort={runSort}
                    onSort={(k) => setRunSort((cur) => toggleSort(cur, k))}
                    className="px-5 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-3.5 py-2.5 font-medium whitespace-nowrap"
                  >
                    Parameters
                  </th>
                  <SortableHeader<SimSortKey>
                    label="Range"
                    sortKey="range"
                    align="right"
                    activeSort={runSort}
                    onSort={(k) =>
                      setRunSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-3.5 py-2.5"
                  />
                  <SortableHeader<SimSortKey>
                    label="Pressure"
                    sortKey="pressure"
                    align="right"
                    activeSort={runSort}
                    onSort={(k) =>
                      setRunSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-3.5 py-2.5"
                  />
                  <SortableHeader<SimSortKey>
                    label="Stress"
                    sortKey="stress"
                    align="right"
                    activeSort={runSort}
                    onSort={(k) =>
                      setRunSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-3.5 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-right font-medium whitespace-nowrap"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-xs">
                {sortedRuns.map((run) => {
                  const isLoaded =
                    Math.abs(run.muzzle_velocity_mps - muzzleVelocity) < 0.01 &&
                    Math.abs(run.projectile_mass_g - projectileMass) < 0.01 &&
                    Math.abs(run.launch_angle_deg - launchAngle) < 0.01 &&
                    Math.abs(run.drag_coefficient - dragCoeff) < 0.001;
                  const overPressure =
                    run.chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA;
                  const overStress =
                    run.structural_stress_factor > MAX_SAFE_STRESS_FACTOR;

                  return (
                    <tr
                      key={run.id}
                      className={`align-middle transition-colors duration-150 ${
                        isLoaded
                          ? "bg-[var(--accent-soft)]"
                          : "hover:bg-[var(--surface-page)]/70"
                      }`}
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <span
                            translate="no"
                            title={run.id}
                            className="font-mono-tabular font-medium text-[var(--accent)]"
                          >
                            {formatShortId(run.id, "SIM")}
                          </span>
                          <StatusBadge
                            label={run.passed_threshold ? "Pass" : "Fail"}
                            tone={run.passed_threshold ? "emerald" : "crimson"}
                          />
                        </div>
                      </td>

                      <td className="px-3.5 py-3 font-mono-tabular text-[var(--text-secondary)] whitespace-nowrap">
                        {formatInteger(run.muzzle_velocity_mps)} m/s ·{" "}
                        {formatInteger(run.projectile_mass_g)} g ·{" "}
                        {run.launch_angle_deg}° · Cd {run.drag_coefficient}
                      </td>

                      <td className="px-3.5 py-3 text-right font-mono-tabular font-medium text-[var(--text-primary)] whitespace-nowrap">
                        {formatInteger(run.effective_range_m)} m
                      </td>

                      <td
                        className={`px-3.5 py-3 text-right font-mono-tabular whitespace-nowrap ${
                          overPressure
                            ? "font-medium text-[var(--status-fail)]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {formatDecimal(run.chamber_pressure_mpa, 1)} MPa
                      </td>

                      <td
                        className={`px-3.5 py-3 text-right font-mono-tabular whitespace-nowrap ${
                          overStress
                            ? "font-medium text-[var(--status-fail)]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {formatDecimal(run.structural_stress_factor, 2)}
                      </td>

                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <Button
                          variant={isLoaded ? "ghost" : "secondary"}
                          size="sm"
                          aria-pressed={isLoaded}
                          onClick={() => loadHistoryRun(run)}
                        >
                          {isLoaded ? "Loaded" : "Load"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
