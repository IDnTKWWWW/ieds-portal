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

export async function GET() {
  const start = performance.now();
  const isProd = process.env.NODE_ENV === "production";
  try {
    const diagnostics = getPoolDiagnostics();

    const [versionRes, rlsRes, countsRes, auditChain] = await Promise.all([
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
      dbQuery<Record<string, number>>(
        `SELECT
           (SELECT COUNT(*)::int FROM public.users) AS users,
           (SELECT COUNT(*)::int FROM public.partners) AS partners,
           (SELECT COUNT(*)::int FROM public.contracts) AS contracts,
           (SELECT COUNT(*)::int FROM public.blueprints) AS blueprints,
           (SELECT COUNT(*)::int FROM public.ballistic_simulations) AS ballistic_simulations,
           (SELECT COUNT(*)::int FROM public.inventory_items) AS inventory_items,
           (SELECT COUNT(*)::int FROM public.equipment_assets) AS equipment_assets,
           (SELECT COUNT(*)::int FROM public.production_batches) AS production_batches,
           (SELECT COUNT(*)::int FROM public.batch_bom_usage) AS batch_bom_usage,
           (SELECT COUNT(*)::int FROM public.live_fire_tests) AS live_fire_tests,
           (SELECT COUNT(*)::int FROM public.itar_dispatches) AS itar_dispatches,
           (SELECT COUNT(*)::int FROM public.audit_logs) AS audit_logs`
      ),
      verifyAuditChain(),
    ]);

    const latencyMs = Math.round((performance.now() - start) * 10) / 10;
    const rawCounts = countsRes.rows[0] ?? {};
    const tableCounts = Object.fromEntries(
      Object.entries(rawCounts).map(([k, v]) => [k, Number(v ?? 0)])
    );

    return NextResponse.json({
      ok: true,
      database: versionRes.rows[0]?.database ?? "postgres",
      pool_mode: diagnostics.pool_mode,
      ssl_enabled: diagnostics.ssl_enabled,
      max_connections: diagnostics.max_connections,
      latency_ms: latencyMs,
      postgres_version: isProd
        ? "PostgreSQL (redacted)"
        : versionRes.rows[0]?.version ?? "unknown",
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
    const message = isProd
      ? "Database health check failed."
      : err instanceof Error
        ? err.message
        : "Database connection failed.";
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 503 }
    );
  }
}
