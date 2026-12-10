"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { LiveFireTestRecord } from "@/types/ieds";
import { AS9100_MAX_DISPERSION_MOA } from "@/lib/live-fire-telemetry";
import { formatDecimal, formatInteger } from "@/lib/format";
import {
  RIG_VARIANT_DESCRIPTIONS,
  computeImpactPattern,
  formatCaliberMm,
  formatProjectileMass,
  resolveContractOrdnanceSpec,
  resolveRangePropulsion,
  resolveRangeRigVariant,
  type RangeCameraView,
} from "@/lib/live-fire-range";
import { drawRangeFallback2D } from "@/components/qa-testing/range/range-fallback-2d";
import type {
  RangePlaybackHudInfo,
  RangeSceneController,
} from "@/components/qa-testing/range/range-scene";

interface LiveFireRangeViewportProps {
  contractNumber: string;
  rigCode: string;
  caliberMm: number | null;
  projectileMassG: number | null;
  test: LiveFireTestRecord | null;
  autoPlayTestId: string | null;
  onPlaybackTime?: (tMs: number | null) => void;
}

type RendererMode = "pending" | "webgl" | "canvas2d";
type PlaybackState = "idle" | "playing" | "complete";

function supportsWebGL2(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2", {
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function computeIntegerPixelLayout(cssW: number, cssH: number) {
  const safeW = Math.max(120, Math.floor(cssW));
  const safeH = Math.max(120, Math.floor(cssH));
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const devW = Math.round(safeW * dpr);
  const devH = Math.round(safeH * dpr);
  const scale = Math.max(2, Math.ceil(devW / 360));
  const iw = Math.max(140, Math.floor(devW / scale));
  const ih = Math.max(96, Math.floor(devH / scale));
  return {
    iw,
    ih,
    displayW: (iw * scale) / dpr,
    displayH: (ih * scale) / dpr,
  };
}

export function LiveFireRangeViewport({
  contractNumber,
  rigCode,
  caliberMm,
  projectileMassG,
  test,
  autoPlayTestId,
  onPlaybackTime,
}: LiveFireRangeViewportProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<RangeSceneController | null>(null);
  const autoPlayedIdsRef = useRef<Set<string>>(new Set());

  const [isNearViewport, setIsNearViewport] = useState(false);
  const [rendererMode, setRendererMode] = useState<RendererMode>("pending");
  const [view, setView] = useState<RangeCameraView>("bay");
  const [playback, setPlayback] = useState<PlaybackState>(
    test ? "complete" : "idle"
  );
  const [internalSize, setInternalSize] = useState("0x0");
  const [liveHud, setLiveHud] = useState<RangePlaybackHudInfo | null>(null);

  const ordnance = useMemo(
    () =>
      resolveContractOrdnanceSpec(contractNumber, caliberMm, projectileMassG),
    [contractNumber, caliberMm, projectileMassG]
  );

  const variant = useMemo(
    () => resolveRangeRigVariant(contractNumber, ordnance.caliberMm),
    [contractNumber, ordnance.caliberMm]
  );

  const propulsion = useMemo(() => resolveRangePropulsion(variant), [variant]);
  const isArtillery = variant === "artillery";

  const impacts = useMemo(() => {
    if (!test) return [];
    return computeImpactPattern({
      testId: test.id,
      dispersionMoa: test.dispersion_moa,
      roundsFired: test.rounds_fired,
      maxImpacts: 24,
    });
  }, [test]);

  const sceneAriaLabel = useMemo(() => {
    const viewLabel =
      view === "target"
        ? isArtillery
          ? "impact pad target close-up"
          : "witness plate target close-up"
        : view === "front"
          ? "front three-quarter weapon view"
          : isArtillery
            ? "outdoor proving ground overview"
            : "bay overview";
    const rigLabel = `${rigCode} ${formatCaliberMm(ordnance.caliberMm)} ${RIG_VARIANT_DESCRIPTIONS[variant]}`;
    if (!test) {
      return `Range cam, ${viewLabel}. ${rigLabel} on standby with empty target and ${AS9100_MAX_DISPERSION_MOA} MOA tolerance ring.`;
    }
    const standing =
      test.dispersion_moa <= AS9100_MAX_DISPERSION_MOA
        ? "inside"
        : "exceeding";
    return `Range cam, ${viewLabel}. ${rigLabel}, ${impacts.length} impacts plotted, ${formatDecimal(test.dispersion_moa, 2)} MOA group ${standing} the ${AS9100_MAX_DISPERSION_MOA} MOA AS9100 tolerance ring.`;
  }, [view, isArtillery, rigCode, ordnance.caliberMm, variant, test, impacts.length]);

  const latestRef = useRef({
    variant,
    ordnance,
    view,
    test,
    impacts,
    autoPlayTestId,
    sceneAriaLabel,
    onPlaybackTime,
  });

  useEffect(() => {
    latestRef.current = {
      variant,
      ordnance,
      view,
      test,
      impacts,
      autoPlayTestId,
      sceneAriaLabel,
      onPlaybackTime,
    };
  }, [
    variant,
    ordnance,
    view,
    test,
    impacts,
    autoPlayTestId,
    sceneAriaLabel,
    onPlaybackTime,
  ]);

  // Keep imperative <canvas> aria-label synchronized with state
  useEffect(() => {
    if (canvasRef.current) {
      canvasRef.current.setAttribute("aria-label", sceneAriaLabel);
    }
  }, [sceneAriaLabel]);

  // Near-viewport lazy initialization gate (rootMargin: 200px) + offscreen render pause
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const nearObs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsNearViewport(true);
          nearObs.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    nearObs.observe(el);

    const visObs = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        controllerRef.current?.setVisible(visible);
      },
      { threshold: 0.01 }
    );
    visObs.observe(el);

    return () => {
      nearObs.disconnect();
      visObs.disconnect();
    };
  }, []);

  // Main WebGL2 / Canvas 2D lifecycle (StrictMode-safe imperative <canvas> mount)
  useEffect(() => {
    if (!isNearViewport) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    let cancelled = false;
    let activeMode: RendererMode = "pending";

    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", latestRef.current.sceneAriaLabel);
    canvas.className = "ieds-pixel-canvas block";
    stageEl.appendChild(canvas);
    canvasRef.current = canvas;

    let currentLayout = computeIntegerPixelLayout(
      stageEl.clientWidth || 360,
      stageEl.clientHeight || 240
    );
    canvas.width = currentLayout.iw;
    canvas.height = currentLayout.ih;
    canvas.style.width = `${currentLayout.displayW}px`;
    canvas.style.height = `${currentLayout.displayH}px`;

    const draw2DOn = (targetCanvas: HTMLCanvasElement) => {
      const ctx = targetCanvas.getContext("2d");
      if (!ctx) return;
      const snap = latestRef.current;
      drawRangeFallback2D(ctx, currentLayout.iw, currentLayout.ih, {
        variant: snap.variant,
        caliberMm: snap.ordnance.caliberMm,
        massGrams: snap.ordnance.massGrams,
        impacts: snap.impacts,
        failed: Boolean(snap.test && !snap.test.as9100_pass),
      });
    };

    const switchTo2DFallback = () => {
      if (cancelled || activeMode === "canvas2d") return;
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      const fallbackCanvas = document.createElement("canvas");
      fallbackCanvas.setAttribute("role", "img");
      fallbackCanvas.setAttribute("aria-label", latestRef.current.sceneAriaLabel);
      fallbackCanvas.className = "ieds-pixel-canvas block";
      fallbackCanvas.width = currentLayout.iw;
      fallbackCanvas.height = currentLayout.ih;
      fallbackCanvas.style.width = `${currentLayout.displayW}px`;
      fallbackCanvas.style.height = `${currentLayout.displayH}px`;
      canvas.replaceWith(fallbackCanvas);
      canvasRef.current = fallbackCanvas;

      activeMode = "canvas2d";
      draw2DOn(fallbackCanvas);
      setRendererMode("canvas2d");
      setPlayback(latestRef.current.test ? "complete" : "idle");
      setInternalSize(`${currentLayout.iw}x${currentLayout.ih}`);
      setLiveHud(null);
      latestRef.current.onPlaybackTime?.(null);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      switchTo2DFallback();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotionChange = (e: MediaQueryListEvent) => {
      controllerRef.current?.setReducedMotion(e.matches);
    };
    motionQuery.addEventListener("change", handleMotionChange);

    const resizeObs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || cancelled) return;
      const next = computeIntegerPixelLayout(
        entry.contentRect.width,
        entry.contentRect.height
      );
      if (
        next.iw === currentLayout.iw &&
        next.ih === currentLayout.ih &&
        next.displayW === currentLayout.displayW &&
        next.displayH === currentLayout.displayH
      ) {
        return;
      }
      currentLayout = next;
      const activeCanvas = canvasRef.current;
      if (activeCanvas) {
        activeCanvas.style.width = `${next.displayW}px`;
        activeCanvas.style.height = `${next.displayH}px`;
      }
      if (activeMode === "webgl" && controllerRef.current) {
        controllerRef.current.resize(next.iw, next.ih);
      } else if (activeMode === "canvas2d" && activeCanvas) {
        activeCanvas.width = next.iw;
        activeCanvas.height = next.ih;
        draw2DOn(activeCanvas);
      }
      setInternalSize(`${next.iw}x${next.ih}`);
    });
    resizeObs.observe(stageEl);

    const init = async () => {
      if (!supportsWebGL2()) {
        if (cancelled) return;
        activeMode = "canvas2d";
        draw2DOn(canvas);
        setRendererMode("canvas2d");
        setInternalSize(`${currentLayout.iw}x${currentLayout.ih}`);
        setPlayback(latestRef.current.test ? "complete" : "idle");
        return;
      }

      try {
        const { createRangeScene } = await import(
          "@/components/qa-testing/range/range-scene"
        );
        if (cancelled) return;

        const snap = latestRef.current;
        const controller = createRangeScene(canvas, {
          initialWidth: currentLayout.iw,
          initialHeight: currentLayout.ih,
          initialVariant: snap.variant,
          initialView: snap.view,
          initialCaliberMm: snap.ordnance.caliberMm,
          initialMassGrams: snap.ordnance.massGrams,
          initialTest: snap.test,
          reducedMotion: motionQuery.matches,
          onPlaybackChange: (nextState) => {
            if (!cancelled) {
              setPlayback(nextState);
              if (nextState !== "playing") {
                setLiveHud(null);
              }
            }
          },
          onPlaybackTime: (info) => {
            if (!cancelled) {
              setLiveHud(info);
              latestRef.current.onPlaybackTime?.(info.tMs);
            }
          },
        });

        controllerRef.current = controller;
        activeMode = "webgl";
        setRendererMode("webgl");
        setInternalSize(`${currentLayout.iw}x${currentLayout.ih}`);

        if (
          snap.test &&
          snap.autoPlayTestId &&
          snap.test.id === snap.autoPlayTestId &&
          !autoPlayedIdsRef.current.has(snap.test.id)
        ) {
          autoPlayedIdsRef.current.add(snap.test.id);
          controller.play();
        }
      } catch {
        switchTo2DFallback();
      }
    };

    void init();

    return () => {
      cancelled = true;
      resizeObs.disconnect();
      motionQuery.removeEventListener("change", handleMotionChange);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      const mountedCanvas = canvasRef.current;
      if (mountedCanvas && mountedCanvas.parentNode === stageEl) {
        mountedCanvas.remove();
      } else if (canvas.parentNode === stageEl) {
        canvas.remove();
      }
      canvasRef.current = null;
      latestRef.current.onPlaybackTime?.(null);
    };
  }, [isNearViewport]);

  // Sync contract rig variant + blueprint caliber & projectile mass
  useEffect(() => {
    if (rendererMode === "webgl" && controllerRef.current) {
      controllerRef.current.setOrdnance(
        variant,
        ordnance.caliberMm,
        ordnance.massGrams
      );
    } else if (rendererMode === "canvas2d" && canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (ctx) {
        drawRangeFallback2D(
          ctx,
          canvasRef.current.width,
          canvasRef.current.height,
          {
            variant,
            caliberMm: ordnance.caliberMm,
            massGrams: ordnance.massGrams,
            impacts,
            failed: Boolean(test && !test.as9100_pass),
          }
        );
      }
    }
  }, [rendererMode, variant, ordnance.caliberMm, ordnance.massGrams, impacts, test]);

  // Sync selected test + auto-replay strictly for newly captured runs
  useEffect(() => {
    if (rendererMode !== "webgl" || !controllerRef.current) return;
    const shouldAutoPlay = Boolean(
      test &&
        autoPlayTestId &&
        test.id === autoPlayTestId &&
        !autoPlayedIdsRef.current.has(test.id)
    );
    if (shouldAutoPlay && test) {
      autoPlayedIdsRef.current.add(test.id);
    }
    controllerRef.current.setTest(test, { autoPlay: shouldAutoPlay });
  }, [rendererMode, test, autoPlayTestId]);

  // Sync camera view toggle
  useEffect(() => {
    if (rendererMode === "webgl" && controllerRef.current) {
      controllerRef.current.setView(view);
    }
  }, [rendererMode, view]);

  function handleSelectView(nextView: RangeCameraView) {
    if (nextView === view && rendererMode === "webgl" && controllerRef.current) {
      // Allow re-clicking Range after a tracking-pan replay to smoothly zoom back out to the full wide overview
      controllerRef.current.setView(nextView);
      return;
    }
    setView(nextView);
  }

  function handleReplay() {
    if (rendererMode !== "webgl" || !test || !controllerRef.current) return;
    controllerRef.current.play();
  }

  const dispersionBreach = Boolean(
    test && test.dispersion_moa > AS9100_MAX_DISPERSION_MOA
  );
  const outOfRingCount = impacts.filter((pt) => pt.outsideTolerance).length;
  const sublineText = isArtillery
    ? `Proving Ground · ${formatCaliberMm(ordnance.caliberMm)}`
    : `Bay Alpha · ${rigCode} · ${formatCaliberMm(ordnance.caliberMm)}`;
  const primaryViewLabel = isArtillery ? "Range" : "Bay";

  return (
    <div
      ref={rootRef}
      className="flex h-full min-w-0 flex-col bg-[var(--scope-bg)]"
      data-renderer={rendererMode}
      data-view={view}
      data-playback={playback}
      data-phase={playback === "playing" && liveHud ? liveHud.phase : "rest"}
      data-impacts={impacts.length}
      data-internal-size={internalSize}
      data-variant={variant}
      data-propulsion={propulsion}
      data-caliber={ordnance.caliberMm}
    >
      {/* Flush Single-Row Viewport Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--scope-hairline)] px-5 py-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--chrome-text-secondary)]">
            Range cam
          </div>
          <div
            translate="no"
            className="font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]"
          >
            {sublineText}
          </div>
        </div>

        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="Range camera controls"
        >
          {rendererMode !== "canvas2d" && (
            <>
              <button
                type="button"
                aria-pressed={view === "bay"}
                onClick={() => handleSelectView("bay")}
                className={`ieds-press ieds-touch-target inline-flex h-7 items-center rounded-[6px] px-2 text-[11px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  view === "bay"
                    ? "border border-[var(--chrome-hairline-strong)] bg-white/[0.10] text-[var(--chrome-text-primary)]"
                    : "ieds-btn-chrome-ghost"
                }`}
              >
                {primaryViewLabel}
              </button>
              <button
                type="button"
                aria-pressed={view === "front"}
                onClick={() => handleSelectView("front")}
                className={`ieds-press ieds-touch-target inline-flex h-7 items-center rounded-[6px] px-2 text-[11px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  view === "front"
                    ? "border border-[var(--chrome-hairline-strong)] bg-white/[0.10] text-[var(--chrome-text-primary)]"
                    : "ieds-btn-chrome-ghost"
                }`}
              >
                Front
              </button>
              <button
                type="button"
                aria-pressed={view === "target"}
                onClick={() => handleSelectView("target")}
                className={`ieds-press ieds-touch-target inline-flex h-7 items-center rounded-[6px] px-2 text-[11px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  view === "target"
                    ? "border border-[var(--chrome-hairline-strong)] bg-white/[0.10] text-[var(--chrome-text-primary)]"
                    : "ieds-btn-chrome-ghost"
                }`}
              >
                Target
              </button>
              <button
                type="button"
                disabled={!test || rendererMode !== "webgl"}
                onClick={handleReplay}
                className="ieds-press ieds-btn-chrome ieds-touch-target inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <RotateCcw
                  className="h-3 w-3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Replay</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Low-Res Pixelated Isometric Canvas Well (StrictMode-Safe Mount) */}
      <div
        ref={stageRef}
        className="relative flex h-[240px] sm:h-[280px] w-full items-center justify-center overflow-hidden bg-[#0B0D14]"
      >
        {rendererMode === "pending" && (
          <span className="pointer-events-none absolute font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
            Initializing range cam…
          </span>
        )}
      </div>

      {/* Quiet Flush Telemetry Footing with Dynamic Artillery Phase Transitions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--scope-hairline)] px-5 py-2.5 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
        {playback === "playing" && liveHud ? (
          liveHud.phase === "in_bore" && liveHud.tMs !== null ? (
            <span className="whitespace-nowrap text-[var(--chrome-text-secondary)]">
              t = {formatDecimal(liveHud.tMs, 2)} ms ·{" "}
              <span className="text-[var(--status-warn-dark)]">
                {formatDecimal(liveHud.pressureMpa, 1)} MPa
              </span>{" "}
              ·{" "}
              <span className="text-[#38BDF8]">
                {formatDecimal(liveHud.velocityMps, 1)} m/s
              </span>
            </span>
          ) : liveHud.phase === "flight" ? (
            <span className="whitespace-nowrap text-[var(--chrome-text-secondary)]">
              {isArtillery ? "Ballistic arc" : "Downrange flight"}
              {isArtillery && liveHud.downrangeKm !== null ? (
                <>
                  {" "}
                  ·{" "}
                  <span className="text-[var(--chrome-text-primary)]">
                    {formatDecimal(liveHud.downrangeKm, 1)} km
                  </span>
                </>
              ) : null}{" "}
              ·{" "}
              <span className="text-[#38BDF8]">
                {formatDecimal(liveHud.velocityMps, 1)} m/s
              </span>
            </span>
          ) : (
            <span className="whitespace-nowrap text-[var(--chrome-text-secondary)]">
              Impact · Group{" "}
              <span
                className={
                  dispersionBreach
                    ? "text-[var(--status-fail-dark)]"
                    : "text-[var(--chrome-text-primary)]"
                }
              >
                {test ? `${formatDecimal(test.dispersion_moa, 2)} MOA` : "—"}
              </span>
            </span>
          )
        ) : test ? (
          <span className="whitespace-nowrap">
            Group{" "}
            <span
              className={
                dispersionBreach
                  ? "text-[var(--status-fail-dark)]"
                  : "text-[var(--chrome-text-primary)]"
              }
            >
              {formatDecimal(test.dispersion_moa, 2)} MOA
            </span>{" "}
            · {formatInteger(impacts.length)} impacts
            {outOfRingCount > 0 && (
              <span className="text-[var(--status-fail-dark)]">
                {" "}
                · {formatInteger(outOfRingCount)} outside ring
              </span>
            )}
          </span>
        ) : (
          <span className="whitespace-nowrap">
            Standby · {RIG_VARIANT_DESCRIPTIONS[variant]}
          </span>
        )}

        <span className="whitespace-nowrap">
          {formatProjectileMass(ordnance.massGrams)} · Ring{" "}
          {formatDecimal(AS9100_MAX_DISPERSION_MOA, 2)} MOA
        </span>
      </div>
    </div>
  );
}
