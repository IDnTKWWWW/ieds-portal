"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Award,
  Building2,
  FileDown,
  FilePlus2,
  FileText,
  Lock,
  Pencil,
  Search,
  ShieldAlert,
  Trash2,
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
  updateBidContract,
  withdrawBidContract,
} from "@/lib/ieds-service";
import { exportContractPdf } from "@/lib/pdf-export";
import { CONTRACT_STAGE_META, routeForContractStage } from "@/lib/rbac";
import {
  extractErrorMessage,
  formatDate,
  formatInteger,
  formatPlural,
  formatUsd,
} from "@/lib/format";
import type {
  ContractRecord,
  ContractsModuleData,
  ContractStage,
  PartnerRecord,
  PartnerType,
  RegisterPartnerInput,
  SecurityClassification,
  SubmitBidInput,
  UpdateBidInput,
} from "@/types/ieds";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReadOnlyBanner } from "@/components/shared/ReadOnlyBanner";
import { TacticalModal } from "@/components/shared/TacticalModal";
import { DataLoadError } from "@/components/shared/DataLoadError";
import { PipelineStepper } from "@/components/dashboard/PipelineStepper";
import { SubmitBidModal } from "@/components/contracts/SubmitBidModal";
import { EditBidModal } from "@/components/contracts/EditBidModal";
import { RegisterPartnerModal } from "@/components/contracts/RegisterPartnerModal";
import { Button } from "@/components/ui/Button";
import { inputStyles, selectStyles } from "@/components/ui/Field";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import {
  SortableHeader,
  toggleSort,
  type SortState,
} from "@/components/ui/SortableHeader";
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

const CONTRACT_STAGE_ORDER: Record<ContractStage, number> = {
  BID_SUBMITTED: 0,
  CONTRACT_AWARDED: 1,
  DESIGN_VERIFIED: 2,
  FABRICATED: 3,
  AS9100_CERTIFIED: 4,
  ITAR_DISPATCHED: 5,
};

type ContractSortKey = "contract" | "partner" | "value" | "stage";
type PartnerSortKey = "organization" | "contracts" | "itar";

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

function handoffLabelForStage(stage: ContractStage): string {
  switch (stage) {
    case "CONTRACT_AWARDED":
      return "Open R&D";
    case "DESIGN_VERIFIED":
      return "Open Floor";
    case "FABRICATED":
      return "Open QA";
    case "AS9100_CERTIFIED":
      return "Open ITAR";
    default:
      return "Open module";
  }
}

