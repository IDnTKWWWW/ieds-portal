import "server-only";

import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import type {
  AuditLogRecord,
  AuditSeverity,
  BallisticSimulationRecord,
  BatchBomUsageRecord,
  BlueprintRecord,
  ContractRecord,
  EquipmentAssetRecord,
  InventoryItemRecord,
  ItarDispatchRecord,
  LiveFireTestRecord,
  PartnerRecord,
  ProductionBatchRecord,
  SafeUserProfile,
  UserRecord,
} from "@/types/ieds";
import { computeAuditEntryHash, GENESIS_AUDIT_HASH } from "@/lib/sha256";

// Configure deterministic PostgreSQL type parsers:
// - OID 1700 (NUMERIC) -> JS number
// - OID 20   (INT8)    -> JS number (safe for seq_no and COUNT(*))
// - OID 1082 (DATE)    -> YYYY-MM-DD string (avoids local timezone shift)
types.setTypeParser(1700, (value: string) => parseFloat(value));
types.setTypeParser(20, (value: string) => Number(value));
types.setTypeParser(1082, (value: string) => value);

export const AUDIT_CHAIN_ADVISORY_LOCK_KEY = 8841201;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function pgUniqueConstraint(err: unknown): string | null {
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23505"
  ) {
    const constraint = (err as { constraint?: string }).constraint;
    return typeof constraint === "string" ? constraint : "unique_violation";
  }
  return null;
}

export const SAFE_USER_COLUMNS =
  "id, badge_id, full_name, rank_title, role, clearance_level, department, is_active, last_login_at, created_at";

export type PoolConnectionMode =
  | "supabase-transaction-pooler"
  | "supabase-session-pooler"
  | "supabase-direct"
  | "local-postgres"
  | "custom-postgres";

export interface PoolDiagnostics {
  pool_mode: PoolConnectionMode;
  ssl_enabled: boolean;
  max_connections: number;
}

declare global {
  var __iedsPgPool: Pool | undefined;
  var __iedsPgPoolKey: string | undefined;
}

function resolveConnectionConfig(): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean };
  max: number;
  poolKey: string;
  diagnostics: PoolDiagnostics;
} {
  const raw = process.env.DATABASE_URL?.trim();
  if (
    !raw ||
    raw.includes("YOUR_POSTGRES_PASSWORD") ||
    raw.includes("[YOUR-PASSWORD]")
  ) {
    throw new Error(
      "PostgreSQL is not configured yet. Update DATABASE_URL in ieds-portal/.env.local with your Supabase Transaction Pooler (or local PostgreSQL) URI, then run npm run db:push and npm run db:seed."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      "DATABASE_URL in ieds-portal/.env.local is not a valid PostgreSQL connection URI. If your password contains special characters (@, #, %, ?), URL-encode them."
    );
  }

  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || "5432";
  const isSupabaseHost =
    host.endsWith(".supabase.com") || host.endsWith(".supabase.co");
  const isLocalHost =
    host === "localhost" || host === "127.0.0.1" || host === "::1";

  let poolMode: PoolConnectionMode = "custom-postgres";
  if (host.includes("pooler.supabase.com")) {
    poolMode =
      port === "6543"
        ? "supabase-transaction-pooler"
        : "supabase-session-pooler";
  } else if (isSupabaseHost) {
    poolMode = "supabase-direct";
  } else if (isLocalHost) {
    poolMode = "local-postgres";
  }

  const sslModeParam = parsed.searchParams.get("sslmode")?.toLowerCase();
  // Strip sslmode so pg-connection-string never overrides our explicit ssl object
  parsed.searchParams.delete("sslmode");

  const shouldUseSsl =
    process.env.DATABASE_SSL === "true" ||
    (process.env.DATABASE_SSL !== "false" &&
      (isSupabaseHost ||
        sslModeParam === "require" ||
        sslModeParam === "verify-ca" ||
        sslModeParam === "verify-full"));

  const rejectUnauthorized =
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "true" ||
    sslModeParam === "verify-full";

  const parsedMax = Number(process.env.PG_POOL_MAX ?? (isSupabaseHost ? 5 : 10));
  const max = Number.isFinite(parsedMax) && parsedMax >= 1 ? Math.min(20, Math.floor(parsedMax)) : 5;

  const normalizedUrl = parsed.toString();
  const poolKey = `${normalizedUrl}|ssl=${shouldUseSsl}|ru=${rejectUnauthorized}|max=${max}`;

  return {
    connectionString: normalizedUrl,
    ssl: shouldUseSsl ? { rejectUnauthorized } : false,
    max,
    poolKey,
    diagnostics: {
      pool_mode: poolMode,
      ssl_enabled: shouldUseSsl,
      max_connections: max,
    },
  };
}

