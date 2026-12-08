"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Building2,
  FileDown,
  FilePlus2,
  FileText,
  Lock,
  Search,
  ShieldAlert,
  X,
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
import { formatDate, formatInteger, formatUsd } from "@/lib/format";
import { useUrlParam } from "@/lib/use-url-param";
import type {
  ContractsModuleData,
  PartnerRecord,
  PartnerType,
  RegisterPartnerInput,
  SecurityClassification,
  SubmitBidInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";
import { SubmitBidModal } from "@/components/contracts/SubmitBidModal";
import { RegisterPartnerModal } from "@/components/contracts/RegisterPartnerModal";
import { Button } from "@/components/ui/Button";
import { inputStyles } from "@/components/ui/Field";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { toast } from "@/components/ui/ToastProvider";

const TAB_KEYS = ["contracts", "partners"] as const;
type ActiveTab = (typeof TAB_KEYS)[number];

const STAGE_KEYS = [
  "ALL",
  "BID_SUBMITTED",
  "CONTRACT_AWARDED",
  "DESIGN_VERIFIED",
  "FABRICATED",
  "AS9100_CERTIFIED",
  "ITAR_DISPATCHED",
] as const;
type StageFilter = (typeof STAGE_KEYS)[number];

const PARTNER_TYPE_KEYS = [
  "ALL",
  "US_ARMED_FORCES",
  "DEFENSE_AGENCY",
  "PRIME_CONTRACTOR",
  "PRIVATE_RESEARCH",
] as const;
type PartnerTypeFilter = (typeof PARTNER_TYPE_KEYS)[number];

const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  US_ARMED_FORCES: "US Armed Forces",
  DEFENSE_AGENCY: "Defense Agency",
  PRIME_CONTRACTOR: "Prime Contractor",
  PRIVATE_RESEARCH: "Private Research",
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

function ContractsWorkbenchInner() {
  const { user } = useAuth();
  const [data, setData] = useState<ContractsModuleData | null>(null);
  const [activeTab, setActiveTab] = useUrlParam<ActiveTab>(
    "tab",
    "contracts",
    TAB_KEYS
  );
  const [stageFilter, setStageFilter] = useUrlParam<StageFilter>(
    "stage",
    "ALL",
    STAGE_KEYS
  );
  const [partnerTypeFilter, setPartnerTypeFilter] =
    useUrlParam<PartnerTypeFilter>("type", "ALL", PARTNER_TYPE_KEYS);

  const [contractQuery, setContractQuery] = useState("");
  const [partnerQuery, setPartnerQuery] = useState("");
  const [bidModalOpen, setBidModalOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<PartnerRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-4 w-44 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-8 w-64 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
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
    toast.success(
      `Bid ${res.data.contract_number} submitted`,
      `Created at Bid submitted · Audit ${res.audit_id}`
    );
    await reloadData();
    return null;
  }

  async function handleRegisterPartner(
    input: RegisterPartnerInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    const res = await registerPartner(user.badge_id, input);
    if (!res.ok) return res.error;
    toast.success(
      `Registered ${res.data.organization_name}`,
      `CAGE ${res.data.cage_code} · Starts ITAR unverified (Audit ${res.audit_id})`
    );
    await reloadData();
    return null;
  }

  async function handleAwardContract(
    contractId: string,
    partnerVerified: boolean
  ) {
    if (!user) return;
    setBusyId(contractId);
    try {
      const res = await awardContract(user.badge_id, contractId);
      if (!res.ok) {
        toast.error("Unable to award contract", res.error);
        return;
      }
      if (partnerVerified) {
        toast.success(
          `Awarded ${res.data.contract_number}`,
          `Unlocked BP2 Weapons R&D · Audit ${res.audit_id}`
        );
      } else {
        toast.warning(
          `Awarded ${res.data.contract_number} with ITAR hold`,
          `Partner is ITAR unverified — BP5 dispatch stays blocked until verified (Audit ${res.audit_id})`
        );
      }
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
        toast.error("Export failed", "Contract PDF payload not found");
        return;
      }
      const filename = await exportContractPdf(payload);
      toast.success("Generated BO1 contract PDF", filename);
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleItar(partnerId: string, nextVerified: boolean) {
    if (!user) return;
    setBusyId(partnerId);
    try {
      const res = await togglePartnerItarVerification(
        user.badge_id,
        partnerId,
        nextVerified
      );
      if (!res.ok) {
        toast.error("ITAR update failed", res.error);
        return;
      }
      if (nextVerified) {
        toast.success(
          `Verified DDTC standing for ${res.data.organization_name}`,
          `${res.data.ddtc_registration_code ?? "DDTC active"} · Audit ${res.audit_id}`
        );
      } else {
        toast.warning(
          `Revoked ITAR standing for ${res.data.organization_name}`,
          `Pending dispatches moved to ITAR hold · Audit ${res.audit_id}`
        );
      }
      setRevokeTarget(null);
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

  const totalPipelineUsd = data.contracts.reduce(
    (sum, r) => sum + r.contract.contract_value_usd,
    0
  );
  const pendingBidsCount = data.contracts.filter(
    (c) => c.contract.stage === "BID_SUBMITTED"
  ).length;
  const verifiedPartnersCount = data.partners.filter(
    (p) => p.partner.itar_verified
  ).length;
  const unverifiedPartnersCount = data.partners.length - verifiedPartnersCount;

  const hasActiveContractFilters =
    stageFilter !== "ALL" || contractQuery.trim().length > 0;
  const hasActivePartnerFilters =
    partnerTypeFilter !== "ALL" || partnerQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Open Canvas Module Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            BP1 · Defense procurement
          </div>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)] [text-wrap:balance]">
            Defense contracts &amp; partner directory
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Manage federal defense bids, partner CAGE and DDTC registries, and
            stage-gated contract awards
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            disabled={!canManageContracts}
            onClick={() => setPartnerModalOpen(true)}
          >
            <Building2
              aria-hidden="true"
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.5}
            />
            Register partner
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={!canManageContracts}
            onClick={() => setBidModalOpen(true)}
          >
            <FilePlus2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            Submit bid
          </Button>
        </div>
      </header>

      {!canManageContracts && (
        <ReadOnlyBanner
          currentRole={user.role}
          requiredRoles={["CONTRACTING_DIRECTOR"]}
          moduleLabel="BP1 Defense Contracts & Bidding"
        />
      )}

      {/* Compact 3-Metric Operational Strip */}
      <section
        aria-label="Procurement summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Total pipeline value
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--accent)]">
            {formatUsd(totalPipelineUsd)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
              {formatInteger(data.contracts.length)}
            </span>{" "}
            active defense contracts
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Pending contract award
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {formatInteger(pendingBidsCount)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {pendingBidsCount > 0 ? (
              <span className="font-medium text-[var(--status-warn)]">
                Awaiting BP1 director sign-off
              </span>
            ) : (
              <span className="font-medium text-[var(--status-pass)]">
                All bids awarded downstream
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-sm)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Partner ITAR standing
          </div>
          <div className="tabular-nums-sans text-[24px] font-medium leading-none tracking-[-0.02em] text-[var(--text-primary)]">
            {formatInteger(verifiedPartnersCount)} of{" "}
            {formatInteger(data.partners.length)}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {unverifiedPartnersCount > 0 ? (
              <>
                <span className="font-mono-tabular font-medium text-[var(--status-fail)]">
                  {formatInteger(unverifiedPartnersCount)} unverified
                </span>{" "}
                · BP5 dispatch blocked
              </>
            ) : (
              <span className="font-medium text-[var(--status-pass)]">
                All registered partners DDTC verified
              </span>
            )}
          </div>
        </div>
      </section>

      {/* URL-Synced clip-path Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs<ActiveTab>
          ariaLabel="Contracts module views"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              value: "contracts",
              label: "Contracts & bids",
              count: data.contracts.length,
              icon: FileText,
            },
            {
              value: "partners",
              label: "Partners registry",
              count: data.partners.length,
              icon: Building2,
            },
          ]}
        />
      </div>

      {/* TAB 1: CONTRACTS & BIDS */}
      {activeTab === "contracts" && (
        <section
          aria-label="Contracts and bids ledger"
          className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                name="contract_search"
                aria-label="Search contracts, programs, or partners"
                autoComplete="off"
                spellCheck={false}
                value={contractQuery}
                onChange={(e) => setContractQuery(e.target.value)}
                placeholder="Search contract, program, or partner…"
                className={inputStyles({
                  className: "pl-9 pr-8 text-[13px]",
                })}
              />
              {contractQuery && (
                <button
                  type="button"
                  onClick={() => setContractQuery("")}
                  aria-label="Clear contract search"
                  className="ieds-press absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter contracts by stage"
            >
              {STAGE_KEYS.map((st) => {
                const isSelected = stageFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setStageFilter(st)}
                    className={`ieds-press rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--hairline-strong)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {st === "ALL" ? "All stages" : CONTRACT_STAGE_META[st].shortLabel}
                  </button>
                );
              })}
            </div>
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
                    Value &amp; qty
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Stage &amp; gates
                  </th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {filteredContracts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No contracts match your filter criteria
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Adjust your search terms or clear active stage filters
                      </p>
                      {hasActiveContractFilters && (
                        <div className="mt-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setContractQuery("");
                              setStageFilter("ALL");
                            }}
                          >
                            Reset filters
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredContracts.map((row) => {
                    const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
                    const isUnverified = !row.partner.itar_verified;
                    const canAward =
                      row.contract.stage === "BID_SUBMITTED" &&
                      canManageContracts;

                    return (
                      <tr
                        key={row.contract.id}
                        className="align-middle transition-colors duration-150 hover:bg-[var(--surface-page)]/70"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-baseline gap-2 whitespace-nowrap">
                            <span
                              translate="no"
                              className="font-mono-tabular text-[13px] font-medium text-[var(--accent)]"
                            >
                              {row.contract.contract_number}
                            </span>
                            <span className="text-xs text-[var(--text-muted)]">
                              · {formatClassification(row.contract.classification)}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                            {row.contract.title}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                            Target {formatDate(row.contract.target_delivery_date)}
                            {row.contract.awarded_at
                              ? ` · Awarded ${formatDate(row.contract.awarded_at)}`
                              : ""}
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
                          {isUnverified && (
                            <div className="mt-0.5 text-[11px] text-[var(--status-fail)]">
                              BP5 dispatch blocked until DDTC verified
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="font-mono-tabular text-[13.5px] font-medium text-[var(--text-primary)]">
                            {formatUsd(row.contract.contract_value_usd)}
                          </div>
                          <div className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
                            {formatInteger(row.contract.quantity_units)} units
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
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {row.contract.stage !== "BID_SUBMITTED" && (
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={busyId === `pdf-${row.contract.id}`}
                                onClick={() =>
                                  handleDownloadContractPdf(row.contract.id)
                                }
                                title="Download Official BO1 Contract PDF"
                              >
                                {busyId !== `pdf-${row.contract.id}` && (
                                  <FileDown
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 text-[var(--text-muted)]"
                                    strokeWidth={1.5}
                                  />
                                )}
                                Contract PDF
                              </Button>
                            )}

                            {row.contract.stage === "BID_SUBMITTED" ? (
                              <Button
                                variant="success"
                                size="sm"
                                disabled={!canAward}
                                loading={busyId === row.contract.id}
                                onClick={() =>
                                  handleAwardContract(
                                    row.contract.id,
                                    row.partner.itar_verified
                                  )
                                }
                              >
                                {busyId !== row.contract.id && (
                                  <Award
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.5}
                                  />
                                )}
                                {busyId === row.contract.id
                                  ? "Awarding…"
                                  : "Award contract"}
                              </Button>
                            ) : row.contract.stage === "CONTRACT_AWARDED" ? (
                              <Link
                                href={`/engineering?contract=${encodeURIComponent(row.contract.id)}`}
                                className="group inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                              >
                                <span>Open R&amp;D</span>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150"
                                  strokeWidth={1.5}
                                />
                              </Link>
                            ) : row.contract.stage === "DESIGN_VERIFIED" ? (
                              <Link
                                href="/manufacturing"
                                className="group inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                              >
                                <span>Open Floor</span>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="ieds-hover-arrow h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150"
                                  strokeWidth={1.5}
                                />
                              </Link>
                            ) : row.contract.stage === "FABRICATED" ? (
                              <Link
                                href={`/qa-testing?contract=${encodeURIComponent(row.contract.id)}`}
                                className="group inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                              >
                                <span>Open QA</span>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="ieds-hover-arrow h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150"
                                  strokeWidth={1.5}
                                />
                              </Link>
                            ) : row.contract.stage === "AS9100_CERTIFIED" ? (
                              <Link
                                href="/itar-compliance"
                                className="group inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-2.5 text-xs font-medium text-[var(--status-pass)] hover:bg-[var(--status-pass)]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-pass)] transition-colors"
                              >
                                <span>Open ITAR</span>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="ieds-hover-arrow h-3.5 w-3.5 transition-transform duration-150"
                                  strokeWidth={1.5}
                                />
                              </Link>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-[var(--status-pass)]">
                                <Lock
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.5}
                                />
                                Sealed
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: PARTNERS REGISTRY */}
      {activeTab === "partners" && (
        <section
          aria-label="Defense partners registry"
          className="overflow-hidden rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                name="partner_search"
                aria-label="Search partners by name, CAGE code, or contact officer"
                autoComplete="off"
                spellCheck={false}
                value={partnerQuery}
                onChange={(e) => setPartnerQuery(e.target.value)}
                placeholder="Search partner, CAGE, or officer…"
                className={inputStyles({
                  className: "pl-9 pr-8 text-[13px]",
                })}
              />
              {partnerQuery && (
                <button
                  type="button"
                  onClick={() => setPartnerQuery("")}
                  aria-label="Clear partner search"
                  className="ieds-press absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter partners by category"
            >
              {PARTNER_TYPE_KEYS.map((pt) => {
                const isSelected = partnerTypeFilter === pt;
                return (
                  <button
                    key={pt}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPartnerTypeFilter(pt)}
                    className={`ieds-press rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--hairline-strong)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {pt === "ALL" ? "All categories" : PARTNER_TYPE_LABELS[pt]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <th scope="col" className="px-5 py-2.5 font-medium">
                    Organization
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    CAGE &amp; DDTC
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Contact officer
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Contracts
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    ITAR standing
                  </th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">
                    Gate control
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {filteredPartners.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No partners match your filter criteria
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Clear your search query or select another partner category
                      </p>
                      {hasActivePartnerFilters && (
                        <div className="mt-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setPartnerQuery("");
                              setPartnerTypeFilter("ALL");
                            }}
                          >
                            Reset filters
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredPartners.map(
                    ({ partner, contract_count, total_value_usd }) => (
                      <tr
                        key={partner.id}
                        className="align-middle transition-colors duration-150 hover:bg-[var(--surface-page)]/70"
                      >
                        <td className="px-5 py-3.5">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            {partner.organization_name}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                            {PARTNER_TYPE_LABELS[partner.partner_type]} ·{" "}
                            <span translate="no">{partner.country_code}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono-tabular whitespace-nowrap">
                          <div
                            translate="no"
                            className="text-[13px] font-medium text-[var(--accent)]"
                          >
                            CAGE {partner.cage_code}
                          </div>
                          <div
                            translate="no"
                            className="mt-0.5 text-xs text-[var(--text-muted)]"
                          >
                            {partner.ddtc_registration_code ?? "No DDTC on file"}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            {partner.contact_officer}
                          </div>
                          <div
                            translate="no"
                            className="mt-0.5 text-xs text-[var(--text-muted)]"
                          >
                            {partner.contact_email}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            {formatInteger(contract_count)}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                            {formatUsd(total_value_usd)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {partner.itar_verified ? (
                            <StatusBadge label="ITAR verified" tone="emerald" />
                          ) : (
                            <StatusBadge label="ITAR unverified" tone="crimson" />
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {canToggleItar ? (
                            partner.itar_verified ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busyId === partner.id}
                                onClick={() => setRevokeTarget(partner)}
                                className="text-[var(--status-fail)] hover:border-[var(--status-fail-border)]"
                              >
                                Revoke ITAR
                              </Button>
                            ) : (
                              <Button
                                variant="success"
                                size="sm"
                                loading={busyId === partner.id}
                                onClick={() => handleToggleItar(partner.id, true)}
                              >
                                Verify DDTC
                              </Button>
                            )
                          ) : (
                            <span
                              title="Only ITAR Compliance Officer or Admin can modify partner ITAR standing"
                              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]"
                            >
                              <Lock
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={1.5}
                              />
                              ITAR Officer only
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  )
                )}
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

      {/* Destructive Revoke ITAR Confirmation Modal */}
      <TacticalModal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        badge="BP1 · ITAR compliance gate"
        title="Revoke partner ITAR verification?"
        subtitle="Pending dispatches linked to this partner will be placed on immediate export hold"
        maxWidthClass="max-w-md"
      >
        {revokeTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] p-3.5 text-xs text-[var(--status-fail)]">
              <ShieldAlert
                aria-hidden="true"
                className="h-4 w-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
              />
              <div className="space-y-1">
                <div className="font-medium text-[var(--text-primary)]">
                  {revokeTarget.organization_name}
                </div>
                <div translate="no" className="font-mono-tabular">
                  CAGE {revokeTarget.cage_code} ·{" "}
                  {revokeTarget.ddtc_registration_code ?? "No DDTC code"}
                </div>
                <p className="leading-relaxed">
                  Revoking verification logs a CRITICAL audit event and blocks
                  BP5 export clearance until re-verified by an ITAR Officer.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
              <Button
                variant="secondary"
                size="md"
                disabled={busyId === revokeTarget.id}
                onClick={() => setRevokeTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={busyId === revokeTarget.id}
                onClick={() => handleToggleItar(revokeTarget.id, false)}
              >
                {busyId === revokeTarget.id ? "Revoking…" : "Confirm revoke"}
              </Button>
            </div>
          </div>
        )}
      </TacticalModal>
    </div>
  );
}

export function ContractsWorkbench() {
  return (
    <Suspense
      fallback={
        <div className="h-96 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)]" />
      }
    >
      <ContractsWorkbenchInner />
    </Suspense>
  );
}
