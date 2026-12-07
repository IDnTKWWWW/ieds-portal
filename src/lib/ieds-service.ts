// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Exclusive Data Access Service
// ----------------------------------------------------------------------------
// This module is the ONLY data access layer imported by UI components.
// Every function is async and returns cloned typed data so the backing store
// can be swapped from mock-db.ts to Supabase PostgreSQL / Server Actions
// without modifying any UI code.
// ============================================================================

import type {
  AuditLogRecord,
  AuditSeverity,
  AuthResult,
  BallisticSimulationRecord,
  BatchBomAllocationView,
  BatchBomUsageRecord,
  BlueprintRecord,
  ContractPipelineRow,
  ContractRecord,
  ContractsModuleData,
  ContractStage,
  DashboardMetrics,
  DashboardSnapshot,
  EngineeringModuleData,
  EquipmentAssetRecord,
  InfrastructureNodeHealth,
  InventoryItemRecord,
  ItarDispatchRecord,
  LaunchBatchInput,
  LiveFireTestRecord,
  ManufacturingContractSummary,
  ManufacturingModuleData,
  ModuleStubSummary,
  OperationalAlert,
  PartnerDirectoryRow,
  PartnerRecord,
  ProductionBatchRecord,
  ProductionBatchStatus,
  ProductionBatchView,
  RegisterBlueprintInput,
  RegisterPartnerInput,
  RestockMaterialInput,
  SafeUserProfile,
  SaveSimulationInput,
  ServiceResult,
  SubmitBidInput,
  UserRecord,
  UserRole,
} from "@/types/ieds";
import {
  DEMO_CAC_PIN,
  getMockDb,
  INFRASTRUCTURE_HEALTH_SEED,
  persistMockDb,
  resetMockDb,
} from "@/lib/mock-db";
import { computeBallisticSimulation } from "@/lib/physics";
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, sha256Hex } from "@/lib/sha256";
import type { PortalRoutePath } from "@/lib/rbac";

const STAGE_SEQUENCE: ContractStage[] = [
  "BID_SUBMITTED",
  "CONTRACT_AWARDED",
  "DESIGN_VERIFIED",
  "FABRICATED",
  "AS9100_CERTIFIED",
  "ITAR_DISPATCHED",
];

function cloneData<T>(value: T): T {
  return structuredClone(value);
}

function toSafeUser(user: UserRecord): SafeUserProfile {
  const { pin_hash: _pinHash, ...safe } = user;
  void _pinHash;
  return cloneData(safe);
}

function resolveAuthorizedActor(
  actorBadgeId: string,
  allowedRoles: UserRole[]
): { ok: true; actor: UserRecord } | { ok: false; error: string } {
  const db = getMockDb();
  const normalized = actorBadgeId.trim().toUpperCase();
  const actor = db.users.find(
    (u) => u.badge_id.toUpperCase() === normalized && u.is_active
  );
  if (!actor) {
    return { ok: false, error: `Active CAC session "${normalized}" not found.` };
  }
  if (actor.role !== "ADMIN" && !allowedRoles.includes(actor.role)) {
    return {
      ok: false,
      error: `Clearance denied: ${actor.role} cannot execute this action. Required: ${allowedRoles.join(" or ")} (or ADMIN).`,
    };
  }
  return { ok: true, actor };
}

function assertStageGateTransition(
  contract: ContractRecord,
  expectedCurrent: ContractStage,
  targetNext: ContractStage
): { ok: true } | { ok: false; error: string } {
  if (contract.stage === "ITAR_DISPATCHED") {
    return {
      ok: false,
      error: `Contract ${contract.contract_number} is sealed at ITAR_DISPATCHED and cannot be modified.`,
    };
  }
  const currentIdx = STAGE_SEQUENCE.indexOf(contract.stage);
  const expectedIdx = STAGE_SEQUENCE.indexOf(expectedCurrent);
  const targetIdx = STAGE_SEQUENCE.indexOf(targetNext);
  if (currentIdx !== expectedIdx || targetIdx !== expectedIdx + 1) {
    return {
      ok: false,
      error: `Stage-gate violation: contract ${contract.contract_number} is at ${contract.stage}, expected ${expectedCurrent} before advancing to ${targetNext}.`,
    };
  }
  return { ok: true };
}

function appendAuditRecordInternal(input: {
  actor: UserRecord;
  action: string;
  entity_table: string;
  entity_id: string;
  severity: AuditSeverity;
  details: string;
  ip_source?: string;
}): AuditLogRecord {
  const db = getMockDb();
  const lastLog = db.audit_logs[db.audit_logs.length - 1];
  const prev_hash = lastLog ? lastLog.entry_hash : GENESIS_AUDIT_HASH;
  const id = `aud-${String(db.audit_logs.length + 1).padStart(3, "0")}`;
  const created_at = new Date().toISOString();

  const entry_hash = computeAuditEntryHash({
    prev_hash,
    id,
    actor_badge_id: input.actor.badge_id,
    action: input.action,
    entity_table: input.entity_table,
    entity_id: input.entity_id,
    details: input.details,
    created_at,
  });

  const record: AuditLogRecord = {
    id,
    actor_id: input.actor.id,
    actor_badge_id: input.actor.badge_id,
    actor_role: input.actor.role,
    action: input.action,
    entity_table: input.entity_table,
    entity_id: input.entity_id,
    severity: input.severity,
    details: input.details,
    ip_source: input.ip_source ?? "SIPR-10.42.0.18",
    prev_hash,
    entry_hash,
    created_at,
  };

  db.audit_logs.push(record);
  persistMockDb();
  return cloneData(record);
}

function buildContractPipelineRows(): ContractPipelineRow[] {
  const db = getMockDb();
  const partnerMap = new Map(db.partners.map((p) => [p.id, p]));
  const userMap = new Map(db.users.map((u) => [u.id, toSafeUser(u)]));

  return db.contracts.map((contract) => {
    const partner = partnerMap.get(contract.partner_id);
    if (!partner) {
      throw new Error(
        `Missing partner ${contract.partner_id} for contract ${contract.id}`
      );
    }
    const activeBatch =
      db.production_batches.find(
        (b) => b.contract_id === contract.id && b.status === "IN_PROGRESS"
      ) ??
      db.production_batches.find((b) => b.contract_id === contract.id) ??
      null;
    const dispatch =
      db.itar_dispatches.find((d) => d.contract_id === contract.id) ?? null;

    return {
      contract: cloneData(contract),
      partner: cloneData(partner),
      director: userMap.get(contract.assigned_director_id) ?? null,
      active_batch_code: activeBatch?.batch_code ?? null,
      itar_clearance_status: dispatch?.clearance_status ?? null,
    };
  });
}

function syncEquipmentUtilizationForAsset(assetId: string): void {
  const db = getMockDb();
  const asset = db.equipment_assets.find((e) => e.id === assetId);
  if (!asset) return;

  const hasActiveBatch = db.production_batches.some(
    (b) => b.equipment_asset_id === assetId && b.status === "IN_PROGRESS"
  );

  if (hasActiveBatch) {
    asset.status = "BUSY";
    asset.utilization_pct = 85;
  } else if (asset.status === "BUSY") {
    asset.status = "ONLINE";
    asset.utilization_pct = asset.asset_type === "CNC_MILL" ? 15 : 22;
  }
}

