"use server";

// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — PostgreSQL Server Actions Layer
// ----------------------------------------------------------------------------
// Exclusive data access layer imported by UI components.
// Backed 100% by Supabase PostgreSQL (via Supavisor Transaction Pooler) using
// ACID transactions, row-level locks, HMAC-SHA256 signed HttpOnly CAC session
// cookies, advisory-locked SHA-256 audit chaining, and immutability triggers.
// ============================================================================

import type { PoolClient } from "pg";
import type {
  As9100PdfPayload,
  AuditChainVerificationResult,
  AuditLogRecord,
  AuthResult,
  BallisticSimulationRecord,
  BatchBomAllocationView,
  BlueprintRecord,
  ClearAndDispatchItarInput,
  ContractPdfPayload,
  ContractPipelineRow,
  ContractRecord,
  ContractsModuleData,
  ContractStage,
  DashboardMetrics,
  DashboardSnapshot,
  DeletedDraftBlueprintResult,
  EngineeringModuleData,
  EquipmentAssetRecord,
  InfrastructureNodeHealth,
  InventoryItemRecord,
  ItarClearanceItem,
  ItarComplianceModuleData,
  ItarDispatchRecord,
  ItarManifestPdfPayload,
  LaunchBatchInput,
  LiveFireTestRecord,
  LiveFireTestView,
  ManufacturingContractSummary,
  ManufacturingModuleData,
  OperationalAlert,
  PartnerDirectoryRow,
  PartnerRecord,
  ProductionBatchRecord,
  ProductionBatchStatus,
  ProductionBatchView,
  QaContractOption,
  QaTestingModuleData,
  RegisterBlueprintInput,
  RegisterPartnerInput,
  RestockMaterialInput,
  RunLiveFireCaptureInput,
  SafeUserProfile,
  SaveSimulationInput,
  ServiceResult,
  SubmitBidInput,
  UpdateBidInput,
  UserRole,
} from "@/types/ieds";
import {
  appendAuditLogTx,
  AUDIT_CHAIN_ADVISORY_LOCK_KEY,
  dbQuery,
  getPoolDiagnostics,
  isValidUuid,
  mapAuditLogRow,
  mapBatchBomRow,
  mapBatchRow,
  mapBlueprintRow,
  mapContractRow,
  mapEquipmentRow,
  mapInventoryRow,
  mapItarDispatchRow,
  mapLiveFireRow,
  mapPartnerRow,
  mapSafeUserRow,
  mapSimulationRow,
  mapUserRow,
  pgUniqueConstraint,
  SAFE_USER_COLUMNS,
  withTransaction,
} from "@/lib/db";
import {
  clearSignedSessionCookie,
  readSignedSessionCookie,
  setSignedSessionCookie,
} from "@/lib/session";
import { deleteStoredBlueprintFileBestEffort } from "@/lib/blueprint-storage";
import {
  DEMO_CAC_PIN,
  INFRASTRUCTURE_HEALTH_SEED,
  resetAndSeedPostgresDb,
} from "@/lib/pg-seed";
import { computeBallisticSimulation } from "@/lib/physics";
import { generateLiveFireTelemetry } from "@/lib/live-fire-telemetry";
import {
  computeAuditEntryHash,
  GENESIS_AUDIT_HASH,
  sha256Hex,
} from "@/lib/sha256";

const STAGE_SEQUENCE: ContractStage[] = [
  "BID_SUBMITTED",
  "CONTRACT_AWARDED",
  "DESIGN_VERIFIED",
  "FABRICATED",
  "AS9100_CERTIFIED",
  "ITAR_DISPATCHED",
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CONTRACT_VALUE_USD = 999_999_999_999; // NUMERIC(14, 2) ceiling
const MAX_QUANTITY_UNITS = 10_000_000;
const MAX_INVENTORY_DELTA = 1_000_000;

function currentUtcYear(): number {
  return new Date().getUTCFullYear();
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function sanitizeCodeSuffix(raw: string): string {
  const cleaned = raw.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  return (cleaned.slice(-4) || "0000").padStart(4, "0");
}

async function generateUniqueBatchCodeTx(
  client: PoolClient,
  contractNumber: string
): Promise<string> {
  const year = currentUtcYear();
  const suffix = sanitizeCodeSuffix(contractNumber);
  const cntRes = await client.query<{ cnt: number }>(
    "SELECT COUNT(*)::int AS cnt FROM production_batches"
  );
  const seq = Number(cntRes.rows[0]?.cnt ?? 0) + 1;
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = `LOT-${year}-${suffix}-${String(seq + attempt).padStart(3, "0")}`;
    const exists = await client.query(
      "SELECT 1 FROM production_batches WHERE batch_code = $1 LIMIT 1",
      [candidate]
    );
    if (exists.rows.length === 0) return candidate;
  }
  return `LOT-${year}-${suffix}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

async function generateUniqueDispatchCodeTx(
  client: PoolClient,
  contractNumber: string
): Promise<string> {
  const year = currentUtcYear();
  const suffix = sanitizeCodeSuffix(contractNumber);
  const base = `ITAR-${year}-${suffix}`;
  const baseCheck = await client.query(
    "SELECT 1 FROM itar_dispatches WHERE dispatch_code = $1 LIMIT 1",
    [base]
  );
  if (baseCheck.rows.length === 0) return base;
  for (let seq = 2; seq < 100; seq++) {
    const candidate = `${base}-${String(seq).padStart(2, "0")}`;
    const check = await client.query(
      "SELECT 1 FROM itar_dispatches WHERE dispatch_code = $1 LIMIT 1",
      [candidate]
    );
    if (check.rows.length === 0) return candidate;
  }
  return `ITAR-${year}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

async function generateUniqueLiveFireCodesTx(
  client: PoolClient,
  contractNumber: string,
  issueCertificate: boolean
): Promise<{ testCode: string; certNumber: string | null; seedSeq: number }> {
  const year = currentUtcYear();
  const suffix = sanitizeCodeSuffix(contractNumber);
  const cntRes = await client.query<{ cnt: number }>(
    "SELECT COUNT(*)::int AS cnt FROM live_fire_tests"
  );
  const baseSeq = Number(cntRes.rows[0]?.cnt ?? 0) + 1;

  let testCode = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = `LFT-${year}-${suffix}-${String(baseSeq + attempt).padStart(2, "0")}`;
    const exists = await client.query(
      "SELECT 1 FROM live_fire_tests WHERE test_code = $1 LIMIT 1",
      [candidate]
    );
    if (exists.rows.length === 0) {
      testCode = candidate;
      break;
    }
  }
  if (!testCode) {
    testCode = `LFT-${year}-${suffix}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  let certNumber: string | null = null;
  if (issueCertificate) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const seqVal = 4000 + (baseSeq + attempt) * 17;
      const candidate = `AS9100-${year}-${String(seqVal).padStart(4, "0")}`;
      const exists = await client.query(
        "SELECT 1 FROM live_fire_tests WHERE certificate_number = $1 LIMIT 1",
        [candidate]
      );
      if (exists.rows.length === 0) {
        certNumber = candidate;
        break;
      }
    }
    if (!certNumber) {
      certNumber = `AS9100-${year}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    }
  }

  return { testCode, certNumber, seedSeq: baseSeq };
}

async function resolveAuthorizedActorTx(
  client: PoolClient,
  actorBadgeId: string,
  allowedRoles: UserRole[]
): Promise<{ ok: true; actor: SafeUserProfile } | { ok: false; error: string }> {
  const session = await readSignedSessionCookie();
  if (!session) {
    return {
      ok: false,
      error:
        "Authenticated CAC/PIV session required. Sign in again to execute protected actions.",
    };
  }

  const normalizedClientBadge = actorBadgeId.trim().toUpperCase();
  if (normalizedClientBadge && normalizedClientBadge !== session.badgeId) {
    return {
      ok: false,
      error: `CAC session mismatch (${normalizedClientBadge} vs active ${session.badgeId}). Refresh the portal and retry.`,
    };
  }

  const res = await client.query(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE UPPER(badge_id) = $1 AND is_active = TRUE LIMIT 1`,
    [session.badgeId]
  );
  const row = res.rows[0];
  if (!row) {
    return {
      ok: false,
      error: `Active CAC session "${session.badgeId}" not found or revoked.`,
    };
  }
  const actor = mapSafeUserRow(row);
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

async function syncEquipmentUtilizationTx(
  client: PoolClient,
  assetId: string
): Promise<void> {
  const assetRes = await client.query(
    "SELECT * FROM equipment_assets WHERE id = $1 FOR UPDATE",
    [assetId]
  );
  if (assetRes.rows.length === 0) return;
  const asset = mapEquipmentRow(assetRes.rows[0]);

  const activeRes = await client.query<{ cnt: number }>(
    "SELECT COUNT(*)::int AS cnt FROM production_batches WHERE equipment_asset_id = $1 AND status = 'IN_PROGRESS'",
    [assetId]
  );
  const hasActiveBatch = Number(activeRes.rows[0]?.cnt ?? 0) > 0;

  if (hasActiveBatch) {
    await client.query(
      "UPDATE equipment_assets SET status = 'BUSY', utilization_pct = 85 WHERE id = $1",
      [assetId]
    );
  } else if (asset.status === "BUSY") {
    const idlePct = asset.asset_type === "CNC_MILL" ? 15 : 22;
    await client.query(
      "UPDATE equipment_assets SET status = 'ONLINE', utilization_pct = $2 WHERE id = $1",
      [assetId, idlePct]
    );
  }
}

async function loadContractPipelineRows(): Promise<{
  rows: ContractPipelineRow[];
  partners: PartnerRecord[];
}> {
  const [contractsRes, partnersRes, usersRes, batchesRes, dispatchesRes] =
    await Promise.all([
      dbQuery(
        "SELECT * FROM contracts ORDER BY created_at DESC, contract_number ASC"
      ),
      dbQuery("SELECT * FROM partners ORDER BY created_at ASC"),
      dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users ORDER BY created_at ASC`),
      dbQuery(
        "SELECT * FROM production_batches ORDER BY started_at DESC NULLS LAST, batch_code ASC"
      ),
      dbQuery("SELECT * FROM itar_dispatches"),
    ]);

  const contracts = contractsRes.rows.map(mapContractRow);
  const partners = partnersRes.rows.map(mapPartnerRow);
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const userMap = new Map(
    usersRes.rows.map(mapSafeUserRow).map((u) => [u.id, u])
  );
  const batches = batchesRes.rows.map(mapBatchRow);
  const dispatches = dispatchesRes.rows.map(mapItarDispatchRow);

  const rows = contracts.map((contract) => {
    const partner = partnerMap.get(contract.partner_id);
    if (!partner) {
      throw new Error(
        `Missing partner ${contract.partner_id} for contract ${contract.id}`
      );
    }
    const activeBatch =
      batches.find(
        (b) => b.contract_id === contract.id && b.status === "IN_PROGRESS"
      ) ??
      batches.find((b) => b.contract_id === contract.id) ??
      null;
    const dispatch =
      dispatches.find((d) => d.contract_id === contract.id) ?? null;

    return {
      contract,
      partner,
      director: userMap.get(contract.assigned_director_id) ?? null,
      active_batch_code: activeBatch?.batch_code ?? null,
      itar_clearance_status: dispatch?.clearance_status ?? null,
    };
  });

  return { rows, partners };
}

function buildInfrastructureNodes(
  equipment: EquipmentAssetRecord[],
  dbLatencyMs?: number
): InfrastructureNodeHealth[] {
  const cncAssets = equipment.filter((e) => e.asset_type === "CNC_MILL");
  const busyCnc = cncAssets.filter((e) => e.status === "BUSY").length;
  const avgCncUtil =
    cncAssets.length > 0
      ? Math.round(
          cncAssets.reduce((sum, e) => sum + e.utilization_pct, 0) /
            cncAssets.length
        )
      : 20;

  let isSupabase = false;
  let poolModeLabel = "PostgreSQL 17 / Storage AES-256 + TLS 1.3";
  try {
    const diag = getPoolDiagnostics();
    isSupabase = diag.pool_mode.startsWith("supabase");
    if (diag.pool_mode === "supabase-transaction-pooler") {
      poolModeLabel = "Supabase PostgreSQL · Supavisor Tx Pooler (TLS)";
    } else if (diag.pool_mode === "supabase-session-pooler") {
      poolModeLabel = "Supabase PostgreSQL · Supavisor Session Pooler (TLS)";
    } else if (diag.pool_mode === "supabase-direct") {
      poolModeLabel = "Supabase PostgreSQL · Direct TLS";
    }
  } catch {
    // Fallback to default descriptor
  }

  return INFRASTRUCTURE_HEALTH_SEED.map((node) => {
    if (node.id === "infra-securedb") {
      return {
        ...node,
        subtitle: poolModeLabel,
        metric_value: isSupabase ? "Supavisor TLS / RLS 13/13" : node.metric_value,
        latency_ms:
          dbLatencyMs !== undefined
            ? Math.round(dbLatencyMs * 10) / 10
            : node.latency_ms,
      };
    }
    if (node.id === "infra-scada") {
      const scadaLoad = Math.max(18, avgCncUtil);
      return {
        ...node,
        status: busyCnc >= 2 || scadaLoad >= 75 ? "WARNING" : "ONLINE",
        metric_value: `${scadaLoad}% / ${busyCnc} CNC Active`,
        load_pct: scadaLoad,
      };
    }
    return { ...node };
  });
}

function evaluateAuditChainFromRows(
  logs: AuditLogRecord[],
  hasActiveTamper: boolean
): AuditChainVerificationResult {
  let expectedPrev = GENESIS_AUDIT_HASH;
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    if (log.prev_hash !== expectedPrev) {
      return {
        intact: false,
        total_records: logs.length,
        verified_count: i,
        first_broken_log_id: log.id,
        first_broken_index: i,
        expected_hash: expectedPrev,
        actual_hash: log.prev_hash,
        reason: `Broken prev_hash chain linkage at ${log.id} (index ${i}).`,
        has_active_tamper_sim: hasActiveTamper,
      };
    }

    const recomputed = computeAuditEntryHash({
      prev_hash: log.prev_hash,
      id: log.id,
      actor_badge_id: log.actor_badge_id,
      action: log.action,
      entity_table: log.entity_table,
      entity_id: log.entity_id,
      details: log.details,
      created_at: log.created_at,
    });

    if (recomputed !== log.entry_hash) {
      return {
        intact: false,
        total_records: logs.length,
        verified_count: i,
        first_broken_log_id: log.id,
        first_broken_index: i,
        expected_hash: recomputed,
        actual_hash: log.entry_hash,
        reason: `SHA-256 digest mismatch on ${log.id} — log payload altered after sealing.`,
        has_active_tamper_sim: hasActiveTamper,
      };
    }

    expectedPrev = log.entry_hash;
  }

  return {
    intact: true,
    total_records: logs.length,
    verified_count: logs.length,
    first_broken_log_id: null,
    first_broken_index: null,
    expected_hash: null,
    actual_hash: null,
    reason: null,
    has_active_tamper_sim: hasActiveTamper,
  };
}

