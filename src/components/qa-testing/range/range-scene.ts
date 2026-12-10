// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Three.js Pixelated 3D Range Cam
// ----------------------------------------------------------------------------
// ONLY module in the repository that imports `three`. Dynamically imported
// strictly inside LiveFireRangeViewport after confirming WebGL2 availability.
// Supports both Indoor Bay Alpha (railgun, missile_pod, cannon) and Outdoor
// Proving Ground (155mm elevated artillery howitzer + parabolic shell landing).
// ============================================================================

import * as THREE from "three";
import type { LiveFireTestRecord } from "@/types/ieds";
import {
  PLATE_HALF_MOA,
  RANGE_PROPULSION_COLORS,
  RANGE_SCOPE_COLORS,
  TOLERANCE_RING_RADIUS_MOA,
  computeCaliberScale,
  computeImpactPattern,
  evaluateReplayFrame,
  findPressureLimitCrossingMs,
  getTelemetryDurationMs,
  hashSeed,
  mulberry32,
  resolveRangePropulsion,
  type CaliberScaleProfile,
  type ImpactPoint,
  type RangeCameraView,
  type RangeRigVariant,
  type ReplayPhase,
} from "@/lib/live-fire-range";

export interface RangePlaybackHudInfo {
  phase: ReplayPhase;
  tMs: number | null;
  downrangeKm: number | null;
  pressureMpa: number;
  velocityMps: number;
}

export interface RangeSceneOptions {
  initialWidth: number;
  initialHeight: number;
  initialVariant: RangeRigVariant;
  initialView: RangeCameraView;
  initialCaliberMm: number;
  initialMassGrams: number;
  initialTest: LiveFireTestRecord | null;
  reducedMotion: boolean;
  onPlaybackChange?: (state: "idle" | "playing" | "complete") => void;
  onPlaybackTime?: (info: RangePlaybackHudInfo) => void;
}

export interface RangeSceneController {
  setTest: (test: LiveFireTestRecord | null, opts?: { autoPlay?: boolean }) => void;
  setOrdnance: (
    variant: RangeRigVariant,
    caliberMm: number,
    massGrams: number
  ) => void;
  setView: (view: RangeCameraView) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVisible: (visible: boolean) => void;
  play: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const MAX_IMPACTS = 24;
const SMOKE_POOL_SIZE = 16;
const SHELL_TRAIL_SIZE = 12;
const DUST_RING_SIZE = 10;
const TARGET_FPS_MS = 1000 / 30;
const CAMERA_TWEEN_MS = 320;
const REDUCED_REPLAY_MS = 1200;

// Indoor Bay Alpha coordinates (untouched)
const INDOOR_RIG_X = -3.35;
const INDOOR_BREECH_LOCAL_X = 0.15;
const INDOOR_BARREL_Y = 1.32;
const PLATE_CENTER = new THREE.Vector3(4.05, 1.32, 0);
const PLATE_WORLD_HALF = 0.78;

// Extended Outdoor Proving Ground coordinates (~3x range: x = -13 -> +13 = 26 units)
const ARTILLERY_PAD_X = -13.0;
const ARTILLERY_PIVOT_Y = 1.04;
const ARTILLERY_ELEV_RAD = (38 * Math.PI) / 180; // ~38 deg elevation
const IMPACT_PAD_CENTER = new THREE.Vector3(13.0, 0.09, 0);
const IMPACT_PAD_WORLD_HALF = 1.48;
const ARTILLERY_ARC_APEX_Y = 9.1;

// Downrange tracking pan waypoints for Range view during artillery Replay
const ARTILLERY_PAN_OFFSET = new THREE.Vector3(-3.6, 5.8, 10.6);
const ARTILLERY_LAUNCH_TARGET = new THREE.Vector3(-11.1, 1.45, 0.0);
const ARTILLERY_LAUNCH_HEIGHT = 6.8;
const ARTILLERY_SETTLE_TARGET = new THREE.Vector3(12.6, 0.75, 0.0);
const ARTILLERY_SETTLE_HEIGHT = 6.4;

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  frustumHeight: number;
  minWidth?: number;
}

const INDOOR_CAMERAS: Record<RangeCameraView, CameraPreset> = {
  bay: {
    target: new THREE.Vector3(0.0, 0.88, 0.05),
    pos: new THREE.Vector3(-10.2, 8.63, 10.25),
    frustumHeight: 7.05,
  },
  // Strictly uprange of Gate 1 (x = +0.35) on the open +Z cutaway facing weapon muzzle & breech
  front: {
    target: new THREE.Vector3(-2.55, 1.05, 0.0),
    pos: new THREE.Vector3(-0.35, 2.25, 2.45),
    frustumHeight: 3.25,
  },
  // Strictly downrange of Gate 2 (x = +2.15) so the witness plate is 100% unobstructed
  target: {
    target: new THREE.Vector3(PLATE_CENTER.x, PLATE_CENTER.y, 0),
    pos: new THREE.Vector3(PLATE_CENTER.x - 1.55, PLATE_CENTER.y + 0.3, 0.7),
    frustumHeight: 2.35,
  },
};

