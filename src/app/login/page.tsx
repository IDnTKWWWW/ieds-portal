"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Users,
} from "lucide-react";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import { useAuth } from "@/context/AuthContext";
import { getDemoPinHint } from "@/lib/ieds-service";
import { ROLE_METADATA } from "@/lib/rbac";
import type { ClearanceLevel, UserRole } from "@/types/ieds";
import { InfinitechMark } from "@/components/ui/InfinitechMark";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldLabel, inputStyles } from "@/components/ui/Field";
import { toast } from "@/components/ui/ToastProvider";

function formatClearance(level: ClearanceLevel): string {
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

export default function LoginPage() {
  const router = useRouter();
  const {
    user,
    demoUsers,
    isHydrated,
    isAuthenticating,
    loginWithBadge,
    switchRole,
  } = useAuth();

  const [badgeId, setBadgeId] = useState("CAC-DIR-001");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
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
    if (res.success && res.user) {
      const meta = ROLE_METADATA[res.user.role];
      toast.success(
        `Authenticated as ${meta.label}`,
        `${res.user.full_name} · ${res.user.badge_id}`
      );
      router.push("/dashboard");
    } else {
      setErrorMsg(
        res.error ??
          "Authentication failed. Verify your CAC badge ID and 4-digit PIN."
      );
    }
  }

  async function handleQuickSwitch(role: UserRole) {
    setErrorMsg(null);
    const res = await switchRole(role);
    if (res.success && res.user) {
      const meta = ROLE_METADATA[res.user.role];
      toast.success(
        `Authenticated as ${meta.label}`,
        `${res.user.full_name} · ${res.user.badge_id}`
      );
      router.push("/dashboard");
    } else {
      setErrorMsg(res.error ?? "Unable to elevate demo session.");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)] text-[var(--text-primary)]">
      <ClassificationBanner />

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-2rem)]">
        {/* Left Command Briefing Column — Quiet Ink Graphite */}
        <section
          aria-label="System security briefing"
          className="lg:col-span-5 flex flex-col justify-between bg-[var(--chrome-bg)] text-[var(--chrome-text-primary)] border-b lg:border-b-0 lg:border-r border-[var(--chrome-hairline)] p-8 sm:p-10 lg:p-12"
        >
          <div className="max-w-md">
            <div className="flex items-center gap-3.5">
              <InfinitechMark variant="framed-dark" size="lg" priority />
              <div className="min-w-0">
                <div
                  translate="no"
                  className="text-lg font-semibold leading-tight text-[var(--chrome-text-primary)]"
                >
                  Infinitech
                </div>
                <div className="mt-0.5 text-[13px] leading-tight text-[var(--chrome-text-secondary)]">
                  Military Division
                </div>
              </div>
            </div>

            <div className="mt-10">
              <h1 className="text-[26px] sm:text-[30px] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--chrome-text-primary)] [text-wrap:balance]">
                Infinitech Enterprise Defense Suite
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[var(--chrome-text-secondary)]">
                Stage-gated federal contracting, classified CAD engineering,
                5-axis CNC fabrication, AS9100 live-fire quality assurance, and
                ITAR export dispatch.
              </p>
            </div>

            {/* Flat-Crafted CAC / PIV Hardware Specification Plate */}
            <div className="mt-8 rounded-[14px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-popover)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--chrome-hairline)]">
                <div className="flex items-center gap-3">
                  {/* Flat Geometric EMV Smart-Card Contact Plate */}
                  <svg
                    aria-hidden="true"
                    width="30"
                    height="22"
                    viewBox="0 0 30 22"
                    fill="none"
                    className="shrink-0"
                  >
                    <rect
                      x="0.75"
                      y="0.75"
                      width="28.5"
                      height="20.5"
                      rx="3.5"
                      stroke="#7A8296"
                      strokeWidth="1.25"
                      fill="#161B26"
                    />
                    <line
                      x1="10"
                      y1="1"
                      x2="10"
                      y2="21"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                    <line
                      x1="20"
                      y1="1"
                      x2="20"
                      y2="21"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                    <line
                      x1="1"
                      y1="8"
                      x2="10"
                      y2="8"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                    <line
                      x1="1"
                      y1="14"
                      x2="10"
                      y2="14"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                    <line
                      x1="20"
                      y1="8"
                      x2="29"
                      y2="8"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                    <line
                      x1="20"
                      y1="14"
                      x2="29"
                      y2="14"
                      stroke="#4E566A"
                      strokeWidth="1"
                    />
                  </svg>
                  <div>
                    <div className="text-[13px] font-medium text-[var(--chrome-text-primary)]">
                      CAC / PIV hardware boundary
                    </div>
                    <div className="text-xs text-[var(--chrome-text-muted)]">
                      Mutual PKI certificate validation
                    </div>
                  </div>
                </div>
                <span
                  translate="no"
                  className="font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]"
                >
                  PKI-L3
                </span>
              </div>

              <dl className="divide-y divide-[var(--chrome-hairline)] text-xs">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[var(--chrome-text-muted)]">
                    Cryptographic module
                  </dt>
                  <dd
                    translate="no"
                    className="font-mono-tabular font-medium text-[var(--chrome-text-primary)]"
                  >
                    HSM-SEC-01 · FIPS 140-2 L3
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[var(--chrome-text-muted)]">
                    Audit ledger
                  </dt>
                  <dd className="font-mono-tabular font-medium text-[var(--status-pass-dark)]">
                    SHA-256 hash chain
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 pt-2.5">
                  <dt className="text-[var(--chrome-text-muted)]">Transport</dt>
                  <dd
                    translate="no"
                    className="font-mono-tabular font-medium text-[var(--chrome-text-primary)]"
                  >
                    SIPRNET IPsec TLS 1.3
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <p className="mt-10 max-w-md border-t border-[var(--chrome-hairline)] pt-4 text-xs leading-relaxed text-[var(--chrome-text-muted)]">
            DoD authorized access only. All CAC/PIV sessions, stage-gate
            approvals, and ITAR export actions are recorded in the immutable
            SHA-256 audit chain.
          </p>
        </section>

        {/* Right Sign-In Terminal — Calm Ink Light Surface */}
        <main className="lg:col-span-7 flex items-center justify-center bg-[var(--surface-card)] px-6 py-10 sm:px-10 lg:px-12">
          <div className="w-full max-w-[440px]">
            <div className="flex items-baseline justify-between gap-3 pb-5 border-b border-[var(--hairline)]">
              <div>
                <h2 className="text-[22px] font-medium leading-tight text-[var(--text-primary)]">
                  Sign in with CAC / PIV
                </h2>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                  Enter your smart-card badge identifier and hardware PIN
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[var(--status-pass)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--status-pass-dot)]"
                />
                Reader ready
              </span>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-6 space-y-5">
              <div>
                <FieldLabel htmlFor="badge-id">CAC / PIV badge ID</FieldLabel>
                <div className="relative">
                  <BadgeCheck
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
                    strokeWidth={1.5}
                  />
                  <input
                    id="badge-id"
                    name="badge_id"
                    type="text"
                    required
                    spellCheck={false}
                    autoComplete="username"
                    translate="no"
                    value={badgeId}
                    onChange={(e) => setBadgeId(e.target.value)}
                    placeholder="CAC-DIR-001…"
                    className={inputStyles({
                      mono: true,
                      className: "h-10 pl-9 uppercase",
                    })}
                  />
                </div>
              </div>

              <div>
                <FieldLabel
                  htmlFor="cac-pin"
                  hint={
                    <span className="font-mono-tabular">
                      Demo PIN:{" "}
                      <span className="font-medium text-[var(--text-primary)]">
                        {demoPinHint}
                      </span>
                    </span>
                  }
                >
                  Hardware PIN
                </FieldLabel>
                <div className="relative">
                  <KeyRound
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
                    strokeWidth={1.5}
                  />
                  <input
                    id="cac-pin"
                    name="pin"
                    type={showPin ? "text" : "password"}
                    inputMode="numeric"
                    required
                    autoComplete="current-password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter 4-digit PIN…"
                    className={inputStyles({
                      mono: true,
                      className: "h-10 pl-9 pr-10",
                    })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? "Hide PIN" : "Show PIN"}
                    aria-pressed={showPin}
                    className="ieds-press absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                  >
                    {showPin ? (
                      <EyeOff
                        aria-hidden="true"
                        className="h-4 w-4"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <Eye
                        aria-hidden="true"
                        className="h-4 w-4"
                        strokeWidth={1.5}
                      />
                    )}
                  </button>
                </div>
              </div>

              <FieldError message={errorMsg} />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={isAuthenticating}
              >
                {!isAuthenticating && (
                  <Lock aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                )}
                <span>
                  {isAuthenticating
                    ? "Verifying PKI certificate…"
                    : "Authenticate CAC session"}
                </span>
                {!isAuthenticating && (
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4"
                    strokeWidth={1.5}
                  />
                )}
              </Button>
            </form>

            {/* Smooth Expandable Quick Demo Role Switcher */}
            <div className="mt-7 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] overflow-hidden">
              <button
                type="button"
                onClick={() => setSwitcherOpen((prev) => !prev)}
                aria-expanded={switcherOpen}
                aria-controls="demo-role-grid"
                className="ieds-press flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Users
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                    strokeWidth={1.5}
                  />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      Quick demo role switcher
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      One-click sign-in across 6 pre-seeded CAC accounts
                    </div>
                  </div>
                </div>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ease-[var(--ease-out)] ${
                    switcherOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={1.5}
                />
              </button>

              <div
                id="demo-role-grid"
                data-open={switcherOpen ? "true" : "false"}
                inert={!switcherOpen || undefined}
                className="ieds-accordion"
              >
                <div>
                  <div className="border-t border-[var(--hairline)] bg-[var(--surface-card)] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {demoUsers.map((demoUser) => {
                      const meta = ROLE_METADATA[demoUser.role];
                      return (
                        <button
                          key={demoUser.badge_id}
                          type="button"
                          disabled={isAuthenticating}
                          onClick={() => handleQuickSwitch(demoUser.role)}
                          className="ieds-press group flex flex-col justify-between rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-page)] p-3 text-left hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span
                              translate="no"
                              className="font-mono-tabular text-xs font-medium text-[var(--accent)]"
                            >
                              {demoUser.badge_id}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                              {formatClearance(demoUser.clearance_level)}
                            </span>
                          </div>
                          <div className="mt-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                            {meta.label}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                            {demoUser.full_name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
