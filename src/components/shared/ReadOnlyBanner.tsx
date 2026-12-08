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
      aria-live="polite"
      className="flex items-start gap-3 rounded-[12px] border border-[var(--hairline)] border-l-[3px] border-l-[var(--status-warn-dot)] bg-[var(--surface-card)] px-4 py-3 text-sm shadow-[var(--shadow-sm)]"
    >
      <Lock
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-[var(--status-warn)] mt-0.5"
        strokeWidth={1.5}
      />
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[var(--text-primary)]">
          Read-only clearance · {currentMeta.label} cannot modify {moduleLabel}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          Write actions require{" "}
          <span className="font-medium text-[var(--text-primary)]">
            {requiredNames}
          </span>{" "}
          or{" "}
          <span className="font-medium text-[var(--text-primary)]">
            Defense System Admin
          </span>
          . Use <span className="font-medium text-[var(--text-primary)]">Switch demo role</span>{" "}
          in the sidebar to elevate clearance.
        </p>
      </div>
    </div>
  );
}