// ----------------------------------------------------------------------------
// Authentication & Session Services
// ----------------------------------------------------------------------------

export async function getDemoPinHint(): Promise<string> {
  return DEMO_CAC_PIN;
}

export async function listUsers(): Promise<SafeUserProfile[]> {
  const db = getMockDb();
  return db.users.map(toSafeUser);
}

export async function getUserByBadgeId(
  badgeId: string
): Promise<SafeUserProfile | null> {
  const db = getMockDb();
  const normalized = badgeId.trim().toUpperCase();
  const found = db.users.find((u) => u.badge_id.toUpperCase() === normalized);
  return found ? toSafeUser(found) : null;
}

export async function authenticateWithBadge(
  badgeId: string,
  pin: string
): Promise<AuthResult> {
  const db = getMockDb();
  const normalizedBadge = badgeId.trim().toUpperCase();
  const trimmedPin = pin.trim();

  if (!normalizedBadge) {
    return { success: false, error: "CAC/PIV Badge ID is required." };
  }
  if (!trimmedPin) {
    return { success: false, error: "4-digit CAC PIN is required." };
  }

  const user = db.users.find(
    (u) => u.badge_id.toUpperCase() === normalizedBadge && u.is_active
  );
  if (!user) {
    return {
      success: false,
      error: `Unrecognized or revoked CAC Badge "${normalizedBadge}".`,
    };
  }

  const hashedAttempt = sha256Hex(trimmedPin);
  if (hashedAttempt !== user.pin_hash) {
    appendAuditRecordInternal({
      actor: user,
      action: "AUTH_PIN_FAILED",
      entity_table: "users",
      entity_id: user.id,
      severity: "WARNING",
      details: `Failed CAC PIN authentication attempt for ${user.badge_id}.`,
    });
    return {
      success: false,
      error: "Invalid CAC PIN. Use demo PIN 2026 or the Quick Demo Role Switcher.",
    };
  }

  user.last_login_at = new Date().toISOString();
  appendAuditRecordInternal({
    actor: user,
    action: "AUTH_CAC_LOGIN",
    entity_table: "users",
    entity_id: user.id,
    severity: "INFO",
    details: `CAC/PIV session verified for ${user.full_name} (${user.role}).`,
  });

  return { success: true, user: toSafeUser(user) };
}

export async function switchDemoRole(role: UserRole): Promise<AuthResult> {
  const db = getMockDb();
  const user = db.users.find((u) => u.role === role && u.is_active);
  if (!user) {
    return { success: false, error: `No active demo account for role ${role}.` };
  }

  user.last_login_at = new Date().toISOString();
  appendAuditRecordInternal({
    actor: user,
    action: "AUTH_ROLE_SWITCH",
    entity_table: "users",
    entity_id: user.id,
    severity: "INFO",
    details: `Demo session switched to ${user.badge_id} (${user.role}).`,
  });

  return { success: true, user: toSafeUser(user) };
}

export async function resetDemoDatabase(): Promise<void> {
  resetMockDb();
}

export async function resetDemoEnvironment(): Promise<void> {
  await resetDemoDatabase();
}

// ----------------------------------------------------------------------------
// Core 12-Table Typed Read Services (Future Supabase Query Wrappers)
// ----------------------------------------------------------------------------

export async function listPartners(): Promise<PartnerRecord[]> {
  return cloneData(getMockDb().partners);
}

export async function listContracts(): Promise<ContractRecord[]> {
  return cloneData(getMockDb().contracts);
}

export async function listBlueprints(): Promise<BlueprintRecord[]> {
  return cloneData(getMockDb().blueprints);
}

export async function listBallisticSimulations(): Promise<BallisticSimulationRecord[]> {
  return cloneData(getMockDb().ballistic_simulations);
}

export async function listInventoryItems(): Promise<InventoryItemRecord[]> {
  return cloneData(getMockDb().inventory_items);
}

export async function listEquipmentAssets(): Promise<EquipmentAssetRecord[]> {
  return cloneData(getMockDb().equipment_assets);
}

export async function listProductionBatches(): Promise<ProductionBatchRecord[]> {
  return cloneData(getMockDb().production_batches);
}

export async function listBatchBomUsage(): Promise<BatchBomUsageRecord[]> {
  return cloneData(getMockDb().batch_bom_usage);
}

export async function listLiveFireTests(): Promise<LiveFireTestRecord[]> {
  return cloneData(getMockDb().live_fire_tests);
}

export async function listItarDispatches(): Promise<ItarDispatchRecord[]> {
  return cloneData(getMockDb().itar_dispatches);
}

export async function listAuditLogs(): Promise<AuditLogRecord[]> {
  return cloneData([...getMockDb().audit_logs].reverse());
}

export async function getInfrastructureHealth(): Promise<InfrastructureNodeHealth[]> {
  const db = getMockDb();
  const cncAssets = db.equipment_assets.filter((e) => e.asset_type === "CNC_MILL");
  const busyCnc = cncAssets.filter((e) => e.status === "BUSY").length;
  const avgCncUtil =
    cncAssets.length > 0
      ? Math.round(
          cncAssets.reduce((sum, e) => sum + e.utilization_pct, 0) /
            cncAssets.length
        )
      : 20;

  return INFRASTRUCTURE_HEALTH_SEED.map((node) => {
    if (node.id === "infra-scada") {
      const scadaLoad = Math.max(18, avgCncUtil);
      return {
        ...node,
        status: busyCnc >= 2 || scadaLoad >= 75 ? "WARNING" : "ONLINE",
        metric_value: `${scadaLoad}% / ${busyCnc} CNC Active`,
        load_pct: scadaLoad,
      };
    }
    return cloneData(node);
  });
}

