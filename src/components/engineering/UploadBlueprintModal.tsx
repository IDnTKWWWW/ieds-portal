"use client";

import React, { useMemo, useRef, useState } from "react";
import { FileUp, ShieldCheck, Upload, X } from "lucide-react";
import type { BlueprintCadFormat, RegisterBlueprintInput } from "@/types/ieds";
import {
  BLUEPRINT_CAD_FORMATS,
  BLUEPRINT_FILE_ACCEPT,
  CAD_FORMAT_LABELS,
  MAX_BLUEPRINT_FILE_BYTES,
  computeFileSha256Hex,
  formatByteSize,
  inferCadFormatFromFilename,
  isAllowedBlueprintFilename,
} from "@/lib/blueprint-files";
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

type UploadTargetResponse =
  | {
      ok: true;
      mode: "supabase_signed";
      uploadUrl: string;
      publicUrl: string;
      contentType: string;
    }
  | {
      ok: true;
      mode: "multipart";
      uploadUrl: string;
      maxBytes: number;
    }
  | {
      ok: false;
      error?: string;
    };

type MultipartUploadResponse =
  | {
      ok: true;
      file_url: string;
      sha256_hex: string;
      size_bytes: number;
    }
  | {
      ok: false;
      error?: string;
    };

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
  const [cadFormat, setCadFormat] = useState<BlueprintCadFormat>("STEP_AP242");
  const [caliberMm, setCaliberMm] = useState("30");
  const [massGrams, setMassGrams] = useState("185");
  const [materialSpec, setMaterialSpec] = useState(
    "Ti-6Al-4V / Maraging Steel 300"
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileSha256, setFileSha256] = useState<string | null>(null);
  const [isHashing, setIsHashing] = useState(false);
  const [uploadStage, setUploadStage] = useState<
    "uploading" | "registering" | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hashSeqRef = useRef(0);

  const errorId = "upload-blueprint-error";
  const hasError = Boolean(error);

  function clearError() {
    if (error) setError(null);
  }

  function clearSelectedFile() {
    hashSeqRef.current += 1;
    setSelectedFile(null);
    setFileSha256(null);
    setIsHashing(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  const metadataFallbackChecksum = useMemo(() => {
    const code = blueprintCode.trim().toUpperCase();
    const rev = revision.trim().toUpperCase() || "REV-1.0";
    const seed = `${code}|${rev}|${title.trim()}|${Number(caliberMm)}|${Number(massGrams)}`;
    return sha256Hex(seed);
  }, [blueprintCode, revision, title, caliberMm, massGrams]);

  const livePreviewChecksum =
    selectedFile && fileSha256 ? fileSha256 : metadataFallbackChecksum;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      clearSelectedFile();
      return;
    }

    clearError();

    if (!isAllowedBlueprintFilename(file.name)) {
      clearSelectedFile();
      setError(
        "Unsupported file type. Attach .obj, .glb, .step, .stp, .iges, .igs, .sldasm, .pdf, .png, .jpg, or .webp."
      );
      return;
    }

    if (file.size <= 0 || file.size > MAX_BLUEPRINT_FILE_BYTES) {
      clearSelectedFile();
      setError(
        `Blueprint file must be under ${formatByteSize(MAX_BLUEPRINT_FILE_BYTES)} (selected ${formatByteSize(file.size)}).`
      );
      return;
    }

    const inferredFormat = inferCadFormatFromFilename(file.name);
    if (inferredFormat) {
      setCadFormat(inferredFormat);
    }

    const seq = ++hashSeqRef.current;
    setSelectedFile(file);
    setFileSha256(null);
    setIsHashing(true);

    try {
      const digest = await computeFileSha256Hex(file);
      if (hashSeqRef.current === seq) {
        setFileSha256(digest);
        setIsHashing(false);
      }
    } catch {
      if (hashSeqRef.current === seq) {
        clearSelectedFile();
        setError("Unable to read selected file bytes for SHA-256 verification.");
      }
    }
  }

  async function uploadBlueprintBinary(
    file: File
  ): Promise<{ fileUrl: string; sha256Hex: string }> {
    const targetRes = await fetch("/api/blueprints/upload-target", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contract_id: contractId,
        filename: file.name,
        size_bytes: file.size,
      }),
    });
    const targetJson = (await targetRes.json().catch(() => ({
      ok: false,
      error: "Invalid upload-target response.",
    }))) as UploadTargetResponse;

    if (!targetRes.ok || !targetJson.ok) {
      throw new Error(
        (!targetJson.ok && targetJson.error) ||
          "Unable to initialize secure blueprint upload."
      );
    }

    if (targetJson.mode === "supabase_signed") {
      const putRes = await fetch(targetJson.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": targetJson.contentType,
          "x-upsert": "true",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(
          `Direct Storage upload failed (HTTP ${putRes.status}).`
        );
      }
      const digest = fileSha256 ?? (await computeFileSha256Hex(file));
      return {
        fileUrl: targetJson.publicUrl,
        sha256Hex: digest,
      };
    }

    const formData = new FormData();
    formData.set("contract_id", contractId);
    formData.set("file", file);

    const uploadRes = await fetch(targetJson.uploadUrl, {
      method: "POST",
      body: formData,
    });
    const uploadJson = (await uploadRes.json().catch(() => ({
      ok: false,
      error: "Invalid upload response.",
    }))) as MultipartUploadResponse;

    if (!uploadRes.ok || !uploadJson.ok) {
      throw new Error(
        (!uploadJson.ok && uploadJson.error) ||
          `Binary blueprint upload failed (HTTP ${uploadRes.status}).`
      );
    }

    return {
      fileUrl: uploadJson.file_url,
      sha256Hex: uploadJson.sha256_hex,
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isHashing) return;
    setError(null);
    setSubmitting(true);
    try {
      let uploadedUrl: string | null = null;
      let finalSha256: string | undefined = undefined;

      if (selectedFile) {
        setUploadStage("uploading");
        const uploaded = await uploadBlueprintBinary(selectedFile);
        uploadedUrl = uploaded.fileUrl;
        finalSha256 = uploaded.sha256Hex;
      }

      setUploadStage("registering");
      const errMsg = await onSubmit({
        contract_id: contractId,
        blueprint_code: blueprintCode,
        title,
        revision,
        cad_format: cadFormat,
        caliber_mm: Number(caliberMm),
        mass_grams: Number(massGrams),
        material_spec: materialSpec,
        file_url: uploadedUrl,
        file_sha256: finalSha256,
      });
      if (errMsg) {
        setError(errMsg);
      } else {
        setTitle("");
        clearSelectedFile();
        onClose();
      }
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to register blueprint due to an upload or database error."
        )
      );
    } finally {
      setUploadStage(null);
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
                setCadFormat(e.target.value as BlueprintCadFormat);
                clearError();
              }}
              className={selectStyles({ mono: true })}
            >
              {BLUEPRINT_CAD_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {CAD_FORMAT_LABELS[fmt]}
                </option>
              ))}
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
              Attach 3D mesh (.obj, .glb), image, PDF, or CAD (max 10 MB)
            </label>
            <input
              ref={fileInputRef}
              id="bp-file"
              name="blueprint_file"
              type="file"
              accept={BLUEPRINT_FILE_ACCEPT}
              onChange={handleFileChange}
              disabled={submitting}
              className="min-w-0 max-w-full text-xs text-[var(--text-secondary)] file:mr-2.5 file:rounded-[6px] file:border file:border-[var(--hairline-strong)] file:bg-[var(--surface-card)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <p className="min-w-0 truncate">
              {selectedFile
                ? isHashing
                  ? `Reading ${selectedFile.name} (${formatByteSize(selectedFile.size)})…`
                  : `Attached ${selectedFile.name} (${formatByteSize(selectedFile.size)}) — binary SHA-256 verified.`
                : "Upload .obj or .glb for interactive 3D inspection, or leave blank for an orthographic CAD plate."}
            </p>
            {selectedFile && !submitting && (
              <button
                type="button"
                onClick={clearSelectedFile}
                aria-label="Remove attached blueprint file"
                className="inline-flex shrink-0 items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <X aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
                Remove
              </button>
            )}
          </div>
        </div>

        {/* Live SHA-256 Digest Preview (Calm Hairline Strip + Unboxed Icon) */}
        <div className="rounded-[10px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <ShieldCheck
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--status-pass)]"
              strokeWidth={1.6}
            />
            {selectedFile
              ? "Binary file SHA-256 digest"
              : "Computed SHA-256 digest preview"}
          </div>
          <div
            translate="no"
            data-testid="blueprint-sha256-preview"
            className="mt-1 break-all font-mono-tabular text-[11px] text-[var(--text-secondary)]"
          >
            {isHashing ? "Computing FIPS 180-4 SHA-256…" : livePreviewChecksum}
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
            disabled={isHashing}
          >
            {!submitting && (
              <FileUp
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            )}
            {uploadStage === "uploading"
              ? "Uploading binary…"
              : submitting
                ? "Registering blueprint…"
                : "Register blueprint"}
          </Button>
        </div>
      </form>
    </TacticalModal>
  );
}