async function computeAuditChainVerificationInternal(): Promise<AuditChainVerificationResult> {
  const [logsRes, backupRes] = await Promise.all([
    dbQuery("SELECT * FROM audit_logs ORDER BY seq_no ASC"),
    dbQuery("SELECT log_id FROM audit_tamper_backups LIMIT 1"),
  ]);

  return evaluateAuditChainFromRows(
    logsRes.rows.map(mapAuditLogRow),
    backupRes.rows.length > 0
  );
}

// ----------------------------------------------------------------------------
// Authentication & Session Services (HMAC-SHA256 Signed HttpOnly CAC Cookies)
// ----------------------------------------------------------------------------

export async function getDemoPinHint(): Promise<string> {
  return DEMO_CAC_PIN;
}

export async function listUsers(): Promise<SafeUserProfile[]> {
  const res = await dbQuery(
    `SELECT ${SAFE_USER_COLUMNS}
     FROM users
     WHERE is_active = TRUE
     ORDER BY CASE role
       WHEN 'ADMIN' THEN 0
       WHEN 'CONTRACTING_DIRECTOR' THEN 1
       WHEN 'LEAD_ENGINEER' THEN 2
       WHEN 'MFG_TECH' THEN 3
       WHEN 'QA_INSPECTOR' THEN 4
       WHEN 'ITAR_OFFICER' THEN 5
       ELSE 99
     END ASC, badge_id ASC`
  );
  return res.rows.map(mapSafeUserRow);
}

export async function getActiveSessionUser(): Promise<SafeUserProfile | null> {
  const session = await readSignedSessionCookie();
  if (!session) return null;
  const res = await dbQuery(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE UPPER(badge_id) = $1 AND is_active = TRUE LIMIT 1`,
    [session.badgeId]
  );
  return res.rows[0] ? mapSafeUserRow(res.rows[0]) : null;
}

export async function logoutSession(): Promise<void> {
  await clearSignedSessionCookie();
}

export async function authenticateWithBadge(
  badgeId: string,
  pin: string
): Promise<AuthResult> {
  const normalizedBadge = badgeId.trim().toUpperCase();
  const trimmedPin = pin.trim();

  if (!normalizedBadge) {
    return { success: false, error: "CAC/PIV Badge ID is required." };
  }
  if (!trimmedPin) {
    return { success: false, error: "4-digit CAC PIN is required." };
  }

  const result = await withTransaction<AuthResult>(async (client) => {
    const res = await client.query(
      "SELECT * FROM users WHERE UPPER(badge_id) = $1 AND is_active = TRUE LIMIT 1",
      [normalizedBadge]
    );
    if (res.rows.length === 0) {
      return {
        success: false,
        error: `Unrecognized or revoked CAC Badge "${normalizedBadge}".`,
      };
    }

    const user = mapUserRow(res.rows[0]);
    const safeUser = mapSafeUserRow(res.rows[0]);
    const hashedAttempt = sha256Hex(trimmedPin);

    if (hashedAttempt !== user.pin_hash) {
      await appendAuditLogTx(client, {
        actor: safeUser,
        action: "AUTH_PIN_FAILED",
        entity_table: "users",
        entity_id: safeUser.id,
        severity: "WARNING",
        details: `Failed CAC PIN authentication attempt for ${safeUser.badge_id}.`,
      });
      return {
        success: false,
        error:
          "Invalid CAC PIN. Use demo PIN 2026 or the Quick Demo Role Switcher.",
      };
    }

    const updatedRes = await client.query(
      `UPDATE users SET last_login_at = NOW() WHERE id = $1 RETURNING ${SAFE_USER_COLUMNS}`,
      [safeUser.id]
    );
    const updatedUser = mapSafeUserRow(updatedRes.rows[0]);

    await appendAuditLogTx(client, {
      actor: updatedUser,
      action: "AUTH_CAC_LOGIN",
      entity_table: "users",
      entity_id: updatedUser.id,
      severity: "INFO",
      details: `CAC/PIV session verified for ${updatedUser.full_name} (${updatedUser.role}).`,
    });

    return { success: true, user: updatedUser };
  });

  if (result.success && result.user) {
    await setSignedSessionCookie(result.user.badge_id, result.user.role);
  }
  return result;
}

export async function switchDemoRole(role: UserRole): Promise<AuthResult> {
  const result = await withTransaction<AuthResult>(async (client) => {
    const res = await client.query(
      `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE role = $1 AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
      [role]
    );
    if (res.rows.length === 0) {
      return {
        success: false,
        error: `No active demo account for role ${role}.`,
      };
    }

    const user = mapSafeUserRow(res.rows[0]);
    const updatedRes = await client.query(
      `UPDATE users SET last_login_at = NOW() WHERE id = $1 RETURNING ${SAFE_USER_COLUMNS}`,
      [user.id]
    );
    const updatedUser = mapSafeUserRow(updatedRes.rows[0]);

    await appendAuditLogTx(client, {
      actor: updatedUser,
      action: "AUTH_ROLE_SWITCH",
      entity_table: "users",
      entity_id: updatedUser.id,
      severity: "INFO",
      details: `Demo session switched to ${updatedUser.badge_id} (${updatedUser.role}).`,
    });

    return { success: true, user: updatedUser };
  });

  if (result.success && result.user) {
    await setSignedSessionCookie(result.user.badge_id, result.user.role);
  }
  return result;
}

export async function resetDemoDatabase(): Promise<void> {
  const session = await readSignedSessionCookie();
  if (!session) {
    throw new Error(
      "Authenticated CAC/PIV session required to reset the demo database."
    );
  }
  await resetAndSeedPostgresDb();
}

// ----------------------------------------------------------------------------
// Composite Dashboard Aggregator (Single-Batch Deduplicated WAN Query)
// ----------------------------------------------------------------------------

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const pingStart = performance.now();
  await dbQuery("SELECT 1");
  const pingLatencyMs = performance.now() - pingStart;

  const [
    contractsRes,
    partnersRes,
    usersRes,
    batchesRes,
    equipmentRes,
    testsRes,
    dispatchesRes,
    inventoryRes,
    auditsAscRes,
    backupRes,
  ] = await Promise.all([
    dbQuery(
      "SELECT * FROM contracts ORDER BY created_at DESC, contract_number ASC"
    ),
    dbQuery("SELECT * FROM partners ORDER BY created_at ASC"),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users ORDER BY created_at ASC`),
    dbQuery(
      "SELECT * FROM production_batches ORDER BY started_at DESC NULLS LAST, batch_code ASC"
    ),
    dbQuery("SELECT * FROM equipment_assets ORDER BY asset_code ASC"),
    dbQuery("SELECT * FROM live_fire_tests"),
    dbQuery("SELECT * FROM itar_dispatches"),
    dbQuery("SELECT * FROM inventory_items ORDER BY sku ASC"),
    dbQuery("SELECT * FROM audit_logs ORDER BY seq_no ASC"),
    dbQuery("SELECT log_id FROM audit_tamper_backups LIMIT 1"),
  ]);

  const contracts = contractsRes.rows.map(mapContractRow);
  const partners = partnersRes.rows.map(mapPartnerRow);
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const userMap = new Map(
    usersRes.rows.map(mapSafeUserRow).map((u) => [u.id, u])
  );
  const batches = batchesRes.rows.map(mapBatchRow);
  const equipment = equipmentRes.rows.map(mapEquipmentRow);
  const tests = testsRes.rows.map(mapLiveFireRow);
  const dispatches = dispatchesRes.rows.map(mapItarDispatchRow);
  const inventory = inventoryRes.rows.map(mapInventoryRow);
  const allAuditsAsc = auditsAscRes.rows.map(mapAuditLogRow);
  const recent_audits = [...allAuditsAsc].reverse().slice(0, 5);
  const audit_chain_status = evaluateAuditChainFromRows(
    allAuditsAsc,
    backupRes.rows.length > 0
  );
  const infrastructure = buildInfrastructureNodes(equipment, pingLatencyMs);

  const contractRows: ContractPipelineRow[] = contracts.map((contract) => {
    const partner = partnerMap.get(contract.partner_id);
    if (!partner) {
      throw new Error(
        `Missing partner ${contract.partner_id} for contract ${contract.id}`
      );
    }
    const activeBatch =
      batches.find(
        (b) => b.contract_id === contract.id && b.status === "IN_PROGRESS"
      ) ??
      batches.find((b) => b.contract_id === contract.id) ??
      null;
    const dispatch =
      dispatches.find((d) => d.contract_id === contract.id) ?? null;

    return {
      contract,
      partner,
      director: userMap.get(contract.assigned_director_id) ?? null,
      active_batch_code: activeBatch?.batch_code ?? null,
      itar_clearance_status: dispatch?.clearance_status ?? null,
    };
  });

  const totalPipelineValue = contractRows.reduce(
    (sum, r) => sum + r.contract.contract_value_usd,
    0
  );

  const activeBatches = batches.filter(
    (b) => b.status === "IN_PROGRESS" || b.status === "QUEUED"
  );
  const cncAssets = equipment.filter((e) => e.asset_type === "CNC_MILL");
  const busyCncCount = cncAssets.filter((e) => e.status === "BUSY").length;

  const totalTests = tests.length;
  const passedTests = tests.filter((t) => t.as9100_pass).length;
  const passRatePct =
    totalTests > 0 ? Math.round((passedTests / totalTests) * 1000) / 10 : 0;

  const pendingItar = dispatches.filter(
    (d) =>
      d.clearance_status === "PENDING_REVIEW" ||
      d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
  );
  const itarHolds = dispatches.filter(
    (d) => d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
  ).length;

  const metrics: DashboardMetrics = {
    total_pipeline_value_usd: totalPipelineValue,
    total_contracts_count: contractRows.length,
    active_cnc_batches_count: activeBatches.length,
    total_cnc_units_busy: busyCncCount,
    total_cnc_units_count: cncAssets.length,
    as9100_pass_rate_pct: passRatePct,
    as9100_passed_count: passedTests,
    as9100_total_tests: totalTests,
    pending_itar_clearances_count: pendingItar.length,
    itar_holds_count: itarHolds,
  };

  const alerts: OperationalAlert[] = [];

  if (!audit_chain_status.intact) {
    alerts.push({
      id: "alert-hsm-chain-breach",
      severity: "CRITICAL",
      code: "HSM-CHAIN-BREACH",
      title: "Cryptographic audit chain compromised",
      description: `Tampering detected at ${audit_chain_status.first_broken_log_id ?? "ledger entry"} (${audit_chain_status.verified_count} of ${audit_chain_status.total_records} records verified before mismatch).`,
      target_route: "/itar-compliance?tab=audit",
      action_label: "Inspect audit chain",
    });
  }

  for (const item of inventory) {
    if (item.quantity_on_hand <= item.reorder_level) {
      alerts.push({
        id: `alert-inv-${item.id}`,
        severity: "WARNING",
        code: "ERP-STOCK-LOW",
        title: `${item.item_name} at or below reorder threshold`,
        description: `${item.quantity_on_hand} ${item.unit_of_measure} on hand vs ${item.reorder_level} ${item.unit_of_measure} minimum (${item.storage_vault}).`,
        target_route: "/manufacturing?tab=inventory",
        action_label: "Inspect BOM stock",
      });
    }
  }

  for (const dispatch of dispatches) {
    if (dispatch.clearance_status === "HOLD_UNVERIFIED_PARTNER") {
      const partner = partnerMap.get(dispatch.partner_id);
      alerts.push({
        id: `alert-itar-${dispatch.id}`,
        severity: "CRITICAL",
        code: "ITAR-HOLD-DDTC",
        title: `ITAR hold — ${partner?.organization_name ?? "Partner"} unverified`,
        description: `Dispatch ${dispatch.dispatch_code} is blocked until DDTC registration is verified by an ITAR Compliance Officer.`,
        target_route: `/itar-compliance?contract=${encodeURIComponent(dispatch.contract_id)}`,
        action_label: "Review ITAR gate",
      });
    }
  }

  return {
    metrics,
    contracts: contractRows,
    infrastructure,
    equipment,
    alerts,
    recent_audits,
    audit_chain_status,
  };
}

// ----------------------------------------------------------------------------
// BP1 — Defense Contracts & Partners Services (/contracts)
// ----------------------------------------------------------------------------

export async function getContractsModuleData(): Promise<ContractsModuleData> {
  const { rows: contracts, partners: partnersList } =
    await loadContractPipelineRows();

  const partners: PartnerDirectoryRow[] = partnersList.map((partner) => {
    const partnerContracts = contracts.filter(
      (row) => row.contract.partner_id === partner.id
    );
    return {
      partner,
      contract_count: partnerContracts.length,
      total_value_usd: partnerContracts.reduce(
        (sum, row) => sum + row.contract.contract_value_usd,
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
  if (country.length !== 2) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Country code must be a 2-letter ISO code (e.g. US).",
    };
  }

  try {
    return await withTransaction(async (client) => {
      const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
        "CONTRACTING_DIRECTOR",
      ]);
      if (!auth.ok) {
        return { ok: false, code: "FORBIDDEN", error: auth.error };
      }

      const dup = await client.query(
        "SELECT id FROM partners WHERE UPPER(cage_code) = $1 LIMIT 1",
        [cage]
      );
      if (dup.rows.length > 0) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error: `Partner with CAGE code "${cage}" already exists in the registry.`,
        };
      }

      const inserted = await client.query(
        `INSERT INTO partners (
           organization_name, cage_code, partner_type, itar_verified,
           ddtc_registration_code, contact_officer, contact_email, country_code
         ) VALUES ($1,$2,$3,FALSE,$4,$5,$6,$7)
         RETURNING *`,
        [
          orgName,
          cage,
          input.partner_type,
          input.ddtc_registration_code?.trim() || null,
          officer,
          email,
          country,
        ]
      );

      const record = mapPartnerRow(inserted.rows[0]);
      const audit = await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "PARTNER_REGISTERED",
        entity_table: "partners",
        entity_id: record.id,
        severity: "INFO",
        details: `Registered defense partner ${record.organization_name} (CAGE ${record.cage_code}, ITAR verification pending).`,
        ip_source: "SIPR-10.42.1.11",
      });

      return { ok: true, data: record, audit_id: audit.id };
    });
  } catch (err) {
    if (pgUniqueConstraint(err)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Partner with CAGE code "${cage}" already exists in the registry.`,
      };
    }
    throw err;
  }
}