// ----------------------------------------------------------------------------
// Composite Dashboard Aggregator
// ----------------------------------------------------------------------------

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const db = getMockDb();
  const partnerMap = new Map(db.partners.map((p) => [p.id, p]));
  const contractRows = buildContractPipelineRows();

  const totalPipelineValue = db.contracts.reduce(
    (sum, c) => sum + c.contract_value_usd,
    0
  );

  const activeBatches = db.production_batches.filter(
    (b) => b.status === "IN_PROGRESS" || b.status === "QUEUED"
  );
  const busyCncCount = db.equipment_assets.filter(
    (e) => e.asset_type === "CNC_MILL" && e.status === "BUSY"
  ).length;

  const totalTests = db.live_fire_tests.length;
  const passedTests = db.live_fire_tests.filter((t) => t.as9100_pass).length;
  const passRatePct =
    totalTests > 0 ? Math.round((passedTests / totalTests) * 1000) / 10 : 0;

  const pendingItar = db.itar_dispatches.filter(
    (d) =>
      d.clearance_status === "PENDING_REVIEW" ||
      d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
  );
  const itarHolds = db.itar_dispatches.filter(
    (d) => d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
  ).length;

  const metrics: DashboardMetrics = {
    total_pipeline_value_usd: totalPipelineValue,
    total_contracts_count: db.contracts.length,
    active_cnc_batches_count: activeBatches.length,
    total_cnc_units_busy: busyCncCount,
    as9100_pass_rate_pct: passRatePct,
    as9100_passed_count: passedTests,
    as9100_total_tests: totalTests,
    pending_itar_clearances_count: pendingItar.length,
    itar_holds_count: itarHolds,
  };

  const alerts: OperationalAlert[] = [];

  for (const item of db.inventory_items) {
    if (item.quantity_on_hand <= item.reorder_level) {
      alerts.push({
        id: `alert-inv-${item.id}`,
        severity: "WARNING",
        code: "ERP-STOCK-LOW",
        title: `${item.item_name} at or below reorder threshold`,
        description: `${item.quantity_on_hand} ${item.unit_of_measure} on hand vs ${item.reorder_level} ${item.unit_of_measure} minimum (${item.storage_vault}).`,
        target_route: "/manufacturing",
        action_label: "Inspect BOM Stock",
      });
    }
  }

  for (const dispatch of db.itar_dispatches) {
    if (dispatch.clearance_status === "HOLD_UNVERIFIED_PARTNER") {
      const partner = partnerMap.get(dispatch.partner_id);
      alerts.push({
        id: `alert-itar-${dispatch.id}`,
        severity: "CRITICAL",
        code: "ITAR-HOLD-DDTC",
        title: `ITAR Hold — ${partner?.organization_name ?? "Partner"} unverified`,
        description: `Dispatch ${dispatch.dispatch_code} is blocked until DDTC registration is verified by an ITAR Compliance Officer.`,
        target_route: "/itar-compliance",
        action_label: "Review ITAR Gate",
      });
    }
  }

  const infrastructure = await getInfrastructureHealth();

  return {
    metrics,
    contracts: contractRows,
    infrastructure,
    equipment: cloneData(db.equipment_assets),
    alerts,
    recent_audits: cloneData([...db.audit_logs].reverse().slice(0, 5)),
  };
}

// ----------------------------------------------------------------------------
// BP1 — Defense Contracts & Partners Services (/contracts)
// ----------------------------------------------------------------------------

export async function getContractsModuleData(): Promise<ContractsModuleData> {
  const db = getMockDb();
  const contracts = buildContractPipelineRows();

  const partners: PartnerDirectoryRow[] = db.partners.map((partner) => {
    const partnerContracts = db.contracts.filter(
      (c) => c.partner_id === partner.id
    );
    return {
      partner: cloneData(partner),
      contract_count: partnerContracts.length,
      total_value_usd: partnerContracts.reduce(
        (sum, c) => sum + c.contract_value_usd,
        0
      ),
    };
  });

  return { contracts, partners };
}

export async function registerPartner(
  actorBadgeId: string,
  input: RegisterPartnerInput
): Promise<ServiceResult<PartnerRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["CONTRACTING_DIRECTOR"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const orgName = input.organization_name.trim();
  const cage = input.cage_code.trim().toUpperCase();
  const officer = input.contact_officer.trim();
  const email = input.contact_email.trim();
  const country = input.country_code.trim().toUpperCase() || "US";

  if (!orgName || cage.length < 4 || !officer || !email) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Organization name, CAGE code (4–5 chars), contact officer, and email are required.",
    };
  }

  const db = getMockDb();
  if (db.partners.some((p) => p.cage_code.toUpperCase() === cage)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: `Partner with CAGE code "${cage}" already exists in the registry.`,
    };
  }

  const record: PartnerRecord = {
    id: `prt-${String(db.partners.length + 1).padStart(3, "0")}`,
    organization_name: orgName,
    cage_code: cage,
    partner_type: input.partner_type,
    itar_verified: false,
    ddtc_registration_code: input.ddtc_registration_code?.trim() || null,
    contact_officer: officer,
    contact_email: email,
    country_code: country,
    created_at: new Date().toISOString(),
  };

  db.partners.push(record);
  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "PARTNER_REGISTERED",
    entity_table: "partners",
    entity_id: record.id,
    severity: "INFO",
    details: `Registered defense partner ${record.organization_name} (CAGE ${record.cage_code}, ITAR verification pending).`,
    ip_source: "SIPR-10.42.1.11",
  });

  return { ok: true, data: cloneData(record), audit_id: audit.id };
}

export async function togglePartnerItarVerification(
  actorBadgeId: string,
  partnerId: string,
  verify: boolean,
  ddtcCode?: string
): Promise<ServiceResult<PartnerRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["ITAR_OFFICER"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const partner = db.partners.find((p) => p.id === partnerId);
  if (!partner) {
    return { ok: false, code: "NOT_FOUND", error: "Partner record not found." };
  }

  partner.itar_verified = verify;
  if (verify) {
    partner.ddtc_registration_code =
      ddtcCode?.trim() ||
      partner.ddtc_registration_code ||
      `DDTC-2026-${partner.cage_code}`;
    for (const dispatch of db.itar_dispatches) {
      if (
        dispatch.partner_id === partner.id &&
        dispatch.clearance_status === "HOLD_UNVERIFIED_PARTNER"
      ) {
        dispatch.clearance_status = "PENDING_REVIEW";
      }
    }
  } else {
    for (const dispatch of db.itar_dispatches) {
      if (
        dispatch.partner_id === partner.id &&
        dispatch.clearance_status === "PENDING_REVIEW"
      ) {
        dispatch.clearance_status = "HOLD_UNVERIFIED_PARTNER";
      }
    }
  }

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: verify ? "PARTNER_ITAR_VERIFIED" : "PARTNER_ITAR_REVOKED",
    entity_table: "partners",
    entity_id: partner.id,
    severity: verify ? "INFO" : "CRITICAL",
    details: verify
      ? `Verified DDTC/ITAR standing for ${partner.organization_name} (${partner.ddtc_registration_code}).`
      : `Revoked ITAR verification for ${partner.organization_name}; pending dispatches placed on HOLD.`,
    ip_source: "VAULT-10.42.9.2",
  });

  return { ok: true, data: cloneData(partner), audit_id: audit.id };
}

