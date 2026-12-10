// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Canvas 2D Pixelated Fallback
// ----------------------------------------------------------------------------
// Zero Three.js dependency. Renders either Indoor Bay Alpha or the Outdoor
// Artillery Proving Ground with propulsion-matched accents and MOA impacts
// whenever WebGL2 is unavailable or lost.
// ============================================================================

import {
  PLATE_HALF_MOA,
  RANGE_PROPULSION_COLORS,
  RANGE_SCOPE_COLORS,
  TOLERANCE_RING_RADIUS_MOA,
  computeCaliberScale,
  resolveRangePropulsion,
  type ImpactPoint,
  type RangeRigVariant,
} from "@/lib/live-fire-range";

export interface Fallback2DParams {
  variant: RangeRigVariant;
  caliberMm: number;
  massGrams: number;
  impacts: ImpactPoint[];
  failed: boolean;
  /** Optional 0..1 opacity for gentle reduced-motion fade or full static (1). */
  impactAlpha?: number;
}

export function drawRangeFallback2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: Fallback2DParams
): void {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  ctx.imageSmoothingEnabled = false;

  const propulsion = resolveRangePropulsion(params.variant);
  const propColors = RANGE_PROPULSION_COLORS[propulsion];
  const scale = computeCaliberScale(params.caliberMm, params.massGrams);

  // Obsidian twilight background
  ctx.fillStyle = RANGE_SCOPE_COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  if (params.variant === "artillery") {
    // Extended Outdoor Proving Ground twilight terrain floor
    ctx.fillStyle = RANGE_SCOPE_COLORS.earthFloor;
    ctx.fillRect(0, Math.round(h * 0.56), w, Math.round(h * 0.44));

    // Distant horizon berm undulations & 4 range stakes (5/10/15/20 km)
    ctx.fillStyle = RANGE_SCOPE_COLORS.earthBerm;
    ctx.fillRect(0, Math.round(h * 0.52), Math.round(w * 0.68), Math.round(h * 0.06));
    for (const frac of [0.24, 0.35, 0.47, 0.58]) {
      const sx = Math.round(w * frac);
      ctx.fillStyle = RANGE_SCOPE_COLORS.steelGunmetal;
      ctx.fillRect(sx, Math.round(h * 0.51), 1, 8);
      ctx.fillStyle = RANGE_SCOPE_COLORS.amber;
      ctx.fillRect(sx, Math.round(h * 0.5), 2, 1);
    }

    // Mid-range Doppler tracking radar silhouette
    const rx = Math.round(w * 0.41);
    ctx.fillStyle = RANGE_SCOPE_COLORS.oliveDrab;
    ctx.fillRect(rx - 3, Math.round(h * 0.52), 6, 5);
    ctx.fillStyle = RANGE_SCOPE_COLORS.steelGunmetal;
    ctx.fillRect(rx, Math.round(h * 0.45), 1, 7);
    ctx.fillStyle = RANGE_SCOPE_COLORS.cyan;
    ctx.fillRect(rx - 2, Math.round(h * 0.44), 5, 2);

    // Compact left concrete firing pad (far left for ~3x visual separation)
    ctx.fillStyle = RANGE_SCOPE_COLORS.concreteWall;
    ctx.fillRect(Math.round(w * 0.03), Math.round(h * 0.72), Math.round(w * 0.16), Math.round(h * 0.11));

    // Elevated ~38-deg 155mm howitzer silhouette
    const hx = Math.round(w * 0.09);
    const hy = Math.round(h * 0.71);
    ctx.fillStyle = RANGE_SCOPE_COLORS.oliveDrab;
    ctx.fillRect(hx - 6, hy - 5, 12, 6);
    ctx.strokeStyle = RANGE_SCOPE_COLORS.steelGunmetal;
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scale.barrelRadiusScale));
    ctx.beginPath();
    ctx.moveTo(hx, hy - 3);
    ctx.lineTo(
      hx + Math.round(16 * scale.barrelLengthScale),
      hy - Math.round(13 * scale.barrelLengthScale)
    );
    ctx.stroke();

    // Warm orange-yellow muzzle accent pip
    const tipX = hx + Math.round(16 * scale.barrelLengthScale);
    const tipY = hy - Math.round(14 * scale.barrelLengthScale);
    ctx.fillStyle = propColors.outer;
    ctx.fillRect(tipX, tipY, 3, 3);

    // Tall dotted parabolic ballistic trajectory cresting high across the proving ground
    ctx.strokeStyle = propColors.core;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(tipX + 1, tipY + 1);
    ctx.quadraticCurveTo(
      Math.round(w * 0.46),
      Math.round(h * 0.06),
      Math.round(w * 0.8),
      Math.round(h * 0.46)
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // Earthen blast berm behind distant right impact pad
    ctx.fillStyle = RANGE_SCOPE_COLORS.earthBerm;
    ctx.fillRect(Math.round(w * 0.66), Math.round(h * 0.22), Math.round(w * 0.31), Math.round(h * 0.56));
  } else {
    // Indoor Bay Alpha isometric floor + low cutaway left curb
    ctx.fillStyle = RANGE_SCOPE_COLORS.concreteFloor;
    ctx.beginPath();
    ctx.moveTo(Math.round(w * 0.06), Math.round(h * 0.64));
    ctx.lineTo(Math.round(w * 0.52), Math.round(h * 0.36));
    ctx.lineTo(Math.round(w * 0.94), Math.round(h * 0.58));
    ctx.lineTo(Math.round(w * 0.48), Math.round(h * 0.88));
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = RANGE_SCOPE_COLORS.concreteWall;
    ctx.beginPath();
    ctx.moveTo(Math.round(w * 0.06), Math.round(h * 0.64));
    ctx.lineTo(Math.round(w * 0.52), Math.round(h * 0.36));
    ctx.lineTo(Math.round(w * 0.52), Math.round(h * 0.16));
    ctx.lineTo(Math.round(w * 0.06), Math.round(h * 0.42));
    ctx.closePath();
    ctx.fill();

    // Unobstructed RIG-BAL-01 firing stand
    const rigX = Math.round(w * 0.14);
    const rigY = Math.round(h * 0.56);
    const barrelLen = Math.round(w * 0.12 * scale.barrelLengthScale);
    const barrelH = Math.max(2, Math.round(4 * scale.barrelRadiusScale));

    ctx.fillStyle = RANGE_SCOPE_COLORS.oliveDrab;
    ctx.fillRect(rigX, rigY, Math.round(w * 0.14), Math.round(h * 0.11));
    ctx.fillStyle = RANGE_SCOPE_COLORS.steelGunmetal;
    if (params.variant === "railgun") {
      ctx.fillRect(rigX + Math.round(w * 0.11), rigY + 1, barrelLen, 2);
      ctx.fillRect(rigX + Math.round(w * 0.11), rigY + 5, barrelLen, 2);
      ctx.fillStyle = propColors.outer;
      ctx.fillRect(rigX + Math.round(w * 0.13), rigY + 3, Math.max(6, barrelLen - 4), 1);
    } else if (params.variant === "missile_pod") {
      ctx.fillRect(rigX + Math.round(w * 0.1), rigY + 1, barrelLen, Math.max(5, barrelH + 2));
      ctx.fillStyle = propColors.outer;
      ctx.fillRect(rigX + Math.round(w * 0.1) + barrelLen, rigY + 2, 3, 3);
    } else {
      ctx.fillRect(rigX + Math.round(w * 0.1), rigY + 2, barrelLen, barrelH);
      ctx.fillStyle = propColors.core;
      ctx.fillRect(rigX + Math.round(w * 0.1) + barrelLen, rigY + 2, 2, Math.max(2, barrelH - 1));
    }

    // Two optical chronograph gates with cyan curtains
    for (const gx of [Math.round(w * 0.42), Math.round(w * 0.53)]) {
      const gy = Math.round(h * 0.48);
      ctx.fillStyle = RANGE_SCOPE_COLORS.steelGunmetal;
      ctx.fillRect(gx - 1, gy - 12, 2, 24);
      ctx.fillRect(gx + 11, gy - 8, 2, 24);
      ctx.fillRect(gx - 1, gy - 12, 14, 2);
      ctx.fillStyle = RANGE_SCOPE_COLORS.cyan;
      ctx.fillRect(gx + 5, gy - 10, 1, 22);
    }
  }

  // Right-side calibrated target inset (light witness plate indoors / dark impact pad outdoors)
  const plateSize = Math.max(46, Math.round(Math.min(w * 0.28, h * 0.52)));
  const px = Math.round(w * 0.67);
  const py = Math.round(h * 0.24);
  const cx = Math.round(px + plateSize / 2);
  const cy = Math.round(py + plateSize / 2);
  const halfPx = plateSize * 0.44;
  const isOutdoor = params.variant === "artillery";

  ctx.fillStyle = RANGE_SCOPE_COLORS.steelDark;
  ctx.fillRect(px - 3, py - 3, plateSize + 6, plateSize + 6);
  ctx.fillStyle = isOutdoor
    ? RANGE_SCOPE_COLORS.earthPad
    : RANGE_SCOPE_COLORS.plateBase;
  ctx.fillRect(px, py, plateSize, plateSize);

  ctx.strokeStyle = isOutdoor
    ? "rgba(226, 232, 240, 0.3)"
    : "rgba(71, 85, 105, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, py + 2);
  ctx.lineTo(cx, py + plateSize - 2);
  ctx.moveTo(px + 2, cy);
  ctx.lineTo(px + plateSize - 2, cy);
  ctx.stroke();

  const innerR = Math.max(3, Math.round((0.25 / PLATE_HALF_MOA) * halfPx));
  ctx.strokeStyle = isOutdoor
    ? "rgba(226, 232, 240, 0.6)"
    : RANGE_SCOPE_COLORS.plateRing;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  const tolR = Math.max(6, Math.round((TOLERANCE_RING_RADIUS_MOA / PLATE_HALF_MOA) * halfPx));
  ctx.strokeStyle = params.failed
    ? RANGE_SCOPE_COLORS.crimson
    : RANGE_SCOPE_COLORS.amber;
  ctx.beginPath();
  ctx.arc(cx, cy, tolR, 0, Math.PI * 2);
  ctx.stroke();

  const alpha = params.impactAlpha ?? 1;
  if (alpha > 0 && params.impacts.length > 0) {
    const dotSize = Math.max(2, Math.round(2.4 * scale.impactRadiusScale));
    const halfDot = Math.floor(dotSize / 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const pt of params.impacts) {
      const ix = Math.round(cx + (pt.xMoa / PLATE_HALF_MOA) * halfPx);
      const iy = Math.round(cy - (pt.yMoa / PLATE_HALF_MOA) * halfPx);
      ctx.fillStyle = pt.outsideTolerance
        ? RANGE_SCOPE_COLORS.crimson
        : RANGE_SCOPE_COLORS.scorchNominal;
      ctx.fillRect(ix - halfDot, iy - halfDot, dotSize, dotSize);
    }
    ctx.restore();
  }

  if (params.failed) {
    ctx.strokeStyle = "rgba(229, 72, 77, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }
}
