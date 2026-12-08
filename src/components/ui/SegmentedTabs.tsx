"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";

export interface SegmentedTabItem<T extends string> {
  value: T;
  label: string;
  count?: number;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

interface SegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Accessible segmented tablist implementing Emil Kowalski's clip-path active
 * overlay technique: a duplicated active-styled layer is clipped cleanly over
 * the active tab and morphed via GPU-friendly `transition-[clip-path]`.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className = "",
}: SegmentedTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasInitializedRef = useRef(false);

  const syncClipPath = useCallback(
    (animate: boolean) => {
      const container = containerRef.current;
      const overlay = overlayRef.current;
      const activeIdx = items.findIndex((item) => item.value === value);
      const activeBtn = activeIdx >= 0 ? buttonRefs.current[activeIdx] : null;
      if (!container || !overlay || !activeBtn) return;

      const totalW = container.clientWidth;
      if (totalW <= 0) return;

      const leftPx = activeBtn.offsetLeft;
      const rightPx = Math.max(0, totalW - (leftPx + activeBtn.offsetWidth));

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      overlay.style.transition =
        animate && !reducedMotion
          ? "clip-path 200ms var(--ease-in-out)"
          : "none";
      overlay.style.clipPath = `inset(0px ${rightPx.toFixed(1)}px 0px ${leftPx.toFixed(1)}px round 6px)`;
      overlay.style.opacity = "1";
    },
    [items, value]
  );

  useLayoutEffect(() => {
    syncClipPath(hasInitializedRef.current);
    hasInitializedRef.current = true;

    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      syncClipPath(false);
    });
    observer.observe(container);

    let active = true;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) syncClipPath(false);
      });
    }

    return () => {
      active = false;
      observer.disconnect();
    };
  }, [syncClipPath]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = (idx + 1) % items.length;
    } else if (e.key === "ArrowLeft") {
      nextIdx = (idx - 1 + items.length) % items.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = items.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      onChange(items[nextIdx].value);
      buttonRefs.current[nextIdx]?.focus();
    }
  }

  const paddingClass = size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-[13px]";

  return (
    <div
      className={`inline-flex max-w-full overflow-x-auto rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-raised)] p-1 ${className}`}
    >
      <div
        ref={containerRef}
        role="tablist"
        aria-label={ariaLabel}
        className="relative inline-flex items-center gap-0.5"
      >
        {/* Base Layer (Inactive Tabs — Interactive & Keyboard Focusable) */}
        {items.map((item, idx) => {
          const Icon = item.icon;
          const isSelected = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(item.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative inline-flex items-center justify-center gap-2 rounded-[6px] font-medium whitespace-nowrap select-none cursor-pointer transition-colors duration-150 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 ${paddingClass}`}
            >
              {Icon && (
                <Icon
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.5}
                />
              )}
              <span>{item.label}</span>
              {typeof item.count === "number" && (
                <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        {/* Clipped Active Overlay Layer (Seamless Color & Fill Morph) */}
        <div
          ref={overlayRef}
          aria-hidden="true"
          style={{
            opacity: 0,
            clipPath: "inset(0px 100% 0px 0px round 6px)",
          }}
          className="pointer-events-none absolute inset-0 inline-flex items-center gap-0.5 bg-[var(--accent)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <span
                key={item.value}
                className={`inline-flex items-center justify-center gap-2 rounded-[6px] font-medium whitespace-nowrap ${paddingClass}`}
              >
                {Icon && (
                  <Icon
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-white/85"
                    strokeWidth={1.5}
                  />
                )}
                <span>{item.label}</span>
                {typeof item.count === "number" && (
                  <span className="font-mono-tabular text-[11px] text-white/75">
                    {item.count}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
