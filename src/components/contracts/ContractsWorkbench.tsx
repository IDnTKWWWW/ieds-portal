"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Building2,
  CheckCircle2,
  FileDown,
  FilePlus2,
  FileText,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  awardContract,
  getContractPdfPayload,
  getContractsModuleData,
  registerPartner,
  submitNewBid,
  togglePartnerItarVerification,
} from "@/lib/ieds-service";
import { exportContractPdf } from "@/lib/pdf-export";
import { CONTRACT_STAGE_META } from "@/lib/rbac";
import type {
  ContractsModuleData,
  ContractStage,
  PartnerType,
  RegisterPartnerInput,
  SubmitBidInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";
import { SubmitBidModal } from "@/components/contracts/SubmitBidModal";
import { RegisterPartnerModal } from "@/components/contracts/RegisterPartnerModal";

type ActiveTab = "CONTRACTS" | "PARTNERS";

const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  US_ARMED_FORCES: "US Armed Forces",
  DEFENSE_AGENCY: "Defense Agency",
  PRIME_CONTRACTOR: "Prime Contractor",
  PRIVATE_RESEARCH: "Private Research",
};

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function ContractsWorkbench() {
  const { user } = useAuth();
  const [data, setData] = useState<ContractsModuleData | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("CONTRACTS");
  const [stageFilter, setStageFilter] = useState<"ALL" | ContractStage>("ALL");
  const [contractQuery, setContractQuery] = useState("");
  const [partnerTypeFilter, setPartnerTypeFilter] = useState<
    "ALL" | PartnerType
  >("ALL");
  const [partnerQuery, setPartnerQuery] = useState("");
  const [bidModalOpen, setBidModalOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "amber" | "crimson";
    text: string;
  } | null>(null);

  const reloadData = useCallback(async () => {
    const next = await getContractsModuleData();
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;
    void getContractsModuleData().then((next) => {
      if (active) setData(next);
    });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  if (!user || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="h-80 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const canManageContracts =
    user.role === "CONTRACTING_DIRECTOR" || user.role === "ADMIN";
  const canToggleItar = user.role === "ITAR_OFFICER" || user.role === "ADMIN";

  async function handleSubmitBid(input: SubmitBidInput): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await submitNewBid(user.badge_id, input);
    if (!res.ok) return res.error;
    setFeedback({
      tone: "emerald",
      text: `Bid ${res.data.contract_number} submitted at BID_SUBMITTED (Audit ${res.audit_id}).`,
    });
    await reloadData();
    return null;
  }

  async function handleRegisterPartner(
    input: RegisterPartnerInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await registerPartner(user.badge_id, input);
    if (!res.ok) return res.error;
    setFeedback({
      tone: "emerald",
      text: `Partner ${res.data.organization_name} (${res.data.cage_code}) registered as ITAR Unverified (Audit ${res.audit_id}).`,
    });
    await reloadData();
    return null;
  }

  async function handleAwardContract(
    contractId: string,
    partnerVerified: boolean
  ) {
    if (!user) return;
    setBusyId(contractId);
    setFeedback(null);
    try {
      const res = await awardContract(user.badge_id, contractId);
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: partnerVerified ? "emerald" : "amber",
        text: partnerVerified
          ? `Contract ${res.data.contract_number} awarded — unlocked BP2 Engineering (Audit ${res.audit_id}).`
          : `Contract ${res.data.contract_number} awarded (Audit ${res.audit_id}). Note: Partner is ITAR Unverified; BP5 dispatch remains blocked until verified.`,
      });
      await reloadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownloadContractPdf(contractId: string) {
    setBusyId(`pdf-${contractId}`);
    try {
      const payload = await getContractPdfPayload(contractId);
      if (!payload) {
        setFeedback({ tone: "crimson", text: "Contract PDF payload not found." });
        return;
      }
      const filename = await exportContractPdf(payload);
      setFeedback({
        tone: "emerald",
        text: `Generated official BO1 Procurement Contract PDF: ${filename}.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleItar(partnerId: string, nextVerified: boolean) {
    if (!user) return;
    setBusyId(partnerId);
    setFeedback(null);
    try {
      const res = await togglePartnerItarVerification(
        user.badge_id,
        partnerId,
        nextVerified
      );
      if (!res.ok) {
        setFeedback({ tone: "crimson", text: res.error });
        return;
      }
      setFeedback({
        tone: nextVerified ? "emerald" : "amber",
        text: nextVerified
          ? `DDTC/ITAR verification granted for ${res.data.organization_name} (${res.data.ddtc_registration_code}, Audit ${res.audit_id}).`
          : `ITAR verification revoked for ${res.data.organization_name} (Audit ${res.audit_id}).`,
      });
      await reloadData();
    } finally {
      setBusyId(null);
    }
  }

  const filteredContracts = data.contracts.filter((row) => {
    if (stageFilter !== "ALL" && row.contract.stage !== stageFilter) {
      return false;
    }
    if (contractQuery.trim()) {
      const q = contractQuery.toLowerCase();
      return (
        row.contract.contract_number.toLowerCase().includes(q) ||
        row.contract.title.toLowerCase().includes(q) ||
        row.partner.organization_name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredPartners = data.partners.filter((row) => {
    if (
      partnerTypeFilter !== "ALL" &&
      row.partner.partner_type !== partnerTypeFilter
    ) {
      return false;
    }
    if (partnerQuery.trim()) {
      const q = partnerQuery.toLowerCase();
      return (
        row.partner.organization_name.toLowerCase().includes(q) ||
        row.partner.cage_code.toLowerCase().includes(q) ||
        row.partner.contact_officer.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingBidsCount = data.contracts.filter(
    (c) => c.contract.stage === "BID_SUBMITTED"
  ).length;
  const unverifiedPartnersCount = data.partners.filter(
    (p) => !p.partner.itar_verified
  ).length;

  return (
    <div className="space-y-5">
      {/* Module Header */}
      <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1354] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                {"BP1 // AC2 DEFENSE PROCUREMENT"}
              </span>
              <StatusBadge
                label={`${data.contracts.length} CONTRACTS`}
                tone="navy"
              />
              {pendingBidsCount > 0 && (
                <StatusBadge
                  label={`${pendingBidsCount} BID PENDING AWARD`}
                  tone="amber"
                />
              )}
              {unverifiedPartnersCount > 0 && (
                <StatusBadge
                  label={`${unverifiedPartnersCount} PARTNER ITAR UNVERIFIED`}
                  tone="crimson"
                />
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
              Defense Bidding &amp; Partner Directory
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Manage federal defense bids, partner CAGE/DDTC registries, and
              stage-gated contract awards into BP2 Weapons R&amp;D.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canManageContracts}
              onClick={() => setPartnerModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono-tabular font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Building2 className="h-3.5 w-3.5 text-[#0B1354]" />
              Register Partner
            </button>
            <button
              type="button"
              disabled={!canManageContracts}
              onClick={() => setBidModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1354] px-3.5 py-2 text-xs font-mono-tabular font-semibold text-white hover:bg-[#131F73] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Submit New Bid
            </button>
          </div>
        </div>
      </div>

      {!canManageContracts && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["CONTRACTING_DIRECTOR"]}
          moduleLabel="BP1 Defense Contracts & Bidding"
        />
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            feedback.tone === "emerald"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.tone === "amber"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.tone === "emerald" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono-tabular text-[10px] uppercase font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 pb-2">
        <div className="flex items-center gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "CONTRACTS"}
            onClick={() => setActiveTab("CONTRACTS")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
              activeTab === "CONTRACTS"
                ? "bg-[#0B1354] text-white border-[#0B1354] shadow-xs"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Contracts &amp; Bids ({data.contracts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "PARTNERS"}
            onClick={() => setActiveTab("PARTNERS")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-mono-tabular font-semibold transition-colors cursor-pointer border ${
              activeTab === "PARTNERS"
                ? "bg-[#0B1354] text-white border-[#0B1354] shadow-xs"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Partners Registry ({data.partners.length})
          </button>
        </div>
      </div>

      {/* TAB 1: CONTRACTS & BIDS */}
      {activeTab === "CONTRACTS" && (
        <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={contractQuery}
                onChange={(e) => setContractQuery(e.target.value)}
                placeholder="Search contract #, program, or partner..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B1354] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  "ALL",
                  "BID_SUBMITTED",
                  "CONTRACT_AWARDED",
                  "DESIGN_VERIFIED",
                  "FABRICATED",
                  "AS9100_CERTIFIED",
                  "ITAR_DISPATCHED",
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStageFilter(st)}
                  className={`rounded px-2 py-1 text-[10px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                    stageFilter === st
                      ? "bg-[#0B1354] text-white border-[#0B1354]"
                      : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {st === "ALL" ? "ALL" : CONTRACT_STAGE_META[st].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">Contract &amp; Program</th>
                  <th className="px-4 py-2.5">Partner &amp; ITAR</th>
                  <th className="px-4 py-2.5 text-right">Value / Qty</th>
                  <th className="px-4 py-2.5">Stage &amp; Gate Progress</th>
                  <th className="px-5 py-2.5 text-right">BP1 Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredContracts.map((row) => {
                  const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
                  const isUnverified = !row.partner.itar_verified;
                  const canAward =
                    row.contract.stage === "BID_SUBMITTED" && canManageContracts;

                  return (
                    <tr
                      key={row.contract.id}
                      className="hover:bg-slate-50/80 transition-colors align-middle"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-bold text-[#0B1354]">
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
                          Target Delivery: {row.contract.target_delivery_date}
                          {row.contract.awarded_at
                            ? ` · Awarded ${row.contract.awarded_at.slice(0, 10)}`
                            : ""}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-800">
                          {row.partner.organization_name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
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
                        {isUnverified && (
                          <div className="mt-1 text-[10px] text-red-700 font-medium">
                            BP5 ITAR dispatch blocked until DDTC verified
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {formatUsd(row.contract.contract_value_usd)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.contract.quantity_units.toLocaleString()} units
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="space-y-2">
                          <StatusBadge
                            label={stageMeta.shortLabel}
                            tone={stageMeta.tone}
                          />
                          <PipelineStepper
                            stage={row.contract.stage}
                            hasItarHold={isUnverified}
                          />
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {row.contract.stage !== "BID_SUBMITTED" && (
                            <button
                              type="button"
                              disabled={busyId === `pdf-${row.contract.id}`}
                              onClick={() =>
                                handleDownloadContractPdf(row.contract.id)
                              }
                              title="Download Official BO1 Contract PDF"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#0B1354] disabled:opacity-50 cursor-pointer transition-colors"
                            >
                              <FileDown className="h-3.5 w-3.5 text-[#0B1354]" />
                              Contract PDF
                            </button>
                          )}

                          {row.contract.stage === "BID_SUBMITTED" ? (
                            <button
                              type="button"
                              disabled={!canAward || busyId === row.contract.id}
                              onClick={() =>
                                handleAwardContract(
                                  row.contract.id,
                                  row.partner.itar_verified
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 font-mono-tabular text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                            >
                              <Award className="h-3.5 w-3.5" />
                              {busyId === row.contract.id
                                ? "Awarding..."
                                : "Award Contract"}
                            </button>
                          ) : row.contract.stage === "CONTRACT_AWARDED" ? (
                            <Link
                              href="/engineering"
                              className="inline-flex items-center gap-1 rounded-md border border-[#0B1354]/30 bg-[#0B1354]/5 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-[#0B1354] hover:bg-[#0B1354]/10"
                            >
                              BP2 R&amp;D
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : row.contract.stage === "DESIGN_VERIFIED" ? (
                            <Link
                              href="/manufacturing"
                              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              BP3 Floor
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : row.contract.stage === "FABRICATED" ? (
                            <Link
                              href="/qa-testing"
                              className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                            >
                              BP4 QA
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : row.contract.stage === "AS9100_CERTIFIED" ? (
                            <Link
                              href="/itar-compliance"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              BP5 ITAR
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] font-semibold text-emerald-700 uppercase pl-1">
                              <Lock className="h-3 w-3" />
                              Sealed
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: PARTNERS REGISTRY */}
      {activeTab === "PARTNERS" && (
        <section className="rounded-lg border border-slate-300 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={partnerQuery}
                onChange={(e) => setPartnerQuery(e.target.value)}
                placeholder="Search partner name, CAGE code, or officer..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B1354] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  "ALL",
                  "US_ARMED_FORCES",
                  "DEFENSE_AGENCY",
                  "PRIME_CONTRACTOR",
                  "PRIVATE_RESEARCH",
                ] as const
              ).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPartnerTypeFilter(pt)}
                  className={`rounded px-2 py-1 text-[10px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                    partnerTypeFilter === pt
                      ? "bg-[#0B1354] text-white border-[#0B1354]"
                      : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {pt === "ALL" ? "ALL TYPES" : PARTNER_TYPE_LABELS[pt]}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-mono-tabular font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">Organization &amp; Type</th>
                  <th className="px-4 py-2.5">CAGE / DDTC</th>
                  <th className="px-4 py-2.5">Contact Officer</th>
                  <th className="px-4 py-2.5 text-right">Contracts</th>
                  <th className="px-4 py-2.5">ITAR Standing</th>
                  <th className="px-5 py-2.5 text-right">ITAR Gate Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredPartners.map(({ partner, contract_count, total_value_usd }) => (
                  <tr
                    key={partner.id}
                    className="hover:bg-slate-50/80 transition-colors align-middle"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">
                        {partner.organization_name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {PARTNER_TYPE_LABELS[partner.partner_type]} ·{" "}
                        {partner.country_code}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 font-mono-tabular">
                      <div className="font-bold text-[#0B1354]">
                        CAGE {partner.cage_code}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {partner.ddtc_registration_code ?? "No DDTC on file"}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-800">
                        {partner.contact_officer}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {partner.contact_email}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        {contract_count}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatUsd(total_value_usd)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      {partner.itar_verified ? (
                        <StatusBadge label="ITAR VERIFIED" tone="emerald" />
                      ) : (
                        <StatusBadge
                          label="ITAR UNVERIFIED"
                          tone="crimson"
                          pulse
                        />
                      )}
                    </td>

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {canToggleItar ? (
                        <button
                          type="button"
                          disabled={busyId === partner.id}
                          onClick={() =>
                            handleToggleItar(partner.id, !partner.itar_verified)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold transition-colors cursor-pointer ${
                            partner.itar_verified
                              ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
                              : "border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700"
                          }`}
                        >
                          {partner.itar_verified ? "Revoke ITAR" : "Verify DDTC"}
                        </button>
                      ) : (
                        <span
                          title="Only ITAR_OFFICER or ADMIN can modify partner ITAR verification"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-1 font-mono-tabular text-[10px] text-slate-500"
                        >
                          <Lock className="h-3 w-3" />
                          ITAR Officer Only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modals */}
      <SubmitBidModal
        open={bidModalOpen}
        onClose={() => setBidModalOpen(false)}
        partners={data.partners.map((p) => p.partner)}
        onSubmit={handleSubmitBid}
      />

      <RegisterPartnerModal
        open={partnerModalOpen}
        onClose={() => setPartnerModalOpen(false)}
        onSubmit={handleRegisterPartner}
      />
    </div>
  );
}
