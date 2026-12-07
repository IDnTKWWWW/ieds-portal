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
  Cpu,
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

const NODE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "infra-appblade": HardDrive,
  "infra-securedb": Database,
  "infra-hsm": ShieldCheck,
  "infra-siprnet": Network,
  "infra-scada": Radio,
};

function subscribeNoop() {
  return () => {};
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

  const chartData = equipment.map((asset) => ({
    code: asset.asset_code,
    name: asset.asset_name,
    utilization: asset.utilization_pct,
    status: asset.status,
  }));

  return (
    <section
      aria-label="Infrastructure and SCADA Health HUD"
      className="rounded-lg border border-indigo-900/70 bg-[#090E2A] text-slate-100 shadow-sm overflow-hidden scada-grid-bg"
    >
      {/* HUD Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-400/20 bg-[#070B20]/90 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-4 w-4 text-emerald-400" />
          <div>
            <h2 className="text-xs font-mono-tabular font-bold uppercase tracking-[0.14em] text-white">
              Infrastructure &amp; SCADA Health HUD
            </h2>
            <p className="text-[11px] text-indigo-200/70">
              ArchiMate Technology Layer — Classified Datacenter, HSM Vault &amp; Plant Fieldbus
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono-tabular">
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-emerald-300 font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {onlineCount} NODES NOMINAL
          </span>
          {warnCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-amber-300 font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
              {warnCount} SCADA HIGH LOAD
            </span>
          )}
        </div>
      </div>

      {/* HUD Body: 5 Infra Nodes + Recharts SCADA Telemetry Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 p-5">
        {/* 5 Infrastructure Health Tiles */}
        <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 gap-3">
          {nodes.map((node, index) => {
            const Icon = NODE_ICONS[node.id] ?? HardDrive;
            const isWarn = node.status === "WARNING" || node.status === "DEGRADED";
            const isOffline = node.status === "OFFLINE";
            const barColor = isOffline
              ? "bg-red-500"
              : isWarn
                ? "bg-amber-400"
                : "bg-emerald-400";

            return (
              <div
                key={node.id}
                className={`rounded-md border p-3 bg-[#0F163B]/90 ${
                  isWarn
                    ? "border-amber-400/40"
                    : "border-indigo-400/20"
                } ${index === nodes.length - 1 ? "sm:col-span-2 lg:col-span-1 xl:col-span-2" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`rounded p-1.5 ${
                        isWarn
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-mono-tabular font-bold text-white truncate">
                        {node.node_name}
                      </div>
                      <div className="text-[10px] text-indigo-200/70 truncate">
                        {node.subtitle}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold uppercase ${
                      isOffline
                        ? "bg-red-500/20 text-red-300 border border-red-400/35"
                        : isWarn
                          ? "bg-amber-500/20 text-amber-300 border border-amber-400/35"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                    }`}
                  >
                    {node.status}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono-tabular text-indigo-200/80">
                  <span>{node.metric_value}</span>
                  <span className="text-slate-400">{node.latency_ms} ms</span>
                </div>

                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, node.load_pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Recharts Equipment Asset Utilization Chart */}
        <div className="xl:col-span-5 flex flex-col justify-between rounded-md border border-indigo-400/20 bg-[#0F163B]/90 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <div className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-white">
                Equipment Telemetry Load (%)
              </div>
              <div className="text-[10px] text-indigo-200/70">
                5 Registered Plant, Range &amp; Crypto Assets
              </div>
            </div>
            <span className="rounded bg-white/8 px-2 py-0.5 font-mono-tabular text-[10px] text-indigo-200">
              RECHARTS RT
            </span>
          </div>

          <div className="h-[205px] w-full">
            {isClient ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148, 163, 184, 0.16)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="code"
                    tick={{ fill: "#CBD5E1", fontSize: 10, fontFamily: "monospace" }}
                    axisLine={{ stroke: "rgba(148,163,184,0.25)" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: "#94A3B8", fontSize: 10, fontFamily: "monospace" }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.05)" }}
                    contentStyle={{
                      backgroundColor: "#070B20",
                      border: "1px solid rgba(129, 140, 248, 0.35)",
                      borderRadius: "6px",
                      fontSize: "11px",
                      color: "#F8FAFC",
                      fontFamily: "monospace",
                    }}
                    formatter={(value) => [`${String(value ?? 0)}%`, "Utilization"]}
                  />
                  <Bar dataKey="utilization" radius={[4, 4, 0, 0]} maxBarSize={34}>
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.code}
                        fill={
                          entry.status === "BUSY"
                            ? "#F59E0B"
                            : entry.status === "ALERT"
                              ? "#EF4444"
                              : "#10B981"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center font-mono-tabular text-xs text-indigo-300/70">
                Loading SCADA telemetry feed...
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-[10px] font-mono-tabular text-indigo-200/75">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-amber-400" />
              BUSY (CNC Active)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-emerald-400" />
              ONLINE (Nominal)
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
