"use client";

import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { formatClockUtc } from "@/lib/format";

export function ClassificationBanner() {
  const [zuluTime, setZuluTime] = useState<string>("--:--:-- UTC");

  useEffect(() => {
    const updateClock = () => {
      setZuluTime(formatClockUtc(new Date()));
    };
    const initial = window.setTimeout(updateClock, 0);
    const interval = window.setInterval(updateClock, 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 h-8 w-full bg-[var(--chrome-deep)] border-b border-[var(--chrome-hairline)] text-[var(--chrome-text-primary)] select-none">
      <div className="flex h-full items-center justify-between gap-4 px-4 text-xs font-mono-tabular">
        <div
          translate="no"
          className="flex items-center gap-2 text-[var(--chrome-text-muted)] shrink-0 whitespace-nowrap"
        >
          <Lock
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--chrome-text-muted)]"
            strokeWidth={1.5}
          />
          <span className="hidden sm:inline">IPsec TLS 1.3</span>
        </div>

        <div className="min-w-0 truncate text-center font-medium text-[var(--chrome-text-primary)]">
          IEDS · Controlled Defense Simulation · SIPRNET-Compatible UI
        </div>

        <div className="flex items-center gap-3 shrink-0 whitespace-nowrap">
          <span className="hidden md:inline-flex items-center gap-1.5 text-[var(--chrome-text-secondary)]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[var(--status-pass-dark)]"
            />
            SIPRNET nominal
          </span>
          <span
            translate="no"
            className="rounded-[4px] bg-white/[0.06] border border-[var(--chrome-hairline)] px-1.5 py-0.5 text-[11px] text-[var(--chrome-text-primary)]"
          >
            {zuluTime}
          </span>
        </div>
      </div>
    </header>
  );
}
