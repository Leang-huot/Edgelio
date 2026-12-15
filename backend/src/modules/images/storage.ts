import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';

const UPLOAD_TTL_SECONDS = 300;
const DOWNLOAD_TTL_SECONDS = 3600;

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const localUploadsRoot = path.join(backendRoot, 'uploads');

// Process-scoped HMAC secret for local dev upload tokens (only used when Supabase is not configured).
const localSigningSecret = randomBytes(32).toString('hex');

export function isSupabaseConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function encodeStoragePath(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function resolveLocalPath(storageKey: string): string {
  const resolved = path.resolve(localUploadsRoot, storageKey);
  if (!resolved.startsWith(localUploadsRoot + path.sep)) {
    throw new Error('Invalid storage key path');
  }
  return resolved;
}

export interface LocalUploadPayload {
  storageKey: string;
  contentType: string;
  maxSize: number;
  exp: number;
}

export function signLocalUploadToken(payload: LocalUploadPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', localSigningSecret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyLocalUploadToken(token: string): LocalUploadPayload | null {
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = createHmac('sha256', localSigningSecret).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as LocalUploadPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function createSignedUploadUrl(params: {
  storageKey: string;
  contentType: string;
  fileSize: number;
}): Promise<{ uploadUrl: string; expiresIn: number }> {
  if (isSupabaseConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const url = `${base}/storage/v1/object/upload/sign/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeStoragePath(params.storageKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      throw new Error(`Supabase sign upload failed (${res.status})`);
    }
    const json = (await res.json()) as { url?: string };
    const signedPath = json.url ?? '';
    const uploadUrl = signedPath.startsWith('http') ? signedPath : `${base}/storage/v1${signedPath}`;
    return { uploadUrl, expiresIn: UPLOAD_TTL_SECONDS };
  }

  const token = signLocalUploadToken({
    storageKey: params.storageKey,
    contentType: params.contentType,
    maxSize: params.fileSize,
    exp: Date.now() + UPLOAD_TTL_SECONDS * 1000,
  });
  return {
    uploadUrl: `/api/v1/images/local-upload/${token}`,
    expiresIn: UPLOAD_TTL_SECONDS,
  };
}

export async function writeLocalObject(storageKey: string, bytes: Buffer): Promise<void> {
  const filePath = resolveLocalPath(storageKey);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes);
}

export async function verifyObjectExists(storageKey: string): Promise<{ exists: boolean; size?: number }> {
  if (isSupabaseConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const url = `${base}/storage/v1/object/info/authenticated/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeStoragePath(storageKey)}`;
    const res = await fetch(url, {
      method: 'HEAD',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
      },
    });
    if (!res.ok) return { exists: false };
    const len = res.headers.get('content-length');
    return { exists: true, size: len ? Number(len) : undefined };
  }

  try {
    const info = await stat(resolveLocalPath(storageKey));
    return { exists: info.isFile(), size: info.size };
  } catch {
    return { exists: false };
  }
}

export async function deleteObject(storageKey: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const url = `${base}/storage/v1/object/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeStoragePath(storageKey)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
      },
    }).catch(() => undefined);
    return;
  }

  await unlink(resolveLocalPath(storageKey)).catch(() => undefined);
}

export async function getSignedViewUrl(imageId: string, storageKey: string): Promise<string> {
  if (isSupabaseConfigured()) {
    const base = env.SUPABASE_URL!.replace(/\/+$/, '');
    const url = `${base}/storage/v1/object/sign/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeStoragePath(storageKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: DOWNLOAD_TTL_SECONDS }),
    });
    if (res.ok) {
      const json = (await res.json()) as { signedURL?: string };
      if (json.signedURL) {
        return json.signedURL.startsWith('http') ? json.signedURL : `${base}/storage/v1${json.signedURL}`;
      }
    }
  }
  return `/api/v1/images/${imageId}/file`;
}
