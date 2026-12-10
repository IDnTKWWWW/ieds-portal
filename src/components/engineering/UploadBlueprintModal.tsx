"use client";

import React, { useMemo, useState } from "react";
import { FileUp, ShieldCheck, Upload } from "lucide-react";
import type { RegisterBlueprintInput } from "@/types/ieds";
import { sha256Hex } from "@/lib/sha256";
import { extractErrorMessage } from "@/lib/format";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { Button } from "@/components/ui/Button";
import {
  FieldError,
  FieldLabel,
  inputStyles,
  selectStyles,
} from "@/components/ui/Field";

interface UploadBlueprintModalProps {
  open: boolean;
  onClose: () => void;
  contractId: string;
  contractNumber: string;
  onSubmit: (input: RegisterBlueprintInput) => Promise<string | null>;
}

const MAX_INLINE_IMAGE_BYTES = 350 * 1024;

export function UploadBlueprintModal({
  open,
  onClose,
  contractId,
  contractNumber,
  onSubmit,
}: UploadBlueprintModalProps) {
  const [blueprintCode, setBlueprintCode] = useState(
    `BP-CAD-${contractNumber.slice(-4)}-R1`
  );
  const [title, setTitle] = useState("");
  const [revision, setRevision] = useState("REV-1.0");
  const [cadFormat, setCadFormat] = useState<
    "STEP_AP242" | "IGES" | "SOLIDWORKS_ASM"
  >("STEP_AP242");
  const [caliberMm, setCaliberMm] = useState("30");
  const [massGrams, setMassGrams] = useState("185");
  const [materialSpec, setMaterialSpec] = useState(
    "Ti-6Al-4V / Maraging Steel 300"
  );
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [filePayloadForHash, setFilePayloadForHash] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorId = "upload-blueprint-error";
  const hasError = Boolean(error);

  function clearError() {
    if (error) setError(null);
  }

  const livePreviewChecksum = useMemo(() => {
    const code = blueprintCode.trim().toUpperCase();
    const rev = revision.trim().toUpperCase() || "REV-1.0";
    const seed = filePayloadForHash
      ? `${code}|${rev}|${filePayloadForHash}`
      : `${code}|${rev}|${title.trim()}|${Number(caliberMm)}|${Number(massGrams)}`;
    return sha256Hex(seed);
  }, [filePayloadForHash, blueprintCode, revision, title, caliberMm, massGrams]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    clearError();
    setFileName(file.name);

    const isSmallImage =
      file.type.startsWith("image/") && file.size <= MAX_INLINE_IMAGE_BYTES;

    if (isSmallImage) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : null;
        setFileUrl(result);
        setFilePayloadForHash(
          `${file.name}|${file.size}|${result?.slice(0, 2048) ?? ""}`
        );
      };
      reader.readAsDataURL(file);
    } else {
      setFileUrl(`/vault/cad/${file.name}`);
      setFilePayloadForHash(
        `${file.name}|${file.size}|${file.type}|${file.lastModified}`
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const errMsg = await onSubmit({
        contract_id: contractId,
        blueprint_code: blueprintCode,
        title,
        revision,
        cad_format: cadFormat,
        caliber_mm: Number(caliberMm),
        mass_grams: Number(massGrams),
        material_spec: materialSpec,
        file_url: fileUrl,
        file_hash_payload: filePayloadForHash || undefined,
      });
      if (errMsg) {
        setError(errMsg);
      } else {
        setTitle("");
        setFileUrl(null);
        setFileName(null);
        setFilePayloadForHash("");
        onClose();
      }
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to register blueprint due to a database error."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge={`BP2 · ${contractNumber}`}
      title="Upload classified blueprint"
      subtitle="Registers a versioned schematic with automatic FIPS 180-4 SHA-256 integrity hashing"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="bp-code">Blueprint code</FieldLabel>
            <input
              id="bp-code"
              name="blueprint_code"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={blueprintCode}
              onChange={(e) => {
                setBlueprintCode(e.target.value);
                clearError();
              }}
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bp-rev">Revision</FieldLabel>
            <input
              id="bp-rev"
              name="revision"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              translate="no"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={revision}
              onChange={(e) => {
                setRevision(e.target.value);
                clearError();
              }}
              placeholder="REV-1.0…"
              className={inputStyles({
                mono: true,
                invalid: hasError,
                className: "uppercase",
              })}
            />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="bp-title">Assembly or schematic title</FieldLabel>
          <input
            id="bp-title"
            name="title"
            type="text"
            required
            autoComplete="off"
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              clearError();
            }}
            placeholder="e.g., Sub-Caliber Fin-Stabilized Test Projectile…"
            className={inputStyles({ invalid: hasError })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="bp-format">CAD format</FieldLabel>
            <select
              id="bp-format"
              name="cad_format"
              value={cadFormat}
              onChange={(e) => {
                setCadFormat(
                  e.target.value as "STEP_AP242" | "IGES" | "SOLIDWORKS_ASM"
                );
                clearError();
              }}
              className={selectStyles({ mono: true })}
            >
              <option value="STEP_AP242">STEP_AP242</option>
              <option value="SOLIDWORKS_ASM">SOLIDWORKS_ASM</option>
              <option value="IGES">IGES</option>
            </select>
          </div>

          <div>
            <FieldLabel htmlFor="bp-caliber">Caliber (mm)</FieldLabel>
            <input
              id="bp-caliber"
              name="caliber_mm"
              type="number"
              inputMode="decimal"
              min={5}
              max={250}
              step={0.1}
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={caliberMm}
              onChange={(e) => {
                setCaliberMm(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
            />
          </div>

          <div>
            <FieldLabel htmlFor="bp-mass">Mass (grams)</FieldLabel>
            <input
              id="bp-mass"
              name="mass_grams"
              type="number"
              inputMode="numeric"
              min={5}
              max={60000}
              step={1}
              required
              autoComplete="off"
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? errorId : undefined}
              value={massGrams}
              onChange={(e) => {
                setMassGrams(e.target.value);
                clearError();
              }}
              className={inputStyles({ mono: true, invalid: hasError })}
            />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="bp-mat">Material specification</FieldLabel>
          <input
            id="bp-mat"
            name="material_spec"
            type="text"
            required
            autoComplete="off"
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            value={materialSpec}
            onChange={(e) => {
              setMaterialSpec(e.target.value);
              clearError();
            }}
            className={inputStyles({ invalid: hasError })}
          />
        </div>

        {/* File Picker Zone */}
        <div className="rounded-[10px] border border-dashed border-[var(--hairline-strong)] bg-[var(--surface-page)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="bp-file"
              className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent)] cursor-pointer hover:underline"
            >
              <Upload
                aria-hidden="true"
                className="h-4 w-4 shrink-0"
                strokeWidth={1.5}
              />
              Attach image, PDF, or CAD file (optional)
            </label>
            <input
              id="bp-file"
              name="blueprint_file"
              type="file"
              accept="image/*,.pdf,.step,.stp,.iges,.igs,.sldasm"
              onChange={handleFileChange}
              className="min-w-0 max-w-full text-xs text-[var(--text-secondary)] file:mr-2.5 file:rounded-[6px] file:border file:border-[var(--hairline-strong)] file:bg-[var(--surface-card)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            {fileName
              ? `Attached ${fileName} — hashed into the SHA-256 digest below.`
              : "If no file is attached, an orthographic CAD projection renders automatically."}
          </p>
        </div>

        {/* Live SHA-256 Digest Preview (Calm Hairline Strip + Unboxed Icon) */}
        <div className="rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <ShieldCheck
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--status-pass)]"
              strokeWidth={1.6}
            />
            Computed SHA-256 digest preview
          </div>
          <div
            translate="no"
            className="mt-1 break-all font-mono-tabular text-[11px] text-[var(--text-secondary)]"
          >
            {livePreviewChecksum}
          </div>
        </div>

        <FieldError id={errorId} message={error} />

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
          <Button
            variant="secondary"
            size="md"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={submitting}
          >
            {!submitting && (
              <FileUp
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            )}
            {submitting ? "Hashing and storing…" : "Register blueprint"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
