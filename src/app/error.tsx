"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import { InfinitechMark } from "@/components/ui/InfinitechMark";
import { Button, buttonStyles } from "@/components/ui/Button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("IEDS route error boundary:", error);
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)] text-[var(--text-primary)]">
      <ClassificationBanner />

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div
          role="alert"
          className="w-full max-w-md rounded-[16px] border border-[var(--status-fail-border)] bg-[var(--surface-card)] p-6 shadow-[var(--shadow-sm)]"
        >
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--hairline)]">
            <div className="flex items-center gap-2.5">
              <InfinitechMark variant="brand" size="sm" />
              <span
                translate="no"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Infinitech · IEDS
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail)]">
              <AlertTriangle
                aria-hidden="true"
                className="h-3.5 w-3.5"
                strokeWidth={1.6}
              />
              Session fault
            </span>
          </div>

          <h1 className="mt-5 ieds-h1 text-[var(--text-primary)]">
            Something interrupted this workbench
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            An unexpected rendering error occurred. Your local session data is
            preserved—retry the view or return to Command Dashboard.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="md" onClick={reset}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              <span>Try again</span>
            </Button>
            <Link
              href="/dashboard"
              className={buttonStyles({ variant: "secondary", size: "md" })}
            >
              Return to Command Dashboard
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