export async function togglePartnerItarVerification(
  actorBadgeId: string,
  partnerId: string,
  verify: boolean,
  ddtcCode?: string
): Promise<ServiceResult<PartnerRecord>> {
  if (!isValidUuid(partnerId)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Partner record not found.",
    };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "ITAR_OFFICER",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const res = await client.query(
      "SELECT * FROM partners WHERE id = $1 FOR UPDATE",
      [partnerId]
    );
    if (res.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Partner record not found.",
      };
    }

    const existing = mapPartnerRow(res.rows[0]);
    const nextDdtc = verify
      ? ddtcCode?.trim() ||
        existing.ddtc_registration_code ||
        `DDTC-${currentUtcYear()}-${existing.cage_code}`
      : existing.ddtc_registration_code;

    const updatedRes = await client.query(
      "UPDATE partners SET itar_verified = $2, ddtc_registration_code = $3 WHERE id = $1 RETURNING *",
      [partnerId, verify, nextDdtc]
    );
    const partner = mapPartnerRow(updatedRes.rows[0]);

    if (verify) {
      await client.query(
        `UPDATE itar_dispatches
         SET clearance_status = 'PENDING_REVIEW'
         WHERE partner_id = $1 AND clearance_status = 'HOLD_UNVERIFIED_PARTNER'`,
        [partner.id]
      );
    } else {
      await client.query(
        `UPDATE itar_dispatches
         SET clearance_status = 'HOLD_UNVERIFIED_PARTNER'
         WHERE partner_id = $1 AND clearance_status = 'PENDING_REVIEW'`,
        [partner.id]
      );
    }

    const audit = await appendAuditLogTx(client, {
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

    return { ok: true, data: partner, audit_id: audit.id };
  });
}

export async function submitNewBid(
  actorBadgeId: string,
  input: SubmitBidInput
): Promise<ServiceResult<ContractRecord>> {
  const contractNumber = input.contract_number.trim().toUpperCase();
  const title = input.title.trim();
  const targetDate = input.target_delivery_date?.trim() || "2027-06-30";

  if (!contractNumber || !title) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Contract number and program title are required.",
    };
  }
  if (!isValidUuid(input.partner_id)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected defense partner was not found.",
    };
  }
  if (
    !Number.isFinite(input.contract_value_usd) ||
    input.contract_value_usd <= 0 ||
    input.contract_value_usd > MAX_CONTRACT_VALUE_USD ||
    !Number.isFinite(input.quantity_units) ||
    input.quantity_units <= 0 ||
    input.quantity_units > MAX_QUANTITY_UNITS
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Contract value ($1–$999B) and unit quantity (1–10,000,000) must be valid positive numbers.",
    };
  }
  if (!isValidIsoDate(targetDate)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Target delivery date must be a valid YYYY-MM-DD calendar date.",
    };
  }

  try {
    return await withTransaction(async (client) => {
      const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
        "CONTRACTING_DIRECTOR",
      ]);
      if (!auth.ok) {
        return { ok: false, code: "FORBIDDEN", error: auth.error };
      }

      const partnerRes = await client.query(
        "SELECT * FROM partners WHERE id = $1 LIMIT 1",
        [input.partner_id]
      );
      if (partnerRes.rows.length === 0) {
        return {
          ok: false,
          code: "NOT_FOUND",
          error: "Selected defense partner was not found.",
        };
      }
      const partner = mapPartnerRow(partnerRes.rows[0]);

      const dup = await client.query(
        "SELECT id FROM contracts WHERE UPPER(contract_number) = $1 LIMIT 1",
        [contractNumber]
      );
      if (dup.rows.length > 0) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error: `Contract number "${contractNumber}" already exists.`,
        };
      }

      const inserted = await client.query(
        `INSERT INTO contracts (
           contract_number, title, partner_id, assigned_director_id, stage,
           contract_value_usd, quantity_units, classification, itar_controlled,
           target_delivery_date
         ) VALUES ($1,$2,$3,$4,'BID_SUBMITTED',$5,$6,$7,$8,$9::date)
         RETURNING *`,
        [
          contractNumber,
          title,
          partner.id,
          auth.actor.id,
          Math.round(input.contract_value_usd),
          Math.round(input.quantity_units),
          input.classification,
          input.itar_controlled,
          targetDate,
        ]
      );

      const record = mapContractRow(inserted.rows[0]);
      const audit = await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "CONTRACT_BID_SUBMITTED",
        entity_table: "contracts",
        entity_id: record.id,
        severity: partner.itar_verified ? "INFO" : "WARNING",
        details: `Submitted bid ${record.contract_number} for ${partner.organization_name} ($${record.contract_value_usd.toLocaleString()})${partner.itar_verified ? "" : " [Partner ITAR Unverified]"}.`,
        ip_source: "SIPR-10.42.1.11",
      });

      return { ok: true, data: record, audit_id: audit.id };
    });
  } catch (err) {
    if (pgUniqueConstraint(err)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Contract number "${contractNumber}" already exists.`,
      };
    }
    throw err;
  }
}

export async function updateBidContract(
  actorBadgeId: string,
  contractId: string,
  input: UpdateBidInput
): Promise<ServiceResult<ContractRecord>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  const contractNumber = input.contract_number.trim().toUpperCase();
  const title = input.title.trim();
  const targetDate = input.target_delivery_date?.trim() || "";

  if (!contractNumber || !title) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Contract number and program title are required.",
    };
  }
  if (!isValidUuid(input.partner_id)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected defense partner was not found.",
    };
  }
  if (
    !Number.isFinite(input.contract_value_usd) ||
    input.contract_value_usd <= 0 ||
    input.contract_value_usd > MAX_CONTRACT_VALUE_USD ||
    !Number.isFinite(input.quantity_units) ||
    input.quantity_units <= 0 ||
    input.quantity_units > MAX_QUANTITY_UNITS
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Contract value ($1–$999B) and unit quantity (1–10,000,000) must be valid positive numbers.",
    };
  }
  if (!isValidIsoDate(targetDate)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Target delivery date must be a valid YYYY-MM-DD calendar date.",
    };
  }

  try {
    return await withTransaction(async (client) => {
      const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
        "CONTRACTING_DIRECTOR",
      ]);
      if (!auth.ok) {
        return { ok: false, code: "FORBIDDEN", error: auth.error };
      }

      const cRes = await client.query(
        "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
        [contractId]
      );
      if (cRes.rows.length === 0) {
        return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
      }
      const existing = mapContractRow(cRes.rows[0]);
      if (existing.stage !== "BID_SUBMITTED") {
        return {
          ok: false,
          code: "STAGE_GATE_VIOLATION",
          error: `Only pre-award BID_SUBMITTED contracts can be edited (${existing.contract_number} is at ${existing.stage}).`,
        };
      }

      const partnerRes = await client.query(
        "SELECT * FROM partners WHERE id = $1 LIMIT 1",
        [input.partner_id]
      );
      if (partnerRes.rows.length === 0) {
        return {
          ok: false,
          code: "NOT_FOUND",
          error: "Selected defense partner was not found.",
        };
      }
      const partner = mapPartnerRow(partnerRes.rows[0]);

      const dup = await client.query(
        "SELECT id FROM contracts WHERE UPPER(contract_number) = $1 AND id <> $2 LIMIT 1",
        [contractNumber, existing.id]
      );
      if (dup.rows.length > 0) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error: `Contract number "${contractNumber}" already exists.`,
        };
      }

      const updatedRes = await client.query(
        `UPDATE contracts
         SET contract_number = $2,
             title = $3,
             partner_id = $4,
             contract_value_usd = $5,
             quantity_units = $6,
             classification = $7,
             itar_controlled = $8,
             target_delivery_date = $9::date,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          existing.id,
          contractNumber,
          title,
          partner.id,
          Math.round(input.contract_value_usd),
          Math.round(input.quantity_units),
          input.classification,
          input.itar_controlled,
          targetDate,
        ]
      );
      const updated = mapContractRow(updatedRes.rows[0]);

      // Keep any pre-existing unverified-partner hold synchronized if partner changed
      await client.query(
        `UPDATE itar_dispatches
         SET partner_id = $2,
             clearance_status = CASE WHEN $3 THEN 'PENDING_REVIEW' ELSE 'HOLD_UNVERIFIED_PARTNER' END
         WHERE contract_id = $1 AND clearance_status IN ('HOLD_UNVERIFIED_PARTNER', 'PENDING_REVIEW')`,
        [updated.id, partner.id, partner.itar_verified]
      );

      const audit = await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "CONTRACT_BID_UPDATED",
        entity_table: "contracts",
        entity_id: updated.id,
        severity: "INFO",
        details: `Updated pre-award bid ${updated.contract_number} (${partner.organization_name}, $${updated.contract_value_usd.toLocaleString()}, ${updated.quantity_units.toLocaleString()} units, due ${updated.target_delivery_date}).`,
        ip_source: "SIPR-10.42.1.11",
      });

      return { ok: true, data: updated, audit_id: audit.id };
    });
  } catch (err) {
    if (pgUniqueConstraint(err)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Contract number "${contractNumber}" already exists.`,
      };
    }
    throw err;
  }
}

export async function withdrawBidContract(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<{ id: string; contract_number: string }>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "CONTRACTING_DIRECTOR",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [contractId]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const existing = mapContractRow(cRes.rows[0]);
    if (existing.stage !== "BID_SUBMITTED") {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Cannot withdraw ${existing.contract_number}: only pre-award BID_SUBMITTED bids can be withdrawn (current stage: ${existing.stage}).`,
      };
    }

    const childRes = await client.query<{
      bp_cnt: number;
      batch_cnt: number;
      test_cnt: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM blueprints WHERE contract_id = $1) AS bp_cnt,
         (SELECT COUNT(*)::int FROM production_batches WHERE contract_id = $1) AS batch_cnt,
         (SELECT COUNT(*)::int FROM live_fire_tests WHERE contract_id = $1) AS test_cnt`,
      [existing.id]
    );
    const counts = childRes.rows[0];
    if (
      Number(counts?.bp_cnt ?? 0) > 0 ||
      Number(counts?.batch_cnt ?? 0) > 0 ||
      Number(counts?.test_cnt ?? 0) > 0
    ) {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Cannot withdraw ${existing.contract_number}: downstream engineering or manufacturing records exist.`,
      };
    }

    await client.query(
      "DELETE FROM itar_dispatches WHERE contract_id = $1 AND clearance_status <> 'DISPATCHED'",
      [existing.id]
    );
    await client.query("DELETE FROM contracts WHERE id = $1", [existing.id]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CONTRACT_BID_WITHDRAWN",
      entity_table: "contracts",
      entity_id: existing.id,
      severity: "WARNING",
      details: `Withdrew pre-award bid ${existing.contract_number} ("${existing.title}", $${existing.contract_value_usd.toLocaleString()}).`,
      ip_source: "SIPR-10.42.1.11",
    });

    return {
      ok: true,
      data: { id: existing.id, contract_number: existing.contract_number },
      audit_id: audit.id,
    };
  });
}

export async function awardContract(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "CONTRACTING_DIRECTOR",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [contractId]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const contract = mapContractRow(cRes.rows[0]);

    const gate = assertStageGateTransition(
      contract,
      "BID_SUBMITTED",
      "CONTRACT_AWARDED"
    );
    if (!gate.ok) {
      return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
    }

    const pRes = await client.query(
      "SELECT * FROM partners WHERE id = $1 LIMIT 1",
      [contract.partner_id]
    );
    const partner = pRes.rows[0] ? mapPartnerRow(pRes.rows[0]) : null;

    const updatedRes = await client.query(
      `UPDATE contracts
       SET stage = 'CONTRACT_AWARDED', awarded_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [contract.id]
    );
    const updated = mapContractRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CONTRACT_AWARDED",
      entity_table: "contracts",
      entity_id: updated.id,
      severity: partner?.itar_verified ? "INFO" : "WARNING",
      details: `Awarded ${updated.contract_number} (${partner?.organization_name ?? "Partner"}) — unlocked BP2 Weapons R&D.${partner?.itar_verified === false ? " ITAR dispatch remains blocked pending DDTC verification." : ""}`,
      ip_source: "SIPR-10.42.1.11",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

// ----------------------------------------------------------------------------
// BP2 — Weapons R&D, Blueprint Vault & Ballistic Simulator (/engineering)
// ----------------------------------------------------------------------------

export async function getEngineeringModuleData(): Promise<EngineeringModuleData> {
  const [contractsRes, partnersRes, usersRes, blueprintsRes, simsRes, cadRes] =
    await Promise.all([
      dbQuery(
        "SELECT * FROM contracts WHERE stage <> 'BID_SUBMITTED' ORDER BY created_at DESC, contract_number ASC"
      ),
      dbQuery("SELECT * FROM partners ORDER BY created_at ASC"),
      dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users ORDER BY created_at ASC`),
      dbQuery("SELECT * FROM blueprints ORDER BY created_at ASC"),
      dbQuery(
        "SELECT * FROM ballistic_simulations ORDER BY simulated_at DESC"
      ),
      dbQuery(
        "SELECT * FROM equipment_assets WHERE asset_type IN ('AIRGAPPED_CAD', 'COMPUTE_BLADE') ORDER BY asset_code ASC"
      ),
    ]);

  const partnerMap = new Map(
    partnersRes.rows.map(mapPartnerRow).map((p) => [p.id, p])
  );
  const userMap = new Map(
    usersRes.rows.map(mapSafeUserRow).map((u) => [u.id, u])
  );

  const eligible: ContractPipelineRow[] = contractsRes.rows
    .map(mapContractRow)
    .map((contract) => {
      const partner = partnerMap.get(contract.partner_id);
      if (!partner) {
        throw new Error(
          `Missing partner ${contract.partner_id} for contract ${contract.id}`
        );
      }
      return {
        contract,
        partner,
        director: userMap.get(contract.assigned_director_id) ?? null,
        active_batch_code: null,
        itar_clearance_status: null,
      };
    });

  return {
    eligible_contracts: eligible,
    blueprints: blueprintsRes.rows.map(mapBlueprintRow),
    simulations: simsRes.rows.map(mapSimulationRow),
    cad_assets: cadRes.rows.map(mapEquipmentRow),
  };
}

