import "server-only";

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type { SafeUserProfile } from "@/types/ieds";
import { dbQuery, mapSafeUserRow, SAFE_USER_COLUMNS } from "@/lib/db";
import { readSignedSessionCookie } from "@/lib/session";
import {
  getFileExtension,
  isAllowedBlueprintFilename,
  mimeTypeForBlueprintExt,
  sanitizeBlueprintFileName,
} from "@/lib/blueprint-files";

export const LOCAL_BLUEPRINT_VAULT_DIR = path.join(
  process.cwd(),
  ".ieds-vault-uploads"
);

const SAFE_LOCAL_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,140}$/;

export async function authorizeBlueprintUpload(): Promise<
  | { ok: true; actor: SafeUserProfile }
  | { ok: false; status: 401 | 403; error: string }
> {
  const session = await readSignedSessionCookie();
  if (!session) {
    return {
      ok: false,
      status: 401,
      error: "Active CAC session required to upload classified blueprints.",
    };
  }

  const res = await dbQuery(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE UPPER(badge_id) = $1 AND is_active = TRUE LIMIT 1`,
    [session.badgeId]
  );
  if (res.rows.length === 0) {
    return {
      ok: false,
      status: 401,
      error: "Active CAC operator account not found.",
    };
  }
  const actor = mapSafeUserRow(res.rows[0]);
  if (actor.role !== "LEAD_ENGINEER" && actor.role !== "ADMIN") {
    return {
      ok: false,
      status: 403,
      error: `RBAC_DENIED: ${actor.role} cannot upload BP2 blueprints (requires LEAD_ENGINEER or ADMIN).`,
    };
  }
  return { ok: true, actor };
}

export interface SupabaseStorageConfig {
  url: string;
  secretKey: string;
  bucket: string;
}

export function getSupabaseStorageConfig(): SupabaseStorageConfig | null {
  const rawUrl = (
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const secretKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    ""
  ).trim();
  const bucket = (process.env.SUPABASE_BLUEPRINTS_BUCKET ?? "blueprints").trim();

  if (!rawUrl || !secretKey || !bucket) {
    return null;
  }
  return { url: rawUrl, secretKey, bucket };
}

export function buildBlueprintStorageObjectPath(
  contractId: string,
  originalFilename: string
): { objectPath: string; localKey: string; contentType: string } {
  const safeName = sanitizeBlueprintFileName(originalFilename);
  const ext = getFileExtension(safeName);
  const stamp = Date.now().toString(36);
  const rand = crypto.randomBytes(6).toString("hex");
  const uniqueName = `${stamp}-${rand}-${safeName}`;
  return {
    objectPath: `contracts/${contractId}/${uniqueName}`,
    localKey: `${contractId.slice(0, 8)}-${uniqueName}`,
    contentType: mimeTypeForBlueprintExt(ext),
  };
}

export async function createSupabaseSignedUploadUrl(
  config: SupabaseStorageConfig,
  objectPath: string
): Promise<{ uploadUrl: string; publicUrl: string }> {
  const encodedPath = objectPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const signEndpoint = `${config.url}/storage/v1/object/upload/sign/${encodeURIComponent(config.bucket)}/${encodedPath}`;

  const response = await fetch(signEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.secretKey}`,
      apikey: config.secretKey,
      "Content-Type": "application/json",
      "x-upsert": "false",
    },
    body: JSON.stringify({}),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Supabase Storage signed upload request failed (${response.status})${detail ? `: ${detail.slice(0, 160)}` : ""}`
    );
  }

  const data = (await response.json()) as { url?: string; token?: string };
  if (!data.url) {
    throw new Error("Supabase Storage did not return a signed upload URL.");
  }

  const uploadUrl = data.url.startsWith("http")
    ? data.url
    : `${config.url}/storage/v1${data.url.startsWith("/") ? "" : "/"}${data.url}`;
  const publicUrl = `${config.url}/storage/v1/object/public/${encodeURIComponent(config.bucket)}/${encodedPath}`;

  return { uploadUrl, publicUrl };
}

export async function saveLocalBlueprintFile(
  localKey: string,
  buffer: Buffer
): Promise<string> {
  if (!SAFE_LOCAL_KEY_RE.test(localKey) || !isAllowedBlueprintFilename(localKey)) {
    throw new Error("Invalid blueprint storage key.");
  }
  await fs.mkdir(LOCAL_BLUEPRINT_VAULT_DIR, { recursive: true });
  const target = path.join(LOCAL_BLUEPRINT_VAULT_DIR, localKey);
  await fs.writeFile(target, buffer);
  return `/api/blueprints/files/${encodeURIComponent(localKey)}`;
}

export async function readLocalBlueprintFile(
  key: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!SAFE_LOCAL_KEY_RE.test(key) || !isAllowedBlueprintFilename(key)) {
    return null;
  }
  const target = path.join(LOCAL_BLUEPRINT_VAULT_DIR, key);
  const resolved = path.resolve(target);
  const vaultRoot = path.resolve(LOCAL_BLUEPRINT_VAULT_DIR);
  if (!resolved.startsWith(vaultRoot + path.sep)) {
    return null;
  }
  try {
    const buffer = await fs.readFile(resolved);
    return {
      buffer,
      contentType: mimeTypeForBlueprintExt(getFileExtension(key)),
    };
  } catch {
    return null;
  }
}
