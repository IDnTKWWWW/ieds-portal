import React from "react";
import { Check } from "lucide-react";
import type { ContractStage } from "@/types/ieds";
import { mapStageToFiveSteps } from "@/lib/rbac";

export function PipelineStepper({
  stage,
  hasItarHold = false,
}: {
  stage: ContractStage;
  hasItarHold?: boolean;
}) {
  const steps = mapStageToFiveSteps(stage);

  return (
    <div
      className="flex items-center min-w-[232px]"
      aria-label={`Pipeline progress: ${stage.replaceAll("_", " ").toLowerCase()}`}
    >
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const isHoldStep = hasItarHold && step.state === "in_progress";

        const circleClasses =
          step.state === "completed"
            ? "bg-[var(--status-pass-dot)] border-[var(--status-pass-dot)] text-white"
            : isHoldStep
              ? "bg-[var(--status-fail-bg)] border-[var(--status-fail-dot)] text-[var(--status-fail)]"
              : step.state === "in_progress"
                ? "bg-[var(--status-warn-bg)] border-[var(--status-warn-dot)] text-[var(--status-warn)]"
                : "bg-[var(--surface-page)] border-[var(--hairline-strong)] text-[var(--text-muted)]";

        const lineClasses =
          step.state === "completed"
            ? "bg-[var(--status-pass-dot)]/75"
            : "bg-[var(--hairline-strong)]";

        const labelClasses =
          step.state === "completed"
            ? "text-[var(--text-secondary)]"
            : isHoldStep
              ? "text-[var(--status-fail)] font-medium"
              : step.state === "in_progress"
                ? "text-[var(--text-primary)] font-medium"
                : "text-[var(--text-muted)]";

        return (
          <React.Fragment key={step.bpCode}>
            <div
              className="flex flex-col items-center gap-1 shrink-0"
              title={`${step.bpCode} · ${step.label} (${step.state.replace("_", " ")})`}
            >
              <div
                className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border text-[10px] font-mono-tabular font-medium transition-colors ${circleClasses}`}
              >
                {step.state === "completed" ? (
                  <Check
                    aria-hidden="true"
                    className="h-2.5 w-2.5 stroke-[2.5]"
                  />
                ) : (
                  step.stepNumber
                )}
              </div>
              <span
                className={`text-[11px] leading-none whitespace-nowrap ${labelClasses}`}
              >
                {step.shortLabel}
              </span>
            </div>

            {!isLast && (
              <div
                aria-hidden="true"
                className={`h-[1.5px] flex-1 mx-1.5 -mt-3.5 rounded-full ${lineClasses}`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
