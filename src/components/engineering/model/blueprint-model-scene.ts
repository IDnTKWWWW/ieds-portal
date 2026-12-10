// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Three.js 3D Blueprint Inspector
// ----------------------------------------------------------------------------
// ONLY BP2 module importing `three`, `OBJLoader`, `GLTFLoader`, and
// `OrbitControls`. Dynamically imported inside BlueprintModelViewer strictly
// after confirming WebGL2 availability.
// ============================================================================

import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type Blueprint3DFormat = "glb" | "obj";

export interface BlueprintModelStats {
  meshes: number;
  triangles: number;
}

export interface BlueprintModelSceneOptions {
  initialWidth: number;
  initialHeight: number;
  reducedMotion: boolean;
  wireframe: boolean;
  onStateChange?: (
    state: "loading" | "ready" | "error",
    detail?: { stats?: BlueprintModelStats; error?: string }
  ) => void;
}

export interface BlueprintModelSceneController {
  loadModel: (url: string, format: Blueprint3DFormat) => void;
  setWireframe: (enabled: boolean) => void;
  resetCamera: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const VAULT_BG = 0x0b0d14;
const TARGET_FIT_SIZE = 2.45;

function disposeMaterialAndTextures(mat: THREE.Material) {
  const rec = mat as unknown as Record<string, unknown>;
  const textureKeys = [
    "map",
    "normalMap",
    "roughnessMap",
    "metalnessMap",
    "emissiveMap",
    "aoMap",
    "alphaMap",
    "bumpMap",
    "lightMap",
    "envMap",
  ];
  for (const key of textureKeys) {
    const val = rec[key];
    if (val instanceof THREE.Texture) {
      val.dispose();
    }
  }
  mat.dispose();
}

function disposeObjectTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) materials.add(m);
      }
    }
  });

  for (const g of geometries) g.dispose();
  for (const m of materials) disposeMaterialAndTextures(m);
}

