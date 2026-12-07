// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Live-Fire Chamber Telemetry
// ----------------------------------------------------------------------------
// Generates 32-point interior ballistics pressure & velocity waveforms for
// RIG-BAL-01 and evaluates strict AS9100D acceptance tolerances.
// ============================================================================

import type { LiveFireTelemetryPoint } from "@/types/ieds";

export const AS9100_MAX_PEAK_PRESSURE_MPA = 580;
export const AS9100_MAX_DISPERSION_MOA = 1.25;
export const AS9100_MIN_VELOCITY_MPS = 750;
export const AS9100_MAX_VELOCITY_MPS = 1850;

export interface LiveFireGenerationParams {
  rounds_fired: number;
  inject_fault: boolean;
  seed_offset: number;
  target_velocity_mps?: number;
}

export interface LiveFireGenerationResult {
  mean_velocity_mps: number;
  peak_pressure_mpa: number;
  dispersion_moa: number;
  as9100_pass: boolean;
  failure_reasons: string[];
  telemetry_series_json: LiveFireTelemetryPoint[];
}

export function generateLiveFireTelemetry(
  params: LiveFireGenerationParams
): LiveFireGenerationResult {
  const jitterA = ((params.seed_offset * 37) % 100) / 100; // 0.00 - 0.99
  const jitterB = ((params.seed_offset * 53 + 17) % 100) / 100;

  const nominalVelocity = params.target_velocity_mps ?? 930;

  const peakPressure = params.inject_fault
    ? Math.round((632 + jitterA * 48) * 10) / 10 // 632 - 680 MPa (> 580 cap)
    : Math.round((392 + jitterA * 56) * 10) / 10; // 392 - 448 MPa (<= 580 cap)

  const meanVelocity = params.inject_fault
    ? Math.round((nominalVelocity * (0.91 + jitterB * 0.04)) * 10) / 10
    : Math.round((nominalVelocity + (jitterB - 0.5) * 18) * 10) / 10;

  const dispersionMoa = params.inject_fault
    ? Math.round((1.82 + jitterB * 0.52) * 100) / 100 // 1.82 - 2.34 MOA (> 1.25)
    : Math.round((0.34 + jitterA * 0.34) * 100) / 100; // 0.34 - 0.68 MOA (<= 1.25)

  // Generate 32-point chamber pressure & in-bore velocity waveform (0.00 ms to 7.75 ms)
  const sampleCount = 32;
  const dtMs = 0.25;
  const peakTimeMs = params.inject_fault ? 2.25 : 2.75;

  const rawPressures: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i * dtMs;
    if (i === 0) {
      rawPressures.push(12);
      continue;
    }
    const ratio = t / peakTimeMs;
    const gammaShape = Math.pow(ratio, 2) * Math.exp(2 * (1 - ratio));
    const microRipple = Math.sin(i * 1.45 + params.seed_offset) * (params.inject_fault ? 14 : 3.2);
    const p = Math.max(14, Math.round((12 + (peakPressure - 12) * gammaShape + microRipple) * 10) / 10);
    rawPressures.push(p);
  }

  // Normalize exact peak so plotted peak equals reported peak_pressure_mpa
  const maxRaw = Math.max(...rawPressures);
  const scale = maxRaw > 0 ? peakPressure / maxRaw : 1;
  const scaledPressures = rawPressures.map((p, idx) =>
    idx === 0 ? 12 : Math.round(p * scale * 10) / 10
  );

  // Integrate bore pressure into monotonically rising projectile velocity curve
  const cumulativeImpulse: number[] = [];
  let acc = 0;
  for (let i = 0; i < sampleCount; i++) {
    if (i > 0) {
      acc += (scaledPressures[i - 1] + scaledPressures[i]) * 0.5;
    }
    cumulativeImpulse.push(acc);
  }
  const totalImpulse = cumulativeImpulse[cumulativeImpulse.length - 1] || 1;

  const telemetry_series_json: LiveFireTelemetryPoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t_ms = Math.round(i * dtMs * 100) / 100;
    const velocity_mps =
      i === 0
        ? 0
        : Math.round((cumulativeImpulse[i] / totalImpulse) * meanVelocity * 10) /
          10;
    telemetry_series_json.push({
      t_ms,
      pressure_mpa: scaledPressures[i],
      velocity_mps,
    });
  }

  const failure_reasons: string[] = [];
  if (peakPressure > AS9100_MAX_PEAK_PRESSURE_MPA) {
    failure_reasons.push(
      `Peak chamber pressure ${peakPressure.toFixed(1)} MPa exceeds AS9100 limit (${AS9100_MAX_PEAK_PRESSURE_MPA} MPa)`
    );
  }
  if (dispersionMoa > AS9100_MAX_DISPERSION_MOA) {
    failure_reasons.push(
      `Dispersion ${dispersionMoa.toFixed(2)} MOA exceeds AS9100 tolerance (${AS9100_MAX_DISPERSION_MOA} MOA)`
    );
  }
  if (
    meanVelocity < AS9100_MIN_VELOCITY_MPS ||
    meanVelocity > AS9100_MAX_VELOCITY_MPS
  ) {
    failure_reasons.push(
      `Mean velocity ${meanVelocity.toFixed(1)} m/s outside spec [${AS9100_MIN_VELOCITY_MPS}–${AS9100_MAX_VELOCITY_MPS} m/s]`
    );
  }

  return {
    mean_velocity_mps: meanVelocity,
    peak_pressure_mpa: peakPressure,
    dispersion_moa: dispersionMoa,
    as9100_pass: failure_reasons.length === 0,
    failure_reasons,
    telemetry_series_json,
  };
}