export function getPoolDiagnostics(): PoolDiagnostics {
  return resolveConnectionConfig().diagnostics;
}

export function getPool(): Pool {
  const config = resolveConnectionConfig();
  if (globalThis.__iedsPgPool && globalThis.__iedsPgPoolKey !== config.poolKey) {
    const stalePool = globalThis.__iedsPgPool;
    globalThis.__iedsPgPool = undefined;
    globalThis.__iedsPgPoolKey = undefined;
    void stalePool.end().catch(() => {});
  }

  if (!globalThis.__iedsPgPool) {
    const pool = new Pool({
      connectionString: config.connectionString,
      ssl: config.ssl,
      max: config.max,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      allowExitOnIdle: true,
    });
    // Prevent unhandled EventEmitter errors when Supavisor reclaims idle sockets
    pool.on("error", (err) => {
      console.error("[IEDS PG Pool] Idle client error:", err.message);
    });
    globalThis.__iedsPgPool = pool;
    globalThis.__iedsPgPoolKey = config.poolKey;
  }

  return globalThis.__iedsPgPool;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve original error
    }
    throw error;
  } finally {
    client.release();
  }
}

// ----------------------------------------------------------------------------
// Canonical Timestamp & Row Mappers (Exact Match to src/types/ieds.ts)
// ----------------------------------------------------------------------------

export function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return toIso(value);
}

export function toDateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export function mapUserRow(row: QueryResultRow): UserRecord {
  return {
    id: String(row.id),
    badge_id: String(row.badge_id),
    full_name: String(row.full_name),
    rank_title: String(row.rank_title),
    role: row.role,
    clearance_level: row.clearance_level,
    department: String(row.department),
    pin_hash: String(row.pin_hash),
    is_active: Boolean(row.is_active),
    last_login_at: toIsoOrNull(row.last_login_at),
    created_at: toIso(row.created_at),
  };
}

export function mapSafeUserRow(row: QueryResultRow): SafeUserProfile {
  return {
    id: String(row.id),
    badge_id: String(row.badge_id),
    full_name: String(row.full_name),
    rank_title: String(row.rank_title),
    role: row.role,
    clearance_level: row.clearance_level,
    department: String(row.department),
    is_active: Boolean(row.is_active),
    last_login_at: toIsoOrNull(row.last_login_at),
    created_at: toIso(row.created_at),
  };
}

export function mapPartnerRow(row: QueryResultRow): PartnerRecord {
  return {
    id: String(row.id),
    organization_name: String(row.organization_name),
    cage_code: String(row.cage_code),
    partner_type: row.partner_type,
    itar_verified: Boolean(row.itar_verified),
    ddtc_registration_code:
      row.ddtc_registration_code === null ? null : String(row.ddtc_registration_code),
    contact_officer: String(row.contact_officer),
    contact_email: String(row.contact_email),
    country_code: String(row.country_code).trim(),
    created_at: toIso(row.created_at),
  };
}

