// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Live-Fire Range Simulation Math
// ----------------------------------------------------------------------------
// Pure, Three.js-free helpers shared by the WebGL 3D Range Cam, the Canvas 2D
// fallback, and the Recharts oscilloscope sweep cursor.
// ============================================================================

import type { LiveFireTelemetryPoint } from "@/types/ieds";
import {
  AS9100_MAX_DISPERSION_MOA,
  AS9100_MAX_PEAK_PRESSURE_MPA,
} from "@/lib/live-fire-telemetry";

export type RangeRigVariant = "railgun" | "missile_pod" | "cannon" | "artillery";

export type RangeCameraView = "bay" | "front" | "target";

export type RangePropulsion = "electromagnetic" | "propellant";

export type ReplayPhase = "in_bore" | "flight" | "impact";

export const PLATE_HALF_MOA = 1.35;
export const TOLERANCE_RING_RADIUS_MOA = AS9100_MAX_DISPERSION_MOA / 2; // 0.625 MOA radius = 1.25 MOA diameter

export const REPLAY_TIMELINE = {
  inBoreMs: 1200,
  indoorFlightMs: 450,
  indoorImpactStartMs: 1650,
  indoorImpactWindowMs: 850,
  indoorTotalMs: 3000,
  artilleryFlightMs: 1550,
  artilleryImpactStartMs: 2750,
  artilleryImpactWindowMs: 700,
  artilleryDetonationMs: 320,
  artilleryTotalMs: 3800,
  artilleryRangeKm: 24.0,
  muzzleFlashMs: 140,
  impactStaggerMs: 35,
  gate1FlightT: 0.34,
  gate2FlightT: 0.68,
} as const;

export const RANGE_SCOPE_COLORS = {
  bg: "#0B0D14",
  concreteFloor: "#1A1E26",
  concreteWall: "#2A303C",
  concreteRib: "#232934",
  earthFloor: "#171B22",
  earthBerm: "#232832",
  earthPad: "#272E3B",
  steelDark: "#2E3542",
  steelGunmetal: "#3B424D",
  oliveDrab: "#4A5240",
  plateBase: "#CBD5E1",
  plateRing: "#475569",
  amber: "#F5B942",
  cyan: "#38BDF8",
  crimson: "#E5484D",
  emerald: "#4CC38A",
  scorchNominal: "#111827",
} as const;

export interface PropulsionPalette {
  core: string;
  outer: string;
  chamberGlow: string;
  lightBounce: string;
  smoke: string;
}

export const RANGE_PROPULSION_COLORS: Record<RangePropulsion, PropulsionPalette> = {
  electromagnetic: {
    core: "#BAE6FD",
    outer: "#38BDF8",
    chamberGlow: "#38BDF8",
    lightBounce: "#38BDF8",
    smoke: "#64748B",
  },
  propellant: {
    core: "#FEF08A",
    outer: "#FB923C",
    chamberGlow: "#F59E0B",
    lightBounce: "#FB923C",
    smoke: "#5A5752",
  },
};

export const RIG_VARIANT_DESCRIPTIONS: Record<RangeRigVariant, string> = {
  railgun: "twin-rail naval railgun stand",
  missile_pod: "finned missile test pod",
  cannon: "direct-fire kinetic test breech",
  artillery: "elevated 155mm artillery howitzer",
};

export interface OrdnanceSpec {
  caliberMm: number;
  massGrams: number;
}

/**
 * Resolves the active blueprint caliber and projectile mass for a contract,
 * applying domain-accurate defaults when a contract has no blueprint yet.
 */
