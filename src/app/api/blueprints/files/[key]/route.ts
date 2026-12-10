import { NextResponse } from "next/server";
import { readLocalBlueprintFile } from "@/lib/blueprint-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string }> }
) {
  const { key } = await context.params;
  const decodedKey = decodeURIComponent(key);
  const file = await readLocalBlueprintFile(decodedKey);

  if (!file) {
    return NextResponse.json(
      { ok: false, error: "Blueprint asset not found." },
      { status: 404 }
    );
  }

  return new Response(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.buffer.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
