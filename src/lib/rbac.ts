import type { ContractStage, UserRole } from "@/types/ieds";

export type PortalRoutePath =
  | "/dashboard"
  | "/contracts"
  | "/engineering"
  | "/manufacturing"
  | "/qa-testing"
  | "/itar-compliance";

export type RouteAccessLevel = "PRIMARY" | "FULL" | "READ_ONLY";

export interface NavRouteConfig {
  path: PortalRoutePath;
  label: string;
  shortLabel: string;
  bpCode: string;
  acCode: string;
  doCode: string;
  description: string;
  ownerRoles: UserRole[];
}

export const PORTAL_ROUTES: NavRouteConfig[] = [
  {
    path: "/dashboard",
    label: "Command Dashboard",
    shortLabel: "Dashboard",
    bpCode: "EXEC-CMD",
    acCode: "IEDS-CORE",
    doCode: "DO1–DO5",
    description: "Enterprise pipeline telemetry, SCADA health HUD, and ITAR alerts.",
    ownerRoles: [
      "ADMIN",
      "CONTRACTING_DIRECTOR",
      "LEAD_ENGINEER",
      "MFG_TECH",
      "QA_INSPECTOR",
      "ITAR_OFFICER",
    ],
  },
  {
    path: "/contracts",
    label: "Defense Contracts",
    shortLabel: "Contracts",
    bpCode: "BP1",
    acCode: "AC2",
    doCode: "BO1",
    description: "Federal defense bidding, partner vetting, and contract awards.",
    ownerRoles: ["CONTRACTING_DIRECTOR", "ADMIN"],
  },
  {
    path: "/engineering",
    label: "Weapons R&D & CAD",
    shortLabel: "Engineering",
    bpCode: "BP2",
    acCode: "AC1 / AC3",
    doCode: "DO1 / DO3",
    description: "Classified 3D CAD blueprints and ballistic physics simulation.",
    ownerRoles: ["LEAD_ENGINEER", "ADMIN"],
  },
  {
    path: "/manufacturing",
    label: "CNC & Munitions ERP",
    shortLabel: "Manufacturing",
    bpCode: "BP3",
    acCode: "AC2",
    doCode: "DO2 / BO3",
    description: "5-Axis CNC batch execution, SCADA floor telemetry, and BOM stock.",
    ownerRoles: ["MFG_TECH", "ADMIN"],
  },
  {
    path: "/qa-testing",
    label: "Live-Fire & AS9100 QA",
    shortLabel: "QA Testing",
    bpCode: "BP4",
    acCode: "AC4",
    doCode: "DO4 / BO4",
    description: "Live-fire chamber sensor telemetry and AS9100 certification.",
    ownerRoles: ["QA_INSPECTOR", "ADMIN"],
  },
  {
    path: "/itar-compliance",
    label: "ITAR & Secure Dispatch",
    shortLabel: "ITAR Compliance",
    bpCode: "BP5",
    acCode: "AC5",
    doCode: "DO5 / BO5",
    description: "DDTC compliance holds, HSM cryptographic sealing, and audit trail.",
    ownerRoles: ["ITAR_OFFICER", "ADMIN"],
  },
];

export interface RoleMetadata {
  role: UserRole;
  label: string;
  shortBadge: string;
  primaryRoute: PortalRoutePath;
  accentClass: string;
  scopeSummary: string;
}

export const ROLE_METADATA: Record<UserRole, RoleMetadata> = {
  CONTRACTING_DIRECTOR: {
    role: "CONTRACTING_DIRECTOR",
    label: "Contracting Director",
    shortBadge: "DIR",
    primaryRoute: "/contracts",
    accentClass: "bg-indigo-500/15 text-indigo-200 border-indigo-400/30",
    scopeSummary: "Owns BP1 bidding, federal procurement contracts, and partner awards.",
  },
  LEAD_ENGINEER: {
    role: "LEAD_ENGINEER",
    label: "Lead Weapons Engineer",
    shortBadge: "ENG",
    primaryRoute: "/engineering",
    accentClass: "bg-sky-500/15 text-sky-200 border-sky-400/30",
    scopeSummary: "Owns BP2 classified CAD blueprints and ballistic simulation gates.",
  },
  MFG_TECH: {
    role: "MFG_TECH",
    label: "Manufacturing Tech",
    shortBadge: "MFG",
    primaryRoute: "/manufacturing",
    accentClass: "bg-amber-500/15 text-amber-200 border-amber-400/30",
    scopeSummary: "Owns BP3 5-Axis CNC fabrication batches, SCADA control, and BOM stock.",
  },
  QA_INSPECTOR: {
    role: "QA_INSPECTOR",
    label: "Ballistics QA Inspector",
    shortBadge: "QA",
    primaryRoute: "/qa-testing",
    accentClass: "bg-emerald-500/15 text-emerald-200 border-emerald-400/30",
    scopeSummary: "Owns BP4 live-fire ballistic telemetry tests and AS9100 certification.",
  },
  ITAR_OFFICER: {
    role: "ITAR_OFFICER",
    label: "ITAR Compliance Officer",
    shortBadge: "ITAR",
    primaryRoute: "/itar-compliance",
    accentClass: "bg-rose-500/15 text-rose-200 border-rose-400/30",
    scopeSummary: "Owns BP5 DDTC/ITAR export clearance, HSM seals, and audit chain.",
  },
  ADMIN: {
    role: "ADMIN",
    label: "Defense System Admin",
    shortBadge: "ADM",
    primaryRoute: "/dashboard",
    accentClass: "bg-slate-200/15 text-white border-white/30",
    scopeSummary: "Full cross-layer command authority across BP1–BP5 and SIPRNet nodes.",
  },
};

