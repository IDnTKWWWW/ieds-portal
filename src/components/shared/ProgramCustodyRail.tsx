"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Check, Lock, ShieldAlert } from "lucide-react";
import type { ContractStage } from "@/types/ieds";
import { mapStageToFiveSteps, routeForGateStep } from "@/lib/rbac";

export function ProgramCustodyRail({
  contractId,
  contractNumber,
  stage,
  currentGate,
  hasItarHold = false,
  flush = false,
  className = "",
}: {
  contractId: string;
  contractNumber: string;
  stage: ContractStage;
  currentGate?: 1 | 2 | 3 | 4 | 5;
  hasItarHold?: boolean;
  flush?: boolean;
  className?: string;
}) {
  const steps = mapStageToFiveSteps(stage);

  return (
    <nav
      aria-label={`5-gate custody progression for ${contractNumber}`}
      className={`overflow-x-auto ${
        flush
          ? "border-t border-[var(--hairline)] bg-[var(--surface-page)]/45"
          : "rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]"
      } ${className}`}
    >
      <ol className="grid min-w-[540px] grid-cols-5 divide-x divide-[var(--hairline)]">
        {steps.map((step) => {
          const isCompleted = step.state === "completed";
          const isActive = step.state === "in_progress";
          const isHold = hasItarHold && isActive;
          const isCurrentView = currentGate === step.stepNumber;
          const isNavigable = isCompleted || isActive;
          const href = routeForGateStep(step.stepNumber, contractId);

          const statusText = isCompleted
            ? "Cleared"
            : isHold
              ? "ITAR hold"
              : isActive
                ? "Active gate"
                : "Locked";

          const cellBg = isCurrentView
            ? "bg-[var(--accent-soft)]"
            : isHold
              ? "bg-[var(--status-fail-bg)]"
              : "bg-transparent";

          const content = (
            <div className="flex flex-col gap-1 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  translate="no"
                  className={`font-mono-tabular text-[11px] font-medium ${
                    isCurrentView
                      ? "text-[var(--accent)]"
                      : isHold
                        ? "text-[var(--status-fail)]"
                        : isCompleted
                          ? "text-[var(--status-pass)]"
                          : "text-[var(--text-muted)]"
                  }`}
                >
                  {step.bpCode}
                </span>

                {isCompleted ? (
                  <Check
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[var(--status-pass)]"
                    strokeWidth={2}
                  />
                ) : isHold ? (
                  <ShieldAlert
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[var(--status-fail)]"
                    strokeWidth={1.75}
                  />
                ) : isActive ? (
                  <ArrowRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[var(--accent)]"
                    strokeWidth={1.75}
                  />
                ) : (
                  <Lock
                    aria-hidden="true"
                    className="h-3 w-3 text-[var(--text-muted)] opacity-70"
                    strokeWidth={1.5}
                  />
                )}
              </div>

              <div
                className={`truncate text-xs font-medium ${
                  isNavigable
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {step.label}
              </div>

              <div
                className={`text-[11px] leading-tight ${
                  isHold
                    ? "font-medium text-[var(--status-fail)]"
                    : isCompleted
                      ? "text-[var(--status-pass)]"
                      : isActive
                        ? "font-medium text-[var(--accent)]"
                        : "text-[var(--text-muted)]"
                }`}
              >
                {statusText}
              </div>
            </div>
          );

          return (
            <li key={step.bpCode} className={`min-w-0 ${cellBg}`}>
              {isNavigable ? (
                <Link
                  href={href}
                  aria-current={isCurrentView ? "step" : undefined}
                  className="block h-full transition-colors duration-150 hover:bg-[var(--surface-page)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                >
                  {content}
                </Link>
              ) : (
                <div aria-disabled="true" className="h-full opacity-80">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
