"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import { useAuth } from "@/context/AuthContext";
import { getDemoPinHint } from "@/lib/ieds-service";
import { ROLE_METADATA } from "@/lib/rbac";
import type { UserRole } from "@/types/ieds";

export default function LoginPage() {
  const router = useRouter();
  const { user, demoUsers, isHydrated, isAuthenticating, loginWithBadge, switchRole } =
    useAuth();

  const [badgeId, setBadgeId] = useState("CAC-DIR-001");
  const [pin, setPin] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [demoPinHint, setDemoPinHint] = useState("2026");

  useEffect(() => {
    void getDemoPinHint().then(setDemoPinHint);
  }, []);

  useEffect(() => {
    if (isHydrated && user) {
      router.replace("/dashboard");
    }
  }, [isHydrated, user, router]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await loginWithBadge(badgeId, pin);
    if (res.success) {
      router.push("/dashboard");
    } else {
      setErrorMsg(res.error ?? "Authentication failed.");
    }
  }

  async function handleQuickSwitch(role: UserRole) {
    setErrorMsg(null);
    const res = await switchRole(role);
    if (res.success) {
      router.push("/dashboard");
    } else {
      setErrorMsg(res.error ?? "Unable to switch demo role.");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#070D3B] text-slate-100">
      <ClassificationBanner />

      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-10 scada-grid-bg">
        {/* Subtle radial glow behind auth terminal */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.18),_transparent_58%)]"
        />

        <div className="relative z-10 w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 overflow-hidden rounded-xl border border-indigo-400/25 bg-[#0B1354] shadow-2xl">
          {/* Left Command Identity Panel */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-gradient-to-b from-[#0B1354] via-[#090F44] to-[#060A2E] p-7 border-b lg:border-b-0 lg:border-r border-indigo-400/20">
            <div>
              <div className="flex items-center gap-3.5">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white p-1 shadow-md ring-1 ring-white/25">
                  <Image
                    src="/images/infinitech-icon.png"
                    alt="Infinitech Military Division"
                    width={56}
                    height={56}
                    className="h-full w-full object-cover rounded-lg"
                    priority
                  />
                </div>
                <div>
                  <div className="text-[11px] font-mono-tabular uppercase tracking-[0.2em] text-emerald-400">
                    Defense Portal v1.0
                  </div>
                  <h1 className="text-xl font-bold tracking-wide text-white leading-tight">
                    INFINITECH
                  </h1>
                  <div className="text-xs font-mono-tabular tracking-[0.18em] text-indigo-200/90 uppercase">
                    Military Division
                  </div>
                </div>
              </div>

              <div className="mt-7 space-y-3">
                <div className="text-sm font-semibold text-white">
                  Infinitech Enterprise Defense Suite (IEDS)
                </div>
                <p className="text-xs leading-relaxed text-indigo-100/75">
                  Stage-gated federal defense contracting, air-gapped weapons
                  R&amp;D, 5-axis CNC fabrication ERP, AS9100 live-fire
                  telemetry, and ITAR cryptographic dispatch compliance.
                </p>
              </div>

              <div className="mt-6 space-y-2.5 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-indigo-200/70">CRYPTO BOUNDARY</span>
                  <span className="text-emerald-400 font-semibold">
                    HSM FIPS 140-2 L3
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-indigo-200/70">AUDIT LEDGER</span>
                  <span className="text-emerald-400 font-semibold">
                    SHA-256 HASH CHAIN
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-indigo-200/70">TRANSPORT</span>
                  <span className="text-sky-300 font-semibold">
                    SIPRNET IPsec TLS 1.3
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8 rounded-lg border border-amber-400/25 bg-amber-500/10 p-3 text-[11px] text-amber-100/90 leading-relaxed">
              <div className="font-mono-tabular font-semibold uppercase tracking-wider text-amber-300 mb-1">
                Notice // DoD Authorized Access Only
              </div>
              All CAC/PIV sessions, stage-gate transitions, and ITAR overrides
              are cryptographically recorded in the immutable audit chain.
            </div>
          </div>

          {/* Right CAC/PIV Login Form + Collapsible Demo Role Switcher */}
          <div className="lg:col-span-7 bg-[#F8FAFC] text-slate-900 p-7 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 pb-5 border-b border-slate-200">
                <div>
                  <div className="text-[11px] font-mono-tabular font-semibold uppercase tracking-[0.16em] text-[#0B1354]">
                    Smart Card Authentication
                  </div>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                    CAC / PIV Badge Sign-In
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-mono-tabular font-semibold text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  READER READY
                </span>
              </div>

              <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="badge-id"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5"
                  >
                    CAC / PIV Badge ID
                  </label>
                  <div className="relative">
                    <BadgeCheck className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="badge-id"
                      type="text"
                      value={badgeId}
                      onChange={(e) => setBadgeId(e.target.value)}
                      placeholder="CAC-DIR-001"
                      autoComplete="username"
                      className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm font-mono-tabular text-slate-900 uppercase placeholder:text-slate-400 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="cac-pin"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                    >
                      Hardware PIN
                    </label>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      Demo PIN: <strong className="text-slate-700">{demoPinHint}</strong>
                    </span>
                  </div>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="cac-pin"
                      type="password"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="Enter 4-digit CAC PIN"
                      autoComplete="current-password"
                      className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:border-[#0B1354] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/20"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAuthenticating}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0B1354] px-4 py-2.5 text-xs font-mono-tabular font-semibold uppercase tracking-wider text-white shadow-sm hover:bg-[#131F73] focus:outline-none focus:ring-2 focus:ring-[#0B1354]/40 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {isAuthenticating
                    ? "Verifying PKI Certificate..."
                    : "Authenticate CAC Session"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              {/* Collapsible Quick Demo Role Switcher */}
              <div className="mt-6 rounded-lg border border-slate-300 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((prev) => !prev)}
                  aria-expanded={switcherOpen}
                  className="flex w-full items-center justify-between px-4 py-3 text-left bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-[#0B1354]" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Quick Demo Role Switcher
                      </div>
                      <div className="text-[11px] text-slate-500">
                        One-click CAC elevation across all 6 pre-seeded IEDS roles
                      </div>
                    </div>
                  </div>
                  {switcherOpen ? (
                    <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {switcherOpen && (
                  <div className="border-t border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {demoUsers.map((demoUser) => {
                      const meta = ROLE_METADATA[demoUser.role];
                      return (
                        <button
                          key={demoUser.badge_id}
                          type="button"
                          disabled={isAuthenticating}
                          onClick={() => handleQuickSwitch(demoUser.role)}
                          className="group flex flex-col justify-between rounded-md border border-slate-200 bg-slate-50/70 p-2.5 text-left hover:border-[#0B1354] hover:bg-[#0B1354]/[0.04] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="font-mono-tabular text-[11px] font-bold text-[#0B1354]">
                              {demoUser.badge_id}
                            </span>
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-slate-700">
                              {demoUser.clearance_level.replaceAll("_", " ")}
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-900 group-hover:text-[#0B1354]">
                            {meta.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {demoUser.full_name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[10px] font-mono-tabular text-slate-500">
              <span>ARCHIMATE 3.1 // 3-LAYER VERIFIED</span>
              <span>SUPABASE POSTGRESQL READY CONTRACT</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
