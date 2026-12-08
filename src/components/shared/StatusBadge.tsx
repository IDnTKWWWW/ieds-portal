import React from "react";

export type BadgeTone = "emerald" | "amber" | "crimson" | "navy" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald:
    "bg-[var(--status-pass-bg)] text-[var(--status-pass)] border-[var(--status-pass-border)]",
  amber:
    "bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]",
  crimson:
    "bg-[var(--status-fail-bg)] text-[var(--status-fail)] border-[var(--status-fail-border)]",
  navy: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  slate:
    "bg-[var(--surface-raised)] text-[var(--text-secondary)] border-[var(--hairline)]",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  emerald: "bg-[var(--status-pass-dot)]",
  amber: "bg-[var(--status-warn-dot)]",
  crimson: "bg-[var(--status-fail-dot)]",
  navy: "bg-[var(--accent)]",
  slate: "bg-[var(--text-muted)]",
};

export function StatusBadge({
  label,
  tone = "slate",
  live = false,
  className = "",
}: {
  label: string;
  tone?: BadgeTone;
  /** Set true strictly for live running hardware telemetry. */
  live?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[tone]} ${live ? "ieds-live-dot" : ""}`}
      />
      {label}
    </span>
  );
}
