import { NextResponse } from "next/server";
import { dbQuery, getPoolDiagnostics } from "@/lib/db";
import { verifyAuditChain } from "@/lib/ieds-service";

export const dynamic = "force-dynamic";

const ALL_IEDS_TABLES = [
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
] as const;

const CORE_TABLES = ALL_IEDS_TABLES.slice(0, 12);

export async function GET() {
  const start = performance.now();
  try {
    const diagnostics = getPoolDiagnostics();

    const [versionRes, rlsRes, auditChain, ...countResults] = await Promise.all([
      dbQuery<{ version: string; database: string }>(
        "SELECT version() AS version, current_database() AS database"
      ),
      dbQuery<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM pg_tables
         WHERE schemaname = 'public'
           AND rowsecurity = TRUE
           AND tablename = ANY($1::text[])`,
        [Array.from(ALL_IEDS_TABLES)]
      ),
      verifyAuditChain(),
      ...CORE_TABLES.map(async (table) => {
        const res = await dbQuery<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.${table}`
        );
        return [table, Number(res.rows[0]?.cnt ?? 0)] as const;
      }),
    ]);

    const latencyMs = Math.round((performance.now() - start) * 10) / 10;
    const tableCounts = Object.fromEntries(countResults);

    return NextResponse.json({
      ok: true,
      database: versionRes.rows[0]?.database ?? "postgres",
      pool_mode: diagnostics.pool_mode,
      ssl_enabled: diagnostics.ssl_enabled,
      max_connections: diagnostics.max_connections,
      latency_ms: latencyMs,
      postgres_version: versionRes.rows[0]?.version ?? "unknown",
      rls_protected_tables: Number(rlsRes.rows[0]?.cnt ?? 0),
      expected_rls_tables: ALL_IEDS_TABLES.length,
      table_counts: tableCounts,
      audit_chain: {
        intact: auditChain.intact,
        verified_count: auditChain.verified_count,
        total_records: auditChain.total_records,
        has_active_tamper_sim: auditChain.has_active_tamper_sim,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Database connection failed.";
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 503 }
    );
  }
}