function ContractsWorkbenchInner() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<ContractsModuleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const rawTab = searchParams.get("tab");
  const activeTab: ActiveTab =
    rawTab && (TAB_KEYS as readonly string[]).includes(rawTab)
      ? (rawTab as ActiveTab)
      : "contracts";

  const rawStage = searchParams.get("stage");
  const stageFilter: StageFilter =
    rawStage && (STAGE_KEYS as readonly string[]).includes(rawStage)
      ? (rawStage as StageFilter)
      : "ALL";

  const rawType = searchParams.get("type");
  const partnerTypeFilter: PartnerTypeFilter =
    rawType && (PARTNER_TYPE_KEYS as readonly string[]).includes(rawType)
      ? (rawType as PartnerTypeFilter)
      : "ALL";

  const spotlightContractId = searchParams.get("contract") ?? "";

  const [contractQuery, setContractQuery] = useState("");
  const [partnerQuery, setPartnerQuery] = useState("");
  const [contractSort, setContractSort] =
    useState<SortState<ContractSortKey> | null>(null);
  const [partnerSort, setPartnerSort] =
    useState<SortState<PartnerSortKey> | null>(null);

  const [bidModalOpen, setBidModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ContractRecord | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<ContractRecord | null>(
    null
  );
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<PartnerRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateUrlParams = useCallback(
    (patch: {
      tab?: ActiveTab | null;
      stage?: StageFilter | null;
      type?: PartnerTypeFilter | null;
      contract?: string | null;
    }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (patch.tab !== undefined) {
        if (!patch.tab || patch.tab === "contracts") {
          params.delete("tab");
        } else {
          params.set("tab", patch.tab);
        }
      }
      if (patch.stage !== undefined) {
        if (!patch.stage || patch.stage === "ALL") {
          params.delete("stage");
        } else {
          params.set("stage", patch.stage);
        }
      }
      if (patch.type !== undefined) {
        if (!patch.type || patch.type === "ALL") {
          params.delete("type");
        } else {
          params.set("type", patch.type);
        }
      }
      if (patch.contract !== undefined) {
        if (!patch.contract) {
          params.delete("contract");
        } else {
          params.set("contract", patch.contract);
        }
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const setActiveTab = useCallback(
    (next: ActiveTab) => updateUrlParams({ tab: next }),
    [updateUrlParams]
  );
  const setStageFilter = useCallback(
    (next: StageFilter) => updateUrlParams({ stage: next }),
    [updateUrlParams]
  );
  const setPartnerTypeFilter = useCallback(
    (next: PartnerTypeFilter) => updateUrlParams({ type: next }),
    [updateUrlParams]
  );

  const reloadData = useCallback(async () => {
    setIsRetrying(true);
    setLoadError(null);
    try {
      const next = await getContractsModuleData();
      setData(next);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load defense contracts and partner registry."
      );
    } finally {
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getContractsModuleData()
      .then((next) => {
        if (active) {
          setData(next);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load defense contracts and partner registry."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user?.badge_id]);

  const stageCounts = useMemo(() => {
    const counts: Record<ContractStage, number> = {
      BID_SUBMITTED: 0,
      CONTRACT_AWARDED: 0,
      DESIGN_VERIFIED: 0,
      FABRICATED: 0,
      AS9100_CERTIFIED: 0,
      ITAR_DISPATCHED: 0,
    };
    if (!data) return counts;
    for (const row of data.contracts) {
      counts[row.contract.stage] += 1;
    }
    return counts;
  }, [data]);

  const partnerTypeCounts = useMemo(() => {
    const counts: Record<PartnerType, number> = {
      US_ARMED_FORCES: 0,
      DEFENSE_AGENCY: 0,
      PRIME_CONTRACTOR: 0,
      PRIVATE_RESEARCH: 0,
    };
    if (!data) return counts;
    for (const row of data.partners) {
      counts[row.partner.partner_type] += 1;
    }
    return counts;
  }, [data]);

  const sortedContracts = useMemo(() => {
    if (!data) return [];
    const filtered = data.contracts.filter((row) => {
      if (stageFilter !== "ALL" && row.contract.stage !== stageFilter) {
        return false;
      }
      if (contractQuery.trim()) {
        const q = contractQuery.toLowerCase();
        return (
          row.contract.contract_number.toLowerCase().includes(q) ||
          row.contract.title.toLowerCase().includes(q) ||
          row.partner.organization_name.toLowerCase().includes(q) ||
          row.partner.cage_code.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (!contractSort) return filtered;
    const dir = contractSort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (contractSort.key) {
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
            (CONTRACT_STAGE_ORDER[a.contract.stage] -
              CONTRACT_STAGE_ORDER[b.contract.stage]) *
            dir
          );
      }
    });
  }, [data, stageFilter, contractQuery, contractSort]);

  const sortedPartners = useMemo(() => {
    if (!data) return [];
    const filtered = data.partners.filter((row) => {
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

    if (!partnerSort) return filtered;
    const dir = partnerSort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (partnerSort.key) {
        case "organization":
          return (
            a.partner.organization_name.localeCompare(
              b.partner.organization_name
            ) * dir
          );
        case "contracts":
          return (
            (a.contract_count - b.contract_count ||
              a.total_value_usd - b.total_value_usd) * dir
          );
        case "itar":
          return (
            (Number(a.partner.itar_verified) -
              Number(b.partner.itar_verified)) *
            dir
          );
      }
    });
  }, [data, partnerTypeFilter, partnerQuery, partnerSort]);

  if (loadError && !data) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Defense contracts
          </h1>
        </header>
        <DataLoadError
          title="Unable to load defense contracts"
          message={loadError}
          onRetry={reloadData}
          retrying={isRetrying}
        />
      </div>
    );
  }

  if (!user || !data) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-[var(--surface-raised)] motion-safe:animate-pulse" />
        </div>
        <div className="h-24 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
        <div className="h-80 rounded-[14px] border border-[var(--hairline)] bg-[var(--surface-card)] motion-safe:animate-pulse" />
      </div>
    );
  }

  const canManageContracts =
    user.role === "CONTRACTING_DIRECTOR" || user.role === "ADMIN";
  const canToggleItar = user.role === "ITAR_OFFICER" || user.role === "ADMIN";

  async function handleSubmitBid(input: SubmitBidInput): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await submitNewBid(user.badge_id, input);
      if (!res.ok) return res.error;
      toast.success(
        `Bid ${res.data.contract_number} submitted`,
        `Created at Bid submitted · Audit ${res.audit_id}`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to submit defense bid due to a database error."
      );
    }
  }

  async function handleUpdateBid(
    contractId: string,
    input: UpdateBidInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await updateBidContract(user.badge_id, contractId, input);
      if (!res.ok) return res.error;
      toast.success(
        `Updated bid ${res.data.contract_number}`,
        `${formatUsd(res.data.contract_value_usd)} · ${formatPlural(res.data.quantity_units, "unit", "units")} · Audit ${res.audit_id}`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to save bid changes due to a database error."
      );
    }
  }

  async function handleWithdrawBid(contract: ContractRecord) {
    if (!user) return;
    setBusyId(`withdraw-${contract.id}`);
    try {
      const res = await withdrawBidContract(user.badge_id, contract.id);
      if (!res.ok) {
        toast.error("Unable to withdraw bid", res.error);
        return;
      }
      toast.warning(
        `Withdrew bid ${res.data.contract_number}`,
        `Removed pre-award bid from pipeline · Audit ${res.audit_id}`
      );
      setWithdrawTarget(null);
      if (spotlightContractId === contract.id) {
        updateUrlParams({ contract: null });
      }
      await reloadData();
    } catch (err) {
      toast.error(
        "Unable to withdraw bid",
        extractErrorMessage(
          err,
          "Failed to withdraw pre-award bid due to a database error."
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegisterPartner(
    input: RegisterPartnerInput
  ): Promise<string | null> {
    if (!user) return "Session missing.";
    try {
      const res = await registerPartner(user.badge_id, input);
      if (!res.ok) return res.error;
      toast.success(
        `Registered ${res.data.organization_name}`,
        `CAGE ${res.data.cage_code} · Starts ITAR unverified (Audit ${res.audit_id})`
      );
      await reloadData();
      return null;
    } catch (err) {
      return extractErrorMessage(
        err,
        "Unable to register defense partner due to a database error."
      );
    }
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
    } catch (err) {
      toast.error(
        "Unable to award contract",
        extractErrorMessage(
          err,
          "Failed to award contract due to a database error."
        )
      );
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
    } catch (err) {
      toast.error(
        "Export failed",
        extractErrorMessage(
          err,
          "Unable to generate the BO1 contract PDF."
        )
      );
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
    } catch (err) {
      toast.error(
        "ITAR update failed",
        extractErrorMessage(
          err,
          "Unable to update partner ITAR verification due to a database error."
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  const totalPipelineUsd = data.contracts.reduce(
    (sum, r) => sum + r.contract.contract_value_usd,
    0
  );
  const pendingBidsCount = stageCounts.BID_SUBMITTED;
  const verifiedPartnersCount = data.partners.filter(
    (p) => p.partner.itar_verified
  ).length;
  const unverifiedPartnersCount = data.partners.length - verifiedPartnersCount;

  const spotlightRow = spotlightContractId
    ? data.contracts.find((r) => r.contract.id === spotlightContractId) ?? null
    : null;

  const hasActiveContractControls =
    stageFilter !== "ALL" ||
    contractQuery.trim().length > 0 ||
    contractSort !== null ||
    Boolean(spotlightRow);

  const hasActivePartnerControls =
    partnerTypeFilter !== "ALL" ||
    partnerQuery.trim().length > 0 ||
    partnerSort !== null;

  const isPendingMetricActive =
    activeTab === "contracts" && stageFilter === "BID_SUBMITTED";
  const isPartnersMetricActive = activeTab === "partners";

  return (
    <div className="space-y-6">
      {/* Open Canvas Module Header (Direct Headline, Zero Eyebrow Kicker) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="ieds-h1 text-[var(--text-primary)]">
            Defense contracts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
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

      {/* Flush 3-Column Interactive Procurement Telemetry Rail */}
      <section aria-label="Procurement summary" className="ieds-metric-rail">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hairline)]">
          <button
            type="button"
            onClick={() => {
              updateUrlParams({
                tab: "contracts",
                stage: "ALL",
                contract: null,
              });
            }}
            className="group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 hover:bg-[var(--surface-page)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Total pipeline value
            </div>
            <div className="ieds-display whitespace-nowrap text-[var(--accent)]">
              {formatUsd(totalPipelineUsd)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {formatInteger(data.contracts.length)}
              </span>{" "}
              {data.contracts.length === 1
                ? "active defense contract"
                : "active defense contracts"}
            </div>
          </button>

          <button
            type="button"
            aria-pressed={isPendingMetricActive}
            onClick={() => {
              updateUrlParams({
                tab: "contracts",
                stage: isPendingMetricActive ? "ALL" : "BID_SUBMITTED",
                contract: null,
              });
            }}
            className={`group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
              isPendingMetricActive
                ? "bg-[var(--accent-soft)]"
                : "hover:bg-[var(--surface-page)]/70"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Pending contract award</span>
              {isPendingMetricActive && (
                <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
                  Filtered
                </span>
              )}
            </div>
            <div className="ieds-display text-[var(--text-primary)]">
              {formatInteger(pendingBidsCount)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {pendingBidsCount > 0 ? (
                <span className="font-medium text-[var(--status-warn)]">
                  Awaiting BP1 director sign-off
                </span>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  All bids awarded downstream
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            aria-pressed={isPartnersMetricActive}
            onClick={() => setActiveTab("partners")}
            className={`group flex flex-col justify-between gap-2 px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] cursor-pointer ${
              isPartnersMetricActive
                ? "bg-[var(--accent-soft)]"
                : "hover:bg-[var(--surface-page)]/70"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Partner ITAR standing</span>
              {isPartnersMetricActive && (
                <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
                  Viewing
                </span>
              )}
            </div>
            <div className="ieds-display text-[var(--text-primary)]">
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
                <span className="text-[var(--text-secondary)]">
                  All registered partners DDTC verified
                </span>
              )}
            </div>
          </button>
        </div>
      </section>

      {/* URL-Synced clip-path Segmented Tabs */}
      <div className="max-w-full overflow-x-auto">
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
                aria-label="Search contracts, programs, partners, or CAGE codes"
                autoComplete="off"
                spellCheck={false}
                value={contractQuery}
                onChange={(e) => setContractQuery(e.target.value)}
                placeholder="Search contract, program, or partner…"
                className={inputStyles({
                  className: "pl-9 pr-8",
                })}
              />
              {contractQuery && (
                <button
                  type="button"
                  onClick={() => setContractQuery("")}
                  aria-label="Clear contract search"
                  className="ieds-press ieds-touch-target absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div className="flex w-full sm:w-auto items-center gap-2">
              <label
                htmlFor="bp1-stage-filter"
                className="shrink-0 text-xs font-medium text-[var(--text-muted)]"
              >
                Stage
              </label>
              <select
                id="bp1-stage-filter"
                name="stage_filter"
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value as StageFilter)}
                className={selectStyles({
                  className: "w-full sm:w-56",
                })}
              >
                {STAGE_KEYS.map((st) => {
                  const count =
                    st === "ALL" ? data.contracts.length : stageCounts[st];
                  const label =
                    st === "ALL"
                      ? "All stages"
                      : CONTRACT_STAGE_META[st].shortLabel;
                  return (
                    <option key={st} value={st}>
                      {label} ({formatInteger(count)})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <SortableHeader<ContractSortKey>
                    label="Contract"
                    sortKey="contract"
                    activeSort={contractSort}
                    onSort={(k) => setContractSort((cur) => toggleSort(cur, k))}
                    className="px-5 py-2.5"
                  />
                  <SortableHeader<ContractSortKey>
                    label="Partner"
                    sortKey="partner"
                    activeSort={contractSort}
                    onSort={(k) => setContractSort((cur) => toggleSort(cur, k))}
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<ContractSortKey>
                    label="Value & qty"
                    sortKey="value"
                    align="right"
                    activeSort={contractSort}
                    onSort={(k) =>
                      setContractSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<ContractSortKey>
                    label="Stage & gates"
                    sortKey="stage"
                    activeSort={contractSort}
                    onSort={(k) => setContractSort((cur) => toggleSort(cur, k))}
                    className="px-4 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-right font-medium whitespace-nowrap"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {sortedContracts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No contracts match your filter criteria
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Adjust your search terms or select another pipeline stage
                      </p>
                      {hasActiveContractControls && (
                        <div className="mt-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setContractQuery("");
                              setContractSort(null);
                              updateUrlParams({ stage: "ALL", contract: null });
                            }}
                          >
                            Reset filters &amp; sort
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  sortedContracts.map((row) => {
                    const stageMeta = CONTRACT_STAGE_META[row.contract.stage];
                    const isUnverified = !row.partner.itar_verified;
                    const canAward =
                      row.contract.stage === "BID_SUBMITTED" &&
                      canManageContracts;
                    const isSpotlight = spotlightContractId === row.contract.id;

                    return (
                      <tr
                        key={row.contract.id}
                        className={`align-middle transition-colors duration-150 ${
                          isSpotlight
                            ? "bg-[var(--accent-soft)]"
                            : "hover:bg-[var(--surface-page)]/70"
                        }`}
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
                            {isSpotlight && (
                              <span className="font-mono-tabular text-[11px] font-medium text-[var(--accent)]">
                                · Selected
                              </span>
                            )}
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
                            {formatPlural(
                              row.contract.quantity_units,
                              "unit",
                              "units"
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="space-y-2">
                            <StatusBadge
                              label={stageMeta.shortLabel}
                              tone={
                                isUnverified &&
                                row.contract.stage === "BID_SUBMITTED"
                                  ? "crimson"
                                  : stageMeta.tone
                              }
                            />
                            <PipelineStepper
                              stage={row.contract.stage}
                              contractId={row.contract.id}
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
                              <>
                                {canManageContracts && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={
                                        busyId === row.contract.id ||
                                        busyId === `withdraw-${row.contract.id}`
                                      }
                                      onClick={() =>
                                        setWithdrawTarget(row.contract)
                                      }
                                      aria-label={`Withdraw bid ${row.contract.contract_number}`}
                                      title="Withdraw pre-award bid"
                                      className="text-[var(--status-fail)] hover:bg-[var(--status-fail-bg)] hover:text-[var(--status-fail)]"
                                    >
                                      <Trash2
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5"
                                        strokeWidth={1.5}
                                      />
                                      Withdraw
                                    </Button>
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      disabled={
                                        busyId === row.contract.id ||
                                        busyId === `withdraw-${row.contract.id}`
                                      }
                                      onClick={() =>
                                        setEditTarget(row.contract)
                                      }
                                      aria-label={`Edit bid ${row.contract.contract_number}`}
                                      title="Edit pre-award bid"
                                    >
                                      <Pencil
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                                        strokeWidth={1.5}
                                      />
                                      Edit
                                    </Button>
                                  </>
                                )}
                                <Button
                                  variant="success"
                                  size="sm"
                                  disabled={
                                    !canAward ||
                                    busyId === `withdraw-${row.contract.id}`
                                  }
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
                              </>
                            ) : row.contract.stage === "ITAR_DISPATCHED" ? (
                              <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-[var(--text-secondary)]">
                                <Lock
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 text-[var(--status-pass)]"
                                  strokeWidth={1.6}
                                />
                                Sealed
                              </span>
                            ) : (
                              <Link
                                href={routeForContractStage(
                                  row.contract.stage,
                                  row.contract.id
                                )}
                                className="group inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                              >
                                <span>
                                  {handoffLabelForStage(row.contract.stage)}
                                </span>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="ieds-hover-arrow h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150"
                                  strokeWidth={1.5}
                                />
                              </Link>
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-page)]/50 px-5 py-2.5 text-xs text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular">
                Showing {formatInteger(sortedContracts.length)} of{" "}
                {formatPlural(data.contracts.length, "contract", "contracts")}
              </span>
              {spotlightRow && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--text-secondary)]">
                    Focused on{" "}
                    <span
                      translate="no"
                      className="font-mono-tabular font-medium text-[var(--accent)]"
                    >
                      {spotlightRow.contract.contract_number}
                    </span>
                  </span>
                </>
              )}
            </div>

            {hasActiveContractControls && (
              <button
                type="button"
                onClick={() => {
                  setContractQuery("");
                  setContractSort(null);
                  updateUrlParams({ stage: "ALL", contract: null });
                }}
                className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Reset filters &amp; sort
              </button>
            )}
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
                  className: "pl-9 pr-8",
                })}
              />
              {partnerQuery && (
                <button
                  type="button"
                  onClick={() => setPartnerQuery("")}
                  aria-label="Clear partner search"
                  className="ieds-press ieds-touch-target absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            <div className="flex w-full sm:w-auto items-center gap-2">
              <label
                htmlFor="bp1-partner-type-filter"
                className="shrink-0 text-xs font-medium text-[var(--text-muted)]"
              >
                Category
              </label>
              <select
                id="bp1-partner-type-filter"
                name="partner_type_filter"
                value={partnerTypeFilter}
                onChange={(e) =>
                  setPartnerTypeFilter(e.target.value as PartnerTypeFilter)
                }
                className={selectStyles({
                  className: "w-full sm:w-56",
                })}
              >
                {PARTNER_TYPE_KEYS.map((pt) => {
                  const count =
                    pt === "ALL" ? data.partners.length : partnerTypeCounts[pt];
                  const label =
                    pt === "ALL" ? "All categories" : PARTNER_TYPE_LABELS[pt];
                  return (
                    <option key={pt} value={pt}>
                      {label} ({formatInteger(count)})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--surface-page)]/70 text-xs font-medium text-[var(--text-muted)]">
                  <SortableHeader<PartnerSortKey>
                    label="Organization"
                    sortKey="organization"
                    activeSort={partnerSort}
                    onSort={(k) => setPartnerSort((cur) => toggleSort(cur, k))}
                    className="px-5 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-4 py-2.5 font-medium whitespace-nowrap"
                  >
                    CAGE &amp; DDTC
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 font-medium whitespace-nowrap"
                  >
                    Contact officer
                  </th>
                  <SortableHeader<PartnerSortKey>
                    label="Contracts"
                    sortKey="contracts"
                    align="right"
                    activeSort={partnerSort}
                    onSort={(k) =>
                      setPartnerSort((cur) => toggleSort(cur, k, "desc"))
                    }
                    className="px-4 py-2.5"
                  />
                  <SortableHeader<PartnerSortKey>
                    label="ITAR standing"
                    sortKey="itar"
                    activeSort={partnerSort}
                    onSort={(k) => setPartnerSort((cur) => toggleSort(cur, k))}
                    className="px-4 py-2.5"
                  />
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-right font-medium whitespace-nowrap"
                  >
                    Gate control
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-sm">
                {sortedPartners.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        No partners match your filter criteria
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Clear your search query or select another partner category
                      </p>
                      {hasActivePartnerControls && (
                        <div className="mt-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setPartnerQuery("");
                              setPartnerTypeFilter("ALL");
                              setPartnerSort(null);
                            }}
                          >
                            Reset filters &amp; sort
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  sortedPartners.map(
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] bg-[var(--surface-page)]/50 px-5 py-2.5 text-xs text-[var(--text-muted)]">
            <span className="font-mono-tabular">
              Showing {formatInteger(sortedPartners.length)} of{" "}
              {formatPlural(data.partners.length, "partner", "partners")}
            </span>

            {hasActivePartnerControls && (
              <button
                type="button"
                onClick={() => {
                  setPartnerQuery("");
                  setPartnerTypeFilter("ALL");
                  setPartnerSort(null);
                }}
                className="font-medium text-[var(--accent)] hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                Reset filters &amp; sort
              </button>
            )}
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

      <EditBidModal
        key={editTarget?.id ?? "none"}
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        contract={editTarget}
        partners={data.partners.map((p) => p.partner)}
        onSubmit={handleUpdateBid}
      />

      {/* Destructive Pre-Award Withdraw Bid Confirmation Modal */}
      <TacticalModal
        open={Boolean(withdrawTarget)}
        onClose={() =>
          busyId === `withdraw-${withdrawTarget?.id}`
            ? undefined
            : setWithdrawTarget(null)
        }
        badge="BP1 · Pre-award withdrawal"
        title="Withdraw submitted defense bid?"
        subtitle="Removes this un-awarded bid from the procurement pipeline and appends a WARNING audit entry"
        maxWidthClass="max-w-md"
      >
        {withdrawTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--surface-page)] p-3.5 text-xs">
              <ShieldAlert
                aria-hidden="true"
                className="h-4 w-4 shrink-0 mt-0.5 text-[var(--status-fail)]"
                strokeWidth={1.6}
              />
              <div className="space-y-1 min-w-0">
                <div
                  translate="no"
                  className="font-mono-tabular font-medium text-[var(--status-fail)]"
                >
                  {withdrawTarget.contract_number}
                </div>
                <div className="font-medium text-[var(--text-primary)]">
                  {withdrawTarget.title}
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Value {formatUsd(withdrawTarget.contract_value_usd)} ·{" "}
                  {formatPlural(withdrawTarget.quantity_units, "unit", "units")}
                  . Only pre-award bids can be withdrawn; once awarded,
                  contracts stay permanently on record.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
              <Button
                variant="secondary"
                size="md"
                disabled={busyId === `withdraw-${withdrawTarget.id}`}
                onClick={() => setWithdrawTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={busyId === `withdraw-${withdrawTarget.id}`}
                onClick={() => handleWithdrawBid(withdrawTarget)}
              >
                {busyId === `withdraw-${withdrawTarget.id}`
                  ? "Withdrawing…"
                  : "Confirm withdraw"}
              </Button>
            </div>
          </div>
        )}
      </TacticalModal>

      {/* Destructive Revoke ITAR Confirmation Modal */}
      <TacticalModal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        badge="BP1 · ITAR gate"
        title="Revoke partner ITAR verification?"
        subtitle="Pending dispatches linked to this partner will be placed on immediate export hold"
        maxWidthClass="max-w-md"
      >
        {revokeTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--status-fail-border)] bg-[var(--surface-page)] p-3.5 text-xs">
              <ShieldAlert
                aria-hidden="true"
                className="h-4 w-4 shrink-0 mt-0.5 text-[var(--status-fail)]"
                strokeWidth={1.6}
              />
              <div className="space-y-1 min-w-0">
                <div className="font-medium text-[var(--text-primary)]">
                  {revokeTarget.organization_name}
                </div>
                <div
                  translate="no"
                  className="font-mono-tabular text-[var(--status-fail)]"
                >
                  CAGE {revokeTarget.cage_code} ·{" "}
                  {revokeTarget.ddtc_registration_code ?? "No DDTC code"}
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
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