export function getRouteAccessForRole(
  role: UserRole,
  route: PortalRoutePath
): RouteAccessLevel {
  if (role === "ADMIN") {
    return route === "/dashboard" ? "PRIMARY" : "FULL";
  }
  if (route === "/dashboard") {
    return "FULL";
  }
  const meta = ROLE_METADATA[role];
  if (meta.primaryRoute === route) {
    return "PRIMARY";
  }
  return "READ_ONLY";
}

// ----------------------------------------------------------------------------
// 6-Stage Enum → 5-Stage Visual Stepper (ArchiMate BP1–BP5) Mapping
// ----------------------------------------------------------------------------

export interface VisualPipelineStep {
  stepNumber: 1 | 2 | 3 | 4 | 5;
  bpCode: string;
  label: string;
  shortLabel: string;
  state: "completed" | "in_progress" | "pending";
}

const STEP_TEMPLATES: Array<{
  stepNumber: 1 | 2 | 3 | 4 | 5;
  bpCode: string;
  label: string;
  shortLabel: string;
}> = [
  { stepNumber: 1, bpCode: "BP1", label: "Contract Award", shortLabel: "Award" },
  { stepNumber: 2, bpCode: "BP2", label: "Design & Sim", shortLabel: "R&D" },
  { stepNumber: 3, bpCode: "BP3", label: "CNC Fabrication", shortLabel: "Fab" },
  { stepNumber: 4, bpCode: "BP4", label: "AS9100 QA", shortLabel: "QA" },
  { stepNumber: 5, bpCode: "BP5", label: "ITAR Dispatch", shortLabel: "ITAR" },
];

export const CONTRACT_STAGE_META: Record<
  ContractStage,
  {
    label: string;
    shortLabel: string;
    tone: "emerald" | "amber" | "crimson" | "navy" | "slate";
    completedSteps: number;
    activeStep: number | null;
  }
> = {
  BID_SUBMITTED: {
    label: "Bid Submitted",
    shortLabel: "BID SUBMITTED",
    tone: "amber",
    completedSteps: 0,
    activeStep: 1,
  },
  CONTRACT_AWARDED: {
    label: "Contract Awarded",
    shortLabel: "AWARDED",
    tone: "navy",
    completedSteps: 1,
    activeStep: 2,
  },
  DESIGN_VERIFIED: {
    label: "Design Verified",
    shortLabel: "DESIGN VERIFIED",
    tone: "navy",
    completedSteps: 2,
    activeStep: 3,
  },
  FABRICATED: {
    label: "Fabricated",
    shortLabel: "FABRICATED",
    tone: "amber",
    completedSteps: 3,
    activeStep: 4,
  },
  AS9100_CERTIFIED: {
    label: "AS9100 Certified",
    shortLabel: "AS9100 CERT",
    tone: "emerald",
    completedSteps: 4,
    activeStep: 5,
  },
  ITAR_DISPATCHED: {
    label: "ITAR Dispatched",
    shortLabel: "ITAR DISPATCHED",
    tone: "emerald",
    completedSteps: 5,
    activeStep: null,
  },
};

export function mapStageToFiveSteps(stage: ContractStage): VisualPipelineStep[] {
  const { completedSteps, activeStep } = CONTRACT_STAGE_META[stage];
  return STEP_TEMPLATES.map((tpl) => {
    let state: VisualPipelineStep["state"] = "pending";
    if (tpl.stepNumber <= completedSteps) {
      state = "completed";
    } else if (activeStep === tpl.stepNumber) {
      state = "in_progress";
    }
    return { ...tpl, state };
  });
}