const VALID_CAD_FORMATS = new Set([
  "STEP_AP242",
  "IGES",
  "SOLIDWORKS_ASM",
  "OBJ_MESH",
  "GLB_MODEL",
]);
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export async function registerBlueprint(
  actorBadgeId: string,
  input: RegisterBlueprintInput
): Promise<ServiceResult<BlueprintRecord>> {
  const code = input.blueprint_code.trim().toUpperCase();
  const title = input.title.trim();
  const revision = input.revision.trim().toUpperCase() || "REV-1.0";
  const materialSpec = input.material_spec.trim();

  if (!isValidUuid(input.contract_id)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Target contract not found.",
    };
  }
  if (!VALID_CAD_FORMATS.has(input.cad_format)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Unsupported CAD format. Choose STEP_AP242, SOLIDWORKS_ASM, IGES, OBJ_MESH, or GLB_MODEL.",
    };
  }
  if (!code || !title || !materialSpec) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Blueprint code, title, and material specification are required.",
    };
  }
  if (input.file_url && input.file_url.length > 2048) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Blueprint attachment URL exceeds storage reference limit. Upload files via the binary storage endpoint instead of inline data URIs.",
    };
  }
  if (
    !Number.isFinite(input.caliber_mm) ||
    input.caliber_mm <= 0 ||
    input.caliber_mm > 1000 ||
    !Number.isFinite(input.mass_grams) ||
    input.mass_grams <= 0 ||
    input.mass_grams > 1_000_000
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Caliber (0.1–1,000 mm) and mass (1–1,000,000 g) must be valid positive values.",
    };
  }

  try {
    return await withTransaction(async (client) => {
      const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
        "LEAD_ENGINEER",
      ]);
      if (!auth.ok) {
        return { ok: false, code: "FORBIDDEN", error: auth.error };
      }

      const cRes = await client.query(
        "SELECT * FROM contracts WHERE id = $1 LIMIT 1",
        [input.contract_id]
      );
      if (cRes.rows.length === 0) {
        return {
          ok: false,
          code: "NOT_FOUND",
          error: "Target contract not found.",
        };
      }
      const contract = mapContractRow(cRes.rows[0]);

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

      const now = new Date().toISOString();
      const verifiedFileSha256 =
        typeof input.file_sha256 === "string" &&
        SHA256_HEX_RE.test(input.file_sha256.trim())
          ? input.file_sha256.trim().toLowerCase()
          : null;
      const checksumSource =
        input.file_hash_payload && input.file_hash_payload.length > 0
          ? `${code}|${revision}|${input.file_hash_payload}`
          : `${code}|${revision}|${title}|${input.caliber_mm}|${input.mass_grams}`;
      const finalChecksum = verifiedFileSha256 ?? sha256Hex(checksumSource);

      const inserted = await client.query(
        `INSERT INTO blueprints (
           contract_id, blueprint_code, title, revision, cad_format,
           caliber_mm, mass_grams, material_spec, authored_by,
           verification_status, sha256_checksum, file_url, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'DRAFT',$10,$11,$12::timestamptz)
         RETURNING *`,
        [
          contract.id,
          code,
          title,
          revision,
          input.cad_format,
          input.caliber_mm,
          input.mass_grams,
          materialSpec,
          auth.actor.id,
          finalChecksum,
          input.file_url,
          now,
        ]
      );

      const record = mapBlueprintRow(inserted.rows[0]);
      const audit = await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "BLUEPRINT_REGISTERED",
        entity_table: "blueprints",
        entity_id: record.id,
        severity: "INFO",
        details: `Registered classified blueprint ${record.blueprint_code} (${record.revision}) for ${contract.contract_number} [SHA256:${record.sha256_checksum.slice(0, 12)}].`,
        ip_source: "SIPR-10.42.2.24",
      });

      return { ok: true, data: record, audit_id: audit.id };
    });
  } catch (err) {
    if (pgUniqueConstraint(err)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Blueprint ${code} (${revision}) is already registered for this contract.`,
      };
    }
    throw err;
  }
}

export async function deleteDraftBlueprint(
  actorBadgeId: string,
  blueprintId: string
): Promise<ServiceResult<DeletedDraftBlueprintResult>> {
  if (!isValidUuid(blueprintId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid blueprint identifier.",
    };
  }

  const txOutcome = await withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "LEAD_ENGINEER",
    ]);
    if (!auth.ok) {
      return {
        result: {
          ok: false as const,
          code: "FORBIDDEN" as const,
          error: auth.error,
        },
        orphanFileUrl: null as string | null,
      };
    }

    const bpRes = await client.query(
      "SELECT * FROM blueprints WHERE id = $1 FOR UPDATE",
      [blueprintId]
    );
    if (bpRes.rows.length === 0) {
      return {
        result: {
          ok: false as const,
          code: "NOT_FOUND" as const,
          error: "Blueprint not found.",
        },
        orphanFileUrl: null as string | null,
      };
    }
    const blueprint = mapBlueprintRow(bpRes.rows[0]);

    const cRes = await client.query<{
      id: string;
      contract_number: string;
      stage: ContractStage;
    }>(
      "SELECT id, contract_number, stage FROM contracts WHERE id = $1 LIMIT 1",
      [blueprint.contract_id]
    );
    const parentContract = cRes.rows[0] ?? null;
    if (parentContract?.stage === "ITAR_DISPATCHED") {
      return {
        result: {
          ok: false as const,
          code: "STAGE_GATE_VIOLATION" as const,
          error: `Contract ${parentContract.contract_number} is sealed at ITAR_DISPATCHED; blueprints cannot be removed.`,
        },
        orphanFileUrl: null as string | null,
      };
    }

    if (blueprint.verification_status !== "DRAFT") {
      return {
        result: {
          ok: false as const,
          code: "STAGE_GATE_VIOLATION" as const,
          error: `Only DRAFT blueprints can be removed (${blueprint.blueprint_code} is ${blueprint.verification_status}).`,
        },
        orphanFileUrl: null as string | null,
      };
    }

    const refRes = await client.query<{
      batch_cnt: number;
      sim_cnt: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM production_batches WHERE blueprint_id = $1) AS batch_cnt,
         (SELECT COUNT(*)::int FROM ballistic_simulations WHERE blueprint_id = $1) AS sim_cnt`,
      [blueprint.id]
    );
    const batchCount = Number(refRes.rows[0]?.batch_cnt ?? 0);
    const simCount = Number(refRes.rows[0]?.sim_cnt ?? 0);

    if (batchCount > 0) {
      return {
        result: {
          ok: false as const,
          code: "STAGE_GATE_VIOLATION" as const,
          error: `Cannot remove ${blueprint.blueprint_code}: referenced by ${batchCount} CNC production batch${batchCount === 1 ? "" : "es"}.`,
        },
        orphanFileUrl: null as string | null,
      };
    }
    if (simCount > 0) {
      return {
        result: {
          ok: false as const,
          code: "STAGE_GATE_VIOLATION" as const,
          error: `Cannot remove ${blueprint.blueprint_code}: referenced by ${simCount} recorded ballistic simulation${simCount === 1 ? "" : "s"}.`,
        },
        orphanFileUrl: null as string | null,
      };
    }

    await client.query("DELETE FROM blueprints WHERE id = $1", [blueprint.id]);

    let orphanFileUrl: string | null = null;
    if (blueprint.file_url) {
      const sharedRes = await client.query<{ still_referenced: boolean }>(
        "SELECT EXISTS(SELECT 1 FROM blueprints WHERE file_url = $1) AS still_referenced",
        [blueprint.file_url]
      );
      if (!sharedRes.rows[0]?.still_referenced) {
        orphanFileUrl = blueprint.file_url;
      }
    }

    const contractLabel = parentContract
      ? `${parentContract.contract_number} (${blueprint.contract_id})`
      : blueprint.contract_id;

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "BLUEPRINT_DRAFT_REMOVED",
      entity_table: "blueprints",
      entity_id: blueprint.id,
      severity: "WARNING",
      details: `Removed DRAFT blueprint ${blueprint.blueprint_code} (${blueprint.revision}, "${blueprint.title}") from contract ${contractLabel} [SHA256:${blueprint.sha256_checksum}].`,
      ip_source: "SIPR-10.42.2.24",
    });

    return {
      result: {
        ok: true as const,
        data: {
          id: blueprint.id,
          contract_id: blueprint.contract_id,
          blueprint_code: blueprint.blueprint_code,
          revision: blueprint.revision,
          title: blueprint.title,
          sha256_checksum: blueprint.sha256_checksum,
        },
        audit_id: audit.id,
      },
      orphanFileUrl,
    };
  });

  // Post-commit best-effort orphaned binary cleanup (never fails the response)
  if (txOutcome.result.ok && txOutcome.orphanFileUrl) {
    await deleteStoredBlueprintFileBestEffort(txOutcome.orphanFileUrl);
  }

  return txOutcome.result;
}

export async function saveBallisticSimulation(
  actorBadgeId: string,
  input: SaveSimulationInput
): Promise<ServiceResult<BallisticSimulationRecord>> {
  if (!isValidUuid(input.blueprint_id)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected blueprint not found.",
    };
  }
  if (
    !Number.isFinite(input.muzzle_velocity_mps) ||
    input.muzzle_velocity_mps < 50 ||
    input.muzzle_velocity_mps > 4000 ||
    !Number.isFinite(input.projectile_mass_g) ||
    input.projectile_mass_g < 1 ||
    input.projectile_mass_g > 100_000 ||
    !Number.isFinite(input.launch_angle_deg) ||
    input.launch_angle_deg < 1 ||
    input.launch_angle_deg > 89 ||
    !Number.isFinite(input.drag_coefficient) ||
    input.drag_coefficient <= 0 ||
    input.drag_coefficient > 2
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Ballistic parameters are outside valid physical solver bounds.",
    };
  }

  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "LEAD_ENGINEER",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const bpRes = await client.query(
      "SELECT * FROM blueprints WHERE id = $1 FOR UPDATE",
      [input.blueprint_id]
    );
    if (bpRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Selected blueprint not found.",
      };
    }
    const blueprint = mapBlueprintRow(bpRes.rows[0]);

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 LIMIT 1",
      [blueprint.contract_id]
    );
    const contract = cRes.rows[0] ? mapContractRow(cRes.rows[0]) : null;
    if (contract?.stage === "ITAR_DISPATCHED") {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Contract ${contract.contract_number} is sealed at ITAR_DISPATCHED.`,
      };
    }

    let cadAssetId = isValidUuid(input.equipment_asset_id)
      ? input.equipment_asset_id
      : undefined;
    if (cadAssetId) {
      const check = await client.query(
        "SELECT id FROM equipment_assets WHERE id = $1 LIMIT 1",
        [cadAssetId]
      );
      if (check.rows.length === 0) cadAssetId = undefined;
    }
    if (!cadAssetId) {
      const fallback = await client.query(
        "SELECT id FROM equipment_assets ORDER BY CASE WHEN asset_type = 'AIRGAPPED_CAD' THEN 0 ELSE 1 END, asset_code ASC LIMIT 1"
      );
      if (fallback.rows.length === 0) {
        return {
          ok: false,
          code: "EQUIPMENT_UNAVAILABLE",
          error: "No CAD simulation workstation asset registered.",
        };
      }
      cadAssetId = String(fallback.rows[0].id);
    }

    const sim = computeBallisticSimulation({
      muzzle_velocity_mps: input.muzzle_velocity_mps,
      projectile_mass_g: input.projectile_mass_g,
      launch_angle_deg: input.launch_angle_deg,
      drag_coefficient: input.drag_coefficient,
    });

    const inserted = await client.query(
      `INSERT INTO ballistic_simulations (
         blueprint_id, equipment_asset_id, run_by,
         muzzle_velocity_mps, projectile_mass_g, launch_angle_deg,
         chamber_pressure_mpa, effective_range_m, apex_height_m,
         muzzle_energy_j, drag_coefficient, structural_stress_factor,
         passed_threshold, telemetry_points_json
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
       RETURNING *`,
      [
        blueprint.id,
        cadAssetId,
        auth.actor.id,
        input.muzzle_velocity_mps,
        input.projectile_mass_g,
        input.launch_angle_deg,
        sim.chamber_pressure_mpa,
        sim.effective_range_m,
        sim.apex_height_m,
        sim.muzzle_energy_j,
        input.drag_coefficient,
        sim.structural_stress_factor,
        sim.passed_threshold,
        JSON.stringify(sim.points),
      ]
    );

    const record = mapSimulationRow(inserted.rows[0]);

    if (blueprint.verification_status === "DRAFT") {
      const nextStatus = sim.passed_threshold ? "VERIFIED" : "SIMULATING";
      await client.query(
        "UPDATE blueprints SET verification_status = $2 WHERE id = $1",
        [blueprint.id, nextStatus]
      );
    } else if (sim.passed_threshold) {
      await client.query(
        "UPDATE blueprints SET verification_status = 'VERIFIED' WHERE id = $1",
        [blueprint.id]
      );
    }

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: sim.passed_threshold
        ? "BALLISTIC_SIM_PASSED"
        : "BALLISTIC_SIM_FAILED",
      entity_table: "ballistic_simulations",
      entity_id: record.id,
      severity: sim.passed_threshold ? "INFO" : "WARNING",
      details: `Saved simulation ${record.id.slice(0, 8)} for ${blueprint.blueprint_code}: ${record.effective_range_m}m range, ${record.chamber_pressure_mpa} MPa, stress ${record.structural_stress_factor.toFixed(2)} (${sim.passed_threshold ? "PASS" : "FAIL"}).`,
      ip_source: "SIPR-10.42.2.24",
    });

    return { ok: true, data: record, audit_id: audit.id };
  });
}

export async function verifyDesignAndUnlockFabrication(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "LEAD_ENGINEER",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [contractId]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const contract = mapContractRow(cRes.rows[0]);

    const gate = assertStageGateTransition(
      contract,
      "CONTRACT_AWARDED",
      "DESIGN_VERIFIED"
    );
    if (!gate.ok) {
      return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
    }

    const bpRes = await client.query(
      "SELECT id FROM blueprints WHERE contract_id = $1",
      [contract.id]
    );
    if (bpRes.rows.length === 0) {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error:
          "Design verification blocked: at least one classified blueprint must be registered first.",
      };
    }

    const simRes = await client.query<{ id: string; blueprint_id: string }>(
      `SELECT bs.id, bs.blueprint_id
       FROM ballistic_simulations bs
       INNER JOIN blueprints bp ON bp.id = bs.blueprint_id
       WHERE bp.contract_id = $1 AND bs.passed_threshold = TRUE`,
      [contract.id]
    );
    if (simRes.rows.length === 0) {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error:
          "Design verification blocked: at least one saved ballistic simulation with PASS threshold (stress <= 1.00) is required.",
      };
    }

    const passingBlueprintIds = Array.from(
      new Set(simRes.rows.map((r) => String(r.blueprint_id)))
    );
    await client.query(
      "UPDATE blueprints SET verification_status = 'VERIFIED' WHERE id = ANY($1::uuid[])",
      [passingBlueprintIds]
    );

    const updatedRes = await client.query(
      "UPDATE contracts SET stage = 'DESIGN_VERIFIED', updated_at = NOW() WHERE id = $1 RETURNING *",
      [contract.id]
    );
    const updated = mapContractRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CONTRACT_DESIGN_VERIFIED",
      entity_table: "contracts",
      entity_id: updated.id,
      severity: "INFO",
      details: `Signed off BP2 Design Verification for ${updated.contract_number} (${bpRes.rows.length} blueprint(s), ${simRes.rows.length} passing sim(s)) — unlocked BP3 Manufacturing.`,
      ip_source: "SIPR-10.42.2.24",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

// ----------------------------------------------------------------------------
// BP3 — Defense ERP, Production Batches, BOM & Equipment (/manufacturing)
// ----------------------------------------------------------------------------

export async function getManufacturingModuleData(): Promise<ManufacturingModuleData> {
  const [
    contractsRes,
    partnersRes,
    blueprintsRes,
    equipmentRes,
    usersRes,
    inventoryRes,
    batchesRes,
    bomRes,
  ] = await Promise.all([
    dbQuery("SELECT * FROM contracts ORDER BY created_at DESC"),
    dbQuery("SELECT * FROM partners"),
    dbQuery("SELECT * FROM blueprints ORDER BY created_at ASC"),
    dbQuery("SELECT * FROM equipment_assets ORDER BY asset_code ASC"),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users`),
    dbQuery("SELECT * FROM inventory_items ORDER BY sku ASC"),
    dbQuery(
      "SELECT * FROM production_batches ORDER BY started_at DESC NULLS LAST, batch_code DESC"
    ),
    dbQuery("SELECT * FROM batch_bom_usage ORDER BY deducted_at ASC"),
  ]);

  const contracts = contractsRes.rows.map(mapContractRow);
  const partners = partnersRes.rows.map(mapPartnerRow);
  const blueprints = blueprintsRes.rows.map(mapBlueprintRow);
  const equipment = equipmentRes.rows.map(mapEquipmentRow);
  const users = usersRes.rows.map(mapSafeUserRow);
  const inventory = inventoryRes.rows.map(mapInventoryRow);
  const allBatches = batchesRes.rows.map(mapBatchRow);
  const allBom = bomRes.rows.map(mapBatchBomRow);

  const contractMap = new Map(contracts.map((c) => [c.id, c]));
  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const blueprintMap = new Map(blueprints.map((b) => [b.id, b]));
  const equipmentMap = new Map(equipment.map((e) => [e.id, e]));
  const userMap = new Map(users.map((u) => [u.id, u]));
  const inventoryMap = new Map(inventory.map((i) => [i.id, i]));

  const batches: ProductionBatchView[] = allBatches.map((batch) => {
    const contract = contractMap.get(batch.contract_id);
    const blueprint = blueprintMap.get(batch.blueprint_id);
    const eq = equipmentMap.get(batch.equipment_asset_id);
    const operator = userMap.get(batch.operator_id);
    const bomAllocations: BatchBomAllocationView[] = allBom
      .filter((u) => u.batch_id === batch.id)
      .map((usage) => {
        const item = inventoryMap.get(usage.inventory_item_id);
        return {
          usage,
          item_name: item?.item_name ?? "Unknown Material",
          sku: item?.sku ?? "N/A",
          unit_of_measure: item?.unit_of_measure ?? "units",
        };
      });

    return {
      batch,
      contract_number: contract?.contract_number ?? batch.contract_id,
      contract_title: contract?.title ?? "Defense Contract",
      contract_stage: contract?.stage ?? "DESIGN_VERIFIED",
      blueprint_code: blueprint?.blueprint_code ?? batch.blueprint_id,
      equipment_code: eq?.asset_code ?? batch.equipment_asset_id,
      equipment_name: eq?.asset_name ?? "Plant Asset",
      operator_name: operator?.full_name ?? "MFG Operator",
      bom_allocations: bomAllocations,
    };
  });

  const design_verified_contracts: ManufacturingContractSummary[] = contracts
    .filter((c) => c.stage === "DESIGN_VERIFIED")
    .map((contract) => {
      const partner = partnerMap.get(contract.partner_id);
      if (!partner) {
        throw new Error(`Missing partner ${contract.partner_id}`);
      }
      const contractBatches = allBatches.filter(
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
      const contractBlueprints = blueprints.filter(
        (b) =>
          b.contract_id === contract.id && b.verification_status === "VERIFIED"
      );

      return {
        contract,
        partner,
        verified_blueprints: contractBlueprints,
        completed_batches_count: completedCount,
        in_progress_batches_count: inProgressCount,
        queued_batches_count: queuedCount,
        can_mark_fabricated: completedCount >= 1 && inProgressCount === 0,
      };
    });

  return {
    batches,
    design_verified_contracts,
    inventory,
    equipment,
  };
}