export async function submitNewBid(
  actorBadgeId: string,
  input: SubmitBidInput
): Promise<ServiceResult<ContractRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["CONTRACTING_DIRECTOR"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contractNumber = input.contract_number.trim().toUpperCase();
  const title = input.title.trim();
  const partner = db.partners.find((p) => p.id === input.partner_id);

  if (!contractNumber || !title) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Contract number and program title are required.",
    };
  }
  if (!partner) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected defense partner was not found.",
    };
  }
  if (input.contract_value_usd <= 0 || input.quantity_units <= 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Contract value and unit quantity must be greater than zero.",
    };
  }
  if (
    db.contracts.some(
      (c) => c.contract_number.toUpperCase() === contractNumber
    )
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: `Contract number "${contractNumber}" already exists.`,
    };
  }

  const now = new Date().toISOString();
  const record: ContractRecord = {
    id: `ctr-${String(db.contracts.length + 1).padStart(3, "0")}`,
    contract_number: contractNumber,
    title,
    partner_id: partner.id,
    assigned_director_id: auth.actor.id,
    stage: "BID_SUBMITTED",
    contract_value_usd: Math.round(input.contract_value_usd),
    quantity_units: Math.round(input.quantity_units),
    classification: input.classification,
    itar_controlled: input.itar_controlled,
    target_delivery_date: input.target_delivery_date || "2027-06-30",
    awarded_at: null,
    created_at: now,
    updated_at: now,
  };

  db.contracts.unshift(record);
  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CONTRACT_BID_SUBMITTED",
    entity_table: "contracts",
    entity_id: record.id,
    severity: partner.itar_verified ? "INFO" : "WARNING",
    details: `Submitted bid ${record.contract_number} for ${partner.organization_name} ($${record.contract_value_usd.toLocaleString()})${partner.itar_verified ? "" : " [Partner ITAR Unverified]"}.`,
    ip_source: "SIPR-10.42.1.11",
  });

  return { ok: true, data: cloneData(record), audit_id: audit.id };
}

export async function awardContract(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["CONTRACTING_DIRECTOR"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contract = db.contracts.find((c) => c.id === contractId);
  if (!contract) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }

  const gate = assertStageGateTransition(
    contract,
    "BID_SUBMITTED",
    "CONTRACT_AWARDED"
  );
  if (!gate.ok) {
    return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
  }

  const partner = db.partners.find((p) => p.id === contract.partner_id);
  const now = new Date().toISOString();
  contract.stage = "CONTRACT_AWARDED";
  contract.awarded_at = now;
  contract.updated_at = now;

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CONTRACT_AWARDED",
    entity_table: "contracts",
    entity_id: contract.id,
    severity: partner?.itar_verified ? "INFO" : "WARNING",
    details: `Awarded ${contract.contract_number} (${partner?.organization_name ?? "Partner"}) — unlocked BP2 Weapons R&D.${partner?.itar_verified === false ? " ITAR dispatch remains blocked pending DDTC verification." : ""}`,
    ip_source: "SIPR-10.42.1.11",
  });

  return { ok: true, data: cloneData(contract), audit_id: audit.id };
}

// ----------------------------------------------------------------------------
// BP2 — Weapons R&D, Blueprint Vault & Ballistic Simulator (/engineering)
// ----------------------------------------------------------------------------

export async function getEngineeringModuleData(): Promise<EngineeringModuleData> {
  const db = getMockDb();
  const allRows = buildContractPipelineRows();
  const eligible = allRows.filter(
    (row) => row.contract.stage !== "BID_SUBMITTED"
  );
  const cadAssets = db.equipment_assets.filter(
    (e) => e.asset_type === "AIRGAPPED_CAD" || e.asset_type === "COMPUTE_BLADE"
  );

  return {
    eligible_contracts: eligible,
    blueprints: cloneData(db.blueprints),
    simulations: cloneData([...db.ballistic_simulations].reverse()),
    cad_assets: cloneData(cadAssets),
  };
}

export async function registerBlueprint(
  actorBadgeId: string,
  input: RegisterBlueprintInput
): Promise<ServiceResult<BlueprintRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["LEAD_ENGINEER"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contract = db.contracts.find((c) => c.id === input.contract_id);
  if (!contract) {
    return { ok: false, code: "NOT_FOUND", error: "Target contract not found." };
  }
  if (contract.stage === "BID_SUBMITTED") {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Contract ${contract.contract_number} must be CONTRACT_AWARDED before engineering blueprints can be registered.`,
    };
  }
  if (contract.stage === "ITAR_DISPATCHED") {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Contract ${contract.contract_number} is sealed at ITAR_DISPATCHED and cannot accept new blueprints.`,
    };
  }

  const code = input.blueprint_code.trim().toUpperCase();
  const title = input.title.trim();
  const revision = input.revision.trim().toUpperCase() || "REV-1.0";
  const materialSpec = input.material_spec.trim();

  if (!code || !title || !materialSpec) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Blueprint code, title, and material specification are required.",
    };
  }
  if (input.caliber_mm <= 0 || input.mass_grams <= 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Caliber (mm) and mass (grams) must be positive values.",
    };
  }

  const now = new Date().toISOString();
  const checksumSource =
    input.file_hash_payload && input.file_hash_payload.length > 0
      ? `${code}|${revision}|${input.file_hash_payload}`
      : `${code}|${revision}|${title}|${input.caliber_mm}|${input.mass_grams}|${now}`;

  const record: BlueprintRecord = {
    id: `blp-${String(db.blueprints.length + 1).padStart(3, "0")}`,
    contract_id: contract.id,
    blueprint_code: code,
    title,
    revision,
    cad_format: input.cad_format,
    caliber_mm: input.caliber_mm,
    mass_grams: input.mass_grams,
    material_spec: materialSpec,
    authored_by: auth.actor.id,
    verification_status: "DRAFT",
    sha256_checksum: sha256Hex(checksumSource),
    file_url: input.file_url,
    created_at: now,
  };

  db.blueprints.push(record);
  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "BLUEPRINT_REGISTERED",
    entity_table: "blueprints",
    entity_id: record.id,
    severity: "INFO",
    details: `Registered classified blueprint ${record.blueprint_code} (${record.revision}) for ${contract.contract_number} [SHA256:${record.sha256_checksum.slice(0, 12)}].`,
    ip_source: "SIPR-10.42.2.24",
  });

  return { ok: true, data: cloneData(record), audit_id: audit.id };
}

