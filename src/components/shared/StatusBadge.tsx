import React from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
} from "lucide-react";

export type BadgeTone = "emerald" | "amber" | "crimson" | "navy" | "slate";

const TEXT_CLASSES: Record<BadgeTone, string> = {
  emerald: "text-[var(--text-primary)]",
  amber: "text-[var(--text-primary)]",
  crimson: "text-[var(--status-fail)]",
  navy: "text-[var(--text-primary)]",
  slate: "text-[var(--text-secondary)]",
};

export function StatusBadge({
  label,
  tone = "slate",
  live = false,
  className = "",
}: {
  label: string;
  tone?: BadgeTone;
  /** Set true strictly for actively running CNC hardware telemetry. */
  live?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium leading-4 whitespace-nowrap ${TEXT_CLASSES[tone]} ${className}`}
    >
      {tone === "emerald" && (
        <Check
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[var(--status-pass)]"
          strokeWidth={2}
        />
      )}
      {tone === "amber" &&
        (live ? (
          <Activity
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--status-warn)] ieds-live-dot"
            strokeWidth={1.75}
          />
        ) : (
          <Clock
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
            strokeWidth={1.75}
          />
        ))}
      {tone === "crimson" && (
        <AlertTriangle
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[var(--status-fail)]"
          strokeWidth={1.75}
        />
      )}
      {tone === "navy" && (
        <ArrowRight
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
          strokeWidth={1.75}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
