"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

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
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 bg-[#0B1354] px-5 py-3.5 text-white border-b border-indigo-950">
          <div>
            {badge && (
              <div className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                {badge}
              </div>
            )}
            <h2 className="text-sm font-bold tracking-wide">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-[11px] text-indigo-200/80">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded p-1 text-indigo-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