export async function saveBallisticSimulation(
  actorBadgeId: string,
  input: SaveSimulationInput
): Promise<ServiceResult<BallisticSimulationRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["LEAD_ENGINEER"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const blueprint = db.blueprints.find((b) => b.id === input.blueprint_id);
  if (!blueprint) {
    return { ok: false, code: "NOT_FOUND", error: "Selected blueprint not found." };
  }

  const contract = db.contracts.find((c) => c.id === blueprint.contract_id);
  if (contract?.stage === "ITAR_DISPATCHED") {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Contract ${contract.contract_number} is sealed at ITAR_DISPATCHED.`,
    };
  }

  const cadAsset =
    db.equipment_assets.find((e) => e.id === input.equipment_asset_id) ??
    db.equipment_assets.find((e) => e.asset_type === "AIRGAPPED_CAD") ??
    db.equipment_assets[0];

  const sim = computeBallisticSimulation({
    muzzle_velocity_mps: input.muzzle_velocity_mps,
    projectile_mass_g: input.projectile_mass_g,
    launch_angle_deg: input.launch_angle_deg,
    drag_coefficient: input.drag_coefficient,
  });

  const now = new Date().toISOString();
  const record: BallisticSimulationRecord = {
    id: `sim-${String(db.ballistic_simulations.length + 1).padStart(3, "0")}`,
    blueprint_id: blueprint.id,
    equipment_asset_id: cadAsset.id,
    run_by: auth.actor.id,
    muzzle_velocity_mps: input.muzzle_velocity_mps,
    projectile_mass_g: input.projectile_mass_g,
    launch_angle_deg: input.launch_angle_deg,
    chamber_pressure_mpa: sim.chamber_pressure_mpa,
    effective_range_m: sim.effective_range_m,
    apex_height_m: sim.apex_height_m,
    muzzle_energy_j: sim.muzzle_energy_j,
    drag_coefficient: input.drag_coefficient,
    structural_stress_factor: sim.structural_stress_factor,
    passed_threshold: sim.passed_threshold,
    telemetry_points_json: sim.points,
    simulated_at: now,
  };

  db.ballistic_simulations.push(record);
  if (blueprint.verification_status === "DRAFT") {
    blueprint.verification_status = sim.passed_threshold
      ? "VERIFIED"
      : "SIMULATING";
  } else if (sim.passed_threshold) {
    blueprint.verification_status = "VERIFIED";
  }

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: sim.passed_threshold
      ? "BALLISTIC_SIM_PASSED"
      : "BALLISTIC_SIM_FAILED",
    entity_table: "ballistic_simulations",
    entity_id: record.id,
    severity: sim.passed_threshold ? "INFO" : "WARNING",
    details: `Saved simulation ${record.id} for ${blueprint.blueprint_code}: ${record.effective_range_m}m range, ${record.chamber_pressure_mpa} MPa, stress ${record.structural_stress_factor.toFixed(2)} (${sim.passed_threshold ? "PASS" : "FAIL"}).`,
    ip_source: "SIPR-10.42.2.24",
  });

  return { ok: true, data: cloneData(record), audit_id: audit.id };
}

export async function verifyDesignAndUnlockFabrication(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["LEAD_ENGINEER"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contract = db.contracts.find((c) => c.id === contractId);
  if (!contract) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }

  const gate = assertStageGateTransition(
    contract,
    "CONTRACT_AWARDED",
    "DESIGN_VERIFIED"
  );
  if (!gate.ok) {
    return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
  }

  const contractBlueprints = db.blueprints.filter(
    (b) => b.contract_id === contract.id
  );
  if (contractBlueprints.length === 0) {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error:
        "Design verification blocked: at least one classified blueprint must be registered first.",
    };
  }

  const blueprintIds = new Set(contractBlueprints.map((b) => b.id));
  const passingSims = db.ballistic_simulations.filter(
    (s) => blueprintIds.has(s.blueprint_id) && s.passed_threshold
  );
  if (passingSims.length === 0) {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error:
        "Design verification blocked: at least one saved ballistic simulation with PASS threshold (stress <= 1.00) is required.",
    };
  }

  const passingBlueprintIds = new Set(passingSims.map((s) => s.blueprint_id));
  for (const bp of contractBlueprints) {
    if (passingBlueprintIds.has(bp.id)) {
      bp.verification_status = "VERIFIED";
    }
  }

  contract.stage = "DESIGN_VERIFIED";
  contract.updated_at = new Date().toISOString();

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CONTRACT_DESIGN_VERIFIED",
    entity_table: "contracts",
    entity_id: contract.id,
    severity: "INFO",
    details: `Signed off BP2 Design Verification for ${contract.contract_number} (${contractBlueprints.length} blueprint(s), ${passingSims.length} passing sim(s)) — unlocked BP3 Manufacturing.`,
    ip_source: "SIPR-10.42.2.24",
  });

  return { ok: true, data: cloneData(contract), audit_id: audit.id };
}

// ----------------------------------------------------------------------------
// BP3 — Defense ERP, Production Batches, BOM & Equipment (/manufacturing)
// ----------------------------------------------------------------------------

export async function getManufacturingModuleData(): Promise<ManufacturingModuleData> {
  const db = getMockDb();
  const contractMap = new Map(db.contracts.map((c) => [c.id, c]));
  const partnerMap = new Map(db.partners.map((p) => [p.id, p]));
  const blueprintMap = new Map(db.blueprints.map((b) => [b.id, b]));
  const equipmentMap = new Map(db.equipment_assets.map((e) => [e.id, e]));
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const inventoryMap = new Map(db.inventory_items.map((i) => [i.id, i]));

  const batches: ProductionBatchView[] = [...db.production_batches]
    .reverse()
    .map((batch) => {
      const contract = contractMap.get(batch.contract_id);
      const blueprint = blueprintMap.get(batch.blueprint_id);
      const equipment = equipmentMap.get(batch.equipment_asset_id);
      const operator = userMap.get(batch.operator_id);
      const bomAllocations: BatchBomAllocationView[] = db.batch_bom_usage
        .filter((u) => u.batch_id === batch.id)
        .map((usage) => {
          const item = inventoryMap.get(usage.inventory_item_id);
          return {
            usage: cloneData(usage),
            item_name: item?.item_name ?? "Unknown Material",
            sku: item?.sku ?? "N/A",
            unit_of_measure: item?.unit_of_measure ?? "units",
          };
        });

      return {
        batch: cloneData(batch),
        contract_number: contract?.contract_number ?? batch.contract_id,
        contract_title: contract?.title ?? "Defense Contract",
        contract_stage: contract?.stage ?? "DESIGN_VERIFIED",
        blueprint_code: blueprint?.blueprint_code ?? batch.blueprint_id,
        equipment_code: equipment?.asset_code ?? batch.equipment_asset_id,
        equipment_name: equipment?.asset_name ?? "Plant Asset",
        operator_name: operator?.full_name ?? "MFG Operator",
        bom_allocations: bomAllocations,
      };
    });

  const design_verified_contracts: ManufacturingContractSummary[] = db.contracts
    .filter((c) => c.stage === "DESIGN_VERIFIED")
    .map((contract) => {
      const partner = partnerMap.get(contract.partner_id);
      if (!partner) {
        throw new Error(`Missing partner ${contract.partner_id}`);
      }
      const contractBatches = db.production_batches.filter(
        (b) => b.contract_id === contract.id
      );
      const completedCount = contractBatches.filter(
        (b) => b.status === "COMPLETED"
      ).length;
      const inProgressCount = contractBatches.filter(
        (b) => b.status === "IN_PROGRESS"
      ).length;
      const queuedCount = contractBatches.filter(
        (b) => b.status === "QUEUED"
      ).length;

      const blueprints = db.blueprints.filter(
        (b) => b.contract_id === contract.id
      );

      return {
        contract: cloneData(contract),
        partner: cloneData(partner),
        verified_blueprints: cloneData(blueprints),
        completed_batches_count: completedCount,
        in_progress_batches_count: inProgressCount,
        queued_batches_count: queuedCount,
        can_mark_fabricated: completedCount >= 1 && inProgressCount === 0,
      };
    });

  return {
    batches,
    design_verified_contracts,
    inventory: cloneData(db.inventory_items),
    equipment: cloneData(db.equipment_assets),
  };
}

export async function launchProductionBatch(
  actorBadgeId: string,
  input: LaunchBatchInput
): Promise<ServiceResult<ProductionBatchRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contract = db.contracts.find((c) => c.id === input.contract_id);
  if (!contract) {
    return { ok: false, code: "NOT_FOUND", error: "Selected contract not found." };
  }
  if (contract.stage !== "DESIGN_VERIFIED") {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Production batches can only be launched for DESIGN_VERIFIED contracts (${contract.contract_number} is at ${contract.stage}).`,
    };
  }

  const blueprint = db.blueprints.find(
    (b) => b.id === input.blueprint_id && b.contract_id === contract.id
  );
  if (!blueprint) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Selected blueprint does not belong to the chosen contract.",
    };
  }

  const asset = db.equipment_assets.find(
    (e) => e.id === input.equipment_asset_id
  );
  if (!asset) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected manufacturing equipment asset not found.",
    };
  }
  if (asset.status !== "ONLINE") {
    return {
      ok: false,
      code: "EQUIPMENT_UNAVAILABLE",
      error: `Equipment ${asset.asset_code} is currently ${asset.status}. Select an ONLINE asset.`,
    };
  }

  if (!Number.isFinite(input.target_quantity) || input.target_quantity <= 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Target batch quantity must be greater than zero.",
    };
  }

  const validAllocations = input.bom_allocations.filter(
    (a) => a.inventory_item_id && a.quantity_allocated > 0
  );
  if (validAllocations.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Allocate at least one Ordnance BOM material item before launching a batch.",
    };
  }

  // Aggregate requested totals per SKU so duplicate selections cannot bypass CHECK >= 0
  const requestedByItem = new Map<string, number>();
  for (const alloc of validAllocations) {
    requestedByItem.set(
      alloc.inventory_item_id,
      (requestedByItem.get(alloc.inventory_item_id) ?? 0) +
        alloc.quantity_allocated
    );
  }

  // ATOMIC PRE-VALIDATION (Zero partial mutations if any SKU violates quantity_on_hand >= 0)
  for (const [itemId, requestedQty] of requestedByItem.entries()) {
    const inv = db.inventory_items.find((i) => i.id === itemId);
    if (!inv) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: `Inventory item "${itemId}" not found.`,
      };
    }
    if (requestedQty > inv.quantity_on_hand) {
      return {
        ok: false,
        code: "INSUFFICIENT_STOCK",
        error: `Insufficient BOM stock for ${inv.item_name} (${inv.sku}): requested ${requestedQty} ${inv.unit_of_measure}, only ${inv.quantity_on_hand} ${inv.unit_of_measure} on hand. Transaction aborted (CHECK quantity_on_hand >= 0).`,
      };
    }
  }

  // Commit atomic stock deductions + batch + BOM usage + equipment BUSY state
  const now = new Date().toISOString();
  const batchNum = String(db.production_batches.length + 1).padStart(3, "0");
  const contractSuffix = contract.contract_number.slice(-4);
  const batchRecord: ProductionBatchRecord = {
    id: `bat-${batchNum}`,
    batch_code: `LOT-2026-${contractSuffix}-${batchNum}`,
    contract_id: contract.id,
    blueprint_id: blueprint.id,
    equipment_asset_id: asset.id,
    operator_id: auth.actor.id,
    target_quantity: Math.round(input.target_quantity),
    completed_quantity: 0,
    defect_count: 0,
    status: "IN_PROGRESS",
    scada_spindle_rpm: 13650,
    scada_temp_c: 51.4,
    started_at: now,
    completed_at: null,
  };

  db.production_batches.push(batchRecord);

  const newlyLowItems: InventoryItemRecord[] = [];
  for (const [itemId, requestedQty] of requestedByItem.entries()) {
    const inv = db.inventory_items.find((i) => i.id === itemId)!;
    const wasAbove = inv.quantity_on_hand > inv.reorder_level;
    inv.quantity_on_hand = Math.round((inv.quantity_on_hand - requestedQty) * 100) / 100;
    inv.updated_at = now;
    if (wasAbove && inv.quantity_on_hand <= inv.reorder_level) {
      newlyLowItems.push(inv);
    }

    const usageRecord: BatchBomUsageRecord = {
      id: `bom-${String(db.batch_bom_usage.length + 1).padStart(3, "0")}`,
      batch_id: batchRecord.id,
      inventory_item_id: inv.id,
      quantity_allocated: requestedQty,
      quantity_consumed: 0,
      deducted_at: now,
    };
    db.batch_bom_usage.push(usageRecord);
  }

  asset.status = "BUSY";
  asset.utilization_pct = 85;

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CNC_BATCH_LAUNCHED",
    entity_table: "production_batches",
    entity_id: batchRecord.id,
    severity: "INFO",
    details: `Launched ${batchRecord.batch_code} (${batchRecord.target_quantity} units for ${contract.contract_number}) on ${asset.asset_code} with ${requestedByItem.size} BOM deduction(s).`,
    ip_source: "SCADA-172.16.4.8",
  });

  for (const low of newlyLowItems) {
    appendAuditRecordInternal({
      actor: auth.actor,
      action: "INVENTORY_LOW_STOCK_ALERT",
      entity_table: "inventory_items",
      entity_id: low.id,
      severity: "WARNING",
      details: `${low.item_name} dropped to ${low.quantity_on_hand} ${low.unit_of_measure} (reorder threshold: ${low.reorder_level} ${low.unit_of_measure}).`,
      ip_source: "SCADA-172.16.4.8",
    });
  }

  return { ok: true, data: cloneData(batchRecord), audit_id: audit.id };
}