export async function launchProductionBatch(
  actorBadgeId: string,
  input: LaunchBatchInput
): Promise<ServiceResult<ProductionBatchRecord>> {
  if (
    !isValidUuid(input.contract_id) ||
    !isValidUuid(input.blueprint_id) ||
    !isValidUuid(input.equipment_asset_id)
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Select a valid contract, verified blueprint, and CNC mill asset.",
    };
  }
  if (
    !Number.isFinite(input.target_quantity) ||
    input.target_quantity <= 0 ||
    input.target_quantity > MAX_QUANTITY_UNITS
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Target batch quantity must be a positive integer.",
    };
  }

  const validAllocations = input.bom_allocations.filter(
    (a) =>
      isValidUuid(a.inventory_item_id) &&
      Number.isFinite(a.quantity_allocated) &&
      a.quantity_allocated > 0
  );
  if (validAllocations.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Allocate at least one Ordnance BOM material item before launching a batch.",
    };
  }

  const requestedByItem = new Map<string, number>();
  for (const alloc of validAllocations) {
    requestedByItem.set(
      alloc.inventory_item_id,
      (requestedByItem.get(alloc.inventory_item_id) ?? 0) +
        alloc.quantity_allocated
    );
  }
  const sortedItemIds = Array.from(requestedByItem.keys()).sort();

  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 LIMIT 1",
      [input.contract_id]
    );
    if (cRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Selected contract not found.",
      };
    }
    const contract = mapContractRow(cRes.rows[0]);
    if (contract.stage !== "DESIGN_VERIFIED") {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Production batches can only be launched for DESIGN_VERIFIED contracts (${contract.contract_number} is at ${contract.stage}).`,
      };
    }

    const bpRes = await client.query(
      "SELECT * FROM blueprints WHERE id = $1 AND contract_id = $2 LIMIT 1",
      [input.blueprint_id, contract.id]
    );
    if (bpRes.rows.length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Selected blueprint does not belong to the chosen contract.",
      };
    }
    const blueprint = mapBlueprintRow(bpRes.rows[0]);
    if (blueprint.verification_status !== "VERIFIED") {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Blueprint ${blueprint.blueprint_code} (${blueprint.revision}) is ${blueprint.verification_status}. Only VERIFIED blueprints can be dispatched to 5-axis CNC fabrication.`,
      };
    }

    const eqRes = await client.query(
      "SELECT * FROM equipment_assets WHERE id = $1 FOR UPDATE",
      [input.equipment_asset_id]
    );
    if (eqRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Selected manufacturing equipment asset not found.",
      };
    }
    const asset = mapEquipmentRow(eqRes.rows[0]);
    if (asset.asset_type !== "CNC_MILL") {
      return {
        ok: false,
        code: "EQUIPMENT_UNAVAILABLE",
        error: `Asset ${asset.asset_code} (${asset.asset_type}) is not a CNC milling unit. Select an ONLINE 5-Axis CNC Mill.`,
      };
    }
    if (asset.status !== "ONLINE") {
      return {
        ok: false,
        code: "EQUIPMENT_UNAVAILABLE",
        error: `Equipment ${asset.asset_code} is currently ${asset.status}. Select an ONLINE CNC mill.`,
      };
    }

    // Lock all requested BOM rows in deterministic ID order (FOR UPDATE)
    const invRes = await client.query(
      "SELECT * FROM inventory_items WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE",
      [sortedItemIds]
    );
    const invMap = new Map(
      invRes.rows.map(mapInventoryRow).map((i) => [i.id, i])
    );

    for (const itemId of sortedItemIds) {
      const requestedQty = requestedByItem.get(itemId)!;
      const inv = invMap.get(itemId);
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

    const batchCode = await generateUniqueBatchCodeTx(
      client,
      contract.contract_number
    );

    const insertedBatch = await client.query(
      `INSERT INTO production_batches (
         batch_code, contract_id, blueprint_id, equipment_asset_id, operator_id,
         target_quantity, completed_quantity, defect_count, status,
         scada_spindle_rpm, scada_temp_c, started_at
       ) VALUES ($1,$2,$3,$4,$5,$6,0,0,'IN_PROGRESS',13650,51.4,NOW())
       RETURNING *`,
      [
        batchCode,
        contract.id,
        blueprint.id,
        asset.id,
        auth.actor.id,
        Math.round(input.target_quantity),
      ]
    );
    const batchRecord = mapBatchRow(insertedBatch.rows[0]);

    const newlyLowItems: InventoryItemRecord[] = [];
    for (const itemId of sortedItemIds) {
      const requestedQty = requestedByItem.get(itemId)!;
      const inv = invMap.get(itemId)!;
      const wasAbove = inv.quantity_on_hand > inv.reorder_level;
      const nextQty =
        Math.round((inv.quantity_on_hand - requestedQty) * 1000) / 1000;

      const updatedInvRes = await client.query(
        "UPDATE inventory_items SET quantity_on_hand = $2, updated_at = NOW() WHERE id = $1 RETURNING *",
        [inv.id, nextQty]
      );
      const updatedInv = mapInventoryRow(updatedInvRes.rows[0]);
      if (wasAbove && updatedInv.quantity_on_hand <= updatedInv.reorder_level) {
        newlyLowItems.push(updatedInv);
      }

      await client.query(
        `INSERT INTO batch_bom_usage (
           batch_id, inventory_item_id, quantity_allocated, quantity_consumed
         ) VALUES ($1,$2,$3,0)`,
        [batchRecord.id, inv.id, requestedQty]
      );
    }

    await client.query(
      "UPDATE equipment_assets SET status = 'BUSY', utilization_pct = 85 WHERE id = $1",
      [asset.id]
    );

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CNC_BATCH_LAUNCHED",
      entity_table: "production_batches",
      entity_id: batchRecord.id,
      severity: "INFO",
      details: `Launched ${batchRecord.batch_code} (${batchRecord.target_quantity} units for ${contract.contract_number}) on ${asset.asset_code} with ${sortedItemIds.length} BOM deduction(s).`,
      ip_source: "SCADA-172.16.4.8",
    });

    for (const low of newlyLowItems) {
      await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "INVENTORY_LOW_STOCK_ALERT",
        entity_table: "inventory_items",
        entity_id: low.id,
        severity: "WARNING",
        details: `${low.item_name} dropped to ${low.quantity_on_hand} ${low.unit_of_measure} (reorder threshold: ${low.reorder_level} ${low.unit_of_measure}).`,
        ip_source: "SCADA-172.16.4.8",
      });
    }

    return { ok: true, data: batchRecord, audit_id: audit.id };
  });
}

export async function advanceBatchMachining(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  if (!isValidUuid(batchId)) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const bRes = await client.query(
      "SELECT * FROM production_batches WHERE id = $1 FOR UPDATE",
      [batchId]
    );
    if (bRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Production batch not found.",
      };
    }
    const batch = mapBatchRow(bRes.rows[0]);
    if (batch.status !== "IN_PROGRESS") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Only IN_PROGRESS batches can advance machining (current status: ${batch.status}).`,
      };
    }
    if (batch.completed_quantity >= batch.target_quantity) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Batch ${batch.batch_code} has reached 100% (${batch.completed_quantity}/${batch.target_quantity} units). Click "Complete batch" to finalize and release the CNC unit.`,
      };
    }

    const increment = Math.max(1, Math.ceil(batch.target_quantity * 0.25));
    const nextCompleted = Math.min(
      batch.target_quantity,
      batch.completed_quantity + increment
    );
    const nextRpm = 13800 + (nextCompleted % 600);
    const progressRatio = nextCompleted / batch.target_quantity;
    const nextTemp = Math.round((50.5 + progressRatio * 7.2) * 10) / 10;

    const updatedRes = await client.query(
      `UPDATE production_batches
       SET completed_quantity = $2, scada_spindle_rpm = $3, scada_temp_c = $4
       WHERE id = $1
       RETURNING *`,
      [batch.id, nextCompleted, nextRpm, nextTemp]
    );
    const updated = mapBatchRow(updatedRes.rows[0]);

    await client.query(
      `UPDATE batch_bom_usage
       SET quantity_consumed = ROUND(quantity_allocated * $2::numeric)
       WHERE batch_id = $1`,
      [batch.id, progressRatio]
    );

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CNC_BATCH_PROGRESS",
      entity_table: "production_batches",
      entity_id: updated.id,
      severity: "INFO",
      details: `Advanced ${updated.batch_code} machining to ${updated.completed_quantity}/${updated.target_quantity} units (${Math.round(progressRatio * 100)}%).`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

export async function logBatchDefect(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  if (!isValidUuid(batchId)) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const bRes = await client.query(
      "SELECT * FROM production_batches WHERE id = $1 FOR UPDATE",
      [batchId]
    );
    if (bRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Production batch not found.",
      };
    }
    const batch = mapBatchRow(bRes.rows[0]);
    if (batch.status === "COMPLETED" || batch.status === "QUEUED") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          batch.status === "COMPLETED"
            ? "Cannot log machining defects on an already completed batch."
            : "Start the queued batch before logging machining defects.",
      };
    }

    const updatedRes = await client.query(
      "UPDATE production_batches SET defect_count = defect_count + 1 WHERE id = $1 RETURNING *",
      [batch.id]
    );
    const updated = mapBatchRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CNC_BATCH_DEFECT_LOGGED",
      entity_table: "production_batches",
      entity_id: updated.id,
      severity: "WARNING",
      details: `Logged dimensional tolerance defect #${updated.defect_count} on ${updated.batch_code}.`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