export function resolveContractOrdnanceSpec(
  contractNumber: string,
  caliberMm?: number | null,
  projectileMassG?: number | null
): OrdnanceSpec {
  const upper = contractNumber.trim().toUpperCase();
  let defaultCaliber = 40;
  let defaultMass = 900;

  if (upper.startsWith("W56HZV")) {
    defaultCaliber = 155;
    defaultMass = 43200;
  } else if (upper.startsWith("LM-ORD")) {
    defaultCaliber = 155;
    defaultMass = 11850;
  } else if (upper.startsWith("N00024")) {
    defaultCaliber = 127;
    defaultMass = 3400;
  } else if (upper.startsWith("HR0011")) {
    defaultCaliber = 120;
    defaultMass = 8640;
  } else if (upper.startsWith("ATL-RES")) {
    defaultCaliber = 30;
    defaultMass = 350;
  }

  const resolvedCaliber =
    typeof caliberMm === "number" && Number.isFinite(caliberMm) && caliberMm > 0
      ? caliberMm
      : defaultCaliber;
  const resolvedMass =
    typeof projectileMassG === "number" &&
    Number.isFinite(projectileMassG) &&
    projectileMassG > 0
      ? projectileMassG
      : defaultMass;

  return {
    caliberMm: resolvedCaliber,
    massGrams: resolvedMass,
  };
}

/**
 * Maps contract + caliber to one of 4 rig variants.
 * N00024* (railgun) and LM-ORD* (missile_pod) are matched BEFORE the >= 150 mm
 * indirect-fire artillery check so 155 mm GMLRS always stays on missile_pod.
 */
export function resolveRangeRigVariant(
  contractNumber: string,
  caliberMm?: number | null
): RangeRigVariant {
  const upper = contractNumber.trim().toUpperCase();
  if (upper.startsWith("N00024")) return "railgun";
  if (upper.startsWith("LM-ORD")) return "missile_pod";
  if (upper.startsWith("W56HZV")) return "artillery";
  if (typeof caliberMm === "number" && Number.isFinite(caliberMm) && caliberMm >= 150) {
    return "artillery";
  }
  return "cannon";
}

export function resolveRangePropulsion(variant: RangeRigVariant): RangePropulsion {
  return variant === "railgun" ? "electromagnetic" : "propellant";
}

