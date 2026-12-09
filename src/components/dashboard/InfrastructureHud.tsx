"use client";

import React, { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Database,
  HardDrive,
  Network,
  Radio,
  ShieldCheck,
} from "lucide-react";
import type {
  EquipmentAssetRecord,
  InfrastructureNodeHealth,
} from "@/types/ieds";

const NODE_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  "infra-appblade": HardDrive,
  "infra-securedb": Database,
  "infra-hsm": ShieldCheck,
  "infra-siprnet": Network,
  "infra-scada": Radio,
};

interface TelemetryChartDatum {
  code: string;
  name: string;
  utilization: number;
  status: EquipmentAssetRecord["status"];
  firmware: string;
  location: string;
}

function subscribeNoop() {
  return () => {};
}

function formatEquipmentStatus(status: EquipmentAssetRecord["status"]): string {
  switch (status) {
    case "BUSY":
      return "Active load";
    case "ONLINE":
      return "Nominal";
    case "MAINTENANCE":
      return "Maintenance";
    case "ALERT":
      return "Alert";
    default:
      return "Offline";
  }
}

function TelemetryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: TelemetryChartDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const statusColor =
    item.status === "BUSY"
      ? "text-[var(--status-warn-dark)]"
      : item.status === "ALERT"
        ? "text-[var(--status-fail-dark)]"
        : "text-[var(--chrome-text-secondary)]";

  return (
    <div className="rounded-[10px] border border-[var(--chrome-hairline-strong)] bg-[var(--chrome-deep)] px-3.5 py-2.5 text-xs shadow-[var(--shadow-float)]">
      <div className="flex items-center justify-between gap-4">
        <span
          translate="no"
          className="font-mono-tabular font-medium text-[var(--chrome-text-primary)]"
        >
          {item.code}
        </span>
        <span className={`font-medium ${statusColor}`}>
          {formatEquipmentStatus(item.status)}
        </span>
      </div>
      <div className="mt-1 text-[var(--chrome-text-secondary)]">
        {item.name}
      </div>
      <div className="mt-2 flex items-center justify-between gap-4 border-t border-[var(--chrome-hairline)] pt-1.5 font-mono-tabular">
        <span className="text-[var(--chrome-text-muted)]">Utilization</span>
        <span className="font-medium text-[var(--chrome-text-primary)]">
          {item.utilization}%
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-4 font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
        <span>Firmware</span>
        <span translate="no">{item.firmware}</span>
      </div>
    </div>
  );
}

