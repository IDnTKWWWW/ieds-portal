"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileCode2,
  FilePlus2,
  Fingerprint,
  Trash2,
} from "lucide-react";
import type { BlueprintRecord, BlueprintStatus } from "@/types/ieds";
import { formatInteger } from "@/lib/format";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { BlueprintSchematicPreview } from "@/components/engineering/BlueprintSchematicPreview";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/ToastProvider";

interface BlueprintVaultPanelProps {
  contractNumber: string;
  cadAssetCode?: string | null;
  blueprints: BlueprintRecord[];
  selectedBlueprintId: string | null;
  onSelectBlueprint: (id: string) => void;
  onOpenUploadModal: () => void;
  onDeleteDraftBlueprint?: (blueprint: BlueprintRecord) => Promise<void>;
  deletingBlueprintId?: string | null;
  canWrite: boolean;
  isSealed: boolean;
}

const BLUEPRINT_STATUS_LABELS: Record<BlueprintStatus, string> = {
  VERIFIED: "Verified",
  SIMULATING: "Simulating",
  DRAFT: "Draft",
  REJECTED: "Rejected",
};

export function BlueprintVaultPanel({
  contractNumber,
  cadAssetCode,
  blueprints,
  selectedBlueprintId,
  onSelectBlueprint,
  onOpenUploadModal,
  onDeleteDraftBlueprint,
  deletingBlueprintId = null,
  canWrite,
  isSealed,
}: BlueprintVaultPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingKey) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deletingBlueprintId) {
        setConfirmingKey(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmingKey, deletingBlueprintId]);

  const selectedBlueprint =
    blueprints.find((b) => b.id === selectedBlueprintId) ??
    blueprints[0] ??
    null;

  async function handleCopyChecksum(bp: BlueprintRecord) {
    try {
      await navigator.clipboard.writeText(bp.sha256_checksum);
      setCopiedId(bp.id);
      toast.info(
        "Copied SHA-256 checksum",
        `${bp.blueprint_code} (${bp.sha256_checksum.slice(0, 16)}…)`
      );
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === bp.id ? null : prev));
      }, 2000);
    } catch {
      toast.error(
        "Clipboard unavailable",
        "Unable to copy SHA-256 checksum in this browser context"
      );
    }
  }

  return (
    <section
      aria-label="Classified blueprint vault"
      className="flex flex-col overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
    >
      {/* Band 1: Vault Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] px-5 py-4">
        <div className="min-w-0">
          <h2 className="ieds-h2 text-[var(--text-primary)] truncate">
            Classified blueprint vault
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
            <span translate="no" className="font-mono-tabular">
              {contractNumber}
            </span>
            {" · "}
            <span translate="no" className="font-mono-tabular">
              {cadAssetCode ?? "CAD-AIR-01"}
            </span>{" "}
            online
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={!canWrite || isSealed}
          onClick={onOpenUploadModal}
          className="shrink-0"
        >
          <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
          Upload blueprint
        </Button>
      </div>

      {/* Band 2: Flush Edge-to-Edge Calibrated Obsidian CAD Drafting Plate */}
      {selectedBlueprint ? (
        <BlueprintSchematicPreview blueprint={selectedBlueprint} flush />
      ) : (
        <div className="bg-[var(--surface-page)] px-5 py-9 text-center">
          <FileCode2
            aria-hidden="true"
            className="mx-auto h-6 w-6 text-[var(--text-muted)]"
            strokeWidth={1.5}
          />
          <div className="mt-2.5 text-sm font-medium text-[var(--text-primary)]">
            No blueprints registered yet
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
            Register at least one classified CAD blueprint to bind ballistic
            simulations and unlock BP2 design sign-off.
          </p>
        </div>
      )}

      {/* Band 3: Flush Hairline-Divided Revisions Ledger (Zero Nested Cards) */}
      <div className="flex items-center justify-between border-y border-[var(--hairline)] bg-[var(--surface-page)]/70 px-5 py-2 text-xs font-medium text-[var(--text-muted)]">
        <span>Vault revisions</span>
        <span className="font-mono-tabular">
          {formatInteger(blueprints.length)}
        </span>
      </div>

      {blueprints.length > 0 && (
        <ul className="divide-y divide-[var(--hairline)]">
          {blueprints.map((bp) => {
            const isSelected = bp.id === selectedBlueprint?.id;
            const statusTone =
              bp.verification_status === "VERIFIED"
                ? "emerald"
                : bp.verification_status === "REJECTED"
                  ? "crimson"
                  : "amber";

            return (
              <li
                key={bp.id}
                className={`transition-colors duration-150 ${
                  isSelected
                    ? "bg-[var(--accent-soft)]"
                    : "bg-[var(--surface-card)] hover:bg-[var(--surface-page)]/70"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectBlueprint(bp.id)}
                  className="ieds-press block w-full px-5 pt-3.5 pb-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        translate="no"
                        className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                      >
                        {bp.blueprint_code}
                      </span>
                      <span
                        translate="no"
                        className="font-mono-tabular text-xs text-[var(--text-muted)]"
                      >
                        · {bp.revision}
                      </span>
                      {isSelected && (
                        <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                          · Active
                        </span>
                      )}
                    </div>
                    <StatusBadge
                      label={BLUEPRINT_STATUS_LABELS[bp.verification_status]}
                      tone={statusTone}
                    />
                  </div>

                  <div className="mt-1 text-[13.5px] font-medium text-[var(--text-primary)]">
                    {bp.title}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular text-xs text-[var(--text-secondary)]">
                    <span>{bp.caliber_mm} mm</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatInteger(bp.mass_grams)} g</span>
                    <span aria-hidden="true">·</span>
                    <span translate="no">{bp.cad_format}</span>
                  </div>

                  <div className="mt-1 text-xs text-[var(--text-muted)] truncate">
                    {bp.material_spec}
                  </div>
                </button>

                <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-0.5">
                  <span
                    translate="no"
                    title={`SHA-256: ${bp.sha256_checksum}`}
                    className="inline-flex min-w-0 items-center gap-1.5 font-mono-tabular text-[11px] text-[var(--text-muted)] truncate"
                  >
                    <Fingerprint
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                      strokeWidth={1.5}
                    />
                    {`SHA-256 ${bp.sha256_checksum.slice(0, 16)}…`}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    {(() => {
                      const canRemoveDraft =
                        bp.verification_status === "DRAFT" &&
                        canWrite &&
                        !isSealed &&
                        Boolean(onDeleteDraftBlueprint);
                      const rowConfirmKey = `${contractNumber}:${bp.id}`;
                      const isConfirming =
                        canRemoveDraft && confirmingKey === rowConfirmKey;
                      const isDeletingThis = deletingBlueprintId === bp.id;
                      const isAnyDeleting = Boolean(deletingBlueprintId);

                      if (isConfirming) {
                        return (
                          <>
                            <button
                              type="button"
                              disabled={isAnyDeleting}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!onDeleteDraftBlueprint) return;
                                await onDeleteDraftBlueprint(bp);
                                setConfirmingKey((prev) =>
                                  prev === rowConfirmKey ? null : prev
                                );
                              }}
                              aria-label={`Confirm removal of draft blueprint ${bp.blueprint_code}`}
                              className="ieds-press ieds-touch-target inline-flex items-center rounded-[6px] bg-[#E5484D] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
                            >
                              {isDeletingThis ? "Removing…" : "Confirm"}
                            </button>
                            <button
                              type="button"
                              disabled={isAnyDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmingKey(null);
                              }}
                              className="ieds-press ieds-touch-target inline-flex items-center rounded-[6px] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
                            >
                              Cancel
                            </button>
                          </>
                        );
                      }

                      return (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyChecksum(bp);
                            }}
                            aria-label={`Copy SHA-256 checksum for ${bp.blueprint_code}`}
                            className="ieds-press ieds-touch-target inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer shrink-0"
                          >
                            {copiedId === bp.id ? (
                              <>
                                <Check
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 text-[var(--status-pass)]"
                                  strokeWidth={1.75}
                                />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.5}
                                />
                                Copy hash
                              </>
                            )}
                          </button>

                          {canRemoveDraft && (
                            <button
                              type="button"
                              disabled={isAnyDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmingKey(rowConfirmKey);
                              }}
                              aria-label={`Remove draft blueprint ${bp.blueprint_code}`}
                              className="ieds-press ieds-touch-target inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--status-fail-bg)] hover:text-[#E5484D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
                            >
                              <Trash2
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={1.5}
                              />
                              Remove
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
