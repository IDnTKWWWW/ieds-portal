import React from "react";
import { AlertTriangle } from "lucide-react";

export function FieldLabel({
  htmlFor,
  children,
  hint,
  className = "",
}: {
  htmlFor: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-2 mb-1.5 ${className}`}>
      <label
        htmlFor={htmlFor}
        className="block text-xs font-medium text-[var(--text-secondary)]"
      >
        {children}
      </label>
      {hint && <span className="text-xs text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}

export function inputStyles({
  mono = false,
  invalid = false,
  className = "",
}: {
  mono?: boolean;
  invalid?: boolean;
  className?: string;
} = {}): string {
  return [
    "w-full h-9 rounded-[8px] border bg-[var(--surface-card)] px-3 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]",
    "transition-[border-color,box-shadow,background-color] duration-150 ease-[var(--ease-out)]",
    "focus-visible:outline-none focus-visible:ring-2",
    invalid
      ? "border-[var(--status-fail-dot)] focus-visible:border-[var(--status-fail-dot)] focus-visible:ring-[var(--status-fail-dot)]/20"
      : "border-[var(--hairline-strong)] focus-visible:border-[var(--accent)] focus-visible:ring-[var(--accent)]/20",
    "disabled:opacity-50 disabled:cursor-not-allowed",
    mono ? "font-mono-tabular text-base sm:text-[13px]" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export function selectStyles({
  mono = false,
  className = "",
}: {
  mono?: boolean;
  className?: string;
} = {}): string {
  return inputStyles({
    mono,
    className: `cursor-pointer whitespace-nowrap ${className}`,
  });
}

export function FieldError({
  id,
  message,
  className = "",
}: {
  id?: string;
  message: string | null | undefined;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div
      id={id}
      role="alert"
      aria-live="polite"
      className={`flex items-start gap-2 rounded-[8px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-3 py-2.5 text-xs text-[var(--status-fail)] ${className}`}
    >
      <AlertTriangle
        aria-hidden="true"
        className="h-4 w-4 shrink-0 mt-0.5"
        strokeWidth={1.5}
      />
      <span>{message}</span>
    </div>
  );
}
