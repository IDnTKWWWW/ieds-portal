"use client";

import React, { useState } from "react";
import { Lock, RefreshCw } from "lucide-react";
import type { UserRole } from "@/types/ieds";
import { ROLE_METADATA } from "@/lib/rbac";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/ToastProvider";

export function ReadOnlyBanner({
  currentRole,
  requiredRoles,
  moduleLabel,
}: {
  currentRole: UserRole;
  requiredRoles: UserRole[];
  moduleLabel: string;
}) {
  const { switchRole, isAuthenticating } = useAuth();
  const [switching, setSwitching] = useState(false);

  const currentMeta = ROLE_METADATA[currentRole];
  const primaryRequiredRole = requiredRoles[0] ?? "ADMIN";
  const primaryRequiredMeta = ROLE_METADATA[primaryRequiredRole];
  const requiredNames = requiredRoles
    .map((r) => ROLE_METADATA[r].label)
    .join(" or ");

  async function handleElevate() {
    setSwitching(true);
    try {
      const res = await switchRole(primaryRequiredRole);
      if (res.success && res.user) {
        toast.success(
          `Switched to ${primaryRequiredMeta.label}`,
          `${res.user.full_name} · ${res.user.badge_id} — write controls unlocked`
        );
      } else {
        toast.error(
          "Unable to switch session",
          res.error ?? "Demo role switch failed"
        );
      }
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-[12px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-[var(--status-warn-border)] bg-[var(--surface-card)] text-[var(--status-warn)]"
        >
          <Lock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            Read-only clearance · {currentMeta.label} cannot modify{" "}
            {moduleLabel}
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
            .
          </p>
        </div>
      </div>

      <Button
        variant="secondary"
        size="sm"
        loading={switching}
        disabled={isAuthenticating}
        onClick={handleElevate}
        className="shrink-0"
      >
        {!switching && (
          <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
        <span>
          {switching
            ? "Switching…"
            : `Switch to ${primaryRequiredMeta.label}`}
        </span>
      </Button>
    </div>
  );
}