export function mapContractRow(row: QueryResultRow): ContractRecord {
  return {
    id: String(row.id),
    contract_number: String(row.contract_number),
    title: String(row.title),
    partner_id: String(row.partner_id),
    assigned_director_id: String(row.assigned_director_id),
    stage: row.stage,
    contract_value_usd: Number(row.contract_value_usd),
    quantity_units: Number(row.quantity_units),
    classification: row.classification,
    itar_controlled: Boolean(row.itar_controlled),
    target_delivery_date: toDateOnly(row.target_delivery_date),
    awarded_at: toIsoOrNull(row.awarded_at),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

export function mapBlueprintRow(row: QueryResultRow): BlueprintRecord {
  return {
    id: String(row.id),
    contract_id: String(row.contract_id),
    blueprint_code: String(row.blueprint_code),
    title: String(row.title),
    revision: String(row.revision),
    cad_format: row.cad_format,
    caliber_mm: Number(row.caliber_mm),
    mass_grams: Number(row.mass_grams),
    material_spec: String(row.material_spec),
    authored_by: String(row.authored_by),
    verification_status: row.verification_status,
    sha256_checksum: String(row.sha256_checksum),
    file_url: row.file_url === null ? null : String(row.file_url),
    created_at: toIso(row.created_at),
  };
}

export function mapSimulationRow(row: QueryResultRow): BallisticSimulationRecord {
  return {
    id: String(row.id),
    blueprint_id: String(row.blueprint_id),
    equipment_asset_id: String(row.equipment_asset_id),
    run_by: String(row.run_by),
    muzzle_velocity_mps: Number(row.muzzle_velocity_mps),
    projectile_mass_g: Number(row.projectile_mass_g),
    launch_angle_deg: Number(row.launch_angle_deg),
    chamber_pressure_mpa: Number(row.chamber_pressure_mpa),
    effective_range_m: Number(row.effective_range_m),
    apex_height_m: Number(row.apex_height_m),
    muzzle_energy_j: Number(row.muzzle_energy_j),
    drag_coefficient: Number(row.drag_coefficient),
    structural_stress_factor: Number(row.structural_stress_factor),
    passed_threshold: Boolean(row.passed_threshold),
    telemetry_points_json: Array.isArray(row.telemetry_points_json)
      ? row.telemetry_points_json
      : [],
    simulated_at: toIso(row.simulated_at),
  };
}

export function mapInventoryRow(row: QueryResultRow): InventoryItemRecord {
  return {
    id: String(row.id),
    sku: String(row.sku),
    item_name: String(row.item_name),
    category: row.category,
    lot_number: String(row.lot_number),
    quantity_on_hand: Number(row.quantity_on_hand),
    reorder_level: Number(row.reorder_level),
    unit_of_measure: String(row.unit_of_measure),
    unit_cost_usd: Number(row.unit_cost_usd),
    storage_vault: String(row.storage_vault),
    itar_controlled: Boolean(row.itar_controlled),
    updated_at: toIso(row.updated_at),
  };
}

export function mapEquipmentRow(row: QueryResultRow): EquipmentAssetRecord {
  return {
    id: String(row.id),
    asset_code: String(row.asset_code),
    asset_name: String(row.asset_name),
    asset_type: row.asset_type,
    location_node: String(row.location_node),
    status: row.status,
    firmware_version: String(row.firmware_version),
    utilization_pct: Number(row.utilization_pct),
    last_calibration_at: toIso(row.last_calibration_at),
    next_maintenance_at: toIso(row.next_maintenance_at),
  };
}

export function mapBatchRow(row: QueryResultRow): ProductionBatchRecord {
  return {
    id: String(row.id),
    batch_code: String(row.batch_code),
    contract_id: String(row.contract_id),
    blueprint_id: String(row.blueprint_id),
    equipment_asset_id: String(row.equipment_asset_id),
    operator_id: String(row.operator_id),
    target_quantity: Number(row.target_quantity),
    completed_quantity: Number(row.completed_quantity),
    defect_count: Number(row.defect_count),
    status: row.status,
    scada_spindle_rpm:
      row.scada_spindle_rpm === null ? null : Number(row.scada_spindle_rpm),
    scada_temp_c: row.scada_temp_c === null ? null : Number(row.scada_temp_c),
    started_at: toIsoOrNull(row.started_at),
    completed_at: toIsoOrNull(row.completed_at),
  };
}

export function mapBatchBomRow(row: QueryResultRow): BatchBomUsageRecord {
  return {
    id: String(row.id),
    batch_id: String(row.batch_id),
    inventory_item_id: String(row.inventory_item_id),
    quantity_allocated: Number(row.quantity_allocated),
    quantity_consumed: Number(row.quantity_consumed),
    deducted_at: toIso(row.deducted_at),
  };
}

export function mapLiveFireRow(row: QueryResultRow): LiveFireTestRecord {
  return {
    id: String(row.id),
    test_code: String(row.test_code),
    contract_id: String(row.contract_id),
    batch_id: String(row.batch_id),
    rig_asset_id: String(row.rig_asset_id),
    inspector_id: String(row.inspector_id),
    rounds_fired: Number(row.rounds_fired),
    mean_velocity_mps: Number(row.mean_velocity_mps),
    peak_pressure_mpa: Number(row.peak_pressure_mpa),
    dispersion_moa: Number(row.dispersion_moa),
    as9100_pass: Boolean(row.as9100_pass),
    certificate_number:
      row.certificate_number === null ? null : String(row.certificate_number),
    telemetry_series_json: Array.isArray(row.telemetry_series_json)
      ? row.telemetry_series_json
      : [],
    notes: String(row.notes ?? ""),
    tested_at: toIso(row.tested_at),
  };
}

export function mapItarDispatchRow(row: QueryResultRow): ItarDispatchRecord {
  return {
    id: String(row.id),
    dispatch_code: String(row.dispatch_code),
    contract_id: String(row.contract_id),
    batch_id: row.batch_id === null ? null : String(row.batch_id),
    partner_id: String(row.partner_id),
    officer_id: String(row.officer_id),
    export_license_number:
      row.export_license_number === null
        ? null
        : String(row.export_license_number),
    hsm_signature_hash:
      row.hsm_signature_hash === null ? null : String(row.hsm_signature_hash),
    clearance_status: row.clearance_status,
    transport_manifest_id:
      row.transport_manifest_id === null
        ? null
        : String(row.transport_manifest_id),
    cleared_at: toIsoOrNull(row.cleared_at),
    dispatched_at: toIsoOrNull(row.dispatched_at),
  };
}

export function mapAuditLogRow(row: QueryResultRow): AuditLogRecord {
  return {
    id: String(row.id),
    actor_id: String(row.actor_id),
    actor_badge_id: String(row.actor_badge_id),
    actor_role: row.actor_role,
    action: String(row.action),
    entity_table: String(row.entity_table),
    entity_id: String(row.entity_id),
    severity: row.severity,
    details: String(row.details),
    ip_source: String(row.ip_source),
    prev_hash: String(row.prev_hash),
    entry_hash: String(row.entry_hash),
    created_at: toIso(row.created_at),
  };
}

// ----------------------------------------------------------------------------
// Serialized Append-Only SHA-256 Audit Writer (Advisory-Locked per Transaction)
// ----------------------------------------------------------------------------

export async function appendAuditLogTx(
  client: PoolClient,
  input: {
    actor: SafeUserProfile;
    action: string;
    entity_table: string;
    entity_id: string;
    severity: AuditSeverity;
    details: string;
    ip_source?: string;
  }
): Promise<AuditLogRecord> {
  // Serialize concurrent audit appends inside the current transaction so the
  // SHA-256 prev_hash -> entry_hash chain can never fork.
  await client.query("SELECT pg_advisory_xact_lock($1)", [
    AUDIT_CHAIN_ADVISORY_LOCK_KEY,
  ]);

  const tipRes = await client.query<{ seq_no: number; entry_hash: string }>(
    "SELECT seq_no, entry_hash FROM audit_logs ORDER BY seq_no DESC LIMIT 1"
  );
  const lastRow = tipRes.rows[0];
  const prev_hash = lastRow ? lastRow.entry_hash : GENESIS_AUDIT_HASH;
  const nextNumber = (lastRow ? Number(lastRow.seq_no) : 0) + 1;
  const id = `aud-${String(nextNumber).padStart(3, "0")}`;
  const created_at = new Date().toISOString();
  const ip_source = input.ip_source ?? "SIPR-10.42.0.18";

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

  const inserted = await client.query(
    `INSERT INTO audit_logs (
       id, actor_id, actor_badge_id, actor_role, action,
       entity_table, entity_id, severity, details, ip_source,
       prev_hash, entry_hash, created_at
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, $9, $10,
       $11, $12, $13::timestamptz
     )
     RETURNING *`,
    [
      id,
      input.actor.id,
      input.actor.badge_id,
      input.actor.role,
      input.action,
      input.entity_table,
      input.entity_id,
      input.severity,
      input.details,
      ip_source,
      prev_hash,
      entry_hash,
      created_at,
    ]
  );

  return mapAuditLogRow(inserted.rows[0]);
}
