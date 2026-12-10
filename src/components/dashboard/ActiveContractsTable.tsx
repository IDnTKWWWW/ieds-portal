"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import type {
  ContractPipelineRow,
  ContractStage,
  SecurityClassification,
} from "@/types/ieds";
import { CONTRACT_STAGE_META, routeForContractStage } from "@/lib/rbac";
import { formatDate, formatInteger, formatUsd } from "@/lib/format";
import { useUrlParam } from "@/lib/use-url-param";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
import { Button } from "@/components/ui/Button";

const FILTER_KEYS = ["all", "in_flight", "itar_queue", "dispatched"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

type SortKey = "contract" | "partner" | "value" | "stage";

const STAGE_RANK: Record<ContractStage, number> = {
  BID_SUBMITTED: 1,
  CONTRACT_AWARDED: 2,
  DESIGN_VERIFIED: 3,
  FABRICATED: 4,
  AS9100_CERTIFIED: 5,
  ITAR_DISPATCHED: 6,
};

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
  const [sort, setSort] = useState<SortState<SortKey> | null>(null);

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

  const filteredAndSorted = useMemo(() => {
    const filtered = rows.filter((row) => {
      if (filter === "all") return true;
      if (filter === "dispatched")
        return row.contract.stage === "ITAR_DISPATCHED";
      if (filter === "itar_queue") {
        return (
          row.itar_clearance_status === "PENDING_REVIEW" ||
          row.itar_clearance_status === "HOLD_UNVERIFIED_PARTNER"
        );
      }
      return row.contract.stage !== "ITAR_DISPATCHED";
    });

    if (!sort) return filtered;

    const dir = sort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case "contract":
          return (
            a.contract.contract_number.localeCompare(
              b.contract.contract_number
            ) * dir
          );
        case "partner":
          return (
            a.partner.organization_name.localeCompare(
              b.partner.organization_name
            ) * dir
          );
        case "value":
          return (
            (a.contract.contract_value_usd - b.contract.contract_value_usd) *
            dir
          );
        case "stage":
          return (
            (STAGE_RANK[a.contract.stage] - STAGE_RANK[b.contract.stage]) * dir
          );
      }
    });
  }, [rows, filter, sort]);

  const visibleValueSum = filteredAndSorted.reduce(
    (sum, r) => sum + r.contract.contract_value_usd,
    0
  );

  function handleSort(key: SortKey) {
    setSort((prev) =>
      toggleSort(prev, key, key === "value" ? "desc" : "asc")
    );
  }

  return (
    <section
      aria-label="Active contracts pipeline"
      className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--hairline)] px-5 py-4">
        <div>
          <h2 className="ieds-h2 text-[var(--text-primary)]">
            Active contracts pipeline
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            End-to-end progression across all 5 defense execution gates
          </p>
        </div>

        <div className="min-w-0 max-w-full overflow-x-auto">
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
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70">
              <SortableHeader
                label="Contract"
                sortKey="contract"
                activeSort={sort}
                onSort={handleSort}
                className="px-5 py-2.5"
              />
              <SortableHeader
                label="Partner"
                sortKey="partner"
                activeSort={sort}
                onSort={handleSort}
                className="px-4 py-2.5"
              />
              <SortableHeader
                label="Value"
                sortKey="value"
                activeSort={sort}
                onSort={handleSort}
                align="right"
                className="px-4 py-2.5"
              />
              <SortableHeader
                label="Stage"
                sortKey="stage"
                activeSort={sort}
                onSort={handleSort}
                className="px-4 py-2.5"
              />
              <th
                scope="col"
                className="px-5 py-2.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap"
              >
                Gate progress
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--hairline)] text-sm">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No contracts match the selected filter
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Reset the status filter to view all tracked defense
                    programs.
                  </p>
                  {filter !== "all" && (
                    <div className="mt-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setFilter("all")}
                      >
                        Reset filter
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((row) => {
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
                      <div className="mt-1 flex items-center gap-x-2 text-xs whitespace-nowrap">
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
                          <span className="text-[var(--text-secondary)]">
                            ITAR verified
                          </span>
                        ) : (
                          <span className="font-medium text-[var(--status-fail)]">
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
                        contractId={row.contract.id}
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
              <td
                colSpan={2}
                className="px-5 py-3 text-[var(--text-secondary)]"
              >
                Showing{" "}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  {filteredAndSorted.length}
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
              <td
                colSpan={2}
                className="px-5 py-3 text-right whitespace-nowrap text-[var(--text-muted)]"
              >
                {filter !== "all" || sort ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter("all");
                      setSort(null);
                    }}
                    className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                  >
                    Reset filter &amp; sort
                  </button>
                ) : (
                  <span>Exact USD pipeline total</span>
                )}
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
