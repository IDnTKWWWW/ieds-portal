"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Box, RotateCcw } from "lucide-react";
import type { BlueprintRecord } from "@/types/ieds";
import { formatInteger } from "@/lib/format";
import type {
  Blueprint3DFormat,
  BlueprintModelSceneController,
  BlueprintModelStats,
} from "@/components/engineering/model/blueprint-model-scene";

interface BlueprintModelViewerProps {
  blueprint: BlueprintRecord;
  modelUrl: string;
  format: Blueprint3DFormat;
  flush?: boolean;
}

type ViewerMode = "pending" | "webgl" | "unsupported";
type LoadState = "loading" | "ready" | "error";

function supportsWebGL2(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "low-power",
    });
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function BlueprintModelViewer({
  blueprint,
  modelUrl,
  format,
  flush = false,
}: BlueprintModelViewerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<BlueprintModelSceneController | null>(null);

  const [viewerMode, setViewerMode] = useState<ViewerMode>("pending");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [stats, setStats] = useState<BlueprintModelStats | null>(null);

  const latestRef = useRef({
    modelUrl,
    format,
    wireframe,
    blueprintCode: blueprint.blueprint_code,
  });

  useEffect(() => {
    latestRef.current = {
      modelUrl,
      format,
      wireframe,
      blueprintCode: blueprint.blueprint_code,
    };
  }, [modelUrl, format, wireframe, blueprint.blueprint_code]);

  // Imperative StrictMode-safe WebGL2 canvas mount & lazy import of Three.js loaders
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    let cancelled = false;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `Interactive 3D CAD mesh preview for ${latestRef.current.blueprintCode}`
    );
    canvas.className = "block h-full w-full cursor-grab active:cursor-grabbing";
    stageEl.appendChild(canvas);
    canvasRef.current = canvas;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (cancelled) return;
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      setViewerMode("unsupported");
      setLoadState("error");
      setLoadError("WebGL2 context lost on this device.");
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const resizeObs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || cancelled || !controllerRef.current) return;
      const w = Math.max(120, Math.floor(entry.contentRect.width));
      const h = Math.max(120, Math.floor(entry.contentRect.height));
      controllerRef.current.resize(w, h);
    });
    resizeObs.observe(stageEl);

    const init = async () => {
      if (!supportsWebGL2()) {
        if (cancelled) return;
        setViewerMode("unsupported");
        setLoadState("error");
        setLoadError("WebGL2 is unavailable in this browser.");
        return;
      }

      try {
        const { createBlueprintModelScene } = await import(
          "@/components/engineering/model/blueprint-model-scene"
        );
        if (cancelled) return;

        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        const w = Math.max(160, stageEl.clientWidth || 360);
        const h = Math.max(160, stageEl.clientHeight || 224);

        const controller = createBlueprintModelScene(canvas, {
          initialWidth: w,
          initialHeight: h,
          reducedMotion,
          wireframe: latestRef.current.wireframe,
          onStateChange: (nextState, detail) => {
            if (cancelled) return;
            setLoadState(nextState);
            if (nextState === "ready" && detail?.stats) {
              setStats(detail.stats);
              setLoadError(null);
            } else if (nextState === "error") {
              setStats(null);
              setLoadError(detail?.error ?? "Unable to render 3D mesh.");
            }
          },
        });

        controllerRef.current = controller;
        setViewerMode("webgl");
      } catch {
        if (cancelled) return;
        setViewerMode("unsupported");
        setLoadState("error");
        setLoadError("Unable to initialize 3D CAD viewer.");
      }
    };

    void init();

    return () => {
      cancelled = true;
      resizeObs.disconnect();
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      if (canvas.parentNode === stageEl) {
        canvas.remove();
      }
      canvasRef.current = null;
    };
  }, []);

  // Reload whenever the selected blueprint's model URL or format changes
  useEffect(() => {
    if (viewerMode !== "webgl" || !controllerRef.current) return;
    if (canvasRef.current) {
      canvasRef.current.setAttribute(
        "aria-label",
        `Interactive 3D CAD mesh preview for ${blueprint.blueprint_code}`
      );
    }
    controllerRef.current.loadModel(modelUrl, format);
  }, [viewerMode, modelUrl, format, blueprint.blueprint_code]);

  // Sync wireframe toggle
  useEffect(() => {
    if (viewerMode === "webgl" && controllerRef.current) {
      controllerRef.current.setWireframe(wireframe);
    }
  }, [viewerMode, wireframe]);

  const frameClass = flush
    ? "bg-[var(--scope-bg)] text-[var(--chrome-text-primary)]"
    : "overflow-hidden rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-bg)] text-[var(--chrome-text-primary)]";

  return (
    <div
      className={frameClass}
      data-renderer={viewerMode}
      data-model-state={loadState}
      data-wireframe={wireframe ? "true" : "false"}
      data-format={format}
      data-triangles={stats?.triangles ?? 0}
    >
      {/* Quiet CAD Inspector Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--scope-hairline)] px-4 py-2">
        <div className="flex items-center gap-1.5 min-w-0 font-mono-tabular text-[11px] text-[var(--chrome-text-secondary)]">
          <Box
            className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          <span className="font-sans text-xs font-medium text-[var(--chrome-text-primary)] whitespace-nowrap">
            3D CAD
          </span>
          <span aria-hidden="true" className="text-[var(--chrome-text-muted)]">
            ·
          </span>
          <span translate="no" className="truncate text-[var(--chrome-text-muted)]">
            {format.toUpperCase()}
            {stats ? ` · ${formatInteger(stats.triangles)} tris` : ""}
          </span>
        </div>

        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="3D model viewer controls"
        >
          <button
            type="button"
            aria-pressed={wireframe}
            disabled={viewerMode !== "webgl" || loadState !== "ready"}
            onClick={() => setWireframe((prev) => !prev)}
            className={`ieds-press ieds-touch-target inline-flex h-7 items-center rounded-[6px] px-2.5 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
              wireframe
                ? "border border-[var(--chrome-hairline-strong)] bg-white/[0.10] text-[var(--chrome-text-primary)]"
                : "ieds-btn-chrome-ghost"
            }`}
          >
            Wireframe
          </button>
          <button
            type="button"
            disabled={viewerMode !== "webgl" || loadState !== "ready"}
            onClick={() => controllerRef.current?.resetCamera()}
            className="ieds-press ieds-btn-chrome ieds-touch-target inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <RotateCcw
              className="h-3 w-3"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Interactive Obsidian WebGL Stage */}
      <div
        ref={stageRef}
        className="relative h-[224px] sm:h-[248px] w-full overflow-hidden bg-[#0B0D14]"
      >
        {loadState === "loading" && viewerMode !== "unsupported" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
            Loading {format.toUpperCase()} mesh…
          </div>
        )}
        {loadState === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-6 text-center">
            <AlertTriangle
              className="h-5 w-5 text-[var(--status-warn-dark)]"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <div className="text-xs font-medium text-[var(--chrome-text-primary)]">
              3D preview unavailable
            </div>
            <div className="max-w-xs text-[11px] text-[var(--chrome-text-muted)]">
              {loadError ?? "Unable to render uploaded mesh."}
            </div>
          </div>
        )}
      </div>

      {/* Drafting Title Block Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--scope-hairline)] bg-[var(--scope-card)] px-5 py-2 font-mono-tabular text-[11px] ieds-dark-copy text-[var(--chrome-text-secondary)]">
        <span translate="no" className="text-[var(--chrome-text-primary)]">
          {blueprint.blueprint_code} · {blueprint.cad_format}
        </span>
        <span className="text-[var(--chrome-text-muted)]">
          Drag to orbit · Scroll to zoom
        </span>
      </div>
    </div>
  );
}
