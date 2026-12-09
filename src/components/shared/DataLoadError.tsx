"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function DataLoadError({
  title = "Unable to load operational data",
  message,
  onRetry,
  retrying = false,
}: {
  title?: string;
  message?: string | null;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <section
      role="alert"
      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 rounded-[14px] border border-[var(--status-fail-border)] bg-[var(--surface-card)] px-5 py-4 shadow-[var(--shadow-sm)]"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail)]"
        >
          <AlertTriangle className="h-4 w-4" strokeWidth={1.6} />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {message ||
              "The local session store could not respond cleanly. Retry to reload this workbench."}
          </p>
        </div>
      </div>

      <Button
        variant="secondary"
        size="sm"
        loading={retrying}
        onClick={onRetry}
        className="shrink-0"
      >
        {!retrying && (
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
        <span>{retrying ? "Retrying…" : "Try again"}</span>
      </Button>
    </section>
  );
}
