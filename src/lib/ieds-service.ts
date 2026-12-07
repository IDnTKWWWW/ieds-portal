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
  BatchBomUsageRecord,
  BlueprintRecord,
  ContractPipelineRow,
  ContractRecord,
  DashboardMetrics,
  DashboardSnapshot,
  EquipmentAssetRecord,
  InfrastructureNodeHealth,
  InventoryItemRecord,
  ItarDispatchRecord,
  LiveFireTestRecord,
  ModuleStubSummary,
  OperationalAlert,
  PartnerRecord,
  ProductionBatchRecord,
  SafeUserProfile,
  UserRecord,
  UserRole,
} from "@/types/ieds";
import {
  DEMO_CAC_PIN,
  getMockDb,
  INFRASTRUCTURE_HEALTH_SEED,
  resetMockDb,
} from "@/lib/mock-db";
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, sha256Hex } from "@/lib/sha256";
import type { PortalRoutePath } from "@/lib/rbac";

function cloneData<T>(value: T): T {
  return structuredClone(value);
}

function toSafeUser(user: UserRecord): SafeUserProfile {
  const { pin_hash: _pinHash, ...safe } = user;
  void _pinHash;
  return cloneData(safe);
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
  return cloneData(record);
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

export async function resetDemoEnvironment(): Promise<void> {
  resetMockDb();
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
  return cloneData(INFRASTRUCTURE_HEALTH_SEED);
}

// ----------------------------------------------------------------------------
// Composite Dashboard & Module Stub Aggregators
// ----------------------------------------------------------------------------

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const db = getMockDb();

  const partnerMap = new Map(db.partners.map((p) => [p.id, p]));
  const userMap = new Map(db.users.map((u) => [u.id, toSafeUser(u)]));

  const contractRows: ContractPipelineRow[] = db.contracts.map((contract) => {
    const partner = partnerMap.get(contract.partner_id);
    if (!partner) {
      throw new Error(`Missing partner ${contract.partner_id} for contract ${contract.id}`);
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
    if (item.quantity_on_hand < item.reorder_level) {
      alerts.push({
        id: `alert-inv-${item.id}`,
        severity: "WARNING",
        code: "ERP-STOCK-LOW",
        title: `${item.item_name} below reorder threshold`,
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

  return {
    metrics,
    contracts: contractRows,
    infrastructure: cloneData(INFRASTRUCTURE_HEALTH_SEED),
    equipment: cloneData(db.equipment_assets),
    alerts,
    recent_audits: cloneData([...db.audit_logs].reverse().slice(0, 5)),
  };
}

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
        (i) => i.quantity_on_hand < i.reorder_level
      );
      const activeBatches = db.production_batches.filter(
        (b) => b.status === "IN_PROGRESS"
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
          label: `${b.completed_quantity}/${b.target_quantity} units (${b.scada_spindle_rpm ? `${b.scada_spindle_rpm} RPM` : "Complete"})`,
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