export async function advanceBatchMachining(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const batch = db.production_batches.find((b) => b.id === batchId);
  if (!batch) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  if (batch.status !== "IN_PROGRESS") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: `Only IN_PROGRESS batches can advance machining (current status: ${batch.status}).`,
    };
  }

  const increment = Math.max(1, Math.ceil(batch.target_quantity * 0.25));
  batch.completed_quantity = Math.min(
    batch.target_quantity,
    batch.completed_quantity + increment
  );
  batch.scada_spindle_rpm = 13800 + (batch.completed_quantity % 600);
  batch.scada_temp_c =
    Math.round((50.5 + (batch.completed_quantity / batch.target_quantity) * 7.2) * 10) /
    10;

  const progressRatio = batch.completed_quantity / batch.target_quantity;
  for (const usage of db.batch_bom_usage) {
    if (usage.batch_id === batch.id) {
      usage.quantity_consumed = Math.round(usage.quantity_allocated * progressRatio);
    }
  }

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CNC_BATCH_PROGRESS",
    entity_table: "production_batches",
    entity_id: batch.id,
    severity: "INFO",
    details: `Advanced ${batch.batch_code} machining to ${batch.completed_quantity}/${batch.target_quantity} units (${Math.round(progressRatio * 100)}%).`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(batch), audit_id: audit.id };
}

export async function logBatchDefect(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const batch = db.production_batches.find((b) => b.id === batchId);
  if (!batch) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  if (batch.status === "COMPLETED") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Cannot log machining defects on an already completed batch.",
    };
  }

  batch.defect_count += 1;
  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CNC_BATCH_DEFECT_LOGGED",
    entity_table: "production_batches",
    entity_id: batch.id,
    severity: "WARNING",
    details: `Logged dimensional tolerance defect #${batch.defect_count} on ${batch.batch_code}.`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(batch), audit_id: audit.id };
}

