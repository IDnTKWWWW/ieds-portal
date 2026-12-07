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
      className="flex items-center min-w-[260px]"
      aria-label={`Pipeline progress: ${stage.replaceAll("_", " ")}`}
    >
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const isHoldStep = hasItarHold && step.state === "in_progress";

        const circleClasses =
          step.state === "completed"
            ? "bg-emerald-600 border-emerald-600 text-white"
            : isHoldStep
              ? "bg-red-50 border-red-600 text-red-700 ring-2 ring-red-500/20"
              : step.state === "in_progress"
                ? "bg-amber-50 border-amber-500 text-amber-800 ring-2 ring-amber-400/25"
                : "bg-slate-100 border-slate-300 text-slate-400";

        const lineClasses =
          step.state === "completed" ? "bg-emerald-500" : "bg-slate-200";

        return (
          <React.Fragment key={step.bpCode}>
            <div
              className="flex flex-col items-center gap-1 shrink-0"
              title={`${step.bpCode}: ${step.label} (${step.state.replace("_", " ")})`}
            >
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-mono-tabular font-bold transition-colors ${circleClasses}`}
              >
                {step.state === "completed" ? (
                  <Check className="h-3 w-3 stroke-[2.75]" />
                ) : (
                  step.stepNumber
                )}
              </div>
              <span
                className={`text-[9px] font-mono-tabular uppercase tracking-tight leading-none ${
                  step.state === "completed"
                    ? "text-emerald-700 font-semibold"
                    : isHoldStep
                      ? "text-red-700 font-semibold"
                      : step.state === "in_progress"
                        ? "text-amber-700 font-semibold"
                        : "text-slate-400"
                }`}
              >
                {step.shortLabel}
              </span>
            </div>

            {!isLast && (
              <div
                className={`h-0.5 flex-1 mx-1 -mt-3 rounded-full ${lineClasses}`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
