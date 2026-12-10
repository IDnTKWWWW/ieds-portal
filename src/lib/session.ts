import "server-only";

import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { UserRole } from "@/types/ieds";

const SESSION_COOKIE_NAME = "ieds_cac_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const VALID_ROLES = new Set<UserRole>([
  "CONTRACTING_DIRECTOR",
  "LEAD_ENGINEER",
  "MFG_TECH",
  "QA_INSPECTOR",
  "ITAR_OFFICER",
  "ADMIN",
]);

interface SignedSessionPayload {
  b: string; // normalized CAC badge_id
  r: UserRole;
  iat: number;
  exp: number;
}

export interface VerifiedSession {
  badgeId: string;
  role: UserRole;
}

function getSigningKey(): Buffer {
  const configured = process.env.IEDS_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return createHash("sha256").update(configured).digest();
  }
  const fallbackSeed =
    process.env.DATABASE_URL?.trim() || "ieds-local-dev-session-fallback";
  return createHash("sha256")
    .update(`ieds-cac-session-v1:${fallbackSeed}`)
    .digest();
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", getSigningKey())
    .update(payloadB64)
    .digest("base64url");
}

function encodeToken(payload: SignedSessionPayload): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sigB64 = signPayload(payloadB64);
  return `${payloadB64}.${sigB64}`;
}

function verifyToken(token: string): VerifiedSession | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as Partial<SignedSessionPayload>;

    if (
      typeof parsed.b !== "string" ||
      !parsed.b.trim() ||
      typeof parsed.r !== "string" ||
      !VALID_ROLES.has(parsed.r as UserRole) ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    return {
      badgeId: parsed.b.trim().toUpperCase(),
      role: parsed.r as UserRole,
    };
  } catch {
    return null;
  }
}

export async function setSignedSessionCookie(
  badgeId: string,
  role: UserRole
): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const token = encodeToken({
    b: badgeId.trim().toUpperCase(),
    r: role,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  });

  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSignedSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function readSignedSessionCookie(): Promise<VerifiedSession | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  return verifyToken(raw);
}
