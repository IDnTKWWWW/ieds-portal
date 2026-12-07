import React from "react";
import { Lock } from "lucide-react";
import type { UserRole } from "@/types/ieds";
import { ROLE_METADATA } from "@/lib/rbac";

export function ReadOnlyBanner({
  currentRole,
  requiredRoles,
  moduleLabel,
}: {
  currentRole: UserRole;
  requiredRoles: UserRole[];
  moduleLabel: string;
}) {
  const currentMeta = ROLE_METADATA[currentRole];
  const requiredNames = requiredRoles
    .map((r) => ROLE_METADATA[r].label)
    .join(" or ");

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/95 px-4 py-3 text-xs text-amber-950"
    >
      <div className="flex items-start gap-2.5">
        <Lock className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-amber-600 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold uppercase text-white">
              READ-ONLY CLEARANCE
            </span>
            <span className="font-bold">
              {currentMeta.label} cannot modify {moduleLabel}
            </span>
          </div>
          <p className="mt-0.5 text-amber-900/85">
            Write actions are locked to <strong>{requiredNames}</strong> (or{" "}
            <strong>Defense System Admin</strong>). Use{" "}
            <strong className="font-mono-tabular">SWITCH DEMO ROLE</strong> in
            the sidebar to elevate clearance for testing.
          </p>
        </div>
      </div>
    </div>
  );
}
