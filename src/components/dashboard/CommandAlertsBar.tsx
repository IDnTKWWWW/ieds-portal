import React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, ShieldAlert } from "lucide-react";
import type { OperationalAlert } from "@/types/ieds";

export function CommandAlertsBar({ alerts }: { alerts: OperationalAlert[] }) {
  if (alerts.length === 0) return null;

  return (
    <section
      aria-label="Active Command Alerts"
      className="grid grid-cols-1 gap-3 lg:grid-cols-2"
    >
      {alerts.map((alert) => {
        const isCritical = alert.severity === "CRITICAL";
        return (
          <div
            key={alert.id}
            className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 ${
              isCritical
                ? "border-red-300 bg-red-50/90 text-red-950"
                : "border-amber-300 bg-amber-50/90 text-amber-950"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {isCritical ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold uppercase ${
                      isCritical
                        ? "bg-red-600 text-white"
                        : "bg-amber-600 text-white"
                    }`}
                  >
                    {alert.code}
                  </span>
                  <span className="text-xs font-bold">{alert.title}</span>
                </div>
                <p className="mt-1 text-xs opacity-85 leading-relaxed">
                  {alert.description}
                </p>
              </div>
            </div>

            <Link
              href={alert.target_route}
              className={`shrink-0 inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-mono-tabular font-semibold transition-colors ${
                isCritical
                  ? "border-red-300 bg-white text-red-800 hover:bg-red-100"
                  : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
              }`}
            >
              {alert.action_label}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        );
      })}
    </section>
  );
}
