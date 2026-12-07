"use client";

import React, { useEffect, useState } from "react";
import { Lock, Radio, ShieldCheck } from "lucide-react";

export function ClassificationBanner() {
  const [zuluTime, setZuluTime] = useState<string>("--:--:-- Z");

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const hh = String(now.getUTCHours()).padStart(2, "0");
      const mm = String(now.getUTCMinutes()).padStart(2, "0");
      const ss = String(now.getUTCSeconds()).padStart(2, "0");
      setZuluTime(`${hh}:${mm}:${ss} Z`);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-8 w-full bg-[#070D3B] border-b border-indigo-400/25 text-white select-none">
      <div className="flex h-full items-center justify-between px-4 text-[11px] font-mono-tabular tracking-[0.14em]">
        <div className="flex items-center gap-2 text-emerald-400 shrink-0 whitespace-nowrap">
          <Lock className="h-3 w-3 shrink-0" />
          <span className="hidden sm:inline uppercase text-slate-300 whitespace-nowrap">
            IPsec TLS 1.3
          </span>
        </div>

        <div className="flex items-center gap-2 font-semibold text-white truncate">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">
            IEDS // CONTROLLED DEFENSE SIMULATION // SIPRNET-COMPATIBLE UI
          </span>
        </div>

        <div className="flex items-center gap-3 text-slate-300 shrink-0">
          <span className="hidden md:inline-flex items-center gap-1.5 text-emerald-400">
            <Radio className="h-3 w-3 animate-pulse" />
            SIPRNET LINK OK
          </span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white">
            {zuluTime}
          </span>
        </div>
      </div>
    </header>
  );
}
