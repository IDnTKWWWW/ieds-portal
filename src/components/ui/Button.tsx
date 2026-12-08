import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "success"
  | "danger"
  | "chrome"
  | "chrome-ghost";

export type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "ieds-btn-primary focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2",
  secondary:
    "ieds-btn-secondary focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2",
  ghost:
    "ieds-btn-ghost focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2",
  success:
    "ieds-btn-success focus-visible:ring-[var(--status-pass)] focus-visible:ring-offset-2",
  danger:
    "ieds-btn-danger focus-visible:ring-[var(--status-fail)] focus-visible:ring-offset-2",
  chrome:
    "ieds-btn-chrome focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chrome-bg)]",
  "chrome-ghost":
    "ieds-btn-chrome-ghost focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chrome-bg)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-9 px-3.5 text-[13px] gap-2",
  lg: "h-11 px-5 text-sm gap-2",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  return [
    "inline-flex items-center justify-center rounded-[8px] font-medium whitespace-nowrap select-none cursor-pointer ieds-press",
    "focus-visible:outline-none focus-visible:ring-2",
    "disabled:opacity-45 disabled:cursor-not-allowed",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonStyles({ variant, size, fullWidth, className })}
      {...rest}
    >
      {loading && (
        <Loader2
          aria-hidden="true"
          className="h-4 w-4 shrink-0 animate-spin"
          strokeWidth={1.75}
        />
      )}
      {children}
    </button>
  );
}
