import React from "react";
import Link from "next/link";
import type { ContractStage } from "@/types/ieds";
import { mapStageToFiveSteps, routeForGateStep } from "@/lib/rbac";

export function PipelineStepper({
  stage,
  contractId,
  hasItarHold = false,
}: {
  stage: ContractStage;
  contractId?: string;
  hasItarHold?: boolean;
}) {
  const steps = mapStageToFiveSteps(stage);
  const completedCount = steps.filter((s) => s.state === "completed").length;
  const activeStep = steps.find((s) => s.state === "in_progress");

  const srSummary = activeStep
    ? `${completedCount} of 5 gates cleared; active gate ${activeStep.bpCode} ${activeStep.label}${hasItarHold ? " (ITAR hold)" : ""}`
    : "All 5 gates cleared and sealed";

  return (
    <div className="relative min-w-[216px]">
      <span className="sr-only">{srSummary}</span>
      <ol className="grid grid-cols-5 gap-1.5" aria-hidden={false}>
        {steps.map((step) => {
          const isCompleted = step.state === "completed";
          const isActive = step.state === "in_progress";
          const isHoldStep = hasItarHold && isActive;
          const isNavigable = Boolean(contractId) && (isCompleted || isActive);

          const barClass = isCompleted
            ? "bg-[var(--status-pass-dot)]"
            : isHoldStep
              ? "bg-[var(--status-fail-dot)]"
              : isActive
                ? "bg-[var(--accent)]"
                : "bg-[var(--hairline-strong)]";

          const labelClass = isCompleted
            ? "text-[var(--text-secondary)]"
            : isHoldStep
              ? "text-[var(--status-fail)] font-medium"
              : isActive
                ? "text-[var(--accent)] font-medium"
                : "text-[var(--text-muted)]";

          const inner = (
            <span className="flex flex-col gap-1.5">
              <span
                aria-hidden="true"
                className={`block h-[3px] w-full rounded-full transition-colors ${barClass}`}
              />
              <span
                className={`block text-center text-[11px] leading-none whitespace-nowrap ${labelClass}`}
              >
                {step.shortLabel}
              </span>
            </span>
          );

          return (
            <li key={step.bpCode} className="min-w-0">
              {isNavigable && contractId ? (
                <Link
                  href={routeForGateStep(step.stepNumber, contractId)}
                  aria-label={`Open ${step.bpCode} ${step.label} (${isCompleted ? "cleared" : isHoldStep ? "ITAR hold" : "active"})`}
                  className="block rounded-[4px] py-1 -my-1 px-0.5 transition-colors hover:bg-[var(--surface-raised)]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  {inner}
                </Link>
              ) : (
                <span className="block py-1 -my-1 px-0.5">{inner}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
