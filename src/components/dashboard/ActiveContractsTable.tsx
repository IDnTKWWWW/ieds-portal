"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ContractPipelineRow } from "@/types/ieds";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";

type FilterKey = "ALL" | "IN_FLIGHT" | "ITAR_QUEUE" | "DISPATCHED";

function formatUsdFull(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function ActiveContractsTable({
  rows,
}: {
  rows: ContractPipelineRow[];
}) {
  const [filter, setFilter] = useState<FilterKey>("ALL");

  const filtered = rows.filter((row) => {
    if (filter === "ALL") return true;
    if (filter === "DISPATCHED") return row.contract.stage === "ITAR_DISPATCHED";
    if (filter === "ITAR_QUEUE") {
      return (
        row.itar_clearance_status === "PENDING_REVIEW" ||
        row.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER"
      );
    }
    return row.contract.stage !== "ITAR_DISPATCHED";
  });

  const visibleValueSum = filtered.reduce(
    (sum, r) => sum + r.contract.contract_value_usd,
    0
  );

  return (
    <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Active Contracts Pipeline
            </h2>
            <span className="rounded bg-[#0B1354]/10 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#0B1354]">
              BP1 → BP5 STAGE-GATED
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            End-to-end contract progression mapped across all 5 ArchiMate defense execution gates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "ALL", label: `All (${rows.length})` },
              { key: "IN_FLIGHT", label: "In Flight" },
              { key: "ITAR_QUEUE", label: "ITAR Review/Hold" },
              { key: "DISPATCHED", label: "Dispatched" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tabular font-semibold transition-colors cursor-pointer border ${
                filter === tab.key
                  ? "bg-[#0B1354] text-white border-[#0B1354]"
                  : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-5 py-2.5">Contract &amp; Program</th>
              <th className="px-4 py-2.5">Defense Partner</th>
              <th className="px-4 py-2.5 text-right">Value (USD)</th>
              <th className="px-4 py-2.5">Current Stage</th>
              <th className="px-5 py-2.5">5-Stage Gate Progress (BP1–BP5)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {filtered.map((row) => {
              const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
              const isItarHold =
                row.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER" ||
                !row.partner.itar_verified;

              return (
                <tr
                  key={row.contract.id}
                  className="hover:bg-slate-50/90 transition-colors align-middle"
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-[#0B1354]">
                        {row.contract.contract_number}
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-slate-600">
                        {row.contract.classification.replaceAll("_", " ")}
                      </span>
                    </div>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {row.contract.title}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
                      {row.contract.quantity_units.toLocaleString()} units
                      {row.active_batch_code ? ` · Lot ${row.active_batch_code}` : ""}
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-slate-800">
                      {row.partner.organization_name}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="font-mono-tabular text-[10px] text-slate-500">
                        CAGE {row.partner.cage_code}
                      </span>
                      {row.partner.itar_verified ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-emerald-700">
                          <ShieldCheck className="h-2.5 w-2.5" />
                          ITAR VERIFIED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-red-50 border border-red-200 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-red-700">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          ITAR UNVERIFIED
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    {formatUsdFull(row.contract.contract_value_usd)}
                    <div className="text-[10px] font-normal text-slate-500">
                      Due {row.contract.target_delivery_date}
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge
                        label={stageMeta.shortLabel}
                        tone={isItarHold && row.contract.stage === "BID_SUBMITTED" ? "crimson" : stageMeta.tone}
                      />
                      {row.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER" && (
                        <span className="font-mono-tabular text-[10px] font-semibold text-red-600">
                          DDTC HOLD ACTIVE
                        </span>
                      )}
                      {row.itar_clearance_status === "PENDING_REVIEW" && (
                        <span className="font-mono-tabular text-[10px] font-semibold text-amber-700">
                          AWAITING HSM SEAL
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-5 py-3.5">
                    <PipelineStepper
                      stage={row.contract.stage}
                      hasItarHold={isItarHold}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50/90 text-xs">
              <td
                colSpan={2}
                className="px-5 py-2.5 font-mono-tabular text-[11px] text-slate-600"
              >
                Showing <strong>{filtered.length}</strong> of{" "}
                <strong>{rows.length}</strong> contracts
              </td>
              <td className="px-4 py-2.5 text-right font-mono-tabular font-bold text-[#0B1354] whitespace-nowrap">
                {formatUsdFull(visibleValueSum)}
              </td>
              <td colSpan={2} className="px-5 py-2.5 text-right">
                <Link
                  href="/contracts"
                  className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-semibold text-[#0B1354] hover:underline"
                >
                  Open Defense Contracts Module
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
