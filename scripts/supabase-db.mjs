import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORTAL_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(PORTAL_DIR, "..");
const SQL_DIR = path.join(REPO_ROOT, "INFINITECH WEB", "DATABASE", "Scripts");
const SCHEMA_FILE = path.join(SQL_DIR, "Script.sql");
const SEED_FILE = path.join(SQL_DIR, "Seed.sql");

const ALL_TABLES = [
  "users",
  "partners",
  "contracts",
  "blueprints",
  "ballistic_simulations",
  "inventory_items",
  "equipment_assets",
  "production_batches",
  "batch_bom_usage",
  "live_fire_tests",
  "itar_dispatches",
  "audit_logs",
  "audit_tamper_backups",
];

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function buildClientConfig() {
  loadEnvFile(path.join(PORTAL_DIR, ".env.local"));
  loadEnvFile(path.join(PORTAL_DIR, ".env"));

  const raw = process.env.DATABASE_URL?.trim();
  if (
    !raw ||
    raw.includes("YOUR_POSTGRES_PASSWORD") ||
    raw.includes("[YOUR-PASSWORD]")
  ) {
    throw new Error(
      "DATABASE_URL is missing or still uses a placeholder in ieds-portal/.env.local."
    );
  }

  const parsed = new URL(raw);
  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || "5432";
  const isSupabaseHost =
    host.endsWith(".supabase.com") || host.endsWith(".supabase.co");
  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
  parsed.searchParams.delete("sslmode");

  const shouldUseSsl =
    process.env.DATABASE_SSL === "true" ||
    (process.env.DATABASE_SSL !== "false" &&
      (isSupabaseHost ||
        sslMode === "require" ||
        sslMode === "verify-ca" ||
        sslMode === "verify-full"));

  const rejectUnauthorized =
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "true" ||
    sslMode === "verify-full";

  const poolMode = host.includes("pooler.supabase.com")
    ? port === "6543"
      ? "supabase-transaction-pooler"
      : "supabase-session-pooler"
    : isSupabaseHost
      ? "supabase-direct"
      : "postgres";

  return {
    connectionString: parsed.toString(),
    ssl: shouldUseSsl ? { rejectUnauthorized } : false,
    connectionTimeoutMillis: 12_000,
    query_timeout: 30_000,
    meta: { host, port, database: parsed.pathname.slice(1) || "postgres", poolMode, shouldUseSsl },
  };
}

function sha256Hex(message) {
  return crypto.createHash("sha256").update(message, "utf8").digest("hex");
}

async function runSqlFile(client, filePath, label) {
  const sql = fs.readFileSync(filePath, "utf8");
  const start = performance.now();
  await client.query(sql);
  const elapsed = Math.round(performance.now() - start);
  console.log(`[PASS] ${label} applied cleanly (${elapsed}ms): ${path.basename(filePath)}`);
}