export async function setBatchStatus(
  actorBadgeId: string,
  batchId: string,
  nextStatus: Extract<ProductionBatchStatus, "IN_PROGRESS" | "HALTED">
): Promise<ServiceResult<ProductionBatchRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const batch = db.production_batches.find((b) => b.id === batchId);
  if (!batch) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  if (batch.status === "COMPLETED") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Completed batches cannot be reopened.",
    };
  }

  const asset = db.equipment_assets.find(
    (e) => e.id === batch.equipment_asset_id
  );
  if (nextStatus === "IN_PROGRESS") {
    if (asset && asset.status !== "ONLINE" && batch.status !== "IN_PROGRESS") {
      return {
        ok: false,
        code: "EQUIPMENT_UNAVAILABLE",
        error: `Assigned asset ${asset.asset_code} is currently ${asset.status}. Free it or clear maintenance before starting ${batch.batch_code}.`,
      };
    }
    batch.status = "IN_PROGRESS";
    batch.started_at = batch.started_at ?? new Date().toISOString();
    batch.scada_spindle_rpm = batch.scada_spindle_rpm ?? 13400;
    batch.scada_temp_c = batch.scada_temp_c ?? 50.8;
  } else {
    batch.status = "HALTED";
    batch.scada_spindle_rpm = 0;
    batch.scada_temp_c = 28.4;
  }

  syncEquipmentUtilizationForAsset(batch.equipment_asset_id);

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: nextStatus === "HALTED" ? "CNC_BATCH_HALTED" : "CNC_BATCH_RESUMED",
    entity_table: "production_batches",
    entity_id: batch.id,
    severity: nextStatus === "HALTED" ? "WARNING" : "INFO",
    details: `${nextStatus === "HALTED" ? "Halted" : "Started/Resumed"} batch ${batch.batch_code} on ${asset?.asset_code ?? batch.equipment_asset_id}.`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(batch), audit_id: audit.id };
}

export async function completeProductionBatch(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const batch = db.production_batches.find((b) => b.id === batchId);
  if (!batch) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  if (batch.status === "COMPLETED") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: `Batch ${batch.batch_code} is already marked COMPLETED.`,
    };
  }

  const now = new Date().toISOString();
  batch.status = "COMPLETED";
  batch.completed_quantity = batch.target_quantity;
  batch.scada_spindle_rpm = null;
  batch.scada_temp_c = null;
  batch.started_at = batch.started_at ?? now;
  batch.completed_at = now;

  for (const usage of db.batch_bom_usage) {
    if (usage.batch_id === batch.id) {
      usage.quantity_consumed = usage.quantity_allocated;
    }
  }

  syncEquipmentUtilizationForAsset(batch.equipment_asset_id);

  const asset = db.equipment_assets.find(
    (e) => e.id === batch.equipment_asset_id
  );
  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CNC_BATCH_COMPLETED",
    entity_table: "production_batches",
    entity_id: batch.id,
    severity: "INFO",
    details: `Completed batch ${batch.batch_code} (${batch.completed_quantity}/${batch.target_quantity} units, ${batch.defect_count} defects); released ${asset?.asset_code ?? batch.equipment_asset_id} to ONLINE.`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(batch), audit_id: audit.id };
}

