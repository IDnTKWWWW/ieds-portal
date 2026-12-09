import React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, ShieldAlert } from "lucide-react";
import type { OperationalAlert } from "@/types/ieds";

export function CommandAlertsBar({ alerts }: { alerts: OperationalAlert[] }) {
  if (alerts.length === 0) return null;

  return (
    <section
      aria-label="Active operational alerts"
      className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)] divide-y divide-[var(--hairline)]"
    >
      {alerts.map((alert) => {
        const isCritical = alert.severity === "CRITICAL";
        return (
          <div
            key={alert.id}
            role={isCritical ? "alert" : "status"}
            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              {isCritical ? (
                <ShieldAlert
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-fail)]"
                  strokeWidth={1.65}
                />
              ) : (
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
                  strokeWidth={1.65}
                />
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={`text-[13px] font-medium ${
                      isCritical
                        ? "text-[var(--status-fail)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {alert.title}
                  </span>
                  <span
                    translate="no"
                    className="font-mono-tabular text-[11px] text-[var(--text-muted)]"
                  >
                    {alert.code}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {alert.description}
                </p>
              </div>
            </div>

            <Link
              href={alert.target_route}
              className="ieds-touch-target group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
            >
              <span>{alert.action_label}</span>
              <ArrowRight
                aria-hidden="true"
                className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150 ease-[var(--ease-out)]"
                strokeWidth={1.5}
              />
            </Link>
          </div>
        );
      })}
    </section>
  );
}
