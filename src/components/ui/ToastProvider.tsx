"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "lucide-react";

export type ToastTone = "success" | "warning" | "error" | "info";

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  durationMs: number;
  closing: boolean;
}

const DEFAULT_DURATION_MS = 4500;
const MAX_VISIBLE_TOASTS = 4;
const EMPTY_TOASTS: ToastItem[] = [];

type Listener = () => void;

class ToastStore {
  private items: ToastItem[] = [];
  private listeners = new Set<Listener>();
  private counter = 0;
  private timers = new Map<
    string,
    { timeoutId: number | null; remaining: number; startedAt: number }
  >();
  private paused = false;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): ToastItem[] => {
    return this.items;
  };

  private emit() {
    this.items = [...this.items];
    for (const listener of this.listeners) {
      listener();
    }
  }

  private scheduleTimer(id: string, delayMs: number) {
    if (typeof window === "undefined" || delayMs <= 0) return;
    const existing = this.timers.get(id);
    if (existing?.timeoutId !== null && existing?.timeoutId !== undefined) {
      window.clearTimeout(existing.timeoutId);
    }
    if (this.paused) {
      this.timers.set(id, {
        timeoutId: null,
        remaining: delayMs,
        startedAt: Date.now(),
      });
      return;
    }
    const timeoutId = window.setTimeout(() => {
      this.dismiss(id);
    }, delayMs);
    this.timers.set(id, {
      timeoutId,
      remaining: delayMs,
      startedAt: Date.now(),
    });
  }

  pauseAll() {
    if (this.paused || typeof window === "undefined") return;
    this.paused = true;
    const now = Date.now();
    for (const [id, entry] of this.timers.entries()) {
      if (entry.timeoutId !== null) {
        window.clearTimeout(entry.timeoutId);
        const elapsed = now - entry.startedAt;
        this.timers.set(id, {
          timeoutId: null,
          remaining: Math.max(800, entry.remaining - elapsed),
          startedAt: now,
        });
      }
    }
  }

  resumeAll() {
    if (!this.paused || typeof window === "undefined") return;
    this.paused = false;
    for (const [id, entry] of this.timers.entries()) {
      if (entry.timeoutId === null) {
        this.scheduleTimer(id, entry.remaining);
      }
    }
  }

  push(
    tone: ToastTone,
    title: string,
    description?: string,
    durationMs = DEFAULT_DURATION_MS
  ): string {
    const id = `toast-${++this.counter}-${Date.now()}`;
    const next: ToastItem = {
      id,
      tone,
      title,
      description,
      durationMs,
      closing: false,
    };

    const active = this.items.filter((t) => !t.closing);
    if (active.length >= MAX_VISIBLE_TOASTS) {
      const oldest = active[0];
      if (oldest) this.dismiss(oldest.id);
    }

    this.items = [...this.items, next];
    this.emit();
    this.scheduleTimer(id, durationMs);
    return id;
  }

  dismiss(id: string) {
    const target = this.items.find((t) => t.id === id);
    if (!target || target.closing) return;

    const timer = this.timers.get(id);
    if (timer?.timeoutId !== null && timer?.timeoutId !== undefined && typeof window !== "undefined") {
      window.clearTimeout(timer.timeoutId);
    }
    this.timers.delete(id);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || typeof window === "undefined") {
      this.items = this.items.filter((t) => t.id !== id);
      this.emit();
      return;
    }

    this.items = this.items.map((t) =>
      t.id === id ? { ...t, closing: true } : t
    );
    this.emit();

    window.setTimeout(() => {
      this.items = this.items.filter((t) => t.id !== id);
      this.emit();
    }, 200);
  }
}

const store = new ToastStore();

export const toast = {
  success: (title: string, description?: string, durationMs?: number) =>
    store.push("success", title, description, durationMs),
  warning: (title: string, description?: string, durationMs?: number) =>
    store.push("warning", title, description, durationMs),
  error: (title: string, description?: string, durationMs?: number) =>
    store.push("error", title, description, durationMs ?? 6000),
  info: (title: string, description?: string, durationMs?: number) =>
    store.push("info", title, description, durationMs),
  dismiss: (id: string) => store.dismiss(id),
};

export function useToast() {
  return toast;
}

const TONE_META: Record<
  ToastTone,
  {
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    iconSurface: string;
    iconColor: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconSurface:
      "bg-[var(--status-pass-bg)] border-[var(--status-pass-border)]",
    iconColor: "text-[var(--status-pass)]",
  },
  warning: {
    icon: AlertTriangle,
    iconSurface:
      "bg-[var(--status-warn-bg)] border-[var(--status-warn-border)]",
    iconColor: "text-[var(--status-warn)]",
  },
  error: {
    icon: XCircle,
    iconSurface:
      "bg-[var(--status-fail-bg)] border-[var(--status-fail-border)]",
    iconColor: "text-[var(--status-fail)]",
  },
  info: {
    icon: Info,
    iconSurface: "bg-[var(--accent-soft)] border-[var(--accent-border)]",
    iconColor: "text-[var(--accent)]",
  },
};

export function Toaster() {
  const items = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => EMPTY_TOASTS
  );
  const [hovered, setHovered] = useState(false);
  const hoverRef = useRef(false);

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden) {
        store.pauseAll();
      } else if (!hoverRef.current) {
        store.resumeAll();
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      aria-label="System notifications"
      aria-live="polite"
      onMouseEnter={() => {
        hoverRef.current = true;
        setHovered(true);
        store.pauseAll();
      }}
      onMouseLeave={() => {
        hoverRef.current = false;
        setHovered(false);
        store.resumeAll();
      }}
      onFocusCapture={() => {
        setHovered(true);
        store.pauseAll();
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          if (!hoverRef.current) {
            setHovered(false);
            store.resumeAll();
          }
        }
      }}
      className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[calc(100vw-2.5rem)] max-w-[380px] flex-col-reverse gap-2.5"
    >
      {items.map((item, idx) => {
        const meta = TONE_META[item.tone];
        const Icon = meta.icon;
        const depth = items.length - 1 - idx;
        const collapsedTransform =
          !hovered && depth > 0
            ? `translateY(${depth * 6}px) scale(${Math.max(0.92, 1 - depth * 0.03)})`
            : undefined;

        return (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            data-closing={item.closing ? "true" : undefined}
            style={
              !item.closing && collapsedTransform
                ? { transform: collapsedTransform }
                : undefined
            }
            className="ieds-toast pointer-events-auto relative flex items-start gap-3 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3.5 py-3 text-[var(--text-primary)] shadow-[var(--shadow-float)]"
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border ${meta.iconSurface}`}
            >
              <Icon
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${meta.iconColor}`}
                strokeWidth={1.75}
              />
            </span>
            <div className="min-w-0 flex-1 pr-1">
              <div className="text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                {item.title}
              </div>
              {item.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => store.dismiss(item.id)}
              aria-label="Dismiss notification"
              className="ieds-press ieds-touch-target -mr-1 -mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
