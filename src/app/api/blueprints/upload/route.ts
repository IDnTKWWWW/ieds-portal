import crypto from "crypto";
import { NextResponse } from "next/server";
import { isValidUuid } from "@/lib/db";
import {
  MAX_BLUEPRINT_FILE_BYTES,
  isAllowedBlueprintFilename,
} from "@/lib/blueprint-files";
import {
  authorizeBlueprintUpload,
  buildBlueprintStorageObjectPath,
  saveLocalBlueprintFile,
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Expected multipart/form-data upload payload." },
      { status: 400 }
    );
  }

  const contractId = String(formData.get("contract_id") ?? "").trim();
  const fileEntry = formData.get("file");

  if (!isValidUuid(contractId)) {
    return NextResponse.json(
      { ok: false, error: "Invalid contract identifier." },
      { status: 400 }
    );
  }
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "Missing blueprint file in multipart upload." },
      { status: 400 }
    );
  }
  if (!isAllowedBlueprintFilename(fileEntry.name)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Unsupported file extension. Allowed: .obj, .glb, .step, .stp, .iges, .igs, .sldasm, .pdf, .png, .jpg, .webp.",
      },
      { status: 400 }
    );
  }
  if (fileEntry.size <= 0 || fileEntry.size > MAX_BLUEPRINT_FILE_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Blueprint file must be between 1 byte and 10 MB." },
      { status: 413 }
    );
  }

  try {
    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const sha256Hex = crypto.createHash("sha256").update(buffer).digest("hex");
    const { localKey } = buildBlueprintStorageObjectPath(
      contractId,
      fileEntry.name
    );
    const fileUrl = await saveLocalBlueprintFile(localKey, buffer);

    return NextResponse.json({
      ok: true,
      file_url: fileUrl,
      sha256_hex: sha256Hex,
      size_bytes: buffer.byteLength,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Unable to persist blueprint binary upload.",
      },
      { status: 500 }
    );
  }
}