export async function setBatchStatus(
  actorBadgeId: string,
  batchId: string,
  nextStatus: Extract<ProductionBatchStatus, "IN_PROGRESS" | "HALTED">
): Promise<ServiceResult<ProductionBatchRecord>> {
  if (!isValidUuid(batchId)) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const bRes = await client.query(
      "SELECT * FROM production_batches WHERE id = $1 FOR UPDATE",
      [batchId]
    );
    if (bRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Production batch not found.",
      };
    }
    const batch = mapBatchRow(bRes.rows[0]);
    if (batch.status === "COMPLETED") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Completed batches cannot be reopened.",
      };
    }

    const eqRes = await client.query(
      "SELECT * FROM equipment_assets WHERE id = $1 FOR UPDATE",
      [batch.equipment_asset_id]
    );
    const asset = eqRes.rows[0] ? mapEquipmentRow(eqRes.rows[0]) : null;

    let updated: ProductionBatchRecord;
    if (nextStatus === "IN_PROGRESS") {
      if (asset && asset.status !== "ONLINE" && batch.status !== "IN_PROGRESS") {
        return {
          ok: false,
          code: "EQUIPMENT_UNAVAILABLE",
          error: `Assigned asset ${asset.asset_code} is currently ${asset.status}. Free it or clear maintenance before starting ${batch.batch_code}.`,
        };
      }
      const res = await client.query(
        `UPDATE production_batches
         SET status = 'IN_PROGRESS',
             started_at = COALESCE(started_at, NOW()),
             scada_spindle_rpm = COALESCE(scada_spindle_rpm, 13400),
             scada_temp_c = COALESCE(scada_temp_c, 50.8)
         WHERE id = $1
         RETURNING *`,
        [batch.id]
      );
      updated = mapBatchRow(res.rows[0]);
    } else {
      const res = await client.query(
        `UPDATE production_batches
         SET status = 'HALTED', scada_spindle_rpm = 0, scada_temp_c = 28.4
         WHERE id = $1
         RETURNING *`,
        [batch.id]
      );
      updated = mapBatchRow(res.rows[0]);
    }

    await syncEquipmentUtilizationTx(client, batch.equipment_asset_id);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action:
        nextStatus === "HALTED" ? "CNC_BATCH_HALTED" : "CNC_BATCH_RESUMED",
      entity_table: "production_batches",
      entity_id: updated.id,
      severity: nextStatus === "HALTED" ? "WARNING" : "INFO",
      details: `${nextStatus === "HALTED" ? "Halted" : "Started/Resumed"} batch ${updated.batch_code} on ${asset?.asset_code ?? batch.equipment_asset_id}.`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

export async function completeProductionBatch(
  actorBadgeId: string,
  batchId: string
): Promise<ServiceResult<ProductionBatchRecord>> {
  if (!isValidUuid(batchId)) {
    return { ok: false, code: "NOT_FOUND", error: "Production batch not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const bRes = await client.query(
      "SELECT * FROM production_batches WHERE id = $1 FOR UPDATE",
      [batchId]
    );
    if (bRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Production batch not found.",
      };
    }
    const batch = mapBatchRow(bRes.rows[0]);
    if (batch.status === "COMPLETED") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Batch ${batch.batch_code} is already marked COMPLETED.`,
      };
    }

    const updatedRes = await client.query(
      `UPDATE production_batches
       SET status = 'COMPLETED',
           completed_quantity = target_quantity,
           scada_spindle_rpm = NULL,
           scada_temp_c = NULL,
           started_at = COALESCE(started_at, NOW()),
           completed_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [batch.id]
    );
    const updated = mapBatchRow(updatedRes.rows[0]);

    await client.query(
      "UPDATE batch_bom_usage SET quantity_consumed = quantity_allocated WHERE batch_id = $1",
      [batch.id]
    );

    await syncEquipmentUtilizationTx(client, batch.equipment_asset_id);

    const eqRes = await client.query(
      "SELECT asset_code FROM equipment_assets WHERE id = $1 LIMIT 1",
      [batch.equipment_asset_id]
    );
    const assetCode = eqRes.rows[0]?.asset_code ?? batch.equipment_asset_id;

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CNC_BATCH_COMPLETED",
      entity_table: "production_batches",
      entity_id: updated.id,
      severity: "INFO",
      details: `Completed batch ${updated.batch_code} (${updated.completed_quantity}/${updated.target_quantity} units, ${updated.defect_count} defects); released ${assetCode} to ONLINE.`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

export async function markContractFabricated(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [contractId]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const contract = mapContractRow(cRes.rows[0]);

    const gate = assertStageGateTransition(
      contract,
      "DESIGN_VERIFIED",
      "FABRICATED"
    );
    if (!gate.ok) {
      return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
    }

    const countsRes = await client.query<{
      completed_cnt: number;
      in_progress_cnt: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_cnt,
         COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::int AS in_progress_cnt
       FROM production_batches
       WHERE contract_id = $1`,
      [contract.id]
    );
    const completedCount = Number(countsRes.rows[0]?.completed_cnt ?? 0);
    const inProgressCount = Number(countsRes.rows[0]?.in_progress_cnt ?? 0);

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

    const updatedRes = await client.query(
      "UPDATE contracts SET stage = 'FABRICATED', updated_at = NOW() WHERE id = $1 RETURNING *",
      [contract.id]
    );
    const updated = mapContractRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CONTRACT_FABRICATED",
      entity_table: "contracts",
      entity_id: updated.id,
      severity: "INFO",
      details: `Advanced ${updated.contract_number} to FABRICATED (${completedCount} completed lot(s)) — unlocked BP4 Live-Fire AS9100 QA.`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: updated, audit_id: audit.id };
  });
}

export async function restockInventoryItem(
  actorBadgeId: string,
  input: RestockMaterialInput
): Promise<ServiceResult<InventoryItemRecord>> {
  if (!isValidUuid(input.inventory_item_id)) {
    return { ok: false, code: "NOT_FOUND", error: "Inventory item not found." };
  }
  if (
    !Number.isFinite(input.add_quantity) ||
    input.add_quantity <= 0 ||
    input.add_quantity > MAX_INVENTORY_DELTA
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Restock quantity must be a positive number (max 1,000,000).",
    };
  }

  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const invRes = await client.query(
      "SELECT * FROM inventory_items WHERE id = $1 FOR UPDATE",
      [input.inventory_item_id]
    );
    if (invRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Inventory item not found.",
      };
    }
    const existing = mapInventoryRow(invRes.rows[0]);
    const nextQty =
      Math.round((existing.quantity_on_hand + input.add_quantity) * 1000) /
      1000;
    const nextLot = input.lot_number?.trim()
      ? input.lot_number.trim().toUpperCase()
      : existing.lot_number;

    const updatedRes = await client.query(
      "UPDATE inventory_items SET quantity_on_hand = $2, lot_number = $3, updated_at = NOW() WHERE id = $1 RETURNING *",
      [existing.id, nextQty, nextLot]
    );
    const item = mapInventoryRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "INVENTORY_RESTOCKED",
      entity_table: "inventory_items",
      entity_id: item.id,
      severity: "INFO",
      details: `Replenished ${item.item_name} (${item.sku}) by +${input.add_quantity} ${item.unit_of_measure} → new balance ${item.quantity_on_hand} ${item.unit_of_measure} (Lot ${item.lot_number}).`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: item, audit_id: audit.id };
  });
}

export async function toggleEquipmentMaintenance(
  actorBadgeId: string,
  assetId: string
): Promise<ServiceResult<EquipmentAssetRecord>> {
  if (!isValidUuid(assetId)) {
    return { ok: false, code: "NOT_FOUND", error: "Equipment asset not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const eqRes = await client.query(
      "SELECT * FROM equipment_assets WHERE id = $1 FOR UPDATE",
      [assetId]
    );
    if (eqRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Equipment asset not found.",
      };
    }
    const existing = mapEquipmentRow(eqRes.rows[0]);
    if (existing.status === "BUSY") {
      return {
        ok: false,
        code: "EQUIPMENT_UNAVAILABLE",
        error: `Cannot toggle maintenance on ${existing.asset_code} while BUSY on an active CNC batch. Halt or complete the batch first.`,
      };
    }

    const nextStatus =
      existing.status === "MAINTENANCE" ? "ONLINE" : "MAINTENANCE";
    const nextUtil =
      nextStatus === "MAINTENANCE"
        ? 0
        : existing.asset_type === "CNC_MILL"
          ? 15
          : 22;

    const updatedRes = await client.query(
      "UPDATE equipment_assets SET status = $2, utilization_pct = $3 WHERE id = $1 RETURNING *",
      [existing.id, nextStatus, nextUtil]
    );
    const asset = mapEquipmentRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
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

    return { ok: true, data: asset, audit_id: audit.id };
  });
}

export async function logEquipmentCalibration(
  actorBadgeId: string,
  assetId: string
): Promise<ServiceResult<EquipmentAssetRecord>> {
  if (!isValidUuid(assetId)) {
    return { ok: false, code: "NOT_FOUND", error: "Equipment asset not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "MFG_TECH",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const eqRes = await client.query(
      "SELECT * FROM equipment_assets WHERE id = $1 FOR UPDATE",
      [assetId]
    );
    if (eqRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Equipment asset not found.",
      };
    }

    const updatedRes = await client.query(
      `UPDATE equipment_assets
       SET last_calibration_at = NOW(),
           next_maintenance_at = NOW() + INTERVAL '60 days'
       WHERE id = $1
       RETURNING *`,
      [assetId]
    );
    const asset = mapEquipmentRow(updatedRes.rows[0]);

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "EQUIPMENT_CALIBRATED",
      entity_table: "equipment_assets",
      entity_id: asset.id,
      severity: "INFO",
      details: `Logged AS9100 precision calibration verification for ${asset.asset_code} (${asset.firmware_version}).`,
      ip_source: "SCADA-172.16.4.8",
    });

    return { ok: true, data: asset, audit_id: audit.id };
  });
}

// ----------------------------------------------------------------------------
// BP4 — Live-Fire Ballistic Telemetry & AS9100 QA Certification (/qa-testing)
// ----------------------------------------------------------------------------

export async function getQaTestingModuleData(): Promise<QaTestingModuleData> {
  const [
    contractsRes,
    partnersRes,
    batchesRes,
    equipmentRes,
    usersRes,
    testsRes,
    blueprintsRes,
  ] = await Promise.all([
    dbQuery("SELECT * FROM contracts ORDER BY created_at DESC"),
    dbQuery("SELECT * FROM partners"),
    dbQuery(
      "SELECT * FROM production_batches ORDER BY completed_at DESC NULLS LAST, batch_code DESC"
    ),
    dbQuery("SELECT * FROM equipment_assets"),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users`),
    dbQuery("SELECT * FROM live_fire_tests ORDER BY tested_at DESC"),
    dbQuery(
      "SELECT contract_id, caliber_mm, mass_grams FROM blueprints ORDER BY CASE WHEN verification_status = 'VERIFIED' THEN 0 ELSE 1 END, created_at DESC"
    ),
  ]);

  const qaEligibleStages = new Set<ContractStage>([
    "FABRICATED",
    "AS9100_CERTIFIED",
    "ITAR_DISPATCHED",
  ]);
  const allContracts = contractsRes.rows.map(mapContractRow);
  const eligibleContractsRaw = allContracts.filter((c) =>
    qaEligibleStages.has(c.stage)
  );

  const partnerMap = new Map(
    partnersRes.rows.map(mapPartnerRow).map((p) => [p.id, p])
  );
  const contractMap = new Map(allContracts.map((c) => [c.id, c]));
  const batches = batchesRes.rows.map(mapBatchRow);
  const batchMap = new Map(batches.map((b) => [b.id, b]));
  const equipment = equipmentRes.rows.map(mapEquipmentRow);
  const equipmentMap = new Map(equipment.map((e) => [e.id, e]));
  const userMap = new Map(
    usersRes.rows.map(mapSafeUserRow).map((u) => [u.id, u])
  );
  const allTestsDesc = testsRes.rows.map(mapLiveFireRow);
  const blueprintSpecByContract = new Map<
    string,
    { caliber_mm: number; mass_grams: number }
  >();
  for (const row of blueprintsRes.rows as Array<{
    contract_id: string;
    caliber_mm: string | number;
    mass_grams: string | number;
  }>) {
    if (blueprintSpecByContract.has(row.contract_id)) continue;
    const caliberMm = Number(row.caliber_mm);
    const massGrams = Number(row.mass_grams);
    if (Number.isFinite(caliberMm) && caliberMm > 0 && Number.isFinite(massGrams) && massGrams > 0) {
      blueprintSpecByContract.set(row.contract_id, {
        caliber_mm: caliberMm,
        mass_grams: massGrams,
      });
    }
  }

  const eligible_contracts: QaContractOption[] = eligibleContractsRaw.map(
    (contract) => {
      const partner = partnerMap.get(contract.partner_id);
      if (!partner) {
        throw new Error(`Missing partner ${contract.partner_id}`);
      }
      const completedBatch =
        batches.find(
          (b) => b.contract_id === contract.id && b.status === "COMPLETED"
        ) ??
        batches.find((b) => b.contract_id === contract.id) ??
        null;

      const contractTests = allTestsDesc.filter(
        (t) => t.contract_id === contract.id
      );
      const passed = contractTests.filter((t) => t.as9100_pass);
      const failed = contractTests.filter((t) => !t.as9100_pass);
      const latestPass = passed[0] ?? null;
      const bpSpec = blueprintSpecByContract.get(contract.id) ?? null;

      return {
        contract,
        partner,
        completed_batch: completedBatch,
        active_caliber_mm: bpSpec?.caliber_mm ?? null,
        active_projectile_mass_g: bpSpec?.mass_grams ?? null,
        passed_tests_count: passed.length,
        failed_tests_count: failed.length,
        latest_certificate_number: latestPass?.certificate_number ?? null,
        can_certify_as9100:
          contract.stage === "FABRICATED" && passed.length >= 1,
      };
    }
  );

  const tests: LiveFireTestView[] = allTestsDesc.map((test) => {
    const contract = contractMap.get(test.contract_id);
    const partner = contract ? partnerMap.get(contract.partner_id) : null;
    const batch = batchMap.get(test.batch_id);
    const rig = equipmentMap.get(test.rig_asset_id);
    const inspector = userMap.get(test.inspector_id);
    return {
      test,
      contract_number: contract?.contract_number ?? test.contract_id,
      contract_title: contract?.title ?? "Defense Contract",
      partner_name: partner?.organization_name ?? "Defense Partner",
      batch_code: batch?.batch_code ?? test.batch_id,
      rig_code: rig?.asset_code ?? "RIG-BAL-01",
      inspector_name: inspector?.full_name ?? "QA Inspector",
      inspector_badge_id: inspector?.badge_id ?? "CAC-QA-004",
    };
  });

  const rig =
    equipment.find((e) => e.asset_type === "BALLISTIC_RIG") ?? null;

  return {
    eligible_contracts,
    tests,
    rig_asset: rig,
  };
}