export function InfrastructureHud({
  nodes,
  equipment,
}: {
  nodes: InfrastructureNodeHealth[];
  equipment: EquipmentAssetRecord[];
}) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const onlineCount = nodes.filter((n) => n.status === "ONLINE").length;
  const warnCount = nodes.filter(
    (n) => n.status === "WARNING" || n.status === "DEGRADED"
  ).length;

  const chartData: TelemetryChartDatum[] = equipment.map((asset) => ({
    code: asset.asset_code,
    name: asset.asset_name,
    utilization: asset.utilization_pct,
    status: asset.status,
    firmware: asset.firmware_version,
    location: asset.location_node,
  }));

  const peakAsset =
    chartData.reduce<TelemetryChartDatum | null>(
      (top, cur) => (!top || cur.utilization > top.utilization ? cur : top),
      null
    ) ?? null;

  return (
    <section
      aria-label="Equipment telemetry and infrastructure health"
      className="ieds-scope-deck"
    >
      {/* Instrument Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--scope-hairline)] px-6 py-4">
        <div>
          <h2 className="ieds-h2 text-[var(--chrome-text-primary)]">
            Equipment telemetry &amp; infrastructure
          </h2>
          <p className="mt-0.5 text-xs ieds-dark-copy text-[var(--chrome-text-secondary)]">
            Classified datacenter nodes, HSM vault, and 5-axis CNC floor load
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono-tabular">
          <span className="text-[var(--chrome-text-secondary)]">
            {onlineCount} of {nodes.length} nodes nominal
          </span>
          {warnCount > 0 && (
            <>
              <span
                aria-hidden="true"
                className="text-[var(--chrome-text-muted)]"
              >
                ·
              </span>
              <span className="text-[var(--status-warn-dark)]">
                {warnCount} elevated load
              </span>
            </>
          )}
        </div>
      </div>

      {/* Seamless Flush 8/4 Hairline-Divided Metrology Deck (Zero Nested Cards) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[var(--scope-hairline)]">
        {/* Hero Equipment Utilization Chart (8 cols) */}
        <div className="xl:col-span-8 min-w-0 overflow-hidden flex flex-col justify-between bg-[var(--scope-bg)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="text-[13px] font-medium text-[var(--chrome-text-primary)]">
                Equipment utilization (%)
              </div>
              {peakAsset && (
                <div className="mt-0.5 font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
                  Peak load:{" "}
                  <span className="text-[var(--chrome-text-primary)]">
                    {peakAsset.utilization}%
                  </span>{" "}
                  on <span translate="no">{peakAsset.code}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs text-[var(--chrome-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-[2px] bg-[#F5B942]"
                />
                Active load
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-[2px] bg-[#46536E]"
                />
                Nominal
              </span>
            </div>
          </div>

          <div className="h-[280px] w-full">
            {isClient ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: -12, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(238, 240, 245, 0.07)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="code"
                    tick={{
                      fill: "#A3A9B8",
                      fontSize: 11,
                      fontFamily: "var(--font-ibm-plex-mono), monospace",
                    }}
                    axisLine={{ stroke: "rgba(238, 240, 245, 0.1)" }}
                    tickLine={false}
                    dy={6}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{
                      fill: "#8C95AA",
                      fontSize: 11,
                      fontFamily: "var(--font-ibm-plex-mono), monospace",
                    }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(238, 240, 245, 0.04)" }}
                    content={({ active, payload }) => (
                      <TelemetryTooltip active={active} payload={payload} />
                    )}
                  />
                  <Bar
                    dataKey="utilization"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={42}
                    isAnimationActive={false}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.code}
                        fill={
                          entry.status === "BUSY"
                            ? "#F5B942"
                            : entry.status === "ALERT"
                              ? "#E5484D"
                              : "#46536E"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full w-full items-center justify-center font-mono-tabular text-xs text-[var(--chrome-text-muted)]">
                Loading SCADA telemetry feed…
              </div>
            )}
          </div>
        </div>

        {/* Flush Infrastructure Nodes Ledger (4 cols) */}
        <div className="xl:col-span-4 min-w-0 overflow-hidden flex flex-col bg-[var(--scope-card)]">
          <div className="flex items-center justify-between border-b border-[var(--scope-hairline)] px-5 py-3.5">
            <span className="text-[13px] font-medium text-[var(--chrome-text-primary)]">
              Infrastructure nodes
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--chrome-text-muted)]">
              Latency
            </span>
          </div>

          <div className="flex-1 divide-y divide-[var(--scope-hairline)]">
            {nodes.map((node) => {
              const Icon = NODE_ICONS[node.id] ?? HardDrive;
              const isWarn =
                node.status === "WARNING" || node.status === "DEGRADED";
              const isOffline = node.status === "OFFLINE";
              const scaleRatio = Math.max(0, Math.min(1, node.load_pct / 100));

              const barFill = isOffline
                ? "bg-[var(--status-fail-dark)]"
                : isWarn
                  ? "bg-[var(--status-warn-dark)]"
                  : "bg-[#607091]";

              const iconColor = isOffline
                ? "text-[var(--status-fail-dark)]"
                : isWarn
                  ? "text-[var(--status-warn-dark)]"
                  : "text-[var(--chrome-text-muted)]";

              return (
                <div key={node.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 ${iconColor}`}
                        strokeWidth={1.5}
                      />
                      <div className="min-w-0">
                        <div
                          translate="no"
                          className="truncate font-mono-tabular text-xs font-medium text-[var(--chrome-text-primary)]"
                        >
                          {node.node_name}
                        </div>
                        <div className="truncate text-[11px] ieds-dark-copy text-[var(--chrome-text-muted)]">
                          {node.metric_value}
                        </div>
                      </div>
                    </div>

                    <span className="shrink-0 font-mono-tabular text-xs text-[var(--chrome-text-secondary)]">
                      {node.latency_ms} ms
                    </span>
                  </div>

                  {/* GPU-Composited scaleX Load Bar */}
                  <div
                    aria-hidden="true"
                    className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.08]"
                  >
                    <div
                      className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)] ${barFill}`}
                      style={{ transform: `scaleX(${scaleRatio})` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
