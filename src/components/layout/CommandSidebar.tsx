"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Crosshair,
  FileText,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getRouteAccessForRole,
  PORTAL_ROUTES,
  ROLE_METADATA,
  type PortalRoutePath,
} from "@/lib/rbac";
import type { UserRole } from "@/types/ieds";

const ROUTE_ICONS: Record<PortalRoutePath, React.ComponentType<{ className?: string }>> = {
  "/dashboard": LayoutDashboard,
  "/contracts": FileText,
  "/engineering": Cpu,
  "/manufacturing": Wrench,
  "/qa-testing": Crosshair,
  "/itar-compliance": ShieldAlert,
};

export function CommandSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, demoUsers, switchRole, logout, resetDemo, isAuthenticating } =
    useAuth();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  if (!user) return null;

  const roleMeta = ROLE_METADATA[user.role];

  async function handleRoleSwitch(targetRole: UserRole) {
    const res = await switchRole(targetRole);
    if (res.success) {
      setSwitcherOpen(false);
    }
  }

  function handleLogout() {
    logout();
    router.push("/login");
  }

  async function handleConfirmReset() {
    setIsResetting(true);
    try {
      await resetDemo();
      setConfirmReset(false);
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col bg-[#0B1354] text-slate-100 border-r border-indigo-950 min-h-[calc(100vh-2rem)]">
      {/* Brand Header */}
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-white/20">
          <Image
            src="/images/infinitech-icon.png"
            alt="Infinitech Military Division"
            width={40}
            height={40}
            className="h-full w-full object-cover rounded-[6px]"
            priority
          />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-wider text-white uppercase leading-tight">
            INFINITECH
          </div>
          <div className="text-[10px] font-mono-tabular tracking-[0.14em] text-indigo-200/80 uppercase truncate">
            Military Division // IEDS
          </div>
        </div>
      </div>

      {/* Active CAC Operator Card */}
      <div className="border-b border-white/10 bg-[#070D3B]/70 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-indigo-300">
            Active CAC Session
          </span>
          <span className="rounded border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-emerald-300">
            {user.clearance_level.replaceAll("_", " ")}
          </span>
        </div>
        <div className="mt-1.5 text-sm font-semibold text-white truncate">
          {user.full_name}
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-indigo-200/85">
          <span>{user.badge_id}</span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${roleMeta.accentClass}`}
          >
            {roleMeta.shortBadge}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-slate-300/80 truncate">
          {roleMeta.label}
        </div>
      </div>

      {/* Role-Aware Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="IEDS Primary Navigation">
        <div className="px-2 pb-1.5 text-[10px] font-mono-tabular font-semibold uppercase tracking-[0.16em] text-indigo-300/75">
          Stage-Gated Modules
        </div>

        {PORTAL_ROUTES.map((route) => {
          const Icon = ROUTE_ICONS[route.path];
          const isActive =
            pathname === route.path || pathname.startsWith(`${route.path}/`);
          const access = getRouteAccessForRole(user.role, route.path);

          return (
            <Link
              key={route.path}
              href={route.path}
              className={`group flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors border ${
                isActive
                  ? "bg-white/14 text-white border-indigo-300/35 shadow-sm"
                  : "text-indigo-100/80 border-transparent hover:bg-white/8 hover:text-white"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-emerald-400"
                      : "text-indigo-300/80 group-hover:text-white"
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate leading-tight">{route.label}</div>
                  <div className="text-[10px] font-mono-tabular text-indigo-300/70">
                    {`${route.bpCode} // ${route.acCode}`}
                  </div>
                </div>
              </div>

              {access === "PRIMARY" && route.path !== "/dashboard" && (
                <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-mono-tabular font-semibold uppercase text-emerald-300 border border-emerald-400/30">
                  Owner
                </span>
              )}
              {access === "READ_ONLY" && (
                <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[9px] font-mono-tabular uppercase text-slate-300/80">
                  View
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Inline Demo Role Switcher + Sign Out */}
      <div className="border-t border-white/10 bg-[#070D3B]/90 p-3 space-y-2">
        <button
          type="button"
          onClick={() => setSwitcherOpen((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-md border border-indigo-400/25 bg-white/5 px-2.5 py-2 text-[11px] font-mono-tabular font-semibold text-indigo-100 hover:bg-white/10 transition-colors cursor-pointer"
          aria-expanded={switcherOpen}
        >
          <span className="flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            SWITCH DEMO ROLE
          </span>
          {switcherOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-indigo-300" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-indigo-300" />
          )}
        </button>

        {switcherOpen && (
          <div className="max-h-56 overflow-y-auto rounded-md border border-indigo-400/25 bg-[#050929] p-1.5 space-y-1">
            {demoUsers.map((demoUser) => {
              const isCurrent = demoUser.role === user.role;
              const meta = ROLE_METADATA[demoUser.role];
              return (
                <button
                  key={demoUser.badge_id}
                  type="button"
                  disabled={isAuthenticating}
                  onClick={() => handleRoleSwitch(demoUser.role)}
                  className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                    isCurrent
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                      : "text-slate-200 hover:bg-white/10 border border-transparent"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{meta.label}</div>
                    <div className="font-mono-tabular text-[10px] text-indigo-300/80">
                      {demoUser.badge_id}
                    </div>
                  </div>
                  {isCurrent && (
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-mono-tabular font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            RESET DEMO DATA
          </button>
        ) : (
          <div className="rounded-md border border-amber-400/45 bg-[#050929] p-2 space-y-1.5">
            <div className="text-[10px] font-mono-tabular text-amber-200 text-center">
              Restore clean 5-contract seed?
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isResetting}
                onClick={handleConfirmReset}
                className="rounded bg-amber-500 px-2 py-1 text-[10px] font-mono-tabular font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {isResetting ? "Resetting..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setConfirmReset(false)}
                className="rounded border border-white/20 bg-white/5 px-2 py-1 text-[10px] font-mono-tabular font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-white/15 bg-transparent px-2.5 py-1.5 text-[11px] font-mono-tabular font-medium text-slate-300 hover:bg-red-500/15 hover:text-red-200 hover:border-red-400/35 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          LOCK / CAC SIGN OUT
        </button>
      </div>
    </aside>
  );
}
