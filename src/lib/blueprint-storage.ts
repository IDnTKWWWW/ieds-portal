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

export async function authorizeBlueprintEngineer(
  actionVerb = "upload classified blueprints"
): Promise<
  | { ok: true; actor: SafeUserProfile }
  | { ok: false; status: 401 | 403; error: string }
> {
  const session = await readSignedSessionCookie();
  if (!session) {
    return {
      ok: false,
      status: 401,
      error: `Active CAC session required to ${actionVerb}.`,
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
      error: `RBAC_DENIED: ${actor.role} cannot ${actionVerb} (requires LEAD_ENGINEER or ADMIN).`,
    };
  }
  return { ok: true, actor };
}

export async function authorizeBlueprintUpload(): Promise<
  | { ok: true; actor: SafeUserProfile }
  | { ok: false; status: 401 | 403; error: string }
> {
  return authorizeBlueprintEngineer("upload classified blueprints");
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

const LOCAL_FILE_URL_PREFIX = "/api/blueprints/files/";

function extractLocalBlueprintKey(fileUrl: string): string | null {
  if (!fileUrl.startsWith(LOCAL_FILE_URL_PREFIX)) return null;
  const raw = fileUrl.slice(LOCAL_FILE_URL_PREFIX.length).split("?")[0]?.split("#")[0] ?? "";
  if (!raw || raw.includes("/")) return null;
  try {
    const decoded = decodeURIComponent(raw);
    if (!SAFE_LOCAL_KEY_RE.test(decoded) || !isAllowedBlueprintFilename(decoded)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function extractSupabaseStorageObjectPath(
  fileUrl: string,
  config: SupabaseStorageConfig
): string | null {
  try {
    const parsedFile = new URL(fileUrl);
    const parsedBase = new URL(config.url);
    if (parsedFile.origin !== parsedBase.origin) return null;

    const bucketEncoded = encodeURIComponent(config.bucket);
    const prefixes = [
      `/storage/v1/object/public/${bucketEncoded}/`,
      `/storage/v1/object/authenticated/${bucketEncoded}/`,
      `/storage/v1/object/sign/${bucketEncoded}/`,
    ];

    const matchedPrefix = prefixes.find((p) =>
      parsedFile.pathname.startsWith(p)
    );
    if (!matchedPrefix) return null;

    const rawRemainder = parsedFile.pathname.slice(matchedPrefix.length);
    if (!rawRemainder) return null;

    const segments = rawRemainder.split("/").map((seg) => decodeURIComponent(seg));
    if (
      segments.some(
        (seg) => !seg || seg === "." || seg === ".." || seg.includes("\\")
      )
    ) {
      return null;
    }
    return segments.join("/");
  } catch {
    return null;
  }
}

/**
 * Best-effort removal of an orphaned blueprint binary from either the local
 * `.ieds-vault-uploads/` directory or the configured Supabase Storage bucket.
 * Never throws: already-missing files and transient storage errors are logged
 * as warnings so committed DB deletions always succeed cleanly.
 */
export async function deleteStoredBlueprintFileBestEffort(
  fileUrl: string
): Promise<{ deleted: boolean; target: "local" | "supabase" | "skipped" }> {
  const trimmed = fileUrl.trim();
  if (!trimmed) {
    return { deleted: false, target: "skipped" };
  }

  // 1. Local dev multipart vault (`/api/blueprints/files/<key>`)
  const localKey = extractLocalBlueprintKey(trimmed);
  if (localKey) {
    const target = path.join(LOCAL_BLUEPRINT_VAULT_DIR, localKey);
    const resolved = path.resolve(target);
    const vaultRoot = path.resolve(LOCAL_BLUEPRINT_VAULT_DIR);
    if (!resolved.startsWith(vaultRoot + path.sep)) {
      return { deleted: false, target: "skipped" };
    }
    try {
      await fs.unlink(resolved);
      return { deleted: true, target: "local" };
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code !== "ENOENT") {
        console.warn(
          `[IEDS Blueprint Storage] Failed to unlink local file ${localKey}:`,
          err instanceof Error ? err.message : err
        );
      }
      return { deleted: false, target: "local" };
    }
  }

  // 2. Supabase Storage (`blueprints` bucket — public, authenticated, or signed URL)
  const supabaseConfig = getSupabaseStorageConfig();
  if (supabaseConfig) {
    const objectPath = extractSupabaseStorageObjectPath(trimmed, supabaseConfig);
    if (objectPath) {
      try {
        const endpoint = `${supabaseConfig.url}/storage/v1/object/${encodeURIComponent(supabaseConfig.bucket)}`;
        const res = await fetch(endpoint, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${supabaseConfig.secretKey}`,
            apikey: supabaseConfig.secretKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prefixes: [objectPath] }),
          cache: "no-store",
        });
        if (!res.ok && res.status !== 404) {
          const detail = await res.text().catch(() => "");
          console.warn(
            `[IEDS Blueprint Storage] Supabase Storage delete returned ${res.status} for ${objectPath}${detail ? `: ${detail.slice(0, 140)}` : ""}`
          );
          return { deleted: false, target: "supabase" };
        }
        return { deleted: res.ok, target: "supabase" };
      } catch (err) {
        console.warn(
          `[IEDS Blueprint Storage] Supabase Storage delete failed for ${objectPath}:`,
          err instanceof Error ? err.message : err
        );
        return { deleted: false, target: "supabase" };
      }
    }
  }

  return { deleted: false, target: "skipped" };
}
