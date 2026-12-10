// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Blueprint File Helpers
// ----------------------------------------------------------------------------
// Isomorphic helpers (client + server, zero Three.js or Node.js dependencies)
// for .obj/.glb/CAD/image blueprint uploads, MIME resolution, preview detection,
// and real binary SHA-256 hashing.
// ============================================================================

import type { BlueprintCadFormat } from "@/types/ieds";
import { sha256BytesHex } from "@/lib/sha256";

export const MAX_BLUEPRINT_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB

export const BLUEPRINT_FILE_ACCEPT =
  ".obj,.glb,.step,.stp,.iges,.igs,.sldasm,.pdf,.png,.jpg,.jpeg,.webp";

export const ALLOWED_BLUEPRINT_EXTENSIONS = new Set([
  ".obj",
  ".glb",
  ".step",
  ".stp",
  ".iges",
  ".igs",
  ".sldasm",
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

export const BLUEPRINT_CAD_FORMATS: BlueprintCadFormat[] = [
  "STEP_AP242",
  "SOLIDWORKS_ASM",
  "IGES",
  "OBJ_MESH",
  "GLB_MODEL",
];

export const CAD_FORMAT_LABELS: Record<BlueprintCadFormat, string> = {
  STEP_AP242: "STEP_AP242",
  SOLIDWORKS_ASM: "SOLIDWORKS_ASM",
  IGES: "IGES",
  OBJ_MESH: "OBJ_MESH (.obj)",
  GLB_MODEL: "GLB_MODEL (.glb)",
};

export function getFileExtension(filenameOrUrl: string): string {
  const clean = filenameOrUrl.split("?")[0]?.split("#")[0] ?? "";
  const lastDot = clean.lastIndexOf(".");
  if (lastDot < 0) return "";
  return clean.slice(lastDot).toLowerCase();
}

export function isAllowedBlueprintFilename(filename: string): boolean {
  return ALLOWED_BLUEPRINT_EXTENSIONS.has(getFileExtension(filename));
}

export function inferCadFormatFromFilename(
  filename: string
): BlueprintCadFormat | null {
  switch (getFileExtension(filename)) {
    case ".obj":
      return "OBJ_MESH";
    case ".glb":
      return "GLB_MODEL";
    case ".step":
    case ".stp":
      return "STEP_AP242";
    case ".iges":
    case ".igs":
      return "IGES";
    case ".sldasm":
      return "SOLIDWORKS_ASM";
    default:
      return null;
  }
}

export function mimeTypeForBlueprintExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".glb":
      return "model/gltf-binary";
    case ".obj":
      return "text/plain; charset=utf-8";
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

export function sanitizeBlueprintFileName(name: string): string {
  const ext = getFileExtension(name);
  const rawBase = ext ? name.slice(0, -ext.length) : name;
  const safeBase = rawBase
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return `${safeBase || "blueprint"}${ext}`;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type BlueprintPreviewKind = "glb" | "obj" | "image" | "orthographic";

function isLoadableAssetUrl(url: string): boolean {
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("/api/blueprints/files/") ||
    url.startsWith("blob:")
  );
}

/**
 * Classifies how BlueprintSchematicPreview should render a blueprint.
 * Seeded placeholder paths (`/vault/cad/*.step`) intentionally fall back to
 * the orthographic CAD drafting projection.
 */
export function detectBlueprintPreviewKind(
  fileUrl: string | null,
  cadFormat: BlueprintCadFormat
): BlueprintPreviewKind {
  if (!fileUrl) return "orthographic";

  if (fileUrl.startsWith("data:image/")) {
    return "image";
  }

  if (!isLoadableAssetUrl(fileUrl)) {
    return "orthographic";
  }

  const ext = getFileExtension(fileUrl);
  if (ext === ".glb" || cadFormat === "GLB_MODEL") {
    return "glb";
  }
  if (ext === ".obj" || cadFormat === "OBJ_MESH") {
    return "obj";
  }
  if (
    ext === ".png" ||
    ext === ".jpg" ||
    ext === ".jpeg" ||
    ext === ".webp"
  ) {
    return "image";
  }

  return "orthographic";
}

/** Computes the exact FIPS 180-4 SHA-256 hex digest of an uploaded File's raw bytes. */
export async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle?.digest === "function"
  ) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return sha256BytesHex(new Uint8Array(buffer));
}
