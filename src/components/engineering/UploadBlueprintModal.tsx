"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, FileUp, ShieldCheck, Upload } from "lucide-react";
import type { RegisterBlueprintInput } from "@/types/ieds";
import { sha256Hex } from "@/lib/sha256";
import { TacticalModal } from "@/components/shared/TacticalModal";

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

  const livePreviewChecksum = useMemo(() => {
    const seed =
      filePayloadForHash ||
      `${blueprintCode.trim().toUpperCase()}|${revision.trim().toUpperCase()}|${title.trim()}|${caliberMm}|${massGrams}`;
    return sha256Hex(seed);
  }, [filePayloadForHash, blueprintCode, revision, title, caliberMm, massGrams]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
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
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <TacticalModal
      open={open}
      onClose={onClose}
      badge={`BP2 // AC1 CLASSIFIED CAD VAULT (${contractNumber})`}
      title="Upload / Register Classified Blueprint"
      subtitle="Registers a versioned schematic with automatic FIPS 180-4 SHA-256 integrity hashing."
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label
              htmlFor="bp-code"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Blueprint Code
            </label>
            <input
              id="bp-code"
              type="text"
              required
              value={blueprintCode}
              onChange={(e) => setBlueprintCode(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bp-rev"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Revision
            </label>
            <input
              id="bp-rev"
              type="text"
              required
              value={revision}
              onChange={(e) => setRevision(e.target.value)}
              placeholder="REV-1.0"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular uppercase text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="bp-title"
            className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
          >
            Assembly / Schematic Title
          </label>
          <input
            id="bp-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Sub-Caliber Fin-Stabilized Test Projectile"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="bp-format"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              CAD Format
            </label>
            <select
              id="bp-format"
              value={cadFormat}
              onChange={(e) =>
                setCadFormat(
                  e.target.value as "STEP_AP242" | "IGES" | "SOLIDWORKS_ASM"
                )
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
            >
              <option value="STEP_AP242">STEP_AP242</option>
              <option value="SOLIDWORKS_ASM">SOLIDWORKS_ASM</option>
              <option value="IGES">IGES</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="bp-caliber"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Caliber (mm)
            </label>
            <input
              id="bp-caliber"
              type="number"
              min={5}
              max={250}
              step={0.1}
              required
              value={caliberMm}
              onChange={(e) => setCaliberMm(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bp-mass"
              className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
            >
              Mass (grams)
            </label>
            <input
              id="bp-mass"
              type="number"
              min={5}
              max={60000}
              required
              value={massGrams}
              onChange={(e) => setMassGrams(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-slate-900 focus:border-[#0B1354] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="bp-mat"
            className="block font-mono-tabular font-semibold uppercase text-slate-700 mb-1"
          >
            Material Specification
          </label>
          <input
            id="bp-mat"
            type="text"
            required
            value={materialSpec}
            onChange={(e) => setMaterialSpec(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#0B1354] focus:outline-none"
          />
        </div>

        {/* File Drop / Picker */}
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="bp-file"
              className="inline-flex items-center gap-2 font-mono-tabular font-semibold text-[#0B1354] cursor-pointer hover:underline"
            >
              <Upload className="h-4 w-4" />
              Attach Blueprint Image / PDF / CAD File (Optional)
            </label>
            <input
              id="bp-file"
              type="file"
              accept="image/*,.pdf,.step,.stp,.iges,.igs,.sldasm"
              onChange={handleFileChange}
              className="text-[11px] text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-[#0B1354] file:px-2.5 file:py-1 file:font-mono-tabular file:text-[10px] file:font-semibold file:text-white hover:file:bg-[#131F73]"
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {fileName
              ? `Attached: ${fileName} (hashed into SHA-256 checksum).`
              : "If no file is attached, an orthographic CAD schematic fallback renders automatically."}
          </p>
        </div>

        {/* Live SHA-256 Digest Preview */}
        <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 font-mono-tabular text-[11px] text-emerald-950">
          <div className="flex items-center gap-1.5 font-bold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Computed SHA-256 Checksum Preview
          </div>
          <div className="mt-0.5 break-all text-[10px] text-emerald-900/90">
            {livePreviewChecksum}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 font-mono-tabular font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-4 py-2 font-mono-tabular font-semibold text-white hover:bg-[#131F73] disabled:opacity-50 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" />
            {submitting ? "Hashing & Storing..." : "Register Blueprint"}
          </button>
        </div>
      </form>
    </TacticalModal>
  );
}