export async function markContractFabricated(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const contract = db.contracts.find((c) => c.id === contractId);
  if (!contract) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }

  const gate = assertStageGateTransition(
    contract,
    "DESIGN_VERIFIED",
    "FABRICATED"
  );
  if (!gate.ok) {
    return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
  }

  const contractBatches = db.production_batches.filter(
    (b) => b.contract_id === contract.id
  );
  const completedCount = contractBatches.filter(
    (b) => b.status === "COMPLETED"
  ).length;
  const inProgressCount = contractBatches.filter(
    (b) => b.status === "IN_PROGRESS"
  ).length;

  if (completedCount === 0) {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Cannot mark ${contract.contract_number} fabricated: complete at least one CNC production batch first.`,
    };
  }
  if (inProgressCount > 0) {
    return {
      ok: false,
      code: "STAGE_GATE_VIOLATION",
      error: `Cannot mark ${contract.contract_number} fabricated while ${inProgressCount} CNC batch(es) are still IN_PROGRESS.`,
    };
  }

  contract.stage = "FABRICATED";
  contract.updated_at = new Date().toISOString();

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "CONTRACT_FABRICATED",
    entity_table: "contracts",
    entity_id: contract.id,
    severity: "INFO",
    details: `Advanced ${contract.contract_number} to FABRICATED (${completedCount} completed lot(s)) — unlocked BP4 Live-Fire AS9100 QA.`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(contract), audit_id: audit.id };
}

export async function restockInventoryItem(
  actorBadgeId: string,
  input: RestockMaterialInput
): Promise<ServiceResult<InventoryItemRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  if (!Number.isFinite(input.add_quantity) || input.add_quantity <= 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Restock quantity must be a positive number.",
    };
  }

  const db = getMockDb();
  const item = db.inventory_items.find((i) => i.id === input.inventory_item_id);
  if (!item) {
    return { ok: false, code: "NOT_FOUND", error: "Inventory item not found." };
  }

  item.quantity_on_hand =
    Math.round((item.quantity_on_hand + input.add_quantity) * 100) / 100;
  if (input.lot_number?.trim()) {
    item.lot_number = input.lot_number.trim().toUpperCase();
  }
  item.updated_at = new Date().toISOString();

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "INVENTORY_RESTOCKED",
    entity_table: "inventory_items",
    entity_id: item.id,
    severity: "INFO",
    details: `Replenished ${item.item_name} (${item.sku}) by +${input.add_quantity} ${item.unit_of_measure} → new balance ${item.quantity_on_hand} ${item.unit_of_measure} (Lot ${item.lot_number}).`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(item), audit_id: audit.id };
}

export async function toggleEquipmentMaintenance(
  actorBadgeId: string,
  assetId: string
): Promise<ServiceResult<EquipmentAssetRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const asset = db.equipment_assets.find((e) => e.id === assetId);
  if (!asset) {
    return { ok: false, code: "NOT_FOUND", error: "Equipment asset not found." };
  }
  if (asset.status === "BUSY") {
    return {
      ok: false,
      code: "EQUIPMENT_UNAVAILABLE",
      error: `Cannot toggle maintenance on ${asset.asset_code} while BUSY on an active CNC batch. Halt or complete the batch first.`,
    };
  }

  if (asset.status === "MAINTENANCE") {
    asset.status = "ONLINE";
    asset.utilization_pct = asset.asset_type === "CNC_MILL" ? 15 : 22;
  } else {
    asset.status = "MAINTENANCE";
    asset.utilization_pct = 0;
  }

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action:
      asset.status === "MAINTENANCE"
        ? "EQUIPMENT_MAINTENANCE_START"
        : "EQUIPMENT_RETURNED_ONLINE",
    entity_table: "equipment_assets",
    entity_id: asset.id,
    severity: asset.status === "MAINTENANCE" ? "WARNING" : "INFO",
    details: `Set ${asset.asset_code} (${asset.asset_name}) status to ${asset.status}.`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(asset), audit_id: audit.id };
}

export async function logEquipmentCalibration(
  actorBadgeId: string,
  assetId: string
): Promise<ServiceResult<EquipmentAssetRecord>> {
  const auth = resolveAuthorizedActor(actorBadgeId, ["MFG_TECH"]);
  if (!auth.ok) {
    return { ok: false, code: "FORBIDDEN", error: auth.error };
  }

  const db = getMockDb();
  const asset = db.equipment_assets.find((e) => e.id === assetId);
  if (!asset) {
    return { ok: false, code: "NOT_FOUND", error: "Equipment asset not found." };
  }

  const now = new Date();
  const nextMaint = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  asset.last_calibration_at = now.toISOString();
  asset.next_maintenance_at = nextMaint.toISOString();

  const audit = appendAuditRecordInternal({
    actor: auth.actor,
    action: "EQUIPMENT_CALIBRATED",
    entity_table: "equipment_assets",
    entity_id: asset.id,
    severity: "INFO",
    details: `Logged AS9100 precision calibration verification for ${asset.asset_code} (${asset.firmware_version}).`,
    ip_source: "SCADA-172.16.4.8",
  });

  return { ok: true, data: cloneData(asset), audit_id: audit.id };
}

// ----------------------------------------------------------------------------
// Module Stub Summary (Used by remaining Phase 3+ stubs: /qa-testing, /itar-compliance)
// ----------------------------------------------------------------------------

export async function getModuleStubSummary(
  route: Exclude<PortalRoutePath, "/dashboard">
): Promise<ModuleStubSummary> {
  const db = getMockDb();
  const partnerMap = new Map(db.partners.map((p) => [p.id, p]));

  switch (route) {
    case "/contracts": {
      const unverified = db.partners.filter((p) => !p.itar_verified);
      return {
        route,
        total_primary_records: db.contracts.length,
        primary_metric_label: "Defense Contracts",
        secondary_metric_value: `${db.partners.length} Partners`,
        secondary_metric_label: `${unverified.length} ITAR Unverified`,
        alert_count: unverified.length,
        alert_summary:
          unverified.length > 0
            ? `${unverified.map((p) => p.organization_name).join(", ")} flagged as ITAR unverified.`
            : null,
        recent_items: db.contracts.map((c) => ({
          id: c.id,
          code: c.contract_number,
          label: `${c.title} — ${partnerMap.get(c.partner_id)?.organization_name ?? ""}`,
          status: c.stage.replaceAll("_", " "),
          tone:
            c.stage === "ITAR_DISPATCHED" || c.stage === "AS9100_CERTIFIED"
              ? "emerald"
              : c.stage === "BID_SUBMITTED"
                ? "amber"
                : "navy",
        })),
      };
    }

    case "/engineering": {
      const passedSims = db.ballistic_simulations.filter(
        (s) => s.passed_threshold
      ).length;
      return {
        route,
        total_primary_records: db.blueprints.length,
        primary_metric_label: "Classified Blueprints",
        secondary_metric_value: `${passedSims}/${db.ballistic_simulations.length} Passed`,
        secondary_metric_label: "Ballistic Simulations",
        alert_count: 0,
        alert_summary: null,
        recent_items: db.blueprints.map((b) => ({
          id: b.id,
          code: b.blueprint_code,
          label: `${b.title} (${b.revision}, ${b.cad_format})`,
          status: b.verification_status,
          tone: b.verification_status === "VERIFIED" ? "emerald" : "amber",
        })),
      };
    }

    case "/manufacturing": {
      const lowStock = db.inventory_items.filter(
        (i) => i.quantity_on_hand <= i.reorder_level
      );
      const activeBatches = db.production_batches.filter(
        (b) => b.status === "IN_PROGRESS" || b.status === "QUEUED"
      ).length;
      return {
        route,
        total_primary_records: db.production_batches.length,
        primary_metric_label: "Production Batches",
        secondary_metric_value: `${activeBatches} Active / ${db.inventory_items.length} SKUs`,
        secondary_metric_label: "CNC & ERP Ledger",
        alert_count: lowStock.length,
        alert_summary:
          lowStock.length > 0
            ? `${lowStock[0].item_name} at ${lowStock[0].quantity_on_hand} ${lowStock[0].unit_of_measure} (reorder level: ${lowStock[0].reorder_level} ${lowStock[0].unit_of_measure}).`
            : null,
        recent_items: db.production_batches.map((b) => ({
          id: b.id,
          code: b.batch_code,
          label: `${b.completed_quantity}/${b.target_quantity} units (${b.scada_spindle_rpm ? `${b.scada_spindle_rpm} RPM` : b.status})`,
          status: b.status.replaceAll("_", " "),
          tone: b.status === "COMPLETED" ? "emerald" : "amber",
        })),
      };
    }

    case "/qa-testing": {
      const passed = db.live_fire_tests.filter((t) => t.as9100_pass).length;
      const failed = db.live_fire_tests.length - passed;
      return {
        route,
        total_primary_records: db.live_fire_tests.length,
        primary_metric_label: "Live-Fire Test Runs",
        secondary_metric_value: `${Math.round((passed / Math.max(db.live_fire_tests.length, 1)) * 1000) / 10}% Pass`,
        secondary_metric_label: "AS9100 Compliance",
        alert_count: failed,
        alert_summary:
          failed > 0
            ? `${failed} historic test variance recorded on RIG-BAL-01 (resolved via retest).`
            : null,
        recent_items: db.live_fire_tests.slice(-4).reverse().map((t) => ({
          id: t.id,
          code: t.test_code,
          label: `${t.mean_velocity_mps} m/s | ${t.peak_pressure_mpa} MPa | ${t.dispersion_moa} MOA`,
          status: t.as9100_pass ? "AS9100 PASS" : "FAIL VARIANCE",
          tone: t.as9100_pass ? "emerald" : "crimson",
        })),
      };
    }

    case "/itar-compliance": {
      const holds = db.itar_dispatches.filter(
        (d) => d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
      );
      return {
        route,
        total_primary_records: db.itar_dispatches.length,
        primary_metric_label: "ITAR Dispatches",
        secondary_metric_value: `${db.audit_logs.length} Hash-Chained Logs`,
        secondary_metric_label: "SHA-256 Audit Trail",
        alert_count: holds.length,
        alert_summary:
          holds.length > 0
            ? `${holds.length} dispatch on mandatory ITAR HOLD (unverified DDTC partner).`
            : null,
        recent_items: db.itar_dispatches.map((d) => ({
          id: d.id,
          code: d.dispatch_code,
          label: `${partnerMap.get(d.partner_id)?.organization_name ?? "Partner"} — ${d.export_license_number ?? "No License Issued"}`,
          status: d.clearance_status.replaceAll("_", " "),
          tone:
            d.clearance_status === "DISPATCHED" || d.clearance_status === "CLEARED"
              ? "emerald"
              : d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
                ? "crimson"
                : "amber",
        })),
      };
    }
  }
}
