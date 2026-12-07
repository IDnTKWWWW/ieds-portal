"use client";

import React from "react";
import { FileCode2, FilePlus2, Fingerprint, Layers } from "lucide-react";
import type { BlueprintRecord } from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { BlueprintSchematicPreview } from "@/components/engineering/BlueprintSchematicPreview";

interface BlueprintVaultPanelProps {
  contractNumber: string;
  blueprints: BlueprintRecord[];
  selectedBlueprintId: string | null;
  onSelectBlueprint: (id: string) => void;
  onOpenUploadModal: () => void;
  canWrite: boolean;
  isSealed: boolean;
}

export function BlueprintVaultPanel({
  contractNumber,
  blueprints,
  selectedBlueprintId,
  onSelectBlueprint,
  onOpenUploadModal,
  canWrite,
  isSealed,
}: BlueprintVaultPanelProps) {
  const selectedBlueprint =
    blueprints.find((b) => b.id === selectedBlueprintId) ?? blueprints[0] ?? null;

  return (
    <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#0B1354]" />
          <div>
            <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-slate-900">
              Classified Blueprint Vault (AC1)
            </h2>
            <p className="text-[11px] text-slate-500">
              Versioned CAD models for {contractNumber}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canWrite || isSealed}
          onClick={onOpenUploadModal}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          Upload Blueprint
        </button>
      </div>

      <div className="p-4 space-y-4 flex-1">
        {selectedBlueprint ? (
          <BlueprintSchematicPreview blueprint={selectedBlueprint} />
        ) : (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
            <FileCode2 className="mx-auto h-7 w-7 text-slate-400" />
            <div className="mt-2 text-xs font-semibold text-slate-800">
              No Blueprints Registered Yet
            </div>
            <p className="mt-1 text-[11px] text-slate-500 max-w-xs mx-auto">
              Register at least one classified CAD blueprint to enable the
              ballistic simulator and unlock BP2 design verification.
            </p>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
            Vault Revisions ({blueprints.length})
          </div>

          {blueprints.map((bp) => {
            const isSelected = bp.id === selectedBlueprint?.id;
            const statusTone =
              bp.verification_status === "VERIFIED"
                ? "emerald"
                : bp.verification_status === "REJECTED"
                  ? "crimson"
                  : "amber";

            return (
              <button
                key={bp.id}
                type="button"
                onClick={() => onSelectBlueprint(bp.id)}
                className={`w-full rounded-md border p-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[#0B1354] bg-[#0B1354]/[0.04] ring-1 ring-[#0B1354]/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#0B1354]">
                      {bp.blueprint_code}
                    </span>
                    <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-700">
                      {bp.revision}
                    </span>
                  </div>
                  <StatusBadge label={bp.verification_status} tone={statusTone} />
                </div>

                <div className="mt-1 text-xs font-semibold text-slate-900">
                  {bp.title}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 font-mono-tabular">
                  <span>{bp.caliber_mm} mm</span>
                  <span>·</span>
                  <span>{bp.mass_grams.toLocaleString()} g</span>
                  <span>·</span>
                  <span>{bp.cad_format}</span>
                </div>

                <div className="mt-1 text-[11px] text-slate-500 truncate">
                  {bp.material_spec}
                </div>

                <div
                  title={`SHA-256: ${bp.sha256_checksum}`}
                  className="mt-2 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono-tabular text-[10px] text-slate-600"
                >
                  <Fingerprint className="h-3 w-3 text-[#0B1354]" />
                  {`SHA256:${bp.sha256_checksum.slice(0, 16)}…`}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
