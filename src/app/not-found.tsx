import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { ClassificationBanner } from "@/components/layout/ClassificationBanner";
import { InfinitechMark } from "@/components/ui/InfinitechMark";
import { buttonStyles } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)] text-[var(--text-primary)]">
      <ClassificationBanner />

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] p-6 shadow-[var(--shadow-sm)]">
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
            <span
              translate="no"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono-tabular text-xs font-medium text-[var(--text-secondary)]"
            >
              <ShieldAlert
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[var(--status-warn)]"
                strokeWidth={1.6}
              />
              HTTP 404
            </span>
          </div>

          <h1 className="mt-5 ieds-h1 text-[var(--text-primary)]">
            Route not found
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            The requested defense portal path does not exist or has been moved.
            Return to Command Dashboard or sign in with your CAC badge to
            continue.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard"
              className={buttonStyles({ variant: "primary", size: "md" })}
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              <span>Return to Command Dashboard</span>
            </Link>
            <Link
              href="/login"
              className={buttonStyles({ variant: "secondary", size: "md" })}
            >
              CAC / PIV sign-in
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
