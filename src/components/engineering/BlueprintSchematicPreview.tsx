"use client";

import React from "react";
import type { BlueprintRecord } from "@/types/ieds";
import { detectBlueprintPreviewKind } from "@/lib/blueprint-files";
import { formatInteger } from "@/lib/format";
import { BlueprintModelViewer } from "@/components/engineering/BlueprintModelViewer";

export function BlueprintSchematicPreview({
  blueprint,
  flush = false,
}: {
  blueprint: BlueprintRecord;
  flush?: boolean;
}) {
  const previewKind = detectBlueprintPreviewKind(
    blueprint.file_url,
    blueprint.cad_format
  );

  if (
    (previewKind === "glb" || previewKind === "obj") &&
    blueprint.file_url
  ) {
    return (
      <BlueprintModelViewer
        blueprint={blueprint}
        modelUrl={blueprint.file_url}
        format={previewKind}
        flush={flush}
      />
    );
  }

  const frameClass = flush
    ? "bg-[var(--scope-bg)] text-[var(--chrome-text-primary)]"
    : "overflow-hidden rounded-[10px] border border-[var(--scope-hairline)] bg-[var(--scope-bg)] text-[var(--chrome-text-primary)]";

  if (previewKind === "image" && blueprint.file_url) {
    return (
      <div className={frameClass}>
        <div className="p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={blueprint.file_url}
            alt={`Schematic preview for ${blueprint.blueprint_code}`}
            width={640}
            height={224}
            className="h-40 w-full rounded-[6px] object-contain"
          />
        </div>
        <div className="flex items-center justify-between border-t border-[var(--scope-hairline)] bg-[var(--scope-card)] px-5 py-2 font-mono-tabular text-[11px] ieds-dark-copy text-[var(--chrome-text-secondary)]">
          <span translate="no" className="text-[var(--chrome-text-primary)]">
            {blueprint.blueprint_code}
          </span>
          <span>Uploaded image asset</span>
        </div>
      </div>
    );
  }

  // Precision Ink Dark orthographic CAD drafting plate
  return (
    <div className={frameClass}>
      <div className="px-5 pt-4 pb-3">
        <svg
          viewBox="0 0 380 120"
          className="h-32 w-full"
          role="img"
          aria-label={`Orthographic schematic for ${blueprint.blueprint_code}`}
        >
          {/* Subtle Station Reference Hairlines */}
          <line
            x1="56"
            y1="14"
            x2="56"
            y2="108"
            stroke="rgba(238, 240, 245, 0.07)"
            strokeWidth="1"
          />
          <line
            x1="216"
            y1="14"
            x2="216"
            y2="108"
            stroke="rgba(238, 240, 245, 0.07)"
            strokeWidth="1"
          />
          <line
            x1="318"
            y1="14"
            x2="318"
            y2="108"
            stroke="rgba(238, 240, 245, 0.07)"
            strokeWidth="1"
          />

          {/* Longitudinal Datum Axis */}
          <line
            x1="16"
            y1="62"
            x2="364"
            y2="62"
            stroke="rgba(238, 240, 245, 0.16)"
            strokeDasharray="6 4"
            strokeWidth="1"
          />

          {/* Calibrated Overall Length Dimension Line (Single Cyan Accent) */}
          <line
            x1="56"
            y1="20"
            x2="318"
            y2="20"
            stroke="#38BDF8"
            strokeOpacity="0.65"
            strokeWidth="1"
          />
          <line
            x1="56"
            y1="15"
            x2="56"
            y2="25"
            stroke="#38BDF8"
            strokeOpacity="0.85"
            strokeWidth="1"
          />
          <line
            x1="318"
            y1="15"
            x2="318"
            y2="25"
            stroke="#38BDF8"
            strokeOpacity="0.85"
            strokeWidth="1"
          />
          <text
            x="187"
            y="14"
            fill="#CBD5E1"
            fontSize="10"
            fontFamily="var(--font-ibm-plex-mono), monospace"
            textAnchor="middle"
          >
            {`${blueprint.caliber_mm} mm · ${formatInteger(blueprint.mass_grams)} g · ${blueprint.revision}`}
          </text>

          {/* Stabilizer Fins */}
          <polygon
            points="58,44 92,44 82,30 54,30"
            fill="rgba(203, 213, 225, 0.06)"
            stroke="#94A3B8"
            strokeWidth="1.2"
          />
          <polygon
            points="58,80 92,80 82,94 54,94"
            fill="rgba(203, 213, 225, 0.06)"
            stroke="#94A3B8"
            strokeWidth="1.2"
          />

          {/* Cylindrical Body + Ogive Nosecone */}
          <path
            d="M 56 44 L 222 44 Q 274 46 318 62 Q 274 78 222 80 L 56 80 Z"
            fill="rgba(238, 240, 245, 0.05)"
            stroke="#CBD5E1"
            strokeWidth="1.5"
          />

          {/* Internal Penetrator / Payload Bay */}
          <rect
            x="104"
            y="51"
            width="86"
            height="22"
            fill="rgba(56, 189, 248, 0.07)"
            stroke="#64748B"
            strokeDasharray="3 2"
            strokeWidth="1"
          />

          {/* Nosecone Bulkhead & Center of Pressure Datum */}
          <line
            x1="222"
            y1="44"
            x2="222"
            y2="80"
            stroke="#64748B"
            strokeWidth="1"
          />
          <circle
            cx="260"
            cy="62"
            r="4.5"
            fill="rgba(56, 189, 248, 0.14)"
            stroke="#38BDF8"
            strokeWidth="1.2"
          />
        </svg>
      </div>

      {/* Drafting Title Block Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--scope-hairline)] bg-[var(--scope-card)] px-5 py-2 font-mono-tabular text-[11px] ieds-dark-copy text-[var(--chrome-text-secondary)]">
        <span translate="no" className="text-[var(--chrome-text-primary)]">
          {blueprint.blueprint_code} · {blueprint.cad_format}
        </span>
        <span
          translate="no"
          className="truncate text-[var(--chrome-text-muted)]"
        >
          {blueprint.file_url ?? "Orthographic CAD projection"}
        </span>
      </div>
    </div>
  );
}
