import { NextResponse } from "next/server";
import { isValidUuid } from "@/lib/db";
import {
  MAX_BLUEPRINT_FILE_BYTES,
  isAllowedBlueprintFilename,
} from "@/lib/blueprint-files";
import {
  authorizeBlueprintUpload,
  buildBlueprintStorageObjectPath,
  createSupabaseSignedUploadUrl,
  getSupabaseStorageConfig,
} from "@/lib/blueprint-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await authorizeBlueprintUpload();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  let body: {
    contract_id?: string;
    filename?: string;
    size_bytes?: number;
  };
  try {
    body = (await request.json()) as {
      contract_id?: string;
      filename?: string;
      size_bytes?: number;
    };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON upload-target request." },
      { status: 400 }
    );
  }

  const contractId = String(body.contract_id ?? "").trim();
  const filename = String(body.filename ?? "").trim();
  const sizeBytes = Number(body.size_bytes ?? 0);

  if (!isValidUuid(contractId)) {
    return NextResponse.json(
      { ok: false, error: "Invalid contract identifier." },
      { status: 400 }
    );
  }
  if (!filename || !isAllowedBlueprintFilename(filename)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Unsupported file extension. Allowed: .obj, .glb, .step, .stp, .iges, .igs, .sldasm, .pdf, .png, .jpg, .webp.",
      },
      { status: 400 }
    );
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_BLUEPRINT_FILE_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: "Blueprint file must be between 1 byte and 10 MB.",
      },
      { status: 413 }
    );
  }

  const supabaseConfig = getSupabaseStorageConfig();
  if (supabaseConfig) {
    try {
      const { objectPath, contentType } = buildBlueprintStorageObjectPath(
        contractId,
        filename
      );
      const { uploadUrl, publicUrl } = await createSupabaseSignedUploadUrl(
        supabaseConfig,
        objectPath
      );
      return NextResponse.json({
        ok: true,
        mode: "supabase_signed" as const,
        uploadUrl,
        publicUrl,
        contentType,
      });
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Failed to create Supabase Storage signed upload URL.",
        },
        { status: 502 }
      );
    }
  }

  // Zero-config local/multipart fallback when SUPABASE_SERVICE_ROLE_KEY is unset
  return NextResponse.json({
    ok: true,
    mode: "multipart" as const,
    uploadUrl: "/api/blueprints/upload",
    maxBytes: MAX_BLUEPRINT_FILE_BYTES,
  });
}
