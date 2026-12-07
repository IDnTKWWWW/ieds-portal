import React from "react";
import type { BlueprintRecord } from "@/types/ieds";

export function BlueprintSchematicPreview({
  blueprint,
}: {
  blueprint: BlueprintRecord;
}) {
  const isImageDataUrl =
    typeof blueprint.file_url === "string" &&
    (blueprint.file_url.startsWith("data:image/") ||
      blueprint.file_url.startsWith("blob:"));

  if (isImageDataUrl && blueprint.file_url) {
    return (
      <div className="relative overflow-hidden rounded-md border border-indigo-400/30 bg-[#070B20] p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={blueprint.file_url}
          alt={`Schematic preview for ${blueprint.blueprint_code}`}
          className="h-36 w-full object-contain rounded"
        />
        <div className="mt-1.5 flex items-center justify-between font-mono-tabular text-[10px] text-indigo-200/80 px-1">
          <span>{blueprint.blueprint_code}</span>
          <span>UPLOADED IMAGE ASSET</span>
        </div>
      </div>
    );
  }

  // Procedural dark-navy CAD orthographic blueprint schematic preview
  return (
    <div className="relative overflow-hidden rounded-md border border-indigo-400/30 bg-[#070D3B] p-3 scada-grid-bg text-indigo-100">
      <div className="flex items-center justify-between font-mono-tabular text-[9px] uppercase tracking-wider text-sky-300/85 mb-1">
        <span>{`CAD VIEW // ${blueprint.cad_format}`}</span>
        <span>{`${blueprint.caliber_mm}MM · ${blueprint.mass_grams.toLocaleString()}G`}</span>
      </div>

      <svg
        viewBox="0 0 360 110"
        className="h-28 w-full"
        role="img"
        aria-label={`Orthographic schematic for ${blueprint.blueprint_code}`}
      >
        {/* Centerline */}
        <line
          x1="14"
          y1="55"
          x2="346"
          y2="55"
          stroke="rgba(56, 189, 248, 0.35)"
          strokeDasharray="6 4"
          strokeWidth="1"
        />
        {/* Dimension guides */}
        <line
          x1="54"
          y1="16"
          x2="296"
          y2="16"
          stroke="rgba(16, 185, 129, 0.45)"
          strokeWidth="1"
        />
        <line
          x1="54"
          y1="12"
          x2="54"
          y2="24"
          stroke="rgba(16, 185, 129, 0.65)"
          strokeWidth="1"
        />
        <line
          x1="296"
          y1="12"
          x2="296"
          y2="24"
          stroke="rgba(16, 185, 129, 0.65)"
          strokeWidth="1"
        />
        <text
          x="175"
          y="13"
          fill="#6EE7B7"
          fontSize="8"
          fontFamily="monospace"
          textAnchor="middle"
        >
          {`OA LENGTH · CAL ${blueprint.caliber_mm}MM · ${blueprint.revision}`}
        </text>

        {/* Tail fins */}
        <polygon
          points="56,36 88,36 78,24 52,24"
          fill="rgba(56, 189, 248, 0.14)"
          stroke="#38BDF8"
          strokeWidth="1.2"
        />
        <polygon
          points="56,74 88,74 78,86 52,86"
          fill="rgba(56, 189, 248, 0.14)"
          stroke="#38BDF8"
          strokeWidth="1.2"
        />

        {/* Cylindrical ordnance body + ogive nosecone */}
        <path
          d="M 54 36 L 214 36 Q 262 38 298 55 Q 262 72 214 74 L 54 74 Z"
          fill="rgba(99, 102, 241, 0.18)"
          stroke="#93C5FD"
          strokeWidth="1.6"
        />

        {/* Internal penetrator / avionics sections */}
        <rect
          x="102"
          y="43"
          width="74"
          height="24"
          fill="rgba(16, 185, 129, 0.14)"
          stroke="#34D399"
          strokeDasharray="3 2"
          strokeWidth="1"
        />
        <line
          x1="214"
          y1="36"
          x2="214"
          y2="74"
          stroke="#60A5FA"
          strokeWidth="1"
        />
        <circle
          cx="248"
          cy="55"
          r="5"
          fill="rgba(251, 191, 36, 0.25)"
          stroke="#FBBF24"
          strokeWidth="1.2"
        />

        <text
          x="180"
          y="102"
          fill="#CBD5E1"
          fontSize="8"
          fontFamily="monospace"
          textAnchor="middle"
        >
          {blueprint.file_url
            ? `REF: ${blueprint.file_url}`
            : `AIR-GAPPED VAULT // ${blueprint.blueprint_code}`}
        </text>
      </svg>
    </div>
  );
}