const ARTILLERY_CAMERAS: Record<RangeCameraView, CameraPreset> = {
  // Wide high-isometric overview framing the full 26-unit proving ground (-13 to +13)
  bay: {
    target: new THREE.Vector3(0.0, 1.0, 0.0),
    pos: new THREE.Vector3(-8.5, 12.2, 17.5),
    frustumHeight: 13.0,
    minWidth: 29.0,
  },
  // Locked hero front-3/4 angle facing the elevated 155mm howitzer (distant target out of frame)
  front: {
    target: new THREE.Vector3(-12.2, 1.4, 0.0),
    pos: new THREE.Vector3(-8.8, 2.55, 3.5),
    frustumHeight: 3.85,
  },
  // Locked angled close-up on the distant impact pad waiting for steep plunging shell impact
  target: {
    target: new THREE.Vector3(IMPACT_PAD_CENTER.x, 0.45, 0.0),
    pos: new THREE.Vector3(IMPACT_PAD_CENTER.x - 2.5, 3.55, 3.65),
    frustumHeight: 3.85,
  },
};

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createTargetTexture(opts: {
  failed: boolean;
  outdoor: boolean;
}): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");

  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const cx = size / 2;
    const cy = size / 2;
    const halfPx = 56;

    if (opts.outdoor) {
      // Dark matte twilight concrete/earth impact pad with crisp white/amber concentric rings
      ctx.fillStyle = RANGE_SCOPE_COLORS.earthPad;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = "#3B424D";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, size - 4, size - 4);

      // Crosshairs
      ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 8);
      ctx.lineTo(cx, size - 8);
      ctx.moveTo(8, cy);
      ctx.lineTo(size - 8, cy);
      ctx.stroke();

      // Inner white bullseye ring (0.5 MOA) + center marker
      const innerR = Math.round((0.25 / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(cx - 1, cy - 1, 2, 2);

      // AS9100 1.25 MOA tolerance ring (amber nominal / crimson fail)
      const tolR = Math.round((TOLERANCE_RING_RADIUS_MOA / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = opts.failed
        ? RANGE_SCOPE_COLORS.crimson
        : RANGE_SCOPE_COLORS.amber;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, tolR, 0, Math.PI * 2);
      ctx.stroke();

      // Outer 2.0 MOA white reference ring
      const outerR = Math.round((1.0 / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Indoor matte light-slate witness plate
      ctx.fillStyle = RANGE_SCOPE_COLORS.plateBase;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, size - 6, size - 6);

      ctx.strokeStyle = "rgba(71, 85, 105, 0.42)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 10);
      ctx.lineTo(cx, size - 10);
      ctx.moveTo(10, cy);
      ctx.lineTo(size - 10, cy);
      ctx.stroke();

      const innerR = Math.round((0.25 / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = "#64748B";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#334155";
      ctx.fillRect(cx - 1, cy - 1, 2, 2);

      const tolR = Math.round((TOLERANCE_RING_RADIUS_MOA / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = opts.failed ? RANGE_SCOPE_COLORS.crimson : "#D97706";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, tolR, 0, Math.PI * 2);
      ctx.stroke();

      const outerR = Math.round((1.0 / PLATE_HALF_MOA) * halfPx);
      ctx.strokeStyle = "rgba(71, 85, 105, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRangeScene(
  canvas: HTMLCanvasElement,
  options: RangeSceneOptions
): RangeSceneController {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(options.initialWidth, options.initialHeight, false);
  renderer.setClearColor(new THREE.Color(RANGE_SCOPE_COLORS.bg), 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(RANGE_SCOPE_COLORS.bg);

  let currentVariant: RangeRigVariant = options.initialVariant;
  let currentView: RangeCameraView = options.initialView;
  let caliberProfile: CaliberScaleProfile = computeCaliberScale(
    options.initialCaliberMm,
    options.initialMassGrams
  );

  function getActiveCameraPreset(
    variant: RangeRigVariant,
    view: RangeCameraView
  ): CameraPreset {
    return variant === "artillery"
      ? ARTILLERY_CAMERAS[view]
      : INDOOR_CAMERAS[view];
  }

  function effectivePresetHeight(preset: CameraPreset): number {
    return preset.minWidth
      ? Math.max(preset.frustumHeight, preset.minWidth / Math.max(0.5, aspect))
      : preset.frustumHeight;
  }

  let aspect = Math.max(
    0.5,
    options.initialWidth / Math.max(1, options.initialHeight)
  );
  const initialPreset = getActiveCameraPreset(currentVariant, currentView);
  let frustumHeight = effectivePresetHeight(initialPreset);

  const camera = new THREE.OrthographicCamera(
    (-frustumHeight * aspect) / 2,
    (frustumHeight * aspect) / 2,
    frustumHeight / 2,
    -frustumHeight / 2,
    0.1,
    105
  );

  const camPos = initialPreset.pos.clone();
  const camTarget = initialPreset.target.clone();
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  function updateCameraProjection() {
    camera.left = (-frustumHeight * aspect) / 2;
    camera.right = (frustumHeight * aspect) / 2;
    camera.top = frustumHeight / 2;
    camera.bottom = -frustumHeight / 2;
    camera.updateProjectionMatrix();
  }

  // --------------------------------------------------------------------------
  // Shared Low-Poly Materials (flatShading: true for crisp pixelated facets)
  // --------------------------------------------------------------------------
  const matConcreteFloor = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.concreteFloor,
    roughness: 0.94,
    metalness: 0.05,
    flatShading: true,
  });
  const matConcreteWall = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.concreteWall,
    roughness: 0.92,
    metalness: 0.06,
    flatShading: true,
  });
  const matConcreteRib = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.concreteRib,
    roughness: 0.9,
    metalness: 0.08,
    flatShading: true,
  });
  const matEarthFloor = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.earthFloor,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });
  const matEarthBerm = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.earthBerm,
    roughness: 0.95,
    metalness: 0.03,
    flatShading: true,
  });
  const matSteelDark = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.steelDark,
    roughness: 0.65,
    metalness: 0.5,
    flatShading: true,
  });
  const matSteelGunmetal = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.steelGunmetal,
    roughness: 0.55,
    metalness: 0.62,
    flatShading: true,
  });
  const matOlive = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.oliveDrab,
    roughness: 0.78,
    metalness: 0.25,
    flatShading: true,
  });
  const matFloorLine = new THREE.MeshBasicMaterial({
    color: 0x334155,
    toneMapped: false,
  });
  const matSafetyStripe = new THREE.MeshBasicMaterial({
    color: 0x926a27,
    toneMapped: false,
  });
  const matStakeSign = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.8,
    metalness: 0.1,
    flatShading: true,
  });
  const matChamberGlow = new THREE.MeshStandardMaterial({
    color: RANGE_SCOPE_COLORS.steelDark,
    emissive: new THREE.Color(RANGE_PROPULSION_COLORS.propellant.chamberGlow),
    emissiveIntensity: 0,
    roughness: 0.5,
    metalness: 0.5,
    flatShading: true,
  });
  const matRailCopper = new THREE.MeshStandardMaterial({
    color: 0x6b5b4b,
    roughness: 0.45,
    metalness: 0.72,
    flatShading: true,
  });
  const matRailArc = new THREE.MeshBasicMaterial({
    color: RANGE_PROPULSION_COLORS.electromagnetic.outer,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
  const matGate1Curtain = new THREE.MeshBasicMaterial({
    color: RANGE_SCOPE_COLORS.cyan,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const matGate2Curtain = new THREE.MeshBasicMaterial({
    color: RANGE_SCOPE_COLORS.cyan,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const matGate1Edge = new THREE.MeshBasicMaterial({
    color: RANGE_SCOPE_COLORS.cyan,
    transparent: true,
    opacity: 0.58,
    toneMapped: false,
  });
  const matGate2Edge = new THREE.MeshBasicMaterial({
    color: RANGE_SCOPE_COLORS.cyan,
    transparent: true,
    opacity: 0.58,
    toneMapped: false,
  });
  const matFlashCore = new THREE.MeshBasicMaterial({
    color: RANGE_PROPULSION_COLORS.propellant.core,
    toneMapped: false,
  });
  const matFlashOuter = new THREE.MeshBasicMaterial({
    color: RANGE_PROPULSION_COLORS.propellant.outer,
    toneMapped: false,
  });
  const matTracerCore = new THREE.MeshBasicMaterial({
    color: RANGE_PROPULSION_COLORS.propellant.core,
    toneMapped: false,
  });
  const matTracerOuter = new THREE.MeshBasicMaterial({
    color: RANGE_PROPULSION_COLORS.propellant.outer,
    toneMapped: false,
  });
  const matSmoke = new THREE.MeshStandardMaterial({
    color: RANGE_PROPULSION_COLORS.propellant.smoke,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });
  const matDust = new THREE.MeshStandardMaterial({
    color: 0x686055,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });
  const matBeaconLens = new THREE.MeshBasicMaterial({
    color: 0x451a1d,
    toneMapped: false,
  });
  const matFloodLens = new THREE.MeshBasicMaterial({
    color: 0xf5d08a,
    toneMapped: false,
  });

  // 4 Target textures (indoor plate nominal/fail + outdoor pad nominal/fail)
  const indoorPlateNominal = createTargetTexture({ failed: false, outdoor: false });
  const indoorPlateFail = createTargetTexture({ failed: true, outdoor: false });
  const outdoorPadNominal = createTargetTexture({ failed: false, outdoor: true });
  const outdoorPadFail = createTargetTexture({ failed: true, outdoor: true });

  const matWitnessFace = new THREE.MeshStandardMaterial({
    map: indoorPlateNominal,
    roughness: 0.85,
    metalness: 0.08,
  });
  const matOutdoorPadFace = new THREE.MeshStandardMaterial({
    map: outdoorPadNominal,
    roughness: 0.92,
    metalness: 0.04,
  });

  // ==========================================================================
  // ENVIRONMENT A: INDOOR BAY ALPHA (railgun, missile_pod, cannon)
  // ==========================================================================
  const indoorBayRoot = new THREE.Group();
  scene.add(indoorBayRoot);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.36, 5.2), matConcreteFloor);
  floor.position.set(0.2, -0.18, 0.05);
  floor.receiveShadow = true;
  indoorBayRoot.add(floor);

  const laneTrack = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.03, 1.35), matConcreteRib);
  laneTrack.position.set(0.15, 0.015, 0);
  laneTrack.receiveShadow = true;
  indoorBayRoot.add(laneTrack);

  const lineGeo = new THREE.BoxGeometry(0.04, 0.01, 2.5);
  for (let x = -1.6; x <= 3.8; x += 1.8) {
    const tick = new THREE.Mesh(lineGeo, matFloorLine);
    tick.position.set(x, 0.032, 0);
    indoorBayRoot.add(tick);
  }

  const safetyLine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 3.2), matSafetyStripe);
  safetyLine.position.set(-1.35, 0.032, 0);
  indoorBayRoot.add(safetyLine);

  // Back blast wall (z = -2.42)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.9, 0.28), matConcreteWall);
  backWall.position.set(0.2, 1.95, -2.42);
  backWall.receiveShadow = true;
  indoorBayRoot.add(backWall);

  // Low isometric cutaway left curb (replaces tall wall so RIG-BAL-01 is 100% unobstructed)
  const leftCurb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, 5.2), matConcreteRib);
  leftCurb.position.set(-5.44, 0.27, 0.05);
  leftCurb.receiveShadow = true;
  indoorBayRoot.add(leftCurb);

  const leftCurbCap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 5.24), matSteelGunmetal);
  leftCurbCap.position.set(-5.44, 0.57, 0.05);
  indoorBayRoot.add(leftCurbCap);

  // Steel I-beam ribs & acoustic blast baffles along back wall
  const ribGeo = new THREE.BoxGeometry(0.22, 3.85, 0.34);
  const baffleGeo = new THREE.BoxGeometry(1.42, 0.42, 0.16);
  const ribXs = [-4.6, -2.6, -0.6, 1.4, 3.4, 5.4];
  for (let i = 0; i < ribXs.length; i++) {
    const rib = new THREE.Mesh(ribGeo, matSteelGunmetal);
    rib.position.set(ribXs[i], 1.92, -2.22);
    rib.castShadow = true;
    rib.receiveShadow = true;
    indoorBayRoot.add(rib);

    if (i < ribXs.length - 1) {
      const midX = (ribXs[i] + ribXs[i + 1]) * 0.5;
      for (const by of [1.45, 2.25, 3.05]) {
        const baffle = new THREE.Mesh(baffleGeo, matConcreteRib);
        baffle.position.set(midX, by, -2.22);
        baffle.rotation.x = 0.22;
        baffle.castShadow = true;
        baffle.receiveShadow = true;
        indoorBayRoot.add(baffle);
      }
    }
  }

  // Overhead gantry beam + 2 tungsten bay floodlights + crimson alert beacon
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.26, 0.42), matSteelDark);
  topBeam.position.set(0.2, 3.76, -2.18);
  topBeam.castShadow = true;
  indoorBayRoot.add(topBeam);

  for (const fx of [-2.4, 2.4]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.36), matSteelGunmetal);
    housing.position.set(fx, 3.55, -1.96);
    indoorBayRoot.add(housing);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.22), matFloodLens);
    lens.position.set(fx, 3.45, -1.94);
    indoorBayRoot.add(lens);
  }

  const indoorBeaconBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.28), matSteelDark);
  indoorBeaconBase.position.set(-0.6, 3.54, -1.94);
  indoorBayRoot.add(indoorBeaconBase);
  const indoorBeaconLens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.16, 6), matBeaconLens);
  indoorBeaconLens.position.set(-0.6, 3.38, -1.94);
  indoorBayRoot.add(indoorBeaconLens);

  // Indoor RIG-BAL-01 Heavy Bolted Recoil Sled
  const rigRoot = new THREE.Group();
  rigRoot.position.set(INDOOR_RIG_X, 0, 0);
  indoorBayRoot.add(rigRoot);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.42, 1.38), matSteelDark);
  plinth.position.set(0, 0.21, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  rigRoot.add(plinth);

  for (const rz of [-0.46, 0.46]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.16, 0.16), matSteelGunmetal);
    rail.position.set(0, 0.5, rz);
    rail.castShadow = true;
    rail.receiveShadow = true;
    rigRoot.add(rail);
  }

  const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.24), matOlive);
  sensorBox.position.set(-0.55, 0.54, 0.72);
  sensorBox.castShadow = true;
  rigRoot.add(sensorBox);

  const recoilGroup = new THREE.Group();
  recoilGroup.position.set(0, 0.62, 0);
  rigRoot.add(recoilGroup);

  const sledBody = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.94), matOlive);
  sledBody.position.set(-0.1, 0.28, 0);
  sledBody.castShadow = true;
  sledBody.receiveShadow = true;
  recoilGroup.add(sledBody);

  const damperGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.92, 6);
  damperGeo.rotateZ(Math.PI / 2);
  for (const dz of [-0.54, 0.54]) {
    const damper = new THREE.Mesh(damperGeo, matSteelGunmetal);
    damper.position.set(-0.15, 0.28, dz);
    damper.castShadow = true;
    recoilGroup.add(damper);
  }

  // Breech / Chamber pivot group scaled dynamically by caliber & mass
  const indoorWeaponPivot = new THREE.Group();
  indoorWeaponPivot.position.set(INDOOR_BREECH_LOCAL_X, 0.7, 0);
  recoilGroup.add(indoorWeaponPivot);

  const chamberCore = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.34, 0.58), matChamberGlow);
  chamberCore.position.set(0, 0, 0);
  chamberCore.castShadow = true;
  indoorWeaponPivot.add(chamberCore);

  // Caliber-scaled barrel container anchored at breech origin (0, 0, 0)
  const indoorBarrelScaleGroup = new THREE.Group();
  indoorWeaponPivot.add(indoorBarrelScaleGroup);

  // Indoor Variant A: N00024 Twin-Rail Naval Railgun
  const railgunGroup = new THREE.Group();
  for (const ry of [-0.1, 0.1]) {
    const emRail = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 0.18), matRailCopper);
    emRail.position.set(0.84, ry, 0);
    emRail.castShadow = true;
    railgunGroup.add(emRail);
  }
  for (const rx of [0.24, 0.74, 1.24]) {
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.36), matSteelGunmetal);
    clamp.position.set(rx, 0, 0);
    clamp.castShadow = true;
    railgunGroup.add(clamp);
  }
  const railArc = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.06), matRailArc);
  railArc.position.set(0.86, 0, 0);
  railgunGroup.add(railArc);
  indoorBarrelScaleGroup.add(railgunGroup);

  // Indoor Variant B: LM-ORD Finned Missile / Sabot Test Pod
  const missileGroup = new THREE.Group();
  const podTube = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.42, 0.42), matOlive);
  podTube.position.set(0.74, 0, 0);
  podTube.castShadow = true;
  missileGroup.add(podTube);
  for (const bandX of [0.22, 0.8, 1.36]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.48), matSteelGunmetal);
    band.position.set(bandX, 0, 0);
    band.castShadow = true;
    missileGroup.add(band);
  }
  const finGeo = new THREE.BoxGeometry(0.42, 0.06, 0.22);
  for (const [fy, fz, rotX] of [
    [0.24, 0.22, 0.65],
    [0.24, -0.22, -0.65],
    [-0.24, 0.22, -0.65],
    [-0.24, -0.22, 0.65],
  ] as const) {
    const fin = new THREE.Mesh(finGeo, matSteelDark);
    fin.position.set(1.12, fy, fz);
    fin.rotation.x = rotX;
    fin.castShadow = true;
    missileGroup.add(fin);
  }
  indoorBarrelScaleGroup.add(missileGroup);

  // Indoor Variant C: HR0011 / ATL-RES Direct-Fire Kinetic Cannon Breech
  const cannonGroup = new THREE.Group();
  const cannonBreech = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.48), matSteelGunmetal);
  cannonBreech.position.set(0.02, 0, 0);
  cannonBreech.castShadow = true;
  cannonGroup.add(cannonBreech);
  const cannonBarrelGeo = new THREE.CylinderGeometry(0.105, 0.155, 1.56, 8);
  cannonBarrelGeo.rotateZ(Math.PI / 2);
  const cannonBarrel = new THREE.Mesh(cannonBarrelGeo, matSteelGunmetal);
  cannonBarrel.position.set(0.88, 0, 0);
  cannonBarrel.castShadow = true;
  cannonGroup.add(cannonBarrel);
  const cannonBrake = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 0.28), matSteelDark);
  cannonBrake.position.set(1.62, 0, 0);
  cannonBrake.castShadow = true;
  cannonGroup.add(cannonBrake);
  indoorBarrelScaleGroup.add(cannonGroup);

  // Two Downrange Optical Chronograph Gates
  function buildChronoGate(
    xPos: number,
    curtainMat: THREE.MeshBasicMaterial,
    edgeMat: THREE.MeshBasicMaterial
  ) {
    const gate = new THREE.Group();
    gate.position.set(xPos, 0, 0);

    const baseGeo = new THREE.BoxGeometry(0.36, 0.08, 0.34);
    const postGeo = new THREE.BoxGeometry(0.12, 2.38, 0.12);
    for (const gz of [-0.88, 0.88]) {
      const base = new THREE.Mesh(baseGeo, matSteelDark);
      base.position.set(0, 0.04, gz);
      base.castShadow = true;
      base.receiveShadow = true;
      gate.add(base);

      const post = new THREE.Mesh(postGeo, matSteelGunmetal);
      post.position.set(0, 1.23, gz);
      post.castShadow = true;
      gate.add(post);
    }

    const header = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 1.96), matOlive);
    header.position.set(0, 2.46, 0);
    header.castShadow = true;
    gate.add(header);

    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.2), curtainMat);
    curtain.rotation.y = Math.PI / 2;
    curtain.position.set(0, 1.26, 0);
    gate.add(curtain);

    for (const lz of [-0.76, 0, 0.76]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.025, 2.2, 0.025), edgeMat);
      beam.position.set(0, 1.26, lz);
      gate.add(beam);
    }

    indoorBayRoot.add(gate);
  }

  buildChronoGate(0.35, matGate1Curtain, matGate1Edge);
  buildChronoGate(2.15, matGate2Curtain, matGate2Edge);

  // Indoor Armored Backstop & Vertical Witness Target Plate
  const backstopGroup = new THREE.Group();
  backstopGroup.position.set(4.65, 0, 0);
  indoorBayRoot.add(backstopGroup);

  const trapBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 2.55), matSteelDark);
  trapBase.position.set(0.15, 0.17, 0);
  trapBase.castShadow = true;
  trapBase.receiveShadow = true;
  backstopGroup.add(trapBase);

  const armorSlope = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.95, 2.38), matSteelGunmetal);
  armorSlope.position.set(0.22, 1.48, 0);
  armorSlope.rotation.z = 0.36;
  armorSlope.castShadow = true;
  armorSlope.receiveShadow = true;
  backstopGroup.add(armorSlope);

  for (const sz of [-1.18, 1.18]) {
    const sideShield = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.45, 0.14), matSteelDark);
    sideShield.position.set(0.1, 1.28, sz);
    sideShield.castShadow = true;
    sideShield.receiveShadow = true;
    backstopGroup.add(sideShield);
  }

  const plateStandLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), matSteelDark);
  plateStandLeft.position.set(PLATE_CENTER.x, 0.55, -0.68);
  plateStandLeft.castShadow = true;
  indoorBayRoot.add(plateStandLeft);

  const plateStandRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), matSteelDark);
  plateStandRight.position.set(PLATE_CENTER.x, 0.55, 0.68);
  plateStandRight.castShadow = true;
  indoorBayRoot.add(plateStandRight);

  const plateBacking = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.72, 1.72), matSteelGunmetal);
  plateBacking.position.copy(PLATE_CENTER);
  plateBacking.castShadow = true;
  plateBacking.receiveShadow = true;
  indoorBayRoot.add(plateBacking);

  const plateFace = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.66), matWitnessFace);
  plateFace.position.set(PLATE_CENTER.x - 0.044, PLATE_CENTER.y, 0);
  plateFace.rotation.y = -Math.PI / 2;
  plateFace.receiveShadow = true;
  indoorBayRoot.add(plateFace);

  // Indoor Witness-Plate Impacts (InstancedMesh — Safeguard #3 honored!)
  const impactMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: false,
    transparent: true,
    opacity: 1,
    toneMapped: false,
  });

  const indoorImpactGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.014, 6);
  indoorImpactGeo.rotateZ(Math.PI / 2);
  const indoorImpactMesh = new THREE.InstancedMesh(indoorImpactGeo, impactMat, MAX_IMPACTS);
  indoorImpactMesh.count = 0;
  indoorImpactMesh.frustumCulled = false;
  indoorBayRoot.add(indoorImpactMesh);

  // ==========================================================================
  // ENVIRONMENT B: EXTENDED OUTDOOR PROVING GROUND (26u, 155mm Artillery)
  // ==========================================================================
  const outdoorRangeRoot = new THREE.Group();
  scene.add(outdoorRangeRoot);

  // Extended dark twilight terrain strip (width = 34.4, spanning x = -17.2..+17.2)
  const rangeGround = new THREE.Mesh(new THREE.BoxGeometry(34.4, 0.4, 9.6), matEarthFloor);
  rangeGround.position.set(0.0, -0.2, 0);
  rangeGround.receiveShadow = true;
  outdoorRangeRoot.add(rangeGround);

  // Central compacted proving-ground firing lane
  const rangeLane = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.03, 3.8), matConcreteFloor);
  rangeLane.position.set(0.0, 0.015, 0);
  rangeLane.receiveShadow = true;
  outdoorRangeRoot.add(rangeLane);

  // 4 spaced downrange distance markers (5 km, 10 km, 15 km, 20 km across x = -7.8..+7.8)
  const stakePostGeo = new THREE.BoxGeometry(0.1, 0.78, 0.1);
  const stakePlateGeo = new THREE.BoxGeometry(0.46, 0.28, 0.06);
  const stakePipGeo = new THREE.BoxGeometry(0.14, 0.08, 0.08);
  const rangeLineGeo = new THREE.BoxGeometry(0.06, 0.016, 3.7);
  for (const sx of [-7.8, -2.6, 2.6, 7.8]) {
    const post = new THREE.Mesh(stakePostGeo, matSteelGunmetal);
    post.position.set(sx, 0.39, -2.3);
    post.castShadow = true;
    outdoorRangeRoot.add(post);

    const sign = new THREE.Mesh(stakePlateGeo, matStakeSign);
    sign.position.set(sx, 0.68, -2.24);
    outdoorRangeRoot.add(sign);

    const pip = new THREE.Mesh(stakePipGeo, matSafetyStripe);
    pip.position.set(sx, 0.86, -2.24);
    outdoorRangeRoot.add(pip);

    const floorTick = new THREE.Mesh(rangeLineGeo, matFloorLine);
    floorTick.position.set(sx, 0.036, 0);
    outdoorRangeRoot.add(floorTick);
  }

  // Subtle low-poly terrain undulations & earthen berm ribs for scrolling pan depth
  const farRibGeo = new THREE.BoxGeometry(3.4, 0.56, 1.35);
  for (const [rx, ry, rotZ] of [
    [-9.8, 0.24, 0.06],
    [-4.9, 0.32, -0.05],
    [0.5, 0.28, 0.04],
    [5.2, 0.34, -0.06],
    [9.8, 0.26, 0.05],
  ] as const) {
    const rib = new THREE.Mesh(farRibGeo, matEarthBerm);
    rib.position.set(rx, ry, -3.55);
    rib.rotation.z = rotZ;
    rib.castShadow = true;
    rib.receiveShadow = true;
    outdoorRangeRoot.add(rib);
  }

  const nearMoundGeo = new THREE.BoxGeometry(2.8, 0.26, 1.05);
  for (const mx of [-6.8, -0.6, 6.4]) {
    const mound = new THREE.Mesh(nearMoundGeo, matEarthBerm);
    mound.position.set(mx, 0.12, 3.35);
    mound.receiveShadow = true;
    outdoorRangeRoot.add(mound);
  }

  // Mid-range Doppler tracking radar mast near x = 0, z = -2.2
  const dopplerBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 1.25), matConcreteWall);
  dopplerBase.position.set(0.0, 0.07, -2.25);
  dopplerBase.receiveShadow = true;
  outdoorRangeRoot.add(dopplerBase);

  const dopplerCab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.62), matOlive);
  dopplerCab.position.set(0.0, 0.48, -2.25);
  dopplerCab.castShadow = true;
  dopplerCab.receiveShadow = true;
  outdoorRangeRoot.add(dopplerCab);

  const dopplerMast = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.38, 0.16), matSteelGunmetal);
  dopplerMast.position.set(0.0, 1.48, -2.25);
  dopplerMast.castShadow = true;
  outdoorRangeRoot.add(dopplerMast);

  const dopplerDishGroup = new THREE.Group();
  dopplerDishGroup.position.set(0.0, 2.24, -2.25);
  const dopplerPanel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.14), matSteelGunmetal);
  dopplerPanel.rotation.x = -0.34;
  dopplerPanel.castShadow = true;
  dopplerDishGroup.add(dopplerPanel);
  const dopplerSensorBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.08, 0.06),
    matGate1Edge
  );
  dopplerSensorBar.position.set(0, 0.02, 0.08);
  dopplerSensorBar.rotation.x = -0.34;
  dopplerDishGroup.add(dopplerSensorBar);
  outdoorRangeRoot.add(dopplerDishGroup);

  // Left Concrete Firing Pad + Telemetry Mast
  const firingPad = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 3.2), matConcreteWall);
  firingPad.position.set(ARTILLERY_PAD_X, 0.09, 0);
  firingPad.receiveShadow = true;
  outdoorRangeRoot.add(firingPad);

  const firingPadStripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 3.0), matSafetyStripe);
  firingPadStripe.position.set(ARTILLERY_PAD_X + 1.82, 0.19, 0);
  outdoorRangeRoot.add(firingPadStripe);

  // Field warning beacon mast on far-back edge of firing pad
  const mastPole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.12), matSteelDark);
  mastPole.position.set(ARTILLERY_PAD_X - 1.35, 1.35, -1.35);
  mastPole.castShadow = true;
  outdoorRangeRoot.add(mastPole);

  const outdoorBeaconLens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.2, 6), matBeaconLens);
  outdoorBeaconLens.position.set(ARTILLERY_PAD_X - 1.35, 2.6, -1.35);
  outdoorRangeRoot.add(outdoorBeaconLens);

  // Elevated 155mm Artillery Howitzer Assembly
  const howitzerRoot = new THREE.Group();
  howitzerRoot.position.set(ARTILLERY_PAD_X, 0.18, 0);
  outdoorRangeRoot.add(howitzerRoot);

  // Turntable base plate & armored carriage
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.96, 0.22, 8), matSteelDark);
  basePlate.position.set(0, 0.11, 0);
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  howitzerRoot.add(basePlate);

  const carriageBlock = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.96), matOlive);
  carriageBlock.position.set(0.05, 0.52, 0);
  carriageBlock.castShadow = true;
  carriageBlock.receiveShadow = true;
  howitzerRoot.add(carriageBlock);

  // Low-poly side road wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.22, 8);
  wheelGeo.rotateX(Math.PI / 2);
  for (const wz of [-0.66, 0.66]) {
    const wheel = new THREE.Mesh(wheelGeo, matSteelDark);
    wheel.position.set(0.22, 0.42, wz);
    wheel.castShadow = true;
    howitzerRoot.add(wheel);
  }

  // Split outrigger stabilizer trails + spades anchoring into firing pad
  const trailGeo = new THREE.BoxGeometry(1.85, 0.18, 0.22);
  const spadeGeo = new THREE.BoxGeometry(0.28, 0.34, 0.44);
  for (const side of [-1, 1] as const) {
    const trail = new THREE.Mesh(trailGeo, matOlive);
    trail.position.set(-0.98, 0.24, side * 0.68);
    trail.rotation.y = side * 0.42;
    trail.rotation.z = 0.14;
    trail.castShadow = true;
    howitzerRoot.add(trail);

    const spade = new THREE.Mesh(spadeGeo, matSteelGunmetal);
    spade.position.set(-1.78, 0.17, side * 1.04);
    spade.rotation.y = side * 0.42;
    spade.castShadow = true;
    howitzerRoot.add(spade);
  }

  // Elevated ~38-degree trunnion cradle
  const howitzerElevGroup = new THREE.Group();
  howitzerElevGroup.position.set(0.1, ARTILLERY_PIVOT_Y - 0.18, 0);
  howitzerElevGroup.rotation.z = ARTILLERY_ELEV_RAD;
  howitzerRoot.add(howitzerElevGroup);

  const cradleBox = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.36, 0.66), matSteelDark);
  cradleBox.position.set(0.25, -0.08, 0);
  cradleBox.castShadow = true;
  howitzerElevGroup.add(cradleBox);

  // Recoiling barrel & breech sliding cleanly along local -X (38 deg diagonal kickback)
  const howitzerRecoilGroup = new THREE.Group();
  howitzerElevGroup.add(howitzerRecoilGroup);

  const howitzerBreech = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.48, 0.56), matChamberGlow);
  howitzerBreech.position.set(-0.22, 0.08, 0);
  howitzerBreech.castShadow = true;
  howitzerRecoilGroup.add(howitzerBreech);

  const recupGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.12, 6);
  recupGeo.rotateZ(Math.PI / 2);
  for (const rz of [-0.3, 0.3]) {
    const recup = new THREE.Mesh(recupGeo, matSteelGunmetal);
    recup.position.set(0.35, -0.14, rz);
    recup.castShadow = true;
    howitzerRecoilGroup.add(recup);
  }

  const howitzerBarrelScaleGroup = new THREE.Group();
  howitzerBarrelScaleGroup.position.set(0.14, 0.08, 0);
  howitzerRecoilGroup.add(howitzerBarrelScaleGroup);

  const howitzerTubeGeo = new THREE.CylinderGeometry(0.135, 0.21, 2.15, 8);
  howitzerTubeGeo.rotateZ(Math.PI / 2);
  const howitzerTube = new THREE.Mesh(howitzerTubeGeo, matSteelGunmetal);
  howitzerTube.position.set(1.06, 0, 0);
  howitzerTube.castShadow = true;
  howitzerBarrelScaleGroup.add(howitzerTube);

  // Heavy slotted dual-baffle muzzle brake
  const howitzerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.42), matSteelDark);
  howitzerBrake.position.set(2.16, 0, 0);
  howitzerBrake.castShadow = true;
  howitzerBarrelScaleGroup.add(howitzerBrake);

  // Downrange Horizontal Impact Target Pad + Horseshoe Earthen Blast Berm
  const impactPadBase = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.1, 3.45), matSteelDark);
  impactPadBase.position.set(IMPACT_PAD_CENTER.x, 0.04, 0);
  impactPadBase.receiveShadow = true;
  outdoorRangeRoot.add(impactPadBase);

  const impactPadFace = new THREE.Mesh(new THREE.PlaneGeometry(3.32, 3.32), matOutdoorPadFace);
  impactPadFace.rotation.x = -Math.PI / 2;
  impactPadFace.position.set(IMPACT_PAD_CENTER.x, 0.095, 0);
  impactPadFace.receiveShadow = true;
  outdoorRangeRoot.add(impactPadFace);

  // Faceted horseshoe earthen blast berm behind far-back (-Z) and far-right (+X) edges
  const rearBerm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.35, 1.25), matEarthBerm);
  rearBerm.position.set(IMPACT_PAD_CENTER.x + 0.35, 0.56, -2.35);
  rearBerm.rotation.x = 0.22;
  rearBerm.castShadow = true;
  rearBerm.receiveShadow = true;
  outdoorRangeRoot.add(rearBerm);

  const rightBerm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.55, 4.9), matEarthBerm);
  rightBerm.position.set(IMPACT_PAD_CENTER.x + 2.38, 0.65, -0.15);
  rightBerm.rotation.z = -0.24;
  rightBerm.castShadow = true;
  rightBerm.receiveShadow = true;
  outdoorRangeRoot.add(rightBerm);

  const bermCrest = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 3.8), matConcreteRib);
  bermCrest.position.set(IMPACT_PAD_CENTER.x + 2.15, 1.18, -0.2);
  bermCrest.castShadow = true;
  outdoorRangeRoot.add(bermCrest);

  // Outdoor Impact Pad Crater / Scorch Discs (InstancedMesh — Safeguard #3!)
  const outdoorImpactGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.018, 6);
  const outdoorImpactMesh = new THREE.InstancedMesh(outdoorImpactGeo, impactMat, MAX_IMPACTS);
  outdoorImpactMesh.count = 0;
  outdoorImpactMesh.frustumCulled = false;
  outdoorRangeRoot.add(outdoorImpactMesh);

  // Pre-allocate BOTH InstancedMesh color & matrix buffers cleanly (zero black discs!)
  const tmpMatrix = new THREE.Matrix4();
  const tmpScaleMatrix = new THREE.Matrix4();
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const nominalColor = new THREE.Color(RANGE_SCOPE_COLORS.scorchNominal);
  const failColor = new THREE.Color(RANGE_SCOPE_COLORS.crimson);
  for (let i = 0; i < MAX_IMPACTS; i++) {
    indoorImpactMesh.setMatrixAt(i, zeroMatrix);
    indoorImpactMesh.setColorAt(i, nominalColor);
    outdoorImpactMesh.setMatrixAt(i, zeroMatrix);
    outdoorImpactMesh.setColorAt(i, nominalColor);
  }
  indoorImpactMesh.instanceMatrix.needsUpdate = true;
  if (indoorImpactMesh.instanceColor) indoorImpactMesh.instanceColor.needsUpdate = true;
  outdoorImpactMesh.instanceMatrix.needsUpdate = true;
  if (outdoorImpactMesh.instanceColor) outdoorImpactMesh.instanceColor.needsUpdate = true;

  // ==========================================================================
  // SHARED DYNAMIC EFFECTS (Zero runtime allocations)
  // ==========================================================================

  // Two-layer pixelated muzzle flash (light-yellow / ice-blue core + vivid orange / cyan outer)
  const muzzleFlashGroup = new THREE.Group();
  const flashCoreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), matFlashCore);
  const flashOuterMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), matFlashOuter);
  flashOuterMesh.rotation.set(0.45, 0.65, 0.25);
  muzzleFlashGroup.add(flashOuterMesh);
  muzzleFlashGroup.add(flashCoreMesh);
  // Lateral muzzle-brake vents (visible in artillery mode)
  const sideVentGeo = new THREE.IcosahedronGeometry(0.22, 0);
  const sideVentL = new THREE.Mesh(sideVentGeo, matFlashOuter);
  sideVentL.position.set(-0.18, 0, -0.34);
  const sideVentR = new THREE.Mesh(sideVentGeo, matFlashOuter);
  sideVentR.position.set(-0.18, 0, 0.34);
  muzzleFlashGroup.add(sideVentL);
  muzzleFlashGroup.add(sideVentR);
  muzzleFlashGroup.visible = false;
  scene.add(muzzleFlashGroup);

  // Indoor tracer projectile (bright core + outer glow)
  const tracerGroup = new THREE.Group();
  const tracerOuterMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.072, 0.072), matTracerOuter);
  const tracerCoreMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.042, 0.042), matTracerCore);
  tracerGroup.add(tracerOuterMesh);
  tracerGroup.add(tracerCoreMesh);
  tracerGroup.visible = false;
  scene.add(tracerGroup);

  // Artillery parabolic 155mm shell (angled nose + glowing orange/yellow base-bleed tail)
  const shellGroup = new THREE.Group();
  const shellBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.16), matOlive);
  const shellNose = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.11), matTracerCore);
  shellNose.position.set(0.36, 0, 0);
  const shellTail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.14), matTracerOuter);
  shellTail.position.set(-0.36, 0, 0);
  shellGroup.add(shellBody);
  shellGroup.add(shellNose);
  shellGroup.add(shellTail);
  shellGroup.visible = false;
  outdoorRangeRoot.add(shellGroup);

  // Artillery downrange detonation fireball (two-layer yellow core + orange outer sphere)
  const detonationGroup = new THREE.Group();
  const detOuter = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 0), matFlashOuter);
  const detCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), matFlashCore);
  detOuter.rotation.set(0.3, 0.5, 0.2);
  detonationGroup.add(detOuter);
  detonationGroup.add(detCore);
  detonationGroup.visible = false;
  outdoorRangeRoot.add(detonationGroup);

  // Pixelated muzzle smoke pool (16 cubes, caliber-driven activeSmokeCount)
  const smokeGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  interface SmokePuff {
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    delay: number;
    life: number;
    spin: number;
  }
  const smokePool: SmokePuff[] = [];
  const smokeRand = mulberry32(hashSeed("IEDS-RIG-BAL-01-SMOKE-V2"));
  for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
    const mesh = new THREE.Mesh(smokeGeo, matSmoke);
    mesh.visible = false;
    scene.add(mesh);
    smokePool.push({
      mesh,
      vx: 0.35 + smokeRand() * 1.15,
      vy: 0.6 + smokeRand() * 0.9,
      vz: (smokeRand() - 0.5) * 0.95,
      delay: smokeRand() * 0.14,
      life: 0.72 + smokeRand() * 0.68,
      spin: (smokeRand() - 0.5) * 2.5,
    });
  }

  // Artillery parabolic shell smoke trail pool (8 cubes)
  const shellTrailGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const shellTrailPool: THREE.Mesh[] = [];
  for (let i = 0; i < SHELL_TRAIL_SIZE; i++) {
    const m = new THREE.Mesh(shellTrailGeo, matSmoke);
    m.visible = false;
    outdoorRangeRoot.add(m);
    shellTrailPool.push(m);
  }

  // Artillery detonation expanding low-poly dust/smoke ring pool (10 cubes)
  const dustGeo = new THREE.BoxGeometry(0.24, 0.22, 0.24);
  interface DustChunk {
    mesh: THREE.Mesh;
    angle: number;
    speed: number;
    lift: number;
    spin: number;
  }
  const dustPool: DustChunk[] = [];
  const dustRand = mulberry32(hashSeed("IEDS-ARTILLERY-DUST-RING"));
  for (let i = 0; i < DUST_RING_SIZE; i++) {
    const m = new THREE.Mesh(dustGeo, matDust);
    m.visible = false;
    outdoorRangeRoot.add(m);
    dustPool.push({
      mesh: m,
      angle: (i / DUST_RING_SIZE) * Math.PI * 2 + (dustRand() - 0.5) * 0.25,
      speed: 1.45 + dustRand() * 0.75,
      lift: 0.9 + dustRand() * 0.65,
      spin: (dustRand() - 0.5) * 3.0,
    });
  }

  // ==========================================================================
  // FIXED LIGHTING RIG (Zero shader recompiles mid-shot)
  // ==========================================================================
  const hemiLight = new THREE.HemisphereLight(0xb8c8de, 0x1e2533, 1.28);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe8c2, 2.05);
  keyLight.position.set(-6.5, 14.2, 9.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 48;
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 10.5;
  keyLight.shadow.camera.bottom = -10.5;
  keyLight.shadow.bias = -0.0014;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const floodLeft = new THREE.PointLight(0xf5b942, 6.2, 13.0, 1.45);
  floodLeft.position.set(-2.6, 3.25, -0.65);
  scene.add(floodLeft);

  const floodRight = new THREE.PointLight(0xf5b942, 5.2, 12.5, 1.45);
  floodRight.position.set(2.4, 3.25, -0.85);
  scene.add(floodRight);

  const muzzleLight = new THREE.PointLight(0xfb923c, 0, 14, 1.5);
  scene.add(muzzleLight);

  const impactLight = new THREE.PointLight(0xfb923c, 0, 12, 1.45);
  impactLight.position.set(IMPACT_PAD_CENTER.x, 1.2, 0);
  scene.add(impactLight);

  const railArcLight = new THREE.PointLight(0x38bdf8, 0, 6.5, 1.6);
  railArcLight.position.set(-2.35, 1.38, 0.22);
  scene.add(railArcLight);

  const beaconLight = new THREE.SpotLight(0xe5484d, 0, 16, Math.PI / 3.6, 0.45, 1.35);
  beaconLight.position.set(-0.6, 3.3, -1.9);
  const beaconTarget = new THREE.Object3D();
  beaconTarget.position.set(0.2, 0.2, 0.1);
  scene.add(beaconTarget);
  beaconLight.target = beaconTarget;
  scene.add(beaconLight);

  // ==========================================================================
  // SCENE STATE, ORDNANCE SCALING & ON-DEMAND LOOP
  // ==========================================================================
  let currentTest: LiveFireTestRecord | null = options.initialTest;
  let reducedMotion = options.reducedMotion;
  let isVisible = true;
  let disposed = false;

  let impacts: ImpactPoint[] = [];
  let pressureCrossingTMs: number | null = null;

  let isPlaying = false;
  let playStartMs = 0;
  let lastQuantizedSweep: number | null = null;
  let lastQuantizedKm: number | null = null;
  let lastEmittedPhase: ReplayPhase | null = null;

  let isTweeningCam = false;
  let camTweenStartMs = 0;
  const tweenFromPos = camPos.clone();
  const tweenFromTarget = camTarget.clone();
  let tweenFromHeight = frustumHeight;
  const tweenToPos = camPos.clone();
  const tweenToTarget = camTarget.clone();
  let tweenToHeight = frustumHeight;

  // Artillery Range-view downrange tracking pan state
  let artilleryTrackingPanActive = false;
  let artillerySettledOnTarget = false;
  const panOriginPos = camPos.clone();
  const panOriginTarget = camTarget.clone();
  let panOriginHeight = frustumHeight;

  let rafId: number | null = null;
  let lastRenderTimeMs = 0;

  // Dynamic muzzle world coordinates updated whenever caliber/variant changes
  const activeMuzzleWorld = new THREE.Vector3(-1.52, INDOOR_BARREL_Y, 0);
  const activeImpact0World = new THREE.Vector3(IMPACT_PAD_CENTER.x, 0.12, 0);

  const colorCrimson = new THREE.Color(RANGE_SCOPE_COLORS.crimson);
  const colorBeaconOff = new THREE.Color(0x451a1d);
  const colorPropCore = new THREE.Color();
  const colorPropOuter = new THREE.Color();
  const colorPropChamber = new THREE.Color();
  const colorPropLight = new THREE.Color();
  const colorPropSmoke = new THREE.Color();

  function applyOrdnanceConfiguration() {
    const isArtillery = currentVariant === "artillery";
    indoorBayRoot.visible = !isArtillery;
    outdoorRangeRoot.visible = isArtillery;

    railgunGroup.visible = currentVariant === "railgun";
    missileGroup.visible = currentVariant === "missile_pod";
    cannonGroup.visible = currentVariant === "cannon";

    // Propulsion-matched colors (electric cyan for railgun, yellow/orange for conventional propellant)
    const propulsion = resolveRangePropulsion(currentVariant);
    const pal = RANGE_PROPULSION_COLORS[propulsion];
    colorPropCore.set(pal.core);
    colorPropOuter.set(pal.outer);
    colorPropChamber.set(pal.chamberGlow);
    colorPropLight.set(pal.lightBounce);
    colorPropSmoke.set(pal.smoke);

    matFlashCore.color.copy(colorPropCore);
    matFlashOuter.color.copy(colorPropOuter);
    matTracerCore.color.copy(colorPropCore);
    matTracerOuter.color.copy(colorPropOuter);
    matSmoke.color.copy(colorPropSmoke);
    muzzleLight.color.copy(colorPropLight);
    impactLight.color.set(RANGE_PROPULSION_COLORS.propellant.lightBounce);

    // Caliber & mass driven geometry scaling
    const {
      barrelLengthScale,
      barrelRadiusScale,
      breechBulkScale,
      tracerScale,
    } = caliberProfile;

    chamberCore.scale.set(breechBulkScale, breechBulkScale, breechBulkScale);
    indoorBarrelScaleGroup.scale.set(
      barrelLengthScale,
      barrelRadiusScale,
      barrelRadiusScale
    );
    howitzerBreech.scale.set(breechBulkScale, breechBulkScale, breechBulkScale);
    howitzerBarrelScaleGroup.scale.set(
      barrelLengthScale,
      barrelRadiusScale,
      barrelRadiusScale
    );

    tracerGroup.scale.set(tracerScale, tracerScale, tracerScale);
    shellGroup.scale.set(tracerScale, tracerScale, tracerScale);

    // Recompute exact world muzzle tip for current variant & barrel length
    if (isArtillery) {
      const localTipX = 0.14 + 2.38 * barrelLengthScale;
      const cosE = Math.cos(ARTILLERY_ELEV_RAD);
      const sinE = Math.sin(ARTILLERY_ELEV_RAD);
      activeMuzzleWorld.set(
        ARTILLERY_PAD_X + 0.1 + localTipX * cosE - 0.08 * sinE,
        ARTILLERY_PIVOT_Y + localTipX * sinE + 0.08 * cosE,
        0
      );
      sideVentL.visible = true;
      sideVentR.visible = true;
      beaconLight.position.set(ARTILLERY_PAD_X - 1.35, 2.55, -1.35);
      floodLeft.position.set(ARTILLERY_PAD_X + 0.6, 4.8, 1.5);
      floodLeft.distance = 16.5;
      floodRight.position.set(IMPACT_PAD_CENTER.x - 0.5, 4.8, 1.5);
      floodRight.distance = 16.5;

      // Full-range shadow frustum covering both x=-13 howitzer and x=+13 impact pad
      keyLight.position.set(-6.5, 14.2, 9.2);
      keyLight.target.position.set(0, 0, 0);
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 10.5;
      keyLight.shadow.camera.bottom = -10.5;
      keyLight.shadow.camera.far = 48;
      keyLight.shadow.camera.updateProjectionMatrix();
    } else {
      const baseTip =
        currentVariant === "railgun"
          ? 1.74
          : currentVariant === "missile_pod"
            ? 1.56
            : 1.76;
      activeMuzzleWorld.set(
        INDOOR_RIG_X + INDOOR_BREECH_LOCAL_X + baseTip * barrelLengthScale,
        INDOOR_BARREL_Y,
        0
      );
      sideVentL.visible = false;
      sideVentR.visible = false;
      beaconLight.position.set(-0.6, 3.3, -1.9);
      floodLeft.position.set(-2.6, 3.25, -0.65);
      floodLeft.distance = 13.0;
      floodRight.position.set(2.4, 3.25, -0.85);
      floodRight.distance = 12.5;

      keyLight.position.set(-5.8, 9.2, 5.4);
      keyLight.target.position.set(0, 0, 0);
      keyLight.shadow.camera.left = -8.5;
      keyLight.shadow.camera.right = 8.5;
      keyLight.shadow.camera.top = 6.0;
      keyLight.shadow.camera.bottom = -6.0;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.updateProjectionMatrix();
    }

    muzzleLight.position.set(
      activeMuzzleWorld.x + 0.25,
      activeMuzzleWorld.y + 0.15,
      0.22
    );
  }

  function populateImpactBuffers(points: ImpactPoint[]) {
    const count = Math.min(MAX_IMPACTS, points.length);
    const s = caliberProfile.impactRadiusScale;

    for (let i = 0; i < count; i++) {
      const pt = points[i];
      const discColor = pt.outsideTolerance ? failColor : nominalColor;

      // Indoor vertical witness plate (-X face)
      const indoorZ = -(pt.xMoa / PLATE_HALF_MOA) * PLATE_WORLD_HALF;
      const indoorY = PLATE_CENTER.y + (pt.yMoa / PLATE_HALF_MOA) * PLATE_WORLD_HALF;
      tmpMatrix.makeTranslation(PLATE_CENTER.x - 0.052, indoorY, indoorZ);
      tmpScaleMatrix.makeScale(1, s, s);
      tmpMatrix.multiply(tmpScaleMatrix);
      indoorImpactMesh.setMatrixAt(i, tmpMatrix);
      indoorImpactMesh.setColorAt(i, discColor);

      // Outdoor horizontal impact pad (+Y face)
      const padX =
        IMPACT_PAD_CENTER.x + (pt.xMoa / PLATE_HALF_MOA) * IMPACT_PAD_WORLD_HALF;
      const padZ = -(pt.yMoa / PLATE_HALF_MOA) * IMPACT_PAD_WORLD_HALF;
      tmpMatrix.makeTranslation(padX, IMPACT_PAD_CENTER.y + 0.012, padZ);
      tmpScaleMatrix.makeScale(s, 1, s);
      tmpMatrix.multiply(tmpScaleMatrix);
      outdoorImpactMesh.setMatrixAt(i, tmpMatrix);
      outdoorImpactMesh.setColorAt(i, discColor);

      if (i === 0) {
        activeImpact0World.set(padX, 0.14, padZ);
      }
    }

    if (count === 0) {
      activeImpact0World.set(IMPACT_PAD_CENTER.x, 0.14, 0);
    }

    for (let i = count; i < MAX_IMPACTS; i++) {
      indoorImpactMesh.setMatrixAt(i, zeroMatrix);
      indoorImpactMesh.setColorAt(i, nominalColor);
      outdoorImpactMesh.setMatrixAt(i, zeroMatrix);
      outdoorImpactMesh.setColorAt(i, nominalColor);
    }

    indoorImpactMesh.instanceMatrix.needsUpdate = true;
    if (indoorImpactMesh.instanceColor) indoorImpactMesh.instanceColor.needsUpdate = true;
    outdoorImpactMesh.instanceMatrix.needsUpdate = true;
    if (outdoorImpactMesh.instanceColor) outdoorImpactMesh.instanceColor.needsUpdate = true;
  }

  function applyRestPose() {
    const failed = Boolean(currentTest && !currentTest.as9100_pass);
    recoilGroup.position.x = 0;
    howitzerRecoilGroup.position.x = 0;

    matChamberGlow.emissive.copy(failed ? colorCrimson : colorPropChamber);
    matChamberGlow.emissiveIntensity = failed ? 0.25 : 0;

    matRailArc.opacity = 0;
    railArcLight.intensity = 0;
    muzzleFlashGroup.visible = false;
    muzzleLight.intensity = 0;
    impactLight.intensity = 0;
    tracerGroup.visible = false;
    shellGroup.visible = false;
    detonationGroup.visible = false;

    for (const puff of smokePool) puff.mesh.visible = false;
    for (const tMesh of shellTrailPool) tMesh.visible = false;
    for (const dChunk of dustPool) dChunk.mesh.visible = false;

    matGate1Curtain.opacity = 0.16;
    matGate2Curtain.opacity = 0.16;
    matGate1Edge.opacity = 0.58;
    matGate2Edge.opacity = 0.58;

    beaconLight.intensity = 0;
    matBeaconLens.color.copy(failed ? colorCrimson : colorBeaconOff);
    dopplerDishGroup.rotation.y = 0;

    matWitnessFace.map = failed ? indoorPlateFail : indoorPlateNominal;
    matWitnessFace.needsUpdate = true;
    matOutdoorPadFace.map = failed ? outdoorPadFail : outdoorPadNominal;
    matOutdoorPadFace.needsUpdate = true;

    impactMat.opacity = 1;
    indoorImpactMesh.count = impacts.length;
    outdoorImpactMesh.count = impacts.length;
  }

  function emitHudProgress(
    phase: ReplayPhase,
    tMs: number | null,
    downrangeKm: number | null,
    pressureMpa: number,
    velocityMps: number
  ) {
    if (!options.onPlaybackTime) return;
    const quantizedKm =
      downrangeKm !== null ? Math.round(downrangeKm * 5) / 5 : null;

    if (tMs === null) {
      if (
        lastQuantizedSweep !== null ||
        lastEmittedPhase !== phase ||
        lastQuantizedKm !== quantizedKm
      ) {
        lastQuantizedSweep = null;
        lastEmittedPhase = phase;
        lastQuantizedKm = quantizedKm;
        options.onPlaybackTime({
          phase,
          tMs: null,
          downrangeKm: quantizedKm,
          pressureMpa,
          velocityMps,
        });
      }
      return;
    }
    const tMax = currentTest
      ? getTelemetryDurationMs(currentTest.telemetry_series_json)
      : 8;
    const step = Math.max(0.05, tMax / 40);
    const quantized = Math.min(tMax, Math.round(tMs / step) * step);
    if (
      lastQuantizedSweep !== quantized ||
      lastEmittedPhase !== phase ||
      lastQuantizedKm !== quantizedKm
    ) {
      lastQuantizedSweep = quantized;
      lastEmittedPhase = phase;
      lastQuantizedKm = quantizedKm;
      options.onPlaybackTime({
        phase,
        tMs: quantized,
        downrangeKm: quantizedKm,
        pressureMpa,
        velocityMps,
      });
    }
  }

  function renderOnce() {
    if (disposed || !isVisible || document.hidden) return;
    renderer.render(scene, camera);
  }

  function stopLoopIfIdle() {
    if (!isPlaying && !isTweeningCam && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function scheduleLoop() {
    if (disposed || rafId !== null) return;
    if (!isPlaying && !isTweeningCam) return;
    if (!isVisible || document.hidden) return;
    rafId = requestAnimationFrame(tick);
  }

  function applyReducedMotionFrame(elapsedMs: number) {
    if (!currentTest) return true;
    const frac = Math.min(1, elapsedMs / REDUCED_REPLAY_MS);
    const series = currentTest.telemetry_series_json;
    const tMax = getTelemetryDurationMs(series);
    const failed = !currentTest.as9100_pass;
    const phase: ReplayPhase =
      frac < 0.45 ? "in_bore" : frac < 0.72 ? "flight" : "impact";

    indoorImpactMesh.count = impacts.length;
    outdoorImpactMesh.count = impacts.length;
    impactMat.opacity = easeInOutCubic(Math.min(1, frac / 0.72));

    const gatePulse = Math.sin(Math.min(1, frac / 0.65) * Math.PI);
    matGate1Curtain.opacity = 0.16 + gatePulse * 0.34;
    matGate2Curtain.opacity = 0.16 + gatePulse * 0.34;
    matGate1Edge.opacity = 0.58 + gatePulse * 0.38;
    matGate2Edge.opacity = 0.58 + gatePulse * 0.38;

    if (failed) {
      const tint = Math.sin(frac * Math.PI);
      matChamberGlow.emissive.copy(colorCrimson);
      matChamberGlow.emissiveIntensity = 0.25 + tint * 1.1;
      beaconLight.intensity = tint * 8;
      beaconTarget.position.set(0.2, 0.2, 0);
      matBeaconLens.color.copy(colorCrimson);
    }

    const done = frac >= 1;
    const sweepT = done || phase !== "in_bore" ? null : (frac / 0.45) * tMax;
    const km =
      currentVariant === "artillery" && phase !== "in_bore"
        ? phase === "flight"
          ? Math.round(((frac - 0.45) / 0.27) * 24.0 * 10) / 10
          : 24.0
        : null;
    emitHudProgress(
      phase,
      sweepT,
      km,
      currentTest.peak_pressure_mpa,
      currentTest.mean_velocity_mps
    );
    return done;
  }

  function evalArtilleryArcPoint(u: number, out: THREE.Vector3) {
    // Quadratic Bezier P0 (muzzle) -> P1 (apex control) -> P2 (first impact point)
    const p0x = activeMuzzleWorld.x;
    const p0y = activeMuzzleWorld.y;
    const p0z = 0;
    const p2x = activeImpact0World.x;
    const p2y = activeImpact0World.y;
    const p2z = activeImpact0World.z;
    // Choose control point P1 so curve peaks cleanly at ARTILLERY_ARC_APEX_Y
    const p1x = (p0x + p2x) * 0.5;
    const p1y = 2 * ARTILLERY_ARC_APEX_Y - 0.5 * (p0y + p2y);
    const p1z = p2z * 0.4;

    const inv = 1 - u;
    out.set(
      inv * inv * p0x + 2 * inv * u * p1x + u * u * p2x,
      inv * inv * p0y + 2 * inv * u * p1y + u * u * p2y,
      inv * inv * p0z + 2 * inv * u * p1z + u * u * p2z
    );
  }

  const arcPosTmp = new THREE.Vector3();
  const arcAheadTmp = new THREE.Vector3();
  const launchCamPosTmp = new THREE.Vector3();
  const panDestTargetTmp = new THREE.Vector3();

  function updateArtilleryTrackingCamera(elapsedMs: number) {
    if (!artilleryTrackingPanActive || currentView !== "bay" || reducedMotion) {
      return;
    }
    if (elapsedMs <= 380) {
      // Smooth glide from wide overview (or settled impact zone) onto howitzer firing pad
      const t = easeInOutCubic(Math.min(1, elapsedMs / 380));
      launchCamPosTmp.copy(ARTILLERY_LAUNCH_TARGET).add(ARTILLERY_PAN_OFFSET);
      camPos.lerpVectors(panOriginPos, launchCamPosTmp, t);
      camTarget.lerpVectors(panOriginTarget, ARTILLERY_LAUNCH_TARGET, t);
      frustumHeight =
        panOriginHeight + (ARTILLERY_LAUNCH_HEIGHT - panOriginHeight) * t;
    } else if (elapsedMs <= 1250) {
      // Hold close on howitzer firing pad for recoil & muzzle blast
      camTarget.copy(ARTILLERY_LAUNCH_TARGET);
      camPos.copy(ARTILLERY_LAUNCH_TARGET).add(ARTILLERY_PAN_OFFSET);
      frustumHeight = ARTILLERY_LAUNCH_HEIGHT;
    } else if (elapsedMs <= 2750) {
      // Smoothly pan downrange following the shell across 26 units, widening slightly at apex
      const u = Math.min(1, Math.max(0, (elapsedMs - 1250) / 1500));
      const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
      const apexLift = Math.sin(Math.PI * u);
      panDestTargetTmp.set(
        ARTILLERY_LAUNCH_TARGET.x +
          (ARTILLERY_SETTLE_TARGET.x - ARTILLERY_LAUNCH_TARGET.x) * s,
        ARTILLERY_LAUNCH_TARGET.y +
          (ARTILLERY_SETTLE_TARGET.y - ARTILLERY_LAUNCH_TARGET.y) * s +
          apexLift * 4.4,
        0
      );
      camTarget.copy(panDestTargetTmp);
      camPos.copy(camTarget).add(ARTILLERY_PAN_OFFSET);
      frustumHeight =
        ARTILLERY_LAUNCH_HEIGHT +
        (ARTILLERY_SETTLE_HEIGHT - ARTILLERY_LAUNCH_HEIGHT) * s +
        apexLift * 2.4;
    } else {
      // Settle cleanly over the distant target pad for steep detonation & cratering
      camTarget.copy(ARTILLERY_SETTLE_TARGET);
      camPos.copy(ARTILLERY_SETTLE_TARGET).add(ARTILLERY_PAN_OFFSET);
      frustumHeight = ARTILLERY_SETTLE_HEIGHT;
    }

    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    updateCameraProjection();
  }

  function applyFullMotionFrame(elapsedMs: number) {
    if (!currentTest) return true;
    const isArtillery = currentVariant === "artillery";
    if (isArtillery && artilleryTrackingPanActive) {
      updateArtilleryTrackingCamera(elapsedMs);
    }
    const frame = evaluateReplayFrame(elapsedMs, {
      series: currentTest.telemetry_series_json,
      totalImpacts: impacts.length,
      as9100Pass: currentTest.as9100_pass,
      peakPressureMpa: currentTest.peak_pressure_mpa,
      meanVelocityMps: currentTest.mean_velocity_mps,
      pressureCrossingTMs,
      isArtillery,
      recoilRecoveryMs: caliberProfile.recoilRecoveryMs,
    });

    // 1. Caliber/mass-driven recoil stroke & chamber glow
    const recoilDist = frame.recoilAmount * caliberProfile.recoilStroke;
    if (isArtillery) {
      howitzerRecoilGroup.position.x = -recoilDist;
      recoilGroup.position.x = 0;
    } else {
      recoilGroup.position.x = -recoilDist;
      howitzerRecoilGroup.position.x = 0;
    }

    if (frame.overpressureFlash > 0.05) {
      matChamberGlow.emissive.copy(colorCrimson);
      matChamberGlow.emissiveIntensity = 0.55 + frame.overpressureFlash * 2.2;
    } else {
      matChamberGlow.emissive.copy(colorPropChamber);
      matChamberGlow.emissiveIntensity = frame.chamberGlow * 1.5;
    }

    // 2. Railgun electromagnetic discharge arc
    if (currentVariant === "railgun") {
      const arcBoost = Math.max(frame.chamberGlow * 0.85, frame.muzzleFlash);
      matRailArc.opacity = arcBoost > 0.08 ? 0.35 + arcBoost * 0.65 : 0;
      railArcLight.intensity = arcBoost * 9.5;
    } else {
      matRailArc.opacity = 0;
      railArcLight.intensity = 0;
    }

    // 3. Two-layer propulsion-matched muzzle flash + dynamic PointLight bounce
    if (frame.muzzleFlash > 0.02) {
      muzzleFlashGroup.visible = true;
      muzzleFlashGroup.position.copy(activeMuzzleWorld);
      muzzleFlashGroup.rotation.z = isArtillery ? ARTILLERY_ELEV_RAD : 0;
      const blastBase = caliberProfile.muzzleBlastScale;
      const pulse = 0.62 + frame.muzzleFlash * 0.68;
      const s = blastBase * pulse;
      muzzleFlashGroup.scale.set(s * 1.25, s, s);
      flashOuterMesh.rotation.x = elapsedMs * 0.03;
      flashOuterMesh.rotation.y = elapsedMs * 0.04;
      muzzleLight.intensity = frame.muzzleFlash * (20 + caliberProfile.heaviness * 12);
    } else {
      muzzleFlashGroup.visible = false;
      muzzleLight.intensity = 0;
    }

    // 4. Smoke cubes rising & shrinking (count & cube scale driven by caliber/mass)
    const activeSmokeCount = Math.min(SMOKE_POOL_SIZE, caliberProfile.activeSmokeCount);
    if (frame.smokeElapsedSec > 0) {
      const dirX = isArtillery ? Math.cos(ARTILLERY_ELEV_RAD) : 1;
      const dirY = isArtillery ? Math.sin(ARTILLERY_ELEV_RAD) : 0;
      for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
        const puff = smokePool[i];
        if (i >= activeSmokeCount) {
          puff.mesh.visible = false;
          continue;
        }
        const age = frame.smokeElapsedSec - puff.delay;
        if (age > 0 && age < puff.life) {
          const lifeFrac = age / puff.life;
          puff.mesh.visible = true;
          puff.mesh.position.set(
            activeMuzzleWorld.x + (puff.vx * dirX) * age,
            activeMuzzleWorld.y + (puff.vx * dirY + puff.vy * 0.85) * age,
            puff.vz * age
          );
          const s = Math.max(0.15, (1 - lifeFrac) * 1.12 * caliberProfile.smokeCubeScale);
          puff.mesh.scale.setScalar(s);
          puff.mesh.rotation.y = age * puff.spin;
        } else {
          puff.mesh.visible = false;
        }
      }
    } else {
      for (const puff of smokePool) puff.mesh.visible = false;
    }

    // 5. Flight & Impact effects (Indoor direct tracer vs Outdoor parabolic 155mm arc)
    if (isArtillery) {
      tracerGroup.visible = false;

      if (frame.flightProgress !== null) {
        shellGroup.visible = true;
        evalArtilleryArcPoint(frame.flightProgress, arcPosTmp);
        evalArtilleryArcPoint(Math.min(1, frame.flightProgress + 0.02), arcAheadTmp);
        shellGroup.position.copy(arcPosTmp);
        shellGroup.rotation.z = Math.atan2(
          arcAheadTmp.y - arcPosTmp.y,
          arcAheadTmp.x - arcPosTmp.x
        );
        // Mid-range Doppler radar tracks shell across the proving ground
        dopplerDishGroup.rotation.y = Math.atan2(arcPosTmp.x, 3.2) * 0.85;

        // Rising pixelated smoke trail trailing behind shell in flight
        for (let i = 0; i < SHELL_TRAIL_SIZE; i++) {
          const trailU = frame.flightProgress - (i + 1) * 0.036;
          const m = shellTrailPool[i];
          if (trailU > 0.01) {
            evalArtilleryArcPoint(trailU, arcAheadTmp);
            m.visible = true;
            const age = (frame.flightProgress - trailU) * 1.9;
            m.position.set(arcAheadTmp.x, arcAheadTmp.y + age * 0.42, arcAheadTmp.z);
            m.scale.setScalar(Math.max(0.25, (1 - i / SHELL_TRAIL_SIZE) * 1.15));
          } else {
            m.visible = false;
          }
        }
      } else {
        shellGroup.visible = false;
        for (const m of shellTrailPool) m.visible = false;
      }

      // Downrange detonation orange-yellow fireball + ground flash bounce
      if (frame.detonationFlash > 0.02) {
        detonationGroup.visible = true;
        detonationGroup.position.set(
          activeImpact0World.x,
          activeImpact0World.y + 0.25,
          activeImpact0World.z
        );
        const detScale =
          caliberProfile.muzzleBlastScale * (0.55 + frame.detonationFlash * 1.15);
        detonationGroup.scale.set(detScale, detScale * 0.92, detScale);
        detOuter.rotation.y = elapsedMs * 0.025;
        impactLight.position.set(
          activeImpact0World.x,
          1.15,
          activeImpact0World.z + 0.25
        );
        impactLight.intensity = frame.detonationFlash * 28;
      } else {
        detonationGroup.visible = false;
        impactLight.intensity = 0;
      }

      // Expanding low-poly dust/smoke ring on shell landing
      if (frame.dustElapsedSec > 0 && frame.dustElapsedSec < 0.95) {
        const dustFrac = frame.dustElapsedSec / 0.95;
        for (const d of dustPool) {
          d.mesh.visible = true;
          const dist = d.speed * frame.dustElapsedSec;
          const arcH = Math.sin(dustFrac * Math.PI) * d.lift;
          d.mesh.position.set(
            activeImpact0World.x + Math.cos(d.angle) * dist,
            activeImpact0World.y + 0.08 + arcH,
            activeImpact0World.z + Math.sin(d.angle) * dist
          );
          d.mesh.scale.setScalar(Math.max(0.18, (1 - dustFrac) * 1.25));
          d.mesh.rotation.y = frame.dustElapsedSec * d.spin;
        }
      } else {
        for (const d of dustPool) d.mesh.visible = false;
      }

      impactMat.opacity = 1;
      outdoorImpactMesh.count = frame.visibleImpacts;
    } else {
      shellGroup.visible = false;
      detonationGroup.visible = false;
      impactLight.intensity = 0;
      for (const m of shellTrailPool) m.visible = false;
      for (const d of dustPool) d.mesh.visible = false;

      if (frame.flightProgress !== null) {
        tracerGroup.visible = true;
        const travelX =
          activeMuzzleWorld.x +
          frame.flightProgress * (PLATE_CENTER.x - 0.1 - activeMuzzleWorld.x);
        tracerGroup.position.set(travelX, INDOOR_BARREL_Y, 0);
      } else {
        tracerGroup.visible = false;
      }

      matGate1Curtain.opacity = 0.16 + frame.gate1Boost * 0.52;
      matGate1Edge.opacity = 0.58 + frame.gate1Boost * 0.42;
      matGate2Curtain.opacity = 0.16 + frame.gate2Boost * 0.52;
      matGate2Edge.opacity = 0.58 + frame.gate2Boost * 0.42;

      impactMat.opacity = 1;
      indoorImpactMesh.count = frame.visibleImpacts;
    }

    // 6. Crimson overpressure warning beacon (strictly during a failed replay)
    if (!currentTest.as9100_pass) {
      const sweepAngle = (elapsedMs / 380) * Math.PI;
      beaconTarget.position.set(
        (isArtillery ? ARTILLERY_PAD_X : 0) + Math.cos(sweepAngle) * 3.4,
        0.35,
        Math.sin(sweepAngle) * 1.8
      );
      beaconLight.intensity =
        frame.beaconEnvelope * 14 + frame.overpressureFlash * 16;
      matBeaconLens.color.copy(colorCrimson);
    } else {
      beaconLight.intensity = 0;
      matBeaconLens.color.copy(colorBeaconOff);
    }

    emitHudProgress(
      frame.phase,
      frame.sweepTMs,
      frame.downrangeKm,
      frame.pressureMpa,
      frame.velocityMps
    );
    return frame.done;
  }

  function tick(now: number) {
    rafId = null;
    if (disposed || !isVisible || document.hidden) return;

    if (now - lastRenderTimeMs < TARGET_FPS_MS - 2) {
      scheduleLoop();
      return;
    }
    lastRenderTimeMs = now;

    if (isTweeningCam) {
      const t = Math.min(1, (now - camTweenStartMs) / CAMERA_TWEEN_MS);
      const eased = easeInOutCubic(t);
      camPos.lerpVectors(tweenFromPos, tweenToPos, eased);
      camTarget.lerpVectors(tweenFromTarget, tweenToTarget, eased);
      frustumHeight =
        tweenFromHeight + (tweenToHeight - tweenFromHeight) * eased;
      camera.position.copy(camPos);
      camera.lookAt(camTarget);
      updateCameraProjection();
      if (t >= 1) {
        isTweeningCam = false;
      }
    }

    if (isPlaying) {
      const elapsedMs = Math.max(0, now - playStartMs);
      const finished = reducedMotion
        ? applyReducedMotionFrame(elapsedMs)
        : applyFullMotionFrame(elapsedMs);
      if (finished) {
        isPlaying = false;
        if (artilleryTrackingPanActive) {
          artilleryTrackingPanActive = false;
          artillerySettledOnTarget = true;
        }
        applyRestPose();
        emitHudProgress(
          "impact",
          null,
          null,
          currentTest?.peak_pressure_mpa ?? 0,
          currentTest?.mean_velocity_mps ?? 0
        );
        options.onPlaybackChange?.("complete");
      }
    }

    renderer.render(scene, camera);

    if (isPlaying || isTweeningCam) {
      scheduleLoop();
    } else {
      stopLoopIfIdle();
    }
  }

  function handleVisibilityChange() {
    if (disposed) return;
    if (!document.hidden && isVisible) {
      if (isPlaying || isTweeningCam) {
        scheduleLoop();
      } else {
        renderOnce();
      }
    } else if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);

  function snapCameraToPreset(preset: CameraPreset) {
    isTweeningCam = false;
    artilleryTrackingPanActive = false;
    artillerySettledOnTarget = false;
    camPos.copy(preset.pos);
    camTarget.copy(preset.target);
    frustumHeight = effectivePresetHeight(preset);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    updateCameraProjection();
  }

  function hydrateTest(test: LiveFireTestRecord | null, autoPlay: boolean) {
    currentTest = test;
    if (test) {
      impacts = computeImpactPattern({
        testId: test.id,
        dispersionMoa: test.dispersion_moa,
        roundsFired: test.rounds_fired,
        maxImpacts: MAX_IMPACTS,
      });
      pressureCrossingTMs = findPressureLimitCrossingMs(
        test.telemetry_series_json
      );
    } else {
      impacts = [];
      pressureCrossingTMs = null;
    }
    populateImpactBuffers(impacts);

    if (autoPlay && test) {
      startPlayback();
    } else {
      isPlaying = false;
      artilleryTrackingPanActive = false;
      lastEmittedPhase = null;
      lastQuantizedKm = null;
      emitHudProgress(
        "impact",
        null,
        null,
        test?.peak_pressure_mpa ?? 0,
        test?.mean_velocity_mps ?? 0
      );
      applyRestPose();
      options.onPlaybackChange?.(test ? "complete" : "idle");
      renderOnce();
      stopLoopIfIdle();
    }
  }

  function startPlayback() {
    if (!currentTest) return;
    isPlaying = true;
    playStartMs = performance.now();
    lastRenderTimeMs = 0;
    lastQuantizedSweep = null;
    lastQuantizedKm = null;
    lastEmittedPhase = null;

    // In Range view (non-reduced motion) for artillery, engage downrange tracking pan
    if (currentVariant === "artillery" && currentView === "bay" && !reducedMotion) {
      isTweeningCam = false;
      artilleryTrackingPanActive = true;
      artillerySettledOnTarget = false;
      panOriginPos.copy(camPos);
      panOriginTarget.copy(camTarget);
      panOriginHeight = frustumHeight;
    } else {
      artilleryTrackingPanActive = false;
    }

    applyRestPose();
    indoorImpactMesh.count = reducedMotion ? impacts.length : 0;
    outdoorImpactMesh.count = reducedMotion ? impacts.length : 0;
    impactMat.opacity = reducedMotion ? 0 : 1;
    options.onPlaybackChange?.("playing");
    renderOnce();
    scheduleLoop();
  }

  applyOrdnanceConfiguration();
  hydrateTest(options.initialTest, false);

  return {
    setTest(test, opts) {
      hydrateTest(test, Boolean(opts?.autoPlay));
    },
    setOrdnance(variant, caliberMm, massGrams) {
      const envChanged =
        (currentVariant === "artillery") !== (variant === "artillery");
      currentVariant = variant;
      caliberProfile = computeCaliberScale(caliberMm, massGrams);
      applyOrdnanceConfiguration();
      populateImpactBuffers(impacts);
      if (envChanged) {
        snapCameraToPreset(getActiveCameraPreset(currentVariant, currentView));
      }
      if (!isPlaying) {
        applyRestPose();
      }
      renderOnce();
    },
    setView(view) {
      const needsResetToWide =
        view === "bay" &&
        currentVariant === "artillery" &&
        (artillerySettledOnTarget || artilleryTrackingPanActive);
      if (currentView === view && !needsResetToWide) return;
      currentView = view;
      artilleryTrackingPanActive = false;
      artillerySettledOnTarget = false;
      const dest = getActiveCameraPreset(currentVariant, view);
      const destHeight = effectivePresetHeight(dest);

      if (reducedMotion) {
        snapCameraToPreset(dest);
        renderOnce();
        return;
      }

      tweenFromPos.copy(camPos);
      tweenFromTarget.copy(camTarget);
      tweenFromHeight = frustumHeight;
      tweenToPos.copy(dest.pos);
      tweenToTarget.copy(dest.target);
      tweenToHeight = destHeight;
      camTweenStartMs = performance.now();
      isTweeningCam = true;
      lastRenderTimeMs = 0;
      scheduleLoop();
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    setVisible(visible) {
      isVisible = visible;
      if (visible && !document.hidden) {
        if (isPlaying || isTweeningCam) {
          scheduleLoop();
        } else {
          renderOnce();
        }
      } else if (!visible && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    play() {
      startPlayback();
    },
    resize(width, height) {
      if (disposed || width < 1 || height < 1) return;
      aspect = Math.max(0.5, width / Math.max(1, height));
      renderer.setSize(width, height, false);
      if (!isTweeningCam && !artilleryTrackingPanActive && !artillerySettledOnTarget) {
        frustumHeight = effectivePresetHeight(
          getActiveCameraPreset(currentVariant, currentView)
        );
      }
      updateCameraProjection();
      renderOnce();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const mat of mats) {
            if (mat && !disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose();
            }
          }
        }
      });

      indoorPlateNominal.dispose();
      indoorPlateFail.dispose();
      outdoorPadNominal.dispose();
      outdoorPadFail.dispose();

      keyLight.shadow.map?.dispose();
      keyLight.dispose();
      hemiLight.dispose();
      floodLeft.dispose();
      floodRight.dispose();
      muzzleLight.dispose();
      impactLight.dispose();
      railArcLight.dispose();
      beaconLight.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