async function verifyDatabase(client, meta) {
  let failed = false;
  const fail = (msg) => {
    failed = true;
    console.error(`[FAIL] ${msg}`);
  };
  const pass = (msg) => console.log(`[PASS] ${msg}`);

  const pingStart = performance.now();
  const infoRes = await client.query(
    "SELECT version() AS version, current_database() AS db, current_user AS usr"
  );
  const pingMs = Math.round((performance.now() - pingStart) * 10) / 10;
  pass(
    `Connected (${meta.poolMode}, TLS=${meta.shouldUseSsl}, ${pingMs}ms) -> db=${infoRes.rows[0].db}, user=${infoRes.rows[0].usr}`
  );
  console.log(`       ${infoRes.rows[0].version}`);

  // 1. Table counts
  const counts = {};
  for (const table of ALL_TABLES) {
    const r = await client.query(`SELECT COUNT(*)::int AS cnt FROM public.${table}`);
    counts[table] = Number(r.rows[0].cnt);
  }
  pass(`All ${ALL_TABLES.length} tables reachable: ${JSON.stringify(counts)}`);

  // 2. RLS enabled on all 13 public tables
  const rlsRes = await client.query(
    `SELECT tablename, rowsecurity
     FROM pg_tables
     WHERE schemaname = 'public' AND tablename = ANY($1::text[])
     ORDER BY tablename`,
    [ALL_TABLES]
  );
  const rlsOff = rlsRes.rows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
  if (rlsRes.rows.length !== ALL_TABLES.length || rlsOff.length > 0) {
    fail(`RLS missing on: ${rlsOff.join(", ") || "missing tables"}`);
  } else {
    pass(`RLS enabled on ${rlsRes.rows.length}/${ALL_TABLES.length} public tables`);
  }

  // 3. Verify anon & authenticated cannot read sensitive public.users table (if roles exist)
  const rolesRes = await client.query(
    "SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon', 'authenticated')"
  );
  for (const { rolname } of rolesRes.rows) {
    const privRes = await client.query(
      "SELECT has_table_privilege($1, 'public.users', 'SELECT') AS can_read",
      [rolname]
    );
    if (privRes.rows[0].can_read) {
      fail(`Role "${rolname}" still has SELECT privilege on public.users`);
    } else {
      pass(`Role "${rolname}" has zero SELECT access on public.users`);
    }
  }

  // 4. Verify 0 unindexed foreign-key columns (official supabase-postgres-best-practices query)
  const fkRes = await client.query(`
    SELECT
      c.conrelid::regclass::text AS table_name,
      a.attname AS fk_column
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = cl.relnamespace
    WHERE ns.nspname = 'public'
      AND c.contype = 'f'
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indrelid = c.conrelid AND a.attnum = ANY(i.indkey)
      )
  `);
  if (fkRes.rows.length > 0) {
    fail(
      `Unindexed FK columns found: ${fkRes.rows
        .map((r) => `${r.table_name}.${r.fk_column}`)
        .join(", ")}`
    );
  } else {
    pass("Foreign-key index audit: 0 unindexed FK columns");
  }

  // 5. Verify pinned search_path on all 3 trigger functions
  const fnRes = await client.query(`
    SELECT proname, proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND proname IN (
        'ieds_touch_updated_at',
        'ieds_prevent_audit_mutation',
        'ieds_prevent_sealed_contract_mutation'
      )
    ORDER BY proname
  `);
  const unpinned = fnRes.rows.filter(
    (f) => !Array.isArray(f.proconfig) || !f.proconfig.some((c) => c.startsWith("search_path="))
  );
  if (fnRes.rows.length !== 3 || unpinned.length > 0) {
    fail(`Trigger functions missing pinned search_path: ${unpinned.map((f) => f.proname).join(", ")}`);
  } else {
    pass("All 3 PL/pgSQL trigger functions have pinned search_path = ''");
  }

  // 6. Verify immutability triggers reject mutations (inside rolled-back transaction)
  await client.query("BEGIN");
  try {
    await client.query("SAVEPOINT sp_audit");
    let auditBlocked = false;
    try {
      await client.query("UPDATE public.audit_logs SET details = 'tamper' WHERE id = 'aud-001'");
    } catch (e) {
      auditBlocked = /IEDS security violation/i.test(e.message);
    }
    await client.query("ROLLBACK TO SAVEPOINT sp_audit");
    if (auditBlocked) {
      pass("Trigger trg_audit_logs_immutable blocked direct UPDATE on audit_logs");
    } else {
      fail("Trigger trg_audit_logs_immutable did NOT block UPDATE on audit_logs");
    }

    await client.query("SAVEPOINT sp_contract");
    let contractBlocked = false;
    try {
      await client.query(
        "UPDATE public.contracts SET title = 'modified' WHERE stage = 'ITAR_DISPATCHED'"
      );
    } catch (e) {
      contractBlocked = /IEDS compliance lock/i.test(e.message);
    }
    await client.query("ROLLBACK TO SAVEPOINT sp_contract");
    if (contractBlocked) {
      pass("Trigger trg_contracts_sealed_immutable blocked UPDATE on ITAR_DISPATCHED contract");
    } else {
      fail("Trigger trg_contracts_sealed_immutable did NOT block UPDATE on sealed contract");
    }
  } finally {
    await client.query("ROLLBACK");
  }

  // 7. Verify cryptographic SHA-256 audit chain end-to-end
  const auditRes = await client.query(
    "SELECT * FROM public.audit_logs ORDER BY seq_no ASC"
  );
  let prev = "0".repeat(64);
  let chainOk = true;
  for (let i = 0; i < auditRes.rows.length; i++) {
    const row = auditRes.rows[i];
    const createdIso =
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString();
    const expected = sha256Hex(
      [
        row.prev_hash,
        row.id,
        row.actor_badge_id,
        row.action,
        row.entity_table,
        row.entity_id,
        row.details,
        createdIso,
      ].join("|")
    );
    if (row.prev_hash !== prev || row.entry_hash !== expected) {
      fail(`SHA-256 chain mismatch at ${row.id} (index ${i})`);
      chainOk = false;
      break;
    }
    prev = row.entry_hash;
  }
  if (chainOk) {
    pass(`FIPS 180-4 SHA-256 audit chain verified: ${auditRes.rows.length}/${auditRes.rows.length} intact`);
  }

  if (failed) {
    process.exitCode = 1;
  }
}

async function main() {
  const cmd = (process.argv[2] || "").toLowerCase();
  if (!["push", "seed", "verify", "setup"].includes(cmd)) {
    console.error("Usage: node scripts/supabase-db.mjs <push|seed|verify|setup>");
    process.exit(1);
  }

  const config = buildClientConfig();
  const client = new Client({
    connectionString: config.connectionString,
    ssl: config.ssl,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    query_timeout: config.query_timeout,
  });

  await client.connect();
  try {
    if (cmd === "push" || cmd === "setup") {
      await runSqlFile(client, SCHEMA_FILE, "Schema (Script.sql)");
    }
    if (cmd === "seed" || cmd === "setup") {
      await runSqlFile(client, SEED_FILE, "Seed (Seed.sql)");
    }
    if (cmd === "verify" || cmd === "setup") {
      await verifyDatabase(client, config.meta);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  process.exit(1);
});
