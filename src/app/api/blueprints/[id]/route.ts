import { NextResponse } from "next/server";
import { isValidUuid } from "@/lib/db";
import { authorizeBlueprintEngineer } from "@/lib/blueprint-storage";
import { deleteDraftBlueprint } from "@/lib/ieds-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeBlueprintEngineer("remove draft blueprints");
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid blueprint identifier." },
      { status: 400 }
    );
  }

  try {
    const result = await deleteDraftBlueprint(auth.actor.badge_id, id);
    if (!result.ok) {
      const status =
        result.code === "FORBIDDEN"
          ? 403
          : result.code === "NOT_FOUND"
            ? 404
            : result.code === "VALIDATION_ERROR"
              ? 400
              : 409;
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status }
      );
    }

    return NextResponse.json({
      ok: true,
      data: result.data,
      audit_id: result.audit_id,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Unable to remove draft blueprint due to a database error.",
      },
      { status: 500 }
    );
  }
}