export async function runLiveFireTelemetryCapture(
  actorBadgeId: string,
  input: RunLiveFireCaptureInput
): Promise<ServiceResult<LiveFireTestRecord>> {
  if (!isValidUuid(input.contract_id) || !isValidUuid(input.batch_id)) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected contract or completed batch was not found.",
    };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "QA_INSPECTOR",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 LIMIT 1",
      [input.contract_id]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const contract = mapContractRow(cRes.rows[0]);

    if (contract.stage === "ITAR_DISPATCHED") {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Contract ${contract.contract_number} is sealed at ITAR_DISPATCHED and cannot accept new live-fire tests.`,
      };
    }
    if (
      contract.stage !== "FABRICATED" &&
      contract.stage !== "AS9100_CERTIFIED"
    ) {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `Live-fire QA requires a FABRICATED lot (${contract.contract_number} is at ${contract.stage}).`,
      };
    }

    const bRes = await client.query(
      "SELECT * FROM production_batches WHERE id = $1 AND contract_id = $2 AND status = 'COMPLETED' LIMIT 1",
      [input.batch_id, contract.id]
    );
    if (bRes.rows.length === 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          "Linked COMPLETED production batch not found for this contract.",
      };
    }
    const batch = mapBatchRow(bRes.rows[0]);

    const rigRes = await client.query(
      "SELECT * FROM equipment_assets WHERE asset_type = 'BALLISTIC_RIG' LIMIT 1 FOR UPDATE"
    );
    const rig = rigRes.rows[0] ? mapEquipmentRow(rigRes.rows[0]) : null;
    if (!rig || rig.status === "MAINTENANCE" || rig.status === "OFFLINE") {
      return {
        ok: false,
        code: "EQUIPMENT_UNAVAILABLE",
        error:
          "RIG-BAL-01 firing chamber telemetry rig is offline or in maintenance.",
      };
    }

    const rounds = Math.min(100, Math.max(1, Math.round(input.rounds_fired)));
    const simRes = await client.query<{ muzzle_velocity_mps: number }>(
      `SELECT bs.muzzle_velocity_mps
       FROM ballistic_simulations bs
       INNER JOIN blueprints bp ON bp.id = bs.blueprint_id
       WHERE bp.contract_id = $1
       ORDER BY bs.simulated_at DESC
       LIMIT 1`,
      [contract.id]
    );
    const simVel = simRes.rows[0]?.muzzle_velocity_mps;

    const previewSeqRes = await client.query<{ cnt: number }>(
      "SELECT COUNT(*)::int AS cnt FROM live_fire_tests"
    );
    const previewSeq = Number(previewSeqRes.rows[0]?.cnt ?? 0);

    const generated = generateLiveFireTelemetry({
      rounds_fired: rounds,
      inject_fault: input.inject_fault,
      seed_offset: previewSeq + rounds,
      target_velocity_mps: simVel
        ? Math.min(1650, Math.max(820, Number(simVel)))
        : 930,
    });

    const { testCode, certNumber, seedSeq: nextSeq } =
      await generateUniqueLiveFireCodesTx(
        client,
        contract.contract_number,
        generated.as9100_pass
      );

    const defaultNotes = generated.as9100_pass
      ? `Nominal RIG-BAL-01 live-fire series (${rounds} rounds). All AS9100D pressure, velocity, and dispersion tolerances satisfied.`
      : `FAULT DETECTED: ${generated.failure_reasons.join("; ")}. Lot quarantined pending engineering disposition.`;

    const inserted = await client.query(
      `INSERT INTO live_fire_tests (
         test_code, contract_id, batch_id, rig_asset_id, inspector_id,
         rounds_fired, mean_velocity_mps, peak_pressure_mpa, dispersion_moa,
         as9100_pass, certificate_number, telemetry_series_json, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)
       RETURNING *`,
      [
        testCode,
        contract.id,
        batch.id,
        rig.id,
        auth.actor.id,
        rounds,
        generated.mean_velocity_mps,
        generated.peak_pressure_mpa,
        generated.dispersion_moa,
        generated.as9100_pass,
        certNumber,
        JSON.stringify(generated.telemetry_series_json),
        input.notes?.trim() ? input.notes.trim() : defaultNotes,
      ]
    );
    const record = mapLiveFireRow(inserted.rows[0]);

    const nextRigUtil = Math.min(82, Math.max(42, 48 + (nextSeq % 4) * 8));
    await client.query(
      "UPDATE equipment_assets SET utilization_pct = $2 WHERE id = $1",
      [rig.id, nextRigUtil]
    );

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: generated.as9100_pass
        ? "LIVE_FIRE_AS9100_PASS"
        : "LIVE_FIRE_AS9100_FAIL",
      entity_table: "live_fire_tests",
      entity_id: record.id,
      severity: generated.as9100_pass ? "INFO" : "CRITICAL",
      details: generated.as9100_pass
        ? `Captured ${record.test_code} (${rounds} rds, ${record.peak_pressure_mpa} MPa, ${record.dispersion_moa} MOA) — Issued ${certNumber}.`
        : `Captured ${record.test_code} FAILED AS9100 (${record.peak_pressure_mpa} MPa, ${record.dispersion_moa} MOA) — Dispatch blocked.`,
      ip_source: "RANGE-10.42.5.30",
    });

    return { ok: true, data: record, audit_id: audit.id };
  });
}

export async function certifyAs9100AndUnlockItar(
  actorBadgeId: string,
  contractId: string
): Promise<ServiceResult<ContractRecord>> {
  if (!isValidUuid(contractId)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "QA_INSPECTOR",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    const cRes = await client.query(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [contractId]
    );
    if (cRes.rows.length === 0) {
      return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
    }
    const contract = mapContractRow(cRes.rows[0]);

    const gate = assertStageGateTransition(
      contract,
      "FABRICATED",
      "AS9100_CERTIFIED"
    );
    if (!gate.ok) {
      return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
    }

    const passRes = await client.query(
      `SELECT * FROM live_fire_tests
       WHERE contract_id = $1 AND as9100_pass = TRUE
       ORDER BY tested_at DESC
       LIMIT 1`,
      [contract.id]
    );
    if (passRes.rows.length === 0) {
      return {
        ok: false,
        code: "STAGE_GATE_VIOLATION",
        error: `AS9100 certification blocked for ${contract.contract_number}: at least one passing live-fire telemetry capture is required.`,
      };
    }
    const latestPass = mapLiveFireRow(passRes.rows[0]);

    const pRes = await client.query(
      "SELECT * FROM partners WHERE id = $1 LIMIT 1",
      [contract.partner_id]
    );
    const partner = pRes.rows[0] ? mapPartnerRow(pRes.rows[0]) : null;
    const nextClearanceStatus = partner?.itar_verified
      ? "PENDING_REVIEW"
      : "HOLD_UNVERIFIED_PARTNER";

    const updatedContractRes = await client.query(
      "UPDATE contracts SET stage = 'AS9100_CERTIFIED', updated_at = NOW() WHERE id = $1 RETURNING *",
      [contract.id]
    );
    const updatedContract = mapContractRow(updatedContractRes.rows[0]);

    const existingDispRes = await client.query(
      "SELECT * FROM itar_dispatches WHERE contract_id = $1 FOR UPDATE",
      [contract.id]
    );
    if (existingDispRes.rows.length > 0) {
      const existingDisp = mapItarDispatchRow(existingDispRes.rows[0]);
      if (existingDisp.clearance_status !== "DISPATCHED") {
        await client.query(
          "UPDATE itar_dispatches SET batch_id = $2, clearance_status = $3 WHERE id = $1",
          [existingDisp.id, latestPass.batch_id, nextClearanceStatus]
        );
      }
    } else {
      const officerRes = await client.query(
        "SELECT id FROM users WHERE role = 'ITAR_OFFICER' AND is_active = TRUE LIMIT 1"
      );
      const officerId = String(officerRes.rows[0]?.id ?? auth.actor.id);
      const dispatchCode = await generateUniqueDispatchCodeTx(
        client,
        contract.contract_number
      );
      await client.query(
        `INSERT INTO itar_dispatches (
           dispatch_code, contract_id, batch_id, partner_id, officer_id,
           clearance_status
         ) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          dispatchCode,
          contract.id,
          latestPass.batch_id,
          contract.partner_id,
          officerId,
          nextClearanceStatus,
        ]
      );
    }

    const audit = await appendAuditLogTx(client, {
      actor: auth.actor,
      action: "CONTRACT_AS9100_CERTIFIED",
      entity_table: "contracts",
      entity_id: updatedContract.id,
      severity: "INFO",
      details: `Certified ${updatedContract.contract_number} under ${latestPass.certificate_number ?? "AS9100"} — unlocked BP5 ITAR Compliance Gateway.`,
      ip_source: "RANGE-10.42.5.30",
    });

    return { ok: true, data: updatedContract, audit_id: audit.id };
  });
}

// ----------------------------------------------------------------------------
// BP5 — ITAR Export Clearance & Cryptographic Audit Ledger (/itar-compliance)
// ----------------------------------------------------------------------------

export async function verifyAuditChain(): Promise<AuditChainVerificationResult> {
  return computeAuditChainVerificationInternal();
}