export interface CaliberScaleProfile {
  /** Normalized caliber factor [0..1] across 20 mm -> 155 mm. */
  caliberFactor: number;
  /** Normalized logarithmic mass factor [0..1] across 200 g -> 45,000 g. */
  massFactor: number;
  /** Combined mechanical impulse / bulk factor [0..1]. */
  heaviness: number;
  /** Barrel / tube radial thickness multiplier (0.58 .. 1.20). */
  barrelRadiusScale: number;
  /** Barrel / tube length multiplier (0.78 .. 1.14). */
  barrelLengthScale: number;
  /** Breech & muzzle-brake bulk multiplier (0.74 .. 1.16). */
  breechBulkScale: number;
  /** Tracer / projectile size multiplier (0.65 .. 1.30). */
  tracerScale: number;
  /** World-unit recoil stroke distance (0.18 .. 0.62). */
  recoilStroke: number;
  /** Hydraulic recoil return duration in ms (480 .. 1450). */
  recoilRecoveryMs: number;
  /** Muzzle flash & detonation burst scale (0.62 .. 1.34). */
  muzzleBlastScale: number;
  /** Active smoke cubes drawn from the pre-allocated 16-cube pool (6 .. 16). */
  activeSmokeCount: number;
  /** Smoke cube scale multiplier (0.68 .. 1.24). */
  smokeCubeScale: number;
  /** Impact scorch / crater disc diameter scale (0.68 .. 1.24). */
  impactRadiusScale: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function computeCaliberScale(
  caliberMm: number,
  massGrams: number
): CaliberScaleProfile {
  const calT = clamp01((caliberMm - 20) / (155 - 20));
  const minLog = Math.log10(200);
  const maxLog = Math.log10(45000);
  const massT = clamp01(
    (Math.log10(Math.max(200, massGrams)) - minLog) / (maxLog - minLog)
  );
  const heaviness = clamp01(0.55 * calT + 0.45 * massT);

  return {
    caliberFactor: calT,
    massFactor: massT,
    heaviness,
    barrelRadiusScale: 0.58 + calT * 0.62,
    barrelLengthScale: 0.78 + calT * 0.36,
    breechBulkScale: 0.74 + heaviness * 0.42,
    tracerScale: 0.65 + calT * 0.65,
    recoilStroke: 0.18 + heaviness * 0.44,
    recoilRecoveryMs: Math.round(480 + heaviness * 970),
    muzzleBlastScale: 0.62 + heaviness * 0.72,
    activeSmokeCount: Math.round(6 + heaviness * 10),
    smokeCubeScale: 0.68 + heaviness * 0.56,
    impactRadiusScale: 0.68 + calT * 0.56,
  };
}

export function formatCaliberMm(caliberMm: number): string {
  const rounded = Math.round(caliberMm * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded} mm` : `${rounded.toFixed(1)} mm`;
}

export function formatProjectileMass(massGrams: number): string {
  if (massGrams >= 1000) {
    const kg = massGrams / 1000;
    return `${kg.toFixed(1)} kg`;
  }
  return `${Math.round(massGrams)} g`;
}

/** Deterministic FNV-1a 32-bit string hash. */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Fast deterministic PRNG returning values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ImpactPoint {
  /** Horizontal offset on witness plate / impact pad in MOA units (center = 0). */
  xMoa: number;
  /** Vertical / downrange offset in MOA units (center = 0). */
  yMoa: number;
  /** Radial distance from center in MOA units. */
  radiusMoa: number;
  /** True when the impact lies outside the AS9100 1.25 MOA tolerance ring. */
  outsideTolerance: boolean;
}

/**
 * Generates a deterministic witness-plate / impact-pad shot group whose extreme
 * spread matches `dispersionMoa`. Capped at `maxImpacts` (default 24) markers.
 */
export function computeImpactPattern(opts: {
  testId: string;
  dispersionMoa: number;
  roundsFired: number;
  maxImpacts?: number;
}): ImpactPoint[] {
  const maxImpacts = opts.maxImpacts ?? 24;
  const count = Math.min(maxImpacts, Math.max(5, Math.round(opts.roundsFired || 10)));
  const spread = Math.max(0.12, opts.dispersionMoa || 0.45);
  const rand = mulberry32(hashSeed(`${opts.testId}:${spread.toFixed(3)}:${count}`));

  const raw: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const u1 = Math.max(1e-6, rand());
    const u2 = rand();
    const r = Math.sqrt(-2 * Math.log(u1));
    const theta = 2 * Math.PI * u2;
    raw.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
  }

  let meanX = 0;
  let meanY = 0;
  for (const p of raw) {
    meanX += p.x;
    meanY += p.y;
  }
  meanX /= count;
  meanY /= count;
  for (const p of raw) {
    p.x -= meanX;
    p.y -= meanY;
  }

  let maxPair = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const d = Math.hypot(raw[i].x - raw[j].x, raw[i].y - raw[j].y);
      if (d > maxPair) maxPair = d;
    }
  }
  const normScale = maxPair > 1e-6 ? spread / maxPair : 1;

  const isPassGroup = spread <= AS9100_MAX_DISPERSION_MOA;
  const maxAllowedRadius = isPassGroup
    ? TOLERANCE_RING_RADIUS_MOA * 0.94
    : PLATE_HALF_MOA * 0.92;
  const biasMag = isPassGroup ? Math.min(0.05, spread * 0.08) : 0.08;
  const biasAngle = rand() * Math.PI * 2;
  const biasX = Math.cos(biasAngle) * biasMag;
  const biasY = Math.sin(biasAngle) * biasMag;

  const impacts: ImpactPoint[] = raw.map((p) => {
    let xMoa = p.x * normScale + biasX;
    let yMoa = p.y * normScale + biasY;
    let radiusMoa = Math.hypot(xMoa, yMoa);
    if (radiusMoa > maxAllowedRadius && radiusMoa > 1e-6) {
      const clamp = maxAllowedRadius / radiusMoa;
      xMoa *= clamp;
      yMoa *= clamp;
      radiusMoa = maxAllowedRadius;
    }
    return {
      xMoa,
      yMoa,
      radiusMoa,
      outsideTolerance: !isPassGroup && radiusMoa > TOLERANCE_RING_RADIUS_MOA,
    };
  });

  impacts.sort((a, b) => a.radiusMoa - b.radiusMoa);
  return impacts;
}

export function getTelemetryDurationMs(series: LiveFireTelemetryPoint[]): number {
  if (!series || series.length === 0) return 8;
  const last = series[series.length - 1]?.t_ms;
  return typeof last === "number" && Number.isFinite(last) && last > 0 ? last : 8;
}

export function sampleTelemetry(
  series: LiveFireTelemetryPoint[],
  tMs: number
): { pressure: number; velocity: number } {
  if (!series || series.length === 0) {
    return { pressure: 0, velocity: 0 };
  }
  if (tMs <= series[0].t_ms) {
    return {
      pressure: series[0].pressure_mpa,
      velocity: series[0].velocity_mps,
    };
  }
  const last = series[series.length - 1];
  if (tMs >= last.t_ms) {
    return { pressure: last.pressure_mpa, velocity: last.velocity_mps };
  }
  for (let i = 0; i < series.length - 1; i++) {
    const a = series[i];
    const b = series[i + 1];
    if (tMs >= a.t_ms && tMs <= b.t_ms) {
      const span = b.t_ms - a.t_ms;
      const frac = span > 1e-6 ? (tMs - a.t_ms) / span : 0;
      return {
        pressure: a.pressure_mpa + (b.pressure_mpa - a.pressure_mpa) * frac,
        velocity: a.velocity_mps + (b.velocity_mps - a.velocity_mps) * frac,
      };
    }
  }
  return { pressure: last.pressure_mpa, velocity: last.velocity_mps };
}

export function findPressureLimitCrossingMs(
  series: LiveFireTelemetryPoint[],
  limit = AS9100_MAX_PEAK_PRESSURE_MPA
): number | null {
  if (!series || series.length === 0) return null;
  if (series[0].pressure_mpa > limit) return series[0].t_ms;
  for (let i = 0; i < series.length - 1; i++) {
    const a = series[i];
    const b = series[i + 1];
    if (a.pressure_mpa <= limit && b.pressure_mpa > limit) {
      const dp = b.pressure_mpa - a.pressure_mpa;
      const frac = dp > 1e-6 ? (limit - a.pressure_mpa) / dp : 0;
      return a.t_ms + (b.t_ms - a.t_ms) * frac;
    }
  }
  return null;
}

export interface ReplayFrameState {
  /** Current semantic replay phase for footer status readout. */
  phase: ReplayPhase;
  /** Telemetry timestamp for the Recharts sweep ReferenceLine (null once settled/in arc). */
  sweepTMs: number | null;
  /** Instantaneous interpolated chamber pressure (MPa). */
  pressureMpa: number;
  /** Instantaneous interpolated bore / projectile velocity (m/s). */
  velocityMps: number;
  /** 0..1 normalized chamber glow intensity driven by pressure. */
  chamberGlow: number;
  /** 0..1 normalized recoil kickback along firing axis. */
  recoilAmount: number;
  /** 0..1 muzzle flash intensity (active right at exit ~1200ms). */
  muzzleFlash: number;
  /** null when not in flight, otherwise 0..1 from muzzle to witness plate / impact pad. */
  flightProgress: number | null;
  /** Simulated downrange distance in km during artillery flight/impact (null indoors or in-bore). */
  downrangeKm: number | null;
  /** 0..1 chronograph gate 1 / 2 sensor curtain brightening (indoor bays). */
  gate1Boost: number;
  gate2Boost: number;
  /** 0..1 downrange artillery shell detonation fireball (artillery mode only). */
  detonationFlash: number;
  /** Seconds elapsed since downrange shell impact for dust/smoke ring expansion. */
  dustElapsedSec: number;
  /** Number of witness-plate / impact-pad craters revealed so far. */
  visibleImpacts: number;
  /** 0..1 crimson chamber-overpressure flash triggered at exact 580 MPa crossing. */
  overpressureFlash: number;
  /** 0..1 beacon sweep envelope (active strictly during a failed replay). */
  beaconEnvelope: number;
  /** Seconds elapsed since muzzle exit for propellant smoke burst. */
  smokeElapsedSec: number;
  /** True when the replay sequence has finished. */
  done: boolean;
}

export function evaluateReplayFrame(
  elapsedMs: number,
  opts: {
    series: LiveFireTelemetryPoint[];
    totalImpacts: number;
    as9100Pass: boolean;
    peakPressureMpa: number;
    meanVelocityMps: number;
    pressureCrossingTMs: number | null;
    isArtillery: boolean;
    recoilRecoveryMs: number;
  }
): ReplayFrameState {
  const {
    inBoreMs,
    indoorFlightMs,
    indoorImpactStartMs,
    indoorImpactWindowMs,
    indoorTotalMs,
    artilleryFlightMs,
    artilleryImpactStartMs,
    artilleryImpactWindowMs,
    artilleryDetonationMs,
    artilleryTotalMs,
    artilleryRangeKm,
    muzzleFlashMs,
    impactStaggerMs,
    gate1FlightT,
    gate2FlightT,
  } = REPLAY_TIMELINE;

  const flightMs = opts.isArtillery ? artilleryFlightMs : indoorFlightMs;
  const impactStartMs = opts.isArtillery
    ? artilleryImpactStartMs
    : indoorImpactStartMs;
  const impactWindowMs = opts.isArtillery
    ? artilleryImpactWindowMs
    : indoorImpactWindowMs;
  const totalMs = opts.isArtillery ? artilleryTotalMs : indoorTotalMs;

  const tMax = getTelemetryDurationMs(opts.series);
  const done = elapsedMs >= totalMs;
  const clampedMs = Math.min(elapsedMs, totalMs);

  const phase: ReplayPhase =
    clampedMs <= inBoreMs
      ? "in_bore"
      : clampedMs < impactStartMs
        ? "flight"
        : "impact";

  // Phase 1: In-bore sweep (0 -> 1200ms maps linearly to 0 -> tMax ms)
  const inBoreFrac = clamp01(clampedMs / inBoreMs);
  const telemetryTMs = inBoreFrac * tMax;
  const sampled = sampleTelemetry(opts.series, telemetryTMs);
  const maxVel = Math.max(1, opts.meanVelocityMps);
  const maxPress = Math.max(AS9100_MAX_PEAK_PRESSURE_MPA, opts.peakPressureMpa, 1);

  // Sweep cursor tracks in-bore 0..tMax, holds briefly at exit (140ms), then clears cleanly
  const sweepTMs =
    clampedMs <= inBoreMs
      ? telemetryTMs
      : clampedMs <= inBoreMs + 140
        ? tMax
        : null;

  // Chamber glow tracks pressure curve during in-bore sweep, then cools
  const chamberGlow =
    clampedMs <= inBoreMs
      ? clamp01(sampled.pressure / maxPress)
      : clamp01(1 - (clampedMs - inBoreMs) / 520) * 0.48;

  // Caliber/mass-driven hydraulic recoil kick & recovery
  let recoilAmount = 0;
  const kickPeakMs = 110;
  const recoveryMs = Math.max(380, opts.recoilRecoveryMs);
  if (clampedMs <= inBoreMs) {
    recoilAmount = clamp01(sampled.velocity / maxVel) * 0.84;
  } else if (clampedMs <= inBoreMs + kickPeakMs) {
    const kickT = (clampedMs - inBoreMs) / kickPeakMs;
    recoilAmount = 0.84 + 0.16 * Math.sin(kickT * Math.PI * 0.5);
  } else {
    const returnT = clamp01((clampedMs - (inBoreMs + kickPeakMs)) / recoveryMs);
    recoilAmount = Math.pow(1 - returnT, 3);
  }

  // Muzzle flash bursts at exit
  const flashElapsed = clampedMs - inBoreMs;
  const muzzleFlash =
    flashElapsed >= 0 && flashElapsed <= muzzleFlashMs
      ? Math.sin((flashElapsed / muzzleFlashMs) * Math.PI)
      : 0;

  // Flight progress (indoor direct tracer OR outdoor parabolic artillery shell)
  const flightElapsed = clampedMs - inBoreMs;
  const flightProgress =
    flightElapsed >= 0 && flightElapsed <= flightMs
      ? clamp01(flightElapsed / flightMs)
      : null;

  // Indoor chronograph gate curtain pulses
  const gate1Boost =
    !opts.isArtillery && flightProgress !== null
      ? clamp01(1 - Math.abs(flightProgress - gate1FlightT) / 0.14)
      : 0;
  const gate2Boost =
    !opts.isArtillery && flightProgress !== null
      ? clamp01(1 - Math.abs(flightProgress - gate2FlightT) / 0.14)
      : 0;

  // Artillery downrange detonation fireball & dust ring expansion
  const impactElapsed = clampedMs - impactStartMs;
  const detonationFlash =
    opts.isArtillery && impactElapsed >= 0 && impactElapsed <= artilleryDetonationMs
      ? Math.sin((impactElapsed / artilleryDetonationMs) * Math.PI)
      : 0;
  const dustElapsedSec =
    opts.isArtillery && impactElapsed > 0 ? impactElapsed / 1000 : 0;

  // Witness-plate / impact-pad impact accumulation
  let visibleImpacts = 0;
  if (clampedMs >= impactStartMs && opts.totalImpacts > 0) {
    const step = Math.min(
      impactStaggerMs,
      opts.totalImpacts > 1 ? impactWindowMs / (opts.totalImpacts - 1) : impactStaggerMs
    );
    visibleImpacts = Math.min(
      opts.totalImpacts,
      1 + Math.floor((clampedMs - impactStartMs) / Math.max(1, step))
    );
  }

  // Crimson overpressure flash triggers at exact 580 MPa crossing (or on impact if dispersion-only fail)
  let overpressureFlash = 0;
  if (!opts.as9100Pass) {
    const triggerMs =
      opts.pressureCrossingTMs !== null
        ? (opts.pressureCrossingTMs / tMax) * inBoreMs
        : impactStartMs;
    const sinceTrigger = clampedMs - triggerMs;
    if (sinceTrigger >= 0 && sinceTrigger <= 650) {
      overpressureFlash = Math.pow(1 - sinceTrigger / 650, 1.5);
    }
  }

  // Crimson warning beacon runs strictly during a failed replay and fades cleanly to 0
  let beaconEnvelope = 0;
  if (!opts.as9100Pass && !done) {
    const rampIn = clamp01(clampedMs / 180);
    const rampOut = clamp01((totalMs - clampedMs) / 360);
    beaconEnvelope = Math.min(rampIn, rampOut);
  }

  const smokeElapsedSec = Math.max(0, (clampedMs - inBoreMs) / 1000);

  // Simulated downrange distance (0 -> 24.0 km) during artillery ballistic arc
  const downrangeKm = !opts.isArtillery
    ? null
    : phase === "flight" && flightProgress !== null
      ? Math.round(flightProgress * artilleryRangeKm * 10) / 10
      : phase === "impact"
        ? artilleryRangeKm
        : null;

  return {
    phase,
    sweepTMs,
    pressureMpa: sampled.pressure,
    velocityMps: phase === "in_bore" ? sampled.velocity : opts.meanVelocityMps,
    chamberGlow,
    recoilAmount,
    muzzleFlash,
    flightProgress,
    downrangeKm,
    gate1Boost,
    gate2Boost,
    detonationFlash,
    dustElapsedSec,
    visibleImpacts,
    overpressureFlash,
    beaconEnvelope,
    smokeElapsedSec,
    done,
  };
}

/** Generate clean integer millisecond ticks for numeric Recharts XAxis (0..ceil(tMax)). */
export function buildMsAxisTicks(tMax: number): number[] {
  const ceilMax = Math.max(8, Math.ceil(tMax));
  const step = ceilMax <= 10 ? 1 : Math.ceil(ceilMax / 8);
  const ticks: number[] = [];
  for (let t = 0; t <= ceilMax; t += step) {
    ticks.push(t);
  }
  return ticks;
}
