// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — 2D Aerodynamic Ballistics Solver
// ----------------------------------------------------------------------------
// Deterministic RK2 (midpoint) projectile trajectory solver incorporating
// quadratic aerodynamic drag, muzzle kinetic energy, chamber pressure, and
// structural stress utilization ratio (<= 1.00 = SAFE / PASS).
// ============================================================================

import type { BallisticTrajectoryPoint } from "@/types/ieds";

export const MAX_SAFE_CHAMBER_PRESSURE_MPA = 620;
export const MAX_SAFE_STRESS_FACTOR = 1.0;

export interface BallisticSimParams {
  muzzle_velocity_mps: number; // 300 - 1800 m/s
  projectile_mass_g: number; // 5 - 500 g
  launch_angle_deg: number; // 1 - 45 deg
  drag_coefficient: number; // 0.15 - 0.55
}

export interface BallisticSimOutput {
  points: BallisticTrajectoryPoint[];
  effective_range_m: number;
  apex_height_m: number;
  flight_time_s: number;
  muzzle_energy_j: number;
  chamber_pressure_mpa: number;
  structural_stress_factor: number;
  passed_threshold: boolean;
  failure_reasons: string[];
}

const AIR_DENSITY_KG_M3 = 1.225;
const GRAVITY_MPS2 = 9.80665;
const EFFECTIVE_MATERIAL_DENSITY_KG_M3 = 8500; // Steel / Tungsten ordnance baseline

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function computeBallisticSimulation(
  raw: BallisticSimParams
): BallisticSimOutput {
  const v0 = clamp(raw.muzzle_velocity_mps, 300, 1800);
  const mass_g = clamp(raw.projectile_mass_g, 5, 500);
  const angle_deg = clamp(raw.launch_angle_deg, 1, 45);
  const cd = clamp(raw.drag_coefficient, 0.15, 0.55);

  const mass_kg = mass_g / 1000;
  const rad = (angle_deg * Math.PI) / 180;

  // Derive realistic projectile cross-sectional area from mass (aspect ratio ~4:1)
  // so sectional density scales naturally with m^(1/3) across 5g–500g projectiles.
  const radius_m = Math.cbrt(
    mass_kg / (4 * Math.PI * EFFECTIVE_MATERIAL_DENSITY_KG_M3)
  );
  const area_m2 = Math.PI * radius_m * radius_m;
  const dragConst = (AIR_DENSITY_KG_M3 * cd * area_m2) / (2 * mass_kg);

  // Interior ballistics & structural load metrics
  const muzzle_energy_j = Math.round(0.5 * mass_kg * v0 * v0);
  const chamber_pressure_mpa =
    Math.round(
      (85 + 0.000165 * v0 * v0 + 0.28 * mass_g * (v0 / 1000)) * 10
    ) / 10;

  // Utilization ratio against Maraging Steel 300 / Ti-6Al-4V chamber yield threshold
  const structural_stress_factor =
    Math.round(
      ((chamber_pressure_mpa / MAX_SAFE_CHAMBER_PRESSURE_MPA) * 0.92 +
        Math.pow(v0 / 2200, 2) * 0.14) *
        100
    ) / 100;

  const failure_reasons: string[] = [];
  if (structural_stress_factor > MAX_SAFE_STRESS_FACTOR) {
    failure_reasons.push(
      `Structural stress ratio ${structural_stress_factor.toFixed(2)} exceeds 1.00 yield limit`
    );
  }
  if (chamber_pressure_mpa > MAX_SAFE_CHAMBER_PRESSURE_MPA) {
    failure_reasons.push(
      `Chamber pressure ${chamber_pressure_mpa.toFixed(1)} MPa exceeds ${MAX_SAFE_CHAMBER_PRESSURE_MPA} MPa safe cap`
    );
  }
  const passed_threshold = failure_reasons.length === 0;

  // RK2 midpoint numerical integration for 2D projectile trajectory with quadratic drag
  let x = 0;
  let y = 0;
  let vx = v0 * Math.cos(rad);
  let vy = v0 * Math.sin(rad);
  let t = 0;
  let apex = 0;

  const dt = 0.025;
  const maxSteps = 5000;

  const trace: BallisticTrajectoryPoint[] = [
    {
      distance_m: 0,
      altitude_m: 0,
      velocity_mps: Math.round(v0),
      t_s: 0,
    },
  ];

  for (let step = 0; step < maxSteps; step++) {
    const speed = Math.hypot(vx, vy);
    const ax = -dragConst * speed * vx;
    const ay = -GRAVITY_MPS2 - dragConst * speed * vy;

    // Midpoint velocity
    const vxMid = vx + 0.5 * ax * dt;
    const vyMid = vy + 0.5 * ay * dt;
    const speedMid = Math.hypot(vxMid, vyMid);
    const axMid = -dragConst * speedMid * vxMid;
    const ayMid = -GRAVITY_MPS2 - dragConst * speedMid * vyMid;

    const nextX = x + vxMid * dt;
    const nextY = y + vyMid * dt;
    const nextVx = vx + axMid * dt;
    const nextVy = vy + ayMid * dt;
    const nextT = t + dt;

    if (nextY > apex) {
      apex = nextY;
    }

    if (nextY <= 0 && step > 0) {
      // Interpolate exact ground impact (y = 0)
      const frac = y / (y - nextY);
      const impactX = x + (nextX - x) * frac;
      const impactT = t + dt * frac;
      const impactSpeed = Math.hypot(
        vx + (nextVx - vx) * frac,
        vy + (nextVy - vy) * frac
      );
      trace.push({
        distance_m: Math.round(impactX),
        altitude_m: 0,
        velocity_mps: Math.round(impactSpeed),
        t_s: Math.round(impactT * 100) / 100,
      });
      x = impactX;
      t = impactT;
      break;
    }

    x = nextX;
    y = nextY;
    vx = nextVx;
    vy = nextVy;
    t = nextT;

    trace.push({
      distance_m: Math.round(x),
      altitude_m: Math.max(0, Math.round(y)),
      velocity_mps: Math.round(Math.hypot(vx, vy)),
      t_s: Math.round(t * 100) / 100,
    });
  }

  // Downsample smoothly to ~42 points for crisp Recharts plotting & lean JSON storage
  const targetCount = 42;
  let sampled: BallisticTrajectoryPoint[] = trace;
  if (trace.length > targetCount) {
    sampled = [];
    for (let i = 0; i < targetCount - 1; i++) {
      const idx = Math.floor((i * (trace.length - 1)) / (targetCount - 1));
      sampled.push(trace[idx]);
    }
    sampled.push(trace[trace.length - 1]);
  }

  return {
    points: sampled,
    effective_range_m: Math.round(x),
    apex_height_m: Math.round(apex),
    flight_time_s: Math.round(t * 100) / 100,
    muzzle_energy_j,
    chamber_pressure_mpa,
    structural_stress_factor,
    passed_threshold,
    failure_reasons,
  };
}
