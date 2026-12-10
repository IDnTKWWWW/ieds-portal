"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crosshair,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getRouteAccessForRole,
  PORTAL_ROUTES,
  ROLE_METADATA,
  type PortalRoutePath,
} from "@/lib/rbac";
import type { ClearanceLevel, UserRole } from "@/types/ieds";
import { extractErrorMessage } from "@/lib/format";
import { InfinitechMark } from "@/components/ui/InfinitechMark";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/ToastProvider";

const ROUTE_ICONS: Record<
  PortalRoutePath,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  "/dashboard": LayoutDashboard,
  "/contracts": FileText,
  "/engineering": Cpu,
  "/manufacturing": Wrench,
  "/qa-testing": Crosshair,
  "/itar-compliance": ShieldAlert,
};

function formatClearanceLabel(level: ClearanceLevel): string {
  switch (level) {
    case "TOP_SECRET_SCI":
      return "Top Secret SCI";
    case "TOP_SECRET":
      return "Top Secret";
    case "SECRET":
      return "Secret";
    default:
      return "CUI";
  }
}

export function CommandSidebarContent({
  onNavigate,
  onCloseMobile,
  onOpenCommandPalette,
  onOpenHelp,
}: {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenHelp?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, demoUsers, switchRole, logout, resetDemo, isAuthenticating } =
    useAuth();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const footerRef = useRef<HTMLDivElement | null>(null);
  const switcherTriggerRef = useRef<HTMLButtonElement | null>(null);
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null);
  const roleOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const resetCancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!switcherOpen && !confirmReset) return;

    const focusTimer = window.setTimeout(() => {
      if (switcherOpen) {
        const currentIdx = demoUsers.findIndex((u) => u.role === user?.role);
        const target =
          roleOptionRefs.current[currentIdx >= 0 ? currentIdx : 0] ??
          roleOptionRefs.current[0];
        target?.focus();
      } else if (confirmReset) {
        resetCancelRef.current?.focus();
      }
    }, 15);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const restoreTarget = switcherOpen
          ? switcherTriggerRef.current
          : resetTriggerRef.current;
        setSwitcherOpen(false);
        setConfirmReset(false);
        restoreTarget?.focus();
      }
    }

    function handlePointerDown(e: MouseEvent) {
      if (
        footerRef.current &&
        !footerRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
        setConfirmReset(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, [switcherOpen, confirmReset, demoUsers, user?.role]);

  if (!user) return null;

  const roleMeta = ROLE_METADATA[user.role];

  function handleRoleMenuKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) {
    const count = demoUsers.length;
    if (count === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      roleOptionRefs.current[(idx + 1) % count]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      roleOptionRefs.current[(idx - 1 + count) % count]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      roleOptionRefs.current[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      roleOptionRefs.current[count - 1]?.focus();
    }
  }

  async function handleRoleSwitch(targetRole: UserRole) {
    try {
      const res = await switchRole(targetRole);
      if (res.success && res.user) {
        const nextMeta = ROLE_METADATA[res.user.role];
        setSwitcherOpen(false);
        toast.success(
          `Switched session to ${nextMeta.label}`,
          `${res.user.full_name} · ${res.user.badge_id}`
        );
        onNavigate?.();
      } else {
        toast.error(
          "Role switch failed",
          res.error ?? "Unable to switch session"
        );
      }
    } catch (err) {
      toast.error(
        "Role switch failed",
        extractErrorMessage(err, "Unable to switch CAC session")
      );
    }
  }

  async function handleLogout() {
    await logout();
    onNavigate?.();
    router.push("/login");
  }

  async function handleConfirmReset() {
    setIsResetting(true);
    try {
      await resetDemo();
      setConfirmReset(false);
      toast.success(
        "Demo database restored",
        "Clean 5-contract seed state loaded across all gates"
      );
      onNavigate?.();
    } catch (err) {
      toast.error(
        "Database reset failed",
        extractErrorMessage(err, "Unable to restore seed data")
      );
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <div className="flex h-full flex-col bg-[var(--chrome-bg)] text-[var(--chrome-text-primary)]">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--chrome-hairline)] px-4 py-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-3 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <InfinitechMark variant="framed-dark" size="md" priority />
          <div className="min-w-0">
            <div
              translate="no"
              className="text-[15px] font-semibold leading-tight text-[var(--chrome-text-primary)]"
            >
              Infinitech
            </div>
            <div className="mt-0.5 text-xs leading-tight text-[var(--chrome-text-secondary)]">
              Military Division
            </div>
          </div>
        </Link>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="ieds-press ieds-touch-target inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--chrome-text-secondary)] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Active CAC Operator Summary */}
      <div className="border-b border-[var(--chrome-hairline)] px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 truncate text-sm font-medium text-[var(--chrome-text-primary)]">
            {user.full_name}
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono-tabular text-[11px] font-medium text-[var(--status-pass-dark)]">
            {formatClearanceLabel(user.clearance_level)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate text-[var(--chrome-text-secondary)]">
            {roleMeta.label}
          </span>
          <span
            translate="no"
            className="shrink-0 whitespace-nowrap font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]"
          >
            {user.badge_id}
          </span>
        </div>
      </div>

      {/* Role-Aware Module Navigation */}
      <nav
        className="flex-1 overflow-y-auto px-3 py-3.5"
        aria-label="Primary navigation"
      >
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenCommandPalette();
            }}
            className="ieds-press mb-3.5 flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border border-[var(--chrome-hairline-strong)] bg-white/[0.03] px-2.5 text-xs text-[var(--chrome-text-secondary)] transition-colors hover:bg-[var(--chrome-raised)] hover:text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Search
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-[var(--chrome-text-muted)]"
                strokeWidth={1.5}
              />
              <span className="truncate">Search or jump…</span>
            </span>
            <kbd
              translate="no"
              className="shrink-0 rounded-[4px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-bg)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--chrome-text-muted)]"
            >
              ⌘K
            </kbd>
          </button>
        )}

        <div className="flex items-center justify-between px-2.5 pb-2">
          <span className="text-xs font-medium text-[var(--chrome-text-muted)]">
            Modules
          </span>
          {onOpenHelp && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenHelp();
              }}
              aria-label="Keyboard shortcuts and defense glossary"
              title="Keyboard shortcuts & glossary (?)"
              className="ieds-press ieds-touch-target inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--chrome-text-muted)] transition-colors hover:bg-white/[0.06] hover:text-[var(--chrome-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
            >
              <HelpCircle
                aria-hidden="true"
                className="h-3.5 w-3.5"
                strokeWidth={1.5}
              />
            </button>
          )}
        </div>

        <div className="space-y-1">
          {PORTAL_ROUTES.map((route) => {
            const Icon = ROUTE_ICONS[route.path];
            const isActive =
              pathname === route.path || pathname.startsWith(`${route.path}/`);
            const access = getRouteAccessForRole(user.role, route.path);
            const isOwner = access === "PRIMARY" && route.path !== "/dashboard";
            const indexLabel = route.bpCode === "EXEC-CMD" ? "" : route.bpCode;

            return (
              <Link
                key={route.path}
                href={route.path}
                onClick={onNavigate}
                data-active={isActive ? "true" : "false"}
                aria-current={isActive ? "page" : undefined}
                className={`ieds-nav-item flex h-10 items-center justify-between gap-2 rounded-[8px] px-2.5 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  isActive
                    ? "bg-[var(--chrome-raised)] text-[var(--chrome-text-primary)] border border-[var(--chrome-hairline-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "border border-transparent text-[var(--chrome-text-secondary)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? "text-[var(--chrome-text-primary)]"
                        : "text-[var(--chrome-text-muted)]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <span className="truncate">{route.label}</span>
                </span>

                {indexLabel && (
                  <span
                    translate="no"
                    title={
                      isOwner
                        ? "Primary module for your active role"
                        : undefined
                    }
                    className={`shrink-0 font-mono-tabular text-[11px] ${
                      isOwner
                        ? "font-medium text-[var(--status-pass-dark)]"
                        : isActive
                          ? "text-[var(--chrome-text-primary)]"
                          : "text-[var(--chrome-text-muted)]"
                    }`}
                  >
                    {indexLabel}
                    {isOwner && (
                      <span className="sr-only"> (primary module)</span>
                    )}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Footer Controls + Origin-Aware Upward Popovers */}
      <div
        ref={footerRef}
        className="relative border-t border-[var(--chrome-hairline)] p-3 space-y-1.5"
      >
        {switcherOpen && (
          <div
            role="menu"
            aria-label="Demo role accounts"
            className="ieds-popover-up absolute bottom-full left-3 right-3 z-30 mb-2 max-h-72 overflow-y-auto overscroll-contain rounded-[12px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-popover)] p-1.5 shadow-[var(--shadow-float)]"
          >
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--chrome-text-muted)]">
              Select CAC demo session
            </div>
            <div className="space-y-0.5">
              {demoUsers.map((demoUser, idx) => {
                const isCurrent = demoUser.role === user.role;
                const meta = ROLE_METADATA[demoUser.role];
                return (
                  <button
                    key={demoUser.badge_id}
                    ref={(el) => {
                      roleOptionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isCurrent}
                    disabled={isAuthenticating}
                    onKeyDown={(e) => handleRoleMenuKeyDown(e, idx)}
                    onClick={() => handleRoleSwitch(demoUser.role)}
                    className={`ieds-press flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer ${
                      isCurrent
                        ? "bg-[var(--chrome-raised)] text-[var(--chrome-text-primary)] border border-[var(--chrome-hairline-strong)]"
                        : "border border-transparent text-[var(--chrome-text-secondary)] hover:bg-white/[0.06] hover:text-[var(--chrome-text-primary)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">
                        {meta.label}
                      </div>
                      <div
                        translate="no"
                        className="mt-0.5 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]"
                      >
                        {demoUser.badge_id} · {demoUser.full_name}
                      </div>
                    </div>
                    {isCurrent && (
                      <Check
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--status-pass-dark)]"
                        strokeWidth={1.75}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {confirmReset && (
          <div
            role="dialog"
            aria-label="Confirm demo reset"
            className="ieds-popover-up absolute bottom-full left-3 right-3 z-30 mb-2 rounded-[12px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-popover)] p-3 shadow-[var(--shadow-float)] space-y-2.5"
          >
            <div>
              <div className="text-xs font-medium text-[var(--chrome-text-primary)]">
                Restore clean 5-contract seed?
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--chrome-text-secondary)]">
                Resets contracts, batches, telemetry runs, and audit logs in
                Supabase PostgreSQL back to the clean 5-contract seed.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                ref={resetCancelRef}
                type="button"
                disabled={isResetting}
                onClick={() => {
                  setConfirmReset(false);
                  resetTriggerRef.current?.focus();
                }}
                className="ieds-press ieds-btn-chrome inline-flex h-8 items-center justify-center rounded-[8px] px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-45 cursor-pointer"
              >
                Cancel
              </button>
              <Button
                variant="primary"
                size="sm"
                loading={isResetting}
                onClick={handleConfirmReset}
              >
                {isResetting ? "Resetting…" : "Confirm"}
              </Button>
            </div>
          </div>
        )}

        <button
          ref={switcherTriggerRef}
          type="button"
          aria-expanded={switcherOpen}
          aria-haspopup="menu"
          onClick={() => {
            setConfirmReset(false);
            setSwitcherOpen((prev) => !prev);
          }}
          className="ieds-press ieds-btn-chrome flex h-8 w-full items-center justify-between gap-2 rounded-[8px] px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chrome-bg)] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <RefreshCw
              aria-hidden="true"
              className="h-4 w-4 text-[var(--chrome-text-muted)]"
              strokeWidth={1.5}
            />
            Switch demo role
          </span>
          {switcherOpen ? (
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 text-[var(--chrome-text-muted)]"
              strokeWidth={1.5}
            />
          ) : (
            <ChevronUp
              aria-hidden="true"
              className="h-4 w-4 text-[var(--chrome-text-muted)]"
              strokeWidth={1.5}
            />
          )}
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            ref={resetTriggerRef}
            type="button"
            aria-expanded={confirmReset}
            onClick={() => {
              setSwitcherOpen(false);
              setConfirmReset((prev) => !prev);
            }}
            className="ieds-press ieds-btn-chrome-ghost inline-flex h-8 items-center justify-start gap-1.5 rounded-[8px] px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chrome-bg)] cursor-pointer"
          >
            <RotateCcw
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--chrome-text-muted)]"
              strokeWidth={1.5}
            />
            Reset seed
          </button>

          <Button
            variant="chrome-ghost"
            size="sm"
            onClick={handleLogout}
            className="justify-start px-2.5"
          >
            <LogOut
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--chrome-text-muted)]"
              strokeWidth={1.5}
            />
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

export function CommandSidebar({
  onOpenCommandPalette,
  onOpenHelp,
}: {
  onOpenCommandPalette?: () => void;
  onOpenHelp?: () => void;
}) {
  return (
    <aside className="hidden lg:flex sticky top-8 h-[calc(100vh-2rem)] w-64 shrink-0 flex-col border-r border-[var(--chrome-hairline)]">
      <CommandSidebarContent
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenHelp={onOpenHelp}
      />
    </aside>
  );
}
