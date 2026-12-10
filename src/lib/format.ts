// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Locale-Safe Formatters
// ----------------------------------------------------------------------------
// Single source of truth for Intl.NumberFormat & Intl.DateTimeFormat across
// all IEDS modules (Option A: exact full USD currency everywhere).
// ============================================================================

const USD_EXACT_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const INTEGER_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const DATE_SHORT_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const UTC_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

const UTC_CLOCK_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export function formatUsd(amount: number): string {
  return USD_EXACT_FORMATTER.format(amount);
}

export function formatInteger(value: number): string {
  return INTEGER_FORMATTER.format(value);
}

export function formatDecimal(value: number, fractionDigits = 1): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

export function formatDate(isoDateOrTimestamp: string | null | undefined): string {
  if (!isoDateOrTimestamp) return "—";
  const normalized = isoDateOrTimestamp.includes("T")
    ? isoDateOrTimestamp
    : `${isoDateOrTimestamp}T00:00:00Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return isoDateOrTimestamp;
  return DATE_SHORT_FORMATTER.format(parsed);
}

export function formatUtcTimestamp(
  isoTimestamp: string | null | undefined
): string {
  if (!isoTimestamp) return "—";
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return `${UTC_TIMESTAMP_FORMATTER.format(parsed)} UTC`;
}

export function formatClockUtc(date: Date): string {
  return `${UTC_CLOCK_FORMATTER.format(date)} UTC`;
}

const PLURAL_RULES = new Intl.PluralRules("en-US");

export function formatPlural(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  const form = PLURAL_RULES.select(count) === "one" ? singular : plural;
  return `${formatInteger(count)} ${form}`;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formats a PostgreSQL UUID into a compact, readable identifier for tables
 * and toasts while keeping short human codes (e.g., `aud-008`) untouched.
 */
export function formatShortId(id: string, prefix?: string): string {
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    return prefix ? `${prefix}-${trimmed.toUpperCase()}` : trimmed;
  }
  const shortHex = trimmed.slice(0, 8).toUpperCase();
  return prefix ? `${prefix}-${shortHex}` : `${shortHex}…`;
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}
