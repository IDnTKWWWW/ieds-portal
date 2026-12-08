"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type {
  ContractPipelineRow,
  ContractStage,
  SecurityClassification,
} from "@/types/ieds";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import { formatDate, formatInteger, formatUsd } from "@/lib/format";
import { useUrlParam } from "@/lib/use-url-param";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";

const FILTER_KEYS = ["all", "in_flight", "itar_queue", "dispatched"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function routeForContractStage(stage: ContractStage, contractId: string): string {
  switch (stage) {
    case "BID_SUBMITTED":
      return "/contracts";
    case "CONTRACT_AWARDED":
      return `/engineering?contract=${encodeURIComponent(contractId)}`;
    case "DESIGN_VERIFIED":
      return "/manufacturing";
    case "FABRICATED":
      return `/qa-testing?contract=${encodeURIComponent(contractId)}`;
    case "AS9100_CERTIFIED":
    case "ITAR_DISPATCHED":
      return "/itar-compliance";
  }
}

function formatClassification(level: SecurityClassification): string {
  switch (level) {
    case "TOP_SECRET":
      return "Top Secret";
    case "SECRET":
      return "Secret";
    default:
      return "CUI";
  }
}

function ActiveContractsTableInner({ rows }: { rows: ContractPipelineRow[] }) {
  const [filter, setFilter] = useUrlParam<FilterKey>(
    "filter",
    "all",
    FILTER_KEYS
  );

  const inFlightCount = rows.filter(
    (r) => r.contract.stage !== "ITAR_DISPATCHED"
  ).length;
  const itarQueueCount = rows.filter(
    (r) =>
      r.itar_clearance_status === "PENDING_REVIEW" ||
      r.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER"
  ).length;
  const dispatchedCount = rows.filter(
    (r) => r.contract.stage === "ITAR_DISPATCHED"
  ).length;

  const filtered = rows.filter((row) => {
    if (filter === "all") return true;
    if (filter === "dispatched") return row.contract.stage === "ITAR_DISPATCHED";
    if (filter === "itar_queue") {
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
    <section
      aria-label="Active contracts pipeline"
      className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--hairline)] px-5 py-4">
        <div>
          <h2 className="text-[15px] font-medium text-[var(--text-primary)]">
            Active contracts pipeline
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            End-to-end progression across all 5 defense execution gates
          </p>
        </div>

        <SegmentedTabs<FilterKey>
          ariaLabel="Filter contracts by pipeline status"
          size="sm"
          value={filter}
          onChange={setFilter}
          items={[
            { value: "all", label: "All", count: rows.length },
            { value: "in_flight", label: "In flight", count: inFlightCount },
            { value: "itar_queue", label: "ITAR queue", count: itarQueueCount },
            { value: "dispatched", label: "Dispatched", count: dispatchedCount },
          ]}
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
              <th scope="col" className="px-5 py-2.5 font-medium">
                Contract
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Partner
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Value
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Stage
              </th>
              <th scope="col" className="px-5 py-2.5 font-medium">
                Gate progress
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--hairline)] text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-5 py-10 text-center text-xs text-[var(--text-secondary)]"
                >
                  No contracts match the selected filter.
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
                const isItarHold =
                  row.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER" ||
                  !row.partner.itar_verified;
                const stageRoute = routeForContractStage(
                  row.contract.stage,
                  row.contract.id
                );

                return (
                  <tr
                    key={row.contract.id}
                    className="align-middle transition-colors duration-150 hover:bg-[var(--surface-page)]/70"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-baseline gap-2 whitespace-nowrap">
                        <Link
                          href={stageRoute}
                          translate="no"
                          title={`Open ${row.contract.contract_number} in active stage module`}
                          className="font-mono-tabular text-[13px] font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1"
                        >
                          {row.contract.contract_number}
                        </Link>
                        <span className="text-xs text-[var(--text-muted)]">
                          · {formatClassification(row.contract.classification)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                        {row.contract.title}
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
                        {formatInteger(row.contract.quantity_units)} units
                        {row.active_batch_code ? (
                          <span translate="no">
                            {" "}
                            · Lot {row.active_batch_code}
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        {row.partner.organization_name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs whitespace-nowrap">
                        <span
                          translate="no"
                          className="font-mono-tabular text-[var(--text-muted)]"
                        >
                          CAGE {row.partner.cage_code}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[var(--hairline-strong)]"
                        >
                          ·
                        </span>
                        {row.partner.itar_verified ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-pass)]">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-[var(--status-pass-dot)]"
                            />
                            ITAR verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-fail)]">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-[var(--status-fail-dot)]"
                            />
                            ITAR unverified
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="font-mono-tabular text-[13.5px] font-medium text-[var(--text-primary)]">
                        {formatUsd(row.contract.contract_value_usd)}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Due {formatDate(row.contract.target_delivery_date)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge
                          label={stageMeta.shortLabel}
                          tone={
                            isItarHold && row.contract.stage === "BID_SUBMITTED"
                              ? "crimson"
                              : stageMeta.tone
                          }
                        />
                        {row.itar_clearance_status ===
                          "HOLD_UNVERIFIED_PARTNER" && (
                          <span className="text-[11px] font-medium text-[var(--status-fail)]">
                            DDTC hold active
                          </span>
                        )}
                        {row.itar_clearance_status === "PENDING_REVIEW" && (
                          <span className="text-[11px] font-medium text-[var(--status-warn)]">
                            Awaiting HSM seal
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
              })
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs">
              <td colSpan={2} className="px-5 py-3 text-[var(--text-secondary)]">
                Showing{" "}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  {filtered.length}
                </span>{" "}
                of{" "}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  {rows.length}
                </span>{" "}
                contracts
              </td>
              <td className="px-4 py-3 text-right font-mono-tabular text-[13px] font-medium text-[var(--accent)] whitespace-nowrap">
                {formatUsd(visibleValueSum)}
              </td>
              <td colSpan={2} className="px-5 py-3 text-right whitespace-nowrap">
                <Link
                  href="/contracts"
                  className="group inline-flex items-center gap-1.5 font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <span>Open Defense Contracts</span>
                  <ArrowRight
                    aria-hidden="true"
                    className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150 ease-[var(--ease-out)]"
                    strokeWidth={1.5}
                  />
                </Link>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export function ActiveContractsTable({
  rows,
}: {
  rows: ContractPipelineRow[];
}) {
  return (
    <Suspense
      fallback={
        <div className="h-72 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)]" />
      }
    >
      <ActiveContractsTableInner rows={rows} />
    </Suspense>
  );
}