export async function getItarComplianceModuleData(): Promise<ItarComplianceModuleData> {
  const [
    contractsRes,
    partnersRes,
    dispatchesRes,
    testsRes,
    batchesRes,
    usersRes,
    auditsRes,
    hsmRes,
    backupRes,
  ] = await Promise.all([
    dbQuery("SELECT * FROM contracts ORDER BY created_at DESC"),
    dbQuery("SELECT * FROM partners"),
    dbQuery("SELECT * FROM itar_dispatches"),
    dbQuery(
      "SELECT * FROM live_fire_tests WHERE as9100_pass = TRUE AND certificate_number IS NOT NULL ORDER BY tested_at DESC"
    ),
    dbQuery("SELECT * FROM production_batches"),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users`),
    dbQuery("SELECT * FROM audit_logs ORDER BY seq_no DESC"),
    dbQuery(
      "SELECT * FROM equipment_assets WHERE asset_type = 'HSM_CRYPTO' LIMIT 1"
    ),
    dbQuery("SELECT log_id FROM audit_tamper_backups LIMIT 1"),
  ]);

  const contracts = contractsRes.rows.map(mapContractRow);
  const partnerMap = new Map(
    partnersRes.rows.map(mapPartnerRow).map((p) => [p.id, p])
  );
  const dispatches = dispatchesRes.rows.map(mapItarDispatchRow);
  const passingTestsDesc = testsRes.rows.map(mapLiveFireRow);
  const batches = batchesRes.rows.map(mapBatchRow);
  const batchMap = new Map(batches.map((b) => [b.id, b]));
  const userMap = new Map(
    usersRes.rows.map(mapSafeUserRow).map((u) => [u.id, u])
  );

  const relevantContracts = contracts.filter((contract) => {
    if (
      contract.stage === "AS9100_CERTIFIED" ||
      contract.stage === "ITAR_DISPATCHED"
    ) {
      return true;
    }
    const partner = partnerMap.get(contract.partner_id);
    const hasHold = dispatches.some(
      (d) =>
        d.contract_id === contract.id &&
        d.clearance_status === "HOLD_UNVERIFIED_PARTNER"
    );
    return hasHold || partner?.itar_verified === false;
  });

  const clearance_items: ItarClearanceItem[] = relevantContracts.map(
    (contract) => {
      const partner = partnerMap.get(contract.partner_id)!;
      const dispatch =
        dispatches.find((d) => d.contract_id === contract.id) ?? null;
      const latestPass =
        passingTestsDesc.find((t) => t.contract_id === contract.id) ?? null;

      const linkedBatchId =
        dispatch?.batch_id ??
        latestPass?.batch_id ??
        batches.find(
          (b) => b.contract_id === contract.id && b.status === "COMPLETED"
        )?.id ??
        null;
      const linkedBatch = linkedBatchId ? batchMap.get(linkedBatchId) : null;
      const officer = dispatch ? userMap.get(dispatch.officer_id) : null;

      const blocking_reasons: string[] = [];
      if (contract.stage !== "AS9100_CERTIFIED") {
        if (contract.stage === "ITAR_DISPATCHED") {
          blocking_reasons.push("Already dispatched and permanently sealed.");
        } else {
          blocking_reasons.push(
            `Awaiting upstream stage gates (currently ${contract.stage}).`
          );
        }
      }
      if (!partner.itar_verified) {
        blocking_reasons.push(
          `ITAR HOLD: ${partner.organization_name} lacks verified DDTC standing.`
        );
      }
      if (!latestPass?.certificate_number) {
        blocking_reasons.push("Missing passing AS9100 ballistic certificate.");
      }

      const is_ready_for_dispatch =
        contract.stage === "AS9100_CERTIFIED" &&
        partner.itar_verified &&
        Boolean(latestPass?.certificate_number);

      return {
        contract,
        partner,
        dispatch,
        batch_code: linkedBatch?.batch_code ?? null,
        batch_id: linkedBatch?.id ?? null,
        as9100_certificate_number: latestPass?.certificate_number ?? null,
        as9100_tested_at: latestPass?.tested_at ?? null,
        officer_name: officer?.full_name ?? null,
        is_ready_for_dispatch,
        blocking_reasons,
      };
    }
  );

  return {
    clearance_items,
    audit_logs: auditsRes.rows.map(mapAuditLogRow),
    hsm_asset: hsmRes.rows[0] ? mapEquipmentRow(hsmRes.rows[0]) : null,
    has_active_tamper_sim: backupRes.rows.length > 0,
  };
}

export async function clearAndDispatchItar(
  actorBadgeId: string,
  input: ClearAndDispatchItarInput
): Promise<ServiceResult<ItarDispatchRecord>> {
  if (!isValidUuid(input.contract_id)) {
    return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
  }
  const license = input.export_license_number.trim().toUpperCase();
  const manifest = input.transport_manifest_id.trim().toUpperCase();
  if (!license || !manifest) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Both Export License Number and Transport Manifest ID are required.",
    };
  }

  try {
    return await withTransaction(async (client) => {
      const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
        "ITAR_OFFICER",
      ]);
      if (!auth.ok) {
        return { ok: false, code: "FORBIDDEN", error: auth.error };
      }

      const cRes = await client.query(
        "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
        [input.contract_id]
      );
      if (cRes.rows.length === 0) {
        return { ok: false, code: "NOT_FOUND", error: "Contract not found." };
      }
      const contract = mapContractRow(cRes.rows[0]);

      const gate = assertStageGateTransition(
        contract,
        "AS9100_CERTIFIED",
        "ITAR_DISPATCHED"
      );
      if (!gate.ok) {
        return { ok: false, code: "STAGE_GATE_VIOLATION", error: gate.error };
      }

      const pRes = await client.query(
        "SELECT * FROM partners WHERE id = $1 FOR UPDATE",
        [contract.partner_id]
      );
      if (pRes.rows.length === 0) {
        return { ok: false, code: "NOT_FOUND", error: "Partner not found." };
      }
      const partner = mapPartnerRow(pRes.rows[0]);
      if (!partner.itar_verified) {
        return {
          ok: false,
          code: "ITAR_HOLD",
          error: `ITAR HOLD: ${partner.organization_name} is NOT DDTC/ITAR verified. Verify partner DDTC standing before sealing export dispatch.`,
        };
      }

      const passRes = await client.query(
        `SELECT * FROM live_fire_tests
         WHERE contract_id = $1 AND as9100_pass = TRUE AND certificate_number IS NOT NULL
         ORDER BY tested_at DESC
         LIMIT 1`,
        [contract.id]
      );
      if (passRes.rows.length === 0) {
        return {
          ok: false,
          code: "STAGE_GATE_VIOLATION",
          error: `Dispatch blocked: no valid AS9100 certificate found on live_fire_tests for ${contract.contract_number}.`,
        };
      }
      const passingTest = mapLiveFireRow(passRes.rows[0]);

      const now = new Date().toISOString();
      const existingRes = await client.query(
        "SELECT * FROM itar_dispatches WHERE contract_id = $1 FOR UPDATE",
        [contract.id]
      );
      const existing = existingRes.rows[0]
        ? mapItarDispatchRow(existingRes.rows[0])
        : null;

      const dispatchCode =
        existing?.dispatch_code ??
        (await generateUniqueDispatchCodeTx(client, contract.contract_number));

      const hsmSignature = sha256Hex(
        [
          "HSM-SEC-01",
          dispatchCode,
          contract.contract_number,
          partner.cage_code,
          license,
          manifest,
          passingTest.certificate_number!,
          now,
        ].join("|")
      );

      let dispatch: ItarDispatchRecord;
      if (existing) {
        const upRes = await client.query(
          `UPDATE itar_dispatches
           SET batch_id = COALESCE(batch_id, $2),
               officer_id = $3,
               export_license_number = $4,
               transport_manifest_id = $5,
               hsm_signature_hash = $6,
               clearance_status = 'DISPATCHED',
               cleared_at = $7::timestamptz,
               dispatched_at = $7::timestamptz
           WHERE id = $1
           RETURNING *`,
          [
            existing.id,
            passingTest.batch_id,
            auth.actor.id,
            license,
            manifest,
            hsmSignature,
            now,
          ]
        );
        dispatch = mapItarDispatchRow(upRes.rows[0]);
      } else {
        const insRes = await client.query(
          `INSERT INTO itar_dispatches (
             dispatch_code, contract_id, batch_id, partner_id, officer_id,
             export_license_number, hsm_signature_hash, clearance_status,
             transport_manifest_id, cleared_at, dispatched_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,'DISPATCHED',$8,$9::timestamptz,$9::timestamptz)
           RETURNING *`,
          [
            dispatchCode,
            contract.id,
            passingTest.batch_id,
            partner.id,
            auth.actor.id,
            license,
            hsmSignature,
            manifest,
            now,
          ]
        );
        dispatch = mapItarDispatchRow(insRes.rows[0]);
      }

      await client.query(
        "UPDATE contracts SET stage = 'ITAR_DISPATCHED', updated_at = $2::timestamptz WHERE id = $1",
        [contract.id, now]
      );

      await client.query(
        `UPDATE equipment_assets
         SET utilization_pct = LEAST(48, utilization_pct + 7)
         WHERE asset_type = 'HSM_CRYPTO'`
      );

      const audit = await appendAuditLogTx(client, {
        actor: auth.actor,
        action: "ITAR_DISPATCH_SEALED",
        entity_table: "itar_dispatches",
        entity_id: dispatch.id,
        severity: "INFO",
        details: `HSM-SEC-01 sealed ${dispatch.dispatch_code} (${license} / ${manifest}) for ${contract.contract_number} (${partner.organization_name}); contract permanently locked at ITAR_DISPATCHED.`,
        ip_source: "VAULT-10.42.9.2",
      });

      return { ok: true, data: dispatch, audit_id: audit.id };
    });
  } catch (err) {
    const constraint = pgUniqueConstraint(err);
    if (constraint) {
      if (constraint.includes("export_license")) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error: `Export license "${license}" is already assigned to another sealed dispatch.`,
        };
      }
      if (constraint.includes("dispatch_code")) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error: "Generated dispatch code collided with an existing dispatch. Retry sealing.",
        };
      }
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "A dispatch record with these identifiers already exists.",
      };
    }
    throw err;
  }
}

export async function simulateAuditTamper(
  actorBadgeId: string
): Promise<ServiceResult<{ tampered_log_id: string }>> {
  return withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "ITAR_OFFICER",
    ]);
    if (!auth.ok) {
      return { ok: false, code: "FORBIDDEN", error: auth.error };
    }

    await client.query("SELECT pg_advisory_xact_lock($1)", [
      AUDIT_CHAIN_ADVISORY_LOCK_KEY,
    ]);

    const existingBackup = await client.query<{ log_id: string }>(
      "SELECT log_id FROM audit_tamper_backups LIMIT 1 FOR UPDATE"
    );
    if (existingBackup.rows.length > 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Tamper simulation is already active on ${existingBackup.rows[0].log_id}. Click "Verify chain integrity" or "Restore clean chain".`,
      };
    }

    const logsRes = await client.query(
      "SELECT * FROM audit_logs ORDER BY seq_no DESC LIMIT 2"
    );
    if (logsRes.rows.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "No audit records to tamper.",
      };
    }

    // Pick the second-most-recent visible entry (or latest if only 1 exists)
    const targetRow = logsRes.rows[Math.min(1, logsRes.rows.length - 1)];
    const target = mapAuditLogRow(targetRow);

    await client.query("SET LOCAL ieds.allow_audit_maintenance = 'on'");
    await client.query(
      "INSERT INTO audit_tamper_backups (singleton_key, log_id, original_details) VALUES (TRUE, $1, $2)",
      [target.id, target.details]
    );
    await client.query(
      "UPDATE audit_logs SET details = $2 WHERE id = $1",
      [
        target.id,
        `[SIMULATED TAMPER — ALTERED OUT-OF-BAND] ${target.details}`,
      ]
    );

    return {
      ok: true,
      data: { tampered_log_id: target.id },
      audit_id: target.id,
    };
  });
}

export async function restoreCleanAuditChain(
  actorBadgeId: string
): Promise<ServiceResult<AuditChainVerificationResult>> {
  const authResult = await withTransaction(async (client) => {
    const auth = await resolveAuthorizedActorTx(client, actorBadgeId, [
      "ITAR_OFFICER",
    ]);
    if (!auth.ok) {
      return { ok: false as const, error: auth.error };
    }

    await client.query("SELECT pg_advisory_xact_lock($1)", [
      AUDIT_CHAIN_ADVISORY_LOCK_KEY,
    ]);

    const backupRes = await client.query<{
      log_id: string;
      original_details: string;
    }>(
      "SELECT log_id, original_details FROM audit_tamper_backups LIMIT 1 FOR UPDATE"
    );

    if (backupRes.rows.length > 0) {
      const backup = backupRes.rows[0];
      await client.query("SET LOCAL ieds.allow_audit_maintenance = 'on'");
      await client.query(
        "UPDATE audit_logs SET details = $2 WHERE id = $1",
        [backup.log_id, backup.original_details]
      );
      await client.query("DELETE FROM audit_tamper_backups");
    }

    return { ok: true as const };
  });

  if (!authResult.ok) {
    return { ok: false, code: "FORBIDDEN", error: authResult.error };
  }

  const verified = await computeAuditChainVerificationInternal();
  return { ok: true, data: verified, audit_id: "hsm-restore" };
}

// ----------------------------------------------------------------------------
// Branded Official PDF Export Payload Builders (BO1 / BO4 / BO5)
// ----------------------------------------------------------------------------

export async function getContractPdfPayload(
  contractId: string
): Promise<ContractPdfPayload | null> {
  if (!isValidUuid(contractId)) return null;
  const cRes = await dbQuery("SELECT * FROM contracts WHERE id = $1 LIMIT 1", [
    contractId,
  ]);
  if (cRes.rows.length === 0) return null;
  const contract = mapContractRow(cRes.rows[0]);

  const [pRes, uRes, bpRes] = await Promise.all([
    dbQuery("SELECT * FROM partners WHERE id = $1 LIMIT 1", [
      contract.partner_id,
    ]),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`, [
      contract.assigned_director_id,
    ]),
    dbQuery(
      "SELECT * FROM blueprints WHERE contract_id = $1 ORDER BY created_at ASC",
      [contract.id]
    ),
  ]);

  if (pRes.rows.length === 0) return null;
  const partner = mapPartnerRow(pRes.rows[0]);
  const director = uRes.rows[0] ? mapSafeUserRow(uRes.rows[0]) : null;

  return {
    contract,
    partner,
    director_name: director?.full_name ?? "Defense Contracting Director",
    director_badge_id: director?.badge_id ?? "CAC-DIR-001",
    blueprints: bpRes.rows.map(mapBlueprintRow),
    generated_at: new Date().toISOString(),
  };
}

export async function getAs9100PdfPayload(
  testId: string
): Promise<As9100PdfPayload | null> {
  if (!isValidUuid(testId)) return null;
  const tRes = await dbQuery(
    "SELECT * FROM live_fire_tests WHERE id = $1 LIMIT 1",
    [testId]
  );
  if (tRes.rows.length === 0) return null;
  const test = mapLiveFireRow(tRes.rows[0]);

  const [cRes, bRes, rigRes, uRes] = await Promise.all([
    dbQuery("SELECT * FROM contracts WHERE id = $1 LIMIT 1", [
      test.contract_id,
    ]),
    dbQuery("SELECT * FROM production_batches WHERE id = $1 LIMIT 1", [
      test.batch_id,
    ]),
    dbQuery("SELECT * FROM equipment_assets WHERE id = $1 LIMIT 1", [
      test.rig_asset_id,
    ]),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`, [
      test.inspector_id,
    ]),
  ]);

  if (cRes.rows.length === 0) return null;
  const contract = mapContractRow(cRes.rows[0]);

  const pRes = await dbQuery("SELECT * FROM partners WHERE id = $1 LIMIT 1", [
    contract.partner_id,
  ]);
  if (pRes.rows.length === 0) return null;
  const partner = mapPartnerRow(pRes.rows[0]);
  const batch = bRes.rows[0] ? mapBatchRow(bRes.rows[0]) : null;
  const rig = rigRes.rows[0] ? mapEquipmentRow(rigRes.rows[0]) : null;
  const inspector = uRes.rows[0] ? mapSafeUserRow(uRes.rows[0]) : null;

  return {
    test,
    contract,
    partner,
    batch_code: batch?.batch_code ?? test.batch_id,
    rig_code: rig?.asset_code ?? "RIG-BAL-01",
    rig_firmware: rig?.firmware_version ?? "ballistic-telemetry.bin v2.8.4",
    inspector_name: inspector?.full_name ?? "Franz Darnell Francisco",
    inspector_badge_id: inspector?.badge_id ?? "CAC-QA-004",
    generated_at: new Date().toISOString(),
  };
}

export async function getItarManifestPdfPayload(
  contractId: string
): Promise<ItarManifestPdfPayload | null> {
  if (!isValidUuid(contractId)) return null;
  const [cRes, dRes] = await Promise.all([
    dbQuery("SELECT * FROM contracts WHERE id = $1 LIMIT 1", [contractId]),
    dbQuery("SELECT * FROM itar_dispatches WHERE contract_id = $1 LIMIT 1", [
      contractId,
    ]),
  ]);
  if (cRes.rows.length === 0 || dRes.rows.length === 0) return null;

  const contract = mapContractRow(cRes.rows[0]);
  const dispatch = mapItarDispatchRow(dRes.rows[0]);

  const [pRes, bRes, passRes, uRes, hsmRes] = await Promise.all([
    dbQuery("SELECT * FROM partners WHERE id = $1 LIMIT 1", [
      contract.partner_id,
    ]),
    dispatch.batch_id
      ? dbQuery("SELECT * FROM production_batches WHERE id = $1 LIMIT 1", [
          dispatch.batch_id,
        ])
      : Promise.resolve({ rows: [] }),
    dbQuery(
      `SELECT certificate_number FROM live_fire_tests
       WHERE contract_id = $1 AND as9100_pass = TRUE
       ORDER BY tested_at DESC
       LIMIT 1`,
      [contract.id]
    ),
    dbQuery(`SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`, [
      dispatch.officer_id,
    ]),
    dbQuery(
      "SELECT asset_code FROM equipment_assets WHERE asset_type = 'HSM_CRYPTO' LIMIT 1"
    ),
  ]);

  if (pRes.rows.length === 0) return null;
  const partner = mapPartnerRow(pRes.rows[0]);
  const batch = bRes.rows[0] ? mapBatchRow(bRes.rows[0]) : null;
  const officer = uRes.rows[0] ? mapSafeUserRow(uRes.rows[0]) : null;

  return {
    dispatch,
    contract,
    partner,
    batch_code: batch?.batch_code ?? null,
    as9100_certificate_number: passRes.rows[0]?.certificate_number
      ? String(passRes.rows[0].certificate_number)
      : null,
    officer_name: officer?.full_name ?? "Chrisha Marie Quiatchon",
    officer_badge_id: officer?.badge_id ?? "CAC-ITR-005",
    hsm_asset_code: hsmRes.rows[0]?.asset_code
      ? String(hsmRes.rows[0].asset_code)
      : "HSM-SEC-01",
    generated_at: new Date().toISOString(),
  };
}