export function createBlueprintModelScene(
  canvas: HTMLCanvasElement,
  options: BlueprintModelSceneOptions
): BlueprintModelSceneController {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(
    Math.max(1, options.initialWidth),
    Math.max(1, options.initialHeight),
    false
  );
  renderer.setClearColor(VAULT_BG, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(VAULT_BG);

  const camera = new THREE.PerspectiveCamera(
    38,
    Math.max(0.5, options.initialWidth / Math.max(1, options.initialHeight)),
    0.05,
    120
  );
  camera.position.set(3.1, 1.9, 3.4);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !options.reducedMotion;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.minDistance = 0.6;
  controls.maxDistance = 24;
  controls.target.set(0, 0, 0);
  controls.update();

  // Calibrated Studio CAD Lighting (crisp PBR for .glb + machined gunmetal for .obj)
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x161b26, 1.05);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.95);
  keyLight.position.set(4.5, 6.2, 5.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
  rimLight.position.set(-5.0, 3.0, -4.2);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0x94a3b8, 0.5);
  fillLight.position.set(0.0, -4.0, 2.5);
  scene.add(fillLight);

  // Subtle precision CAD datum grid under the centered model
  const grid = new THREE.GridHelper(5.2, 14, 0x334155, 0x1e2533);
  grid.position.y = -0.8;
  scene.add(grid);

  const modelAnchor = new THREE.Group();
  scene.add(modelAnchor);

  const objLoader = new OBJLoader();
  const gltfLoader = new GLTFLoader();

  let disposed = false;
  let loadSeq = 0;
  let wireframeEnabled = options.wireframe;
  let activeModelRoot: THREE.Object3D | null = null;

  const defaultCamPos = new THREE.Vector3(3.1, 1.9, 3.4);
  const defaultCamTarget = new THREE.Vector3(0, 0, 0);

  // On-demand render loop (runs ONLY while user drags or damping settles -> 0 idle GPU frames)
  let rafId: number | null = null;
  let isInteracting = false;
  let settleFramesLeft = 0;

  function renderFrame() {
    if (disposed) return;
    renderer.render(scene, camera);
  }

  function stepLoop() {
    rafId = null;
    if (disposed) return;
    const moved = controls.update();
    renderer.render(scene, camera);
    if (isInteracting || moved || settleFramesLeft > 0) {
      if (!isInteracting && !moved && settleFramesLeft > 0) {
        settleFramesLeft -= 1;
      }
      rafId = requestAnimationFrame(stepLoop);
    }
  }

  function scheduleRender(settleFrames = 8) {
    if (disposed) return;
    settleFramesLeft = Math.max(settleFramesLeft, settleFrames);
    if (rafId === null) {
      rafId = requestAnimationFrame(stepLoop);
    }
  }

  const handleControlStart = () => {
    isInteracting = true;
    scheduleRender(24);
  };
  const handleControlEnd = () => {
    isInteracting = false;
    scheduleRender(controls.enableDamping ? 36 : 1);
  };
  const handleControlChange = () => {
    scheduleRender(controls.enableDamping ? 12 : 1);
  };

  controls.addEventListener("start", handleControlStart);
  controls.addEventListener("end", handleControlEnd);
  controls.addEventListener("change", handleControlChange);

  function applyWireframeToTree(root: THREE.Object3D, enabled: boolean) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ("wireframe" in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = enabled;
        }
      }
    });
  }

  function clearActiveModel() {
    if (activeModelRoot) {
      modelAnchor.remove(activeModelRoot);
      disposeObjectTree(activeModelRoot);
      activeModelRoot = null;
    }
  }

  function mountAndFitModel(root: THREE.Object3D, format: Blueprint3DFormat) {
    let meshCount = 0;
    let triangleCount = 0;

    // Shared crisp gunmetal CAD material for .obj meshes (per-model instance so disposal is isolated)
    const objGunmetalMat =
      format === "obj"
        ? new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            roughness: 0.42,
            metalness: 0.58,
            wireframe: wireframeEnabled,
          })
        : null;

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshCount += 1;
      const geo = obj.geometry as THREE.BufferGeometry | undefined;
      if (geo) {
        if (!geo.attributes.normal) {
          geo.computeVertexNormals();
        }
        if (geo.index) {
          triangleCount += Math.floor(geo.index.count / 3);
        } else if (geo.attributes.position) {
          triangleCount += Math.floor(geo.attributes.position.count / 3);
        }
      }
      if (format === "obj" && objGunmetalMat) {
        if (obj.material) {
          const oldMats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const m of oldMats) disposeMaterialAndTextures(m);
        }
        obj.material = objGunmetalMat;
      }
    });

    if (format === "glb") {
      applyWireframeToTree(root, wireframeEnabled);
    }

    // Auto-center & normalize bounding box with THREE.Box3
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scaleFactor = TARGET_FIT_SIZE / maxDim;

    const wrapper = new THREE.Group();
    root.position.set(-center.x, -center.y, -center.z);
    wrapper.add(root);
    wrapper.scale.setScalar(scaleFactor);

    modelAnchor.add(wrapper);
    activeModelRoot = wrapper;

    // Seat datum grid neatly beneath the fitted model
    const fittedHalfY = (size.y * scaleFactor) / 2;
    grid.position.y = -Math.max(0.25, fittedHalfY) - 0.04;

    // Fit PerspectiveCamera cleanly to bounding sphere
    const fittedBox = new THREE.Box3().setFromObject(wrapper);
    const sphere = new THREE.Sphere();
    fittedBox.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, 0.5);
    const fovRad = (camera.fov * Math.PI) / 180;
    const fitDist = (radius / Math.sin(fovRad / 2)) * 1.15;

    defaultCamTarget.set(0, 0, 0);
    defaultCamPos.set(fitDist * 0.68, fitDist * 0.42, fitDist * 0.72);
    camera.position.copy(defaultCamPos);
    controls.target.copy(defaultCamTarget);
    controls.minDistance = Math.max(0.4, radius * 0.65);
    controls.maxDistance = Math.max(12, radius * 8);
    controls.update();

    renderFrame();
    options.onStateChange?.("ready", {
      stats: { meshes: meshCount, triangles: triangleCount },
    });
  }

  function loadModel(url: string, format: Blueprint3DFormat) {
    if (disposed) return;
    const token = ++loadSeq;
    clearActiveModel();
    renderFrame();
    options.onStateChange?.("loading");

    if (format === "glb") {
      gltfLoader.load(
        url,
        (gltf) => {
          if (disposed || token !== loadSeq) {
            disposeObjectTree(gltf.scene);
            return;
          }
          mountAndFitModel(gltf.scene, "glb");
        },
        undefined,
        () => {
          if (disposed || token !== loadSeq) return;
          options.onStateChange?.("error", {
            error: "Unable to parse GLB binary mesh.",
          });
        }
      );
    } else {
      objLoader.load(
        url,
        (objGroup) => {
          if (disposed || token !== loadSeq) {
            disposeObjectTree(objGroup);
            return;
          }
          mountAndFitModel(objGroup, "obj");
        },
        undefined,
        () => {
          if (disposed || token !== loadSeq) return;
          options.onStateChange?.("error", {
            error: "Unable to parse OBJ mesh geometry.",
          });
        }
      );
    }
  }

  renderFrame();

  return {
    loadModel,
    setWireframe(enabled) {
      wireframeEnabled = enabled;
      if (activeModelRoot) {
        applyWireframeToTree(activeModelRoot, enabled);
        renderFrame();
      }
    },
    resetCamera() {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultCamTarget);
      controls.update();
      scheduleRender(controls.enableDamping ? 16 : 1);
    },
    resize(width, height) {
      if (disposed || width < 1 || height < 1) return;
      camera.aspect = Math.max(0.5, width / Math.max(1, height));
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderFrame();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      loadSeq += 1;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      controls.removeEventListener("start", handleControlStart);
      controls.removeEventListener("end", handleControlEnd);
      controls.removeEventListener("change", handleControlChange);
      controls.dispose();
      clearActiveModel();

      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        for (const m of grid.material) m.dispose();
      } else {
        grid.material.dispose();
      }

      hemiLight.dispose();
      keyLight.dispose();
      rimLight.dispose();
      fillLight.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
