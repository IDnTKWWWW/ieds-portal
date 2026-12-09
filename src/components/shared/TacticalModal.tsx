"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "@/lib/use-dialog-focus";

interface TacticalModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function TacticalModal({
  open,
  onClose,
  title,
  subtitle,
  badge,
  maxWidthClass = "max-w-xl",
  children,
}: TacticalModalProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [rendered, setRendered] = useState(open);

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    if (!open && rendered) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const timer = window.setTimeout(
        () => setRendered(false),
        reduced ? 0 : 160
      );
      return () => window.clearTimeout(timer);
    }
  }, [open, rendered]);

  useDialogFocus({
    open,
    onClose,
    containerRef: panelRef,
  });

  if (!rendered) return null;

  const state = open ? "open" : "closed";

  return (
    <div
      data-state={state}
      className="ieds-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#07080D]/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? descId : undefined}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-state={state}
        className={`ieds-modal-panel w-full ${maxWidthClass} max-h-[90vh] flex flex-col overflow-hidden rounded-[16px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] shadow-[var(--shadow-float)] outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] bg-[var(--surface-card)] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={titleId}
                className="text-base font-medium leading-snug text-[var(--text-primary)]"
              >
                {title}
              </h2>
              {badge && (
                <span
                  translate="no"
                  className="inline-flex items-center rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p
                id={descId}
                className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="ieds-press ieds-touch-target -mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-6 py-5">
          {children}
        </div>
      </div>
    </div>
  );
}
