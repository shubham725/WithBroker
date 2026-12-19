import crypto from 'node:crypto';
import net from 'node:net';
import { isValidReelObjectKeySyntax } from '../utils/instagramReels.ts';
import type { InstagramStorageAdapter, StoredInstagramPost } from './instagramStorage.ts';

export const DEFAULT_R2_KEY_PREFIX = 'reels/temp/';
export const DEFAULT_R2_MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB (Meta allows 300 MB)
export const HARD_MAX_R2_FILE_BYTES = 100 * 1024 * 1024; // 100 MB safety ceiling
export const DEFAULT_R2_MAX_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB (10% of 10 GB free tier)
export const DEFAULT_R2_MAX_MONTHLY_UPLOADS = 500; // 0.05% of 1M Class A free tier ops/month
export const DEFAULT_R2_RETENTION_HOURS = 24;
export const DEFAULT_R2_PRESIGN_TTL_SECONDS = 300; // 5 minutes
export const MIN_R2_PRESIGN_TTL_SECONDS = 60;
export const MAX_R2_PRESIGN_TTL_SECONDS = 900; // 15 minutes max

const ALLOWED_VIDEO_MIME = 'video/mp4';

type FetchLike = typeof fetch;

export interface R2RuntimeConfig {
  configured: boolean;
  missingVars: string[];
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpointOrigin: string;
  publicBaseUrl: string;
  keyPrefix: string;
  maxFileBytes: number;
  maxStorageBytes: number;
  maxMonthlyUploads: number;
  retentionHours: number;
  presignTtlSeconds: number;
}

export interface R2PublicStatus {
  configured: boolean;
  missingVars: string[];
  billingNotice: string;
  publicHost: string | null;
  maxFileBytes: number;
  maxStorageBytes: number;
  maxMonthlyUploads: number;
  retentionHours: number;
  presignTtlSeconds: number;
  currentStorageBytes: number | null;
  currentObjectCount: number | null;
  monthlyUploadCount: number;
  eligibleCleanupCount: number;
  usageBlocked: boolean;
  usageBlockReason: string | null;
  usageCheckError: string | null;
}

function isPrivateOrDisallowedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host) !== 0) {
    if (
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('127.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host.toLowerCase().startsWith('fc') ||
      host.toLowerCase().startsWith('fd') ||
      host.toLowerCase().startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

function normalizePrefix(raw: string | undefined): string {
  const cleaned = (raw || DEFAULT_R2_KEY_PREFIX)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
  if (!cleaned || cleaned.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(cleaned)) {
    return DEFAULT_R2_KEY_PREFIX;
  }
  return cleaned.endsWith('/') ? cleaned : `${cleaned}/`;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function normalizePublicBaseUrl(raw: string | undefined): { valid: boolean; origin: string; host: string | null } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { valid: false, origin: '', host: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return { valid: false, origin: '', host: null };
    }
    if (isPrivateOrDisallowedHost(parsed.hostname)) {
      return { valid: false, origin: '', host: null };
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      valid: true,
      origin: `${parsed.origin}${cleanPath}`,
      host: parsed.hostname,
    };
  } catch {
    return { valid: false, origin: '', host: null };
  }
}

export function getR2Config(env: Record<string, string | undefined> = process.env): R2RuntimeConfig {
  const accountId = (env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (env.R2_BUCKET_NAME || '').trim();
  const publicBase = normalizePublicBaseUrl(env.R2_PUBLIC_BASE_URL);

  const missingVars: string[] = [];
  if (!accountId || !/^[a-f0-9]{16,64}$/i.test(accountId)) missingVars.push('R2_ACCOUNT_ID');
  if (!accessKeyId) missingVars.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missingVars.push('R2_SECRET_ACCESS_KEY');
  if (!bucketName || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucketName)) {
    missingVars.push('R2_BUCKET_NAME');
  }
  if (!publicBase.valid) missingVars.push('R2_PUBLIC_BASE_URL');

  const maxFileBytes = parsePositiveInt(
    env.R2_MAX_FILE_BYTES,
    DEFAULT_R2_MAX_FILE_BYTES,
    1024 * 1024,
    HARD_MAX_R2_FILE_BYTES
  );
  const maxStorageBytes = parsePositiveInt(
    env.R2_MAX_STORAGE_BYTES,
    DEFAULT_R2_MAX_STORAGE_BYTES,
    50 * 1024 * 1024,
    9 * 1024 * 1024 * 1024 // Stay safely below 10 GB free tier ceiling
  );
  const maxMonthlyUploads = parsePositiveInt(
    env.R2_MAX_MONTHLY_UPLOADS,
    DEFAULT_R2_MAX_MONTHLY_UPLOADS,
    1,
    100_000
  );
  const retentionHours = parsePositiveInt(env.R2_RETENTION_HOURS, DEFAULT_R2_RETENTION_HOURS, 1, 720);
  const presignTtlSeconds = parsePositiveInt(
    env.R2_PRESIGN_TTL_SECONDS,
    DEFAULT_R2_PRESIGN_TTL_SECONDS,
    MIN_R2_PRESIGN_TTL_SECONDS,
    MAX_R2_PRESIGN_TTL_SECONDS
  );

  return {
    configured: missingVars.length === 0,
    missingVars,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpointOrigin: accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '',
    publicBaseUrl: publicBase.origin,
    keyPrefix: normalizePrefix(env.R2_KEY_PREFIX),
    maxFileBytes,
    maxStorageBytes,
    maxMonthlyUploads,
    retentionHours,
    presignTtlSeconds,
  };
}

export function hashOwnerIdentifier(ownerEmail: string): string {
  return crypto
    .createHash('sha256')
    .update(String(ownerEmail || '').trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);
}

export function buildSafeReelObjectKey(params: {
  prefix?: string;
  ownerEmail: string;
  listingCode: string;
  nowMs?: number;
  randomId?: string;
}): string {
  const prefix = normalizePrefix(params.prefix);
  const ownerHash = hashOwnerIdentifier(params.ownerEmail);
  const now = new Date(params.nowMs ?? Date.now());
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const cleanListing =
    String(params.listingCode || 'listing')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'listing';
  const rand = (params.randomId || crypto.randomUUID())
    .toLowerCase()
    .replace(/[^a-f0-9-]/g, '')
    .slice(0, 36);

  return `${prefix}${ym}/${cleanListing}-${ownerHash}-${rand}.mp4`;
}

export function validateR2ObjectKeyOwnership(params: {
  objectKey: unknown;
  prefix?: string;
  ownerEmail: string;
}): { valid: boolean; key: string | null; reason?: string } {
  if (!isValidReelObjectKeySyntax(params.objectKey)) {
    return { valid: false, key: null, reason: 'Invalid Reel video object key.' };
  }
  const key = params.objectKey.trim();
  const prefix = normalizePrefix(params.prefix);
  if (!key.startsWith(prefix)) {
    return { valid: false, key: null, reason: 'Object key is outside the allowed Reels prefix.' };
  }
  const ownerHash = hashOwnerIdentifier(params.ownerEmail);
  const fileName = key.slice(key.lastIndexOf('/') + 1);
  if (!fileName.includes(`-${ownerHash}-`)) {
    return {
      valid: false,
      key: null,
      reason: 'Object key does not belong to the authenticated admin account.',
    };
  }
  return { valid: true, key };
}

export function buildR2PublicHttpsUrl(config: R2RuntimeConfig, objectKey: string): string {
  if (!config.publicBaseUrl) {
    throw new Error('R2_PUBLIC_BASE_URL is not configured.');
  }
  if (!isValidReelObjectKeySyntax(objectKey)) {
    throw new Error('Invalid R2 object key.');
  }
  const encodedPath = objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${config.publicBaseUrl}/${encodedPath}`;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3Path(bucketName: string, objectKey?: string): string {
  const cleanBucket = encodeRfc3986(bucketName);
  if (!objectKey) return `/${cleanBucket}`;
  const encodedKey = objectKey
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');
  return `/${cleanBucket}/${encodedKey}`;
}

function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function deriveSigningKey(secretAccessKey: string, dateStamp: string, region = 'auto', service = 's3'): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function buildCanonicalQueryString(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(params[k])}`)
    .join('&');
}

export function signR2PresignedPutUrl(params: {
  config: R2RuntimeConfig;
  objectKey: string;
  contentType?: string;
  expiresInSec?: number;
  now?: Date;
}): { uploadUrl: string; expiresAt: string; requiredHeaders: Record<string, string> } {
  const { config, objectKey } = params;
  if (!config.configured) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  if (!isValidReelObjectKeySyntax(objectKey) || !objectKey.startsWith(config.keyPrefix)) {
    throw new Error('Invalid Reel object key for presigned upload.');
  }
  const contentType = params.contentType || ALLOWED_VIDEO_MIME;
  if (contentType !== ALLOWED_VIDEO_MIME) {
    throw new Error('Only video/mp4 uploads are allowed.');
  }
  const expires = Math.max(
    MIN_R2_PRESIGN_TTL_SECONDS,
    Math.min(MAX_R2_PRESIGN_TTL_SECONDS, Math.round(params.expiresInSec ?? config.presignTtlSeconds))
  );
  const now = params.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const host = new URL(config.endpointOrigin).host;
  const canonicalUri = encodeS3Path(config.bucketName, objectKey);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  // Sign content-type & host so browsers cannot swap MIME type while avoiding forbidden Content-Length header errors
  const signedHeaders = 'content-type;host';
  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': signedHeaders,
  };
  const canonicalQuery = buildCanonicalQueryString(queryParams);
  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  const uploadUrl = `${config.endpointOrigin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  return {
    uploadUrl,
    expiresAt: new Date(now.getTime() + expires * 1000).toISOString(),
    requiredHeaders: {
      'Content-Type': contentType,
    },
  };
}

export function buildSignedR2Request(params: {
  config: R2RuntimeConfig;
  method: 'HEAD' | 'GET' | 'DELETE';
  objectKey?: string;
  query?: Record<string, string>;
  extraHeaders?: Record<string, string>;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, method, objectKey } = params;
  const now = params.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const region = 'auto';
  const service = 's3';
  const host = new URL(config.endpointOrigin).host;
  const canonicalUri = encodeS3Path(config.bucketName, objectKey);
  const canonicalQuery = buildCanonicalQueryString(params.query || {});
  const payloadHash = sha256Hex('');

  const headerMap: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(params.extraHeaders || {})) {
    headerMap[k.toLowerCase()] = v.trim();
  }

  const sortedHeaderKeys = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headerMap[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = deriveSigningKey(config.secretAccessKey, dateStamp, region, service);
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(params.extraHeaders || {})) {
    outHeaders[k] = v;
  }

  const url = `${config.endpointOrigin}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
  return { url, headers: outHeaders };
}

export function hasMp4FtypSignature(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  // ISO BMFF box header: bytes [4..7] === 'ftyp'
  return (
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70    // p
  );
}

export async function deleteR2Object(params: {
  config: R2RuntimeConfig;
  objectKey: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: boolean; status: number }> {
  const { config, objectKey } = params;
  if (!isValidReelObjectKeySyntax(objectKey) || !objectKey.startsWith(config.keyPrefix)) {
    throw new Error('Refusing to delete object outside allowed Reels prefix.');
  }
  const fetchImpl = params.fetchImpl ?? fetch;
  const signed = buildSignedR2Request({ config, method: 'DELETE', objectKey });
  const resp = await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers });
  return {
    ok: resp.ok || resp.status === 204 || resp.status === 404,
    status: resp.status,
  };
}

export async function verifyUploadedR2Object(params: {
  config: R2RuntimeConfig;
  objectKey: string;
  expectedMaxBytes?: number;
  fetchImpl?: FetchLike;
}): Promise<{
  ok: boolean;
  sizeBytes?: number;
  contentType?: string;
  reason?: string;
  deletedInvalid?: boolean;
}> {
  const { config, objectKey } = params;
  const maxBytes = params.expectedMaxBytes ?? config.maxFileBytes;
  const fetchImpl = params.fetchImpl ?? fetch;

  if (!isValidReelObjectKeySyntax(objectKey) || !objectKey.startsWith(config.keyPrefix)) {
    return { ok: false, reason: 'Invalid object key.' };
  }

  const headReq = buildSignedR2Request({ config, method: 'HEAD', objectKey });
  const headResp = await fetchImpl(headReq.url, { method: 'HEAD', headers: headReq.headers });
  if (!headResp.ok) {
    return {
      ok: false,
      reason:
        headResp.status === 404
          ? 'Uploaded MP4 was not found in R2 storage. Please retry the upload.'
          : `Could not verify uploaded MP4 (HTTP ${headResp.status}).`,
    };
  }

  const contentType = (headResp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const sizeBytes = Number(headResp.headers.get('content-length') || '0');

  if (contentType !== ALLOWED_VIDEO_MIME) {
    await deleteR2Object({ config, objectKey, fetchImpl }).catch(() => undefined);
    return {
      ok: false,
      deletedInvalid: true,
      reason: `Invalid uploaded file type (${contentType || 'unknown'}). Only video/mp4 is allowed.`,
    };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes < 1024 || sizeBytes > maxBytes) {
    await deleteR2Object({ config, objectKey, fetchImpl }).catch(() => undefined);
    return {
      ok: false,
      deletedInvalid: true,
      reason: `Uploaded MP4 size (${sizeBytes} bytes) is outside allowed limits.`,
    };
  }

  // Verify MP4 magic bytes using a tiny Range GET (16 bytes)
  const rangeReq = buildSignedR2Request({
    config,
    method: 'GET',
    objectKey,
    extraHeaders: { Range: 'bytes=0-15' },
  });
  const rangeResp = await fetchImpl(rangeReq.url, { method: 'GET', headers: rangeReq.headers });
  if (!rangeResp.ok && rangeResp.status !== 206) {
    return { ok: false, reason: `Could not inspect MP4 header (HTTP ${rangeResp.status}).` };
  }
  const headerBytes = new Uint8Array(await rangeResp.arrayBuffer());
  if (!hasMp4FtypSignature(headerBytes)) {
    await deleteR2Object({ config, objectKey, fetchImpl }).catch(() => undefined);
    return {
      ok: false,
      deletedInvalid: true,
      reason: 'Uploaded file does not appear to be a valid MP4 video.',
    };
  }

  return { ok: true, sizeBytes, contentType };
}

export async function listR2BucketUsage(params: {
  config: R2RuntimeConfig;
  fetchImpl?: FetchLike;
  maxPages?: number;
}): Promise<{ objectCount: number; totalBytes: number; truncated: boolean }> {
  const { config } = params;
  const fetchImpl = params.fetchImpl ?? fetch;
  const maxPages = Math.max(1, Math.min(5, params.maxPages ?? 3));

  let continuationToken: string | undefined;
  let objectCount = 0;
  let totalBytes = 0;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const query: Record<string, string> = {
      'list-type': '2',
      prefix: config.keyPrefix,
      'max-keys': '1000',
    };
    if (continuationToken) {
      query['continuation-token'] = continuationToken;
    }
    const req = buildSignedR2Request({ config, method: 'GET', query });
    const resp = await fetchImpl(req.url, { method: 'GET', headers: req.headers });
    if (!resp.ok) {
      throw new Error(`R2 usage listing failed (HTTP ${resp.status}).`);
    }
    const xml = await resp.text();
    const sizeMatches = xml.match(/<Size>(\d+)<\/Size>/g) || [];
    for (const match of sizeMatches) {
      const n = Number(match.replace(/<\/?Size>/g, ''));
      if (Number.isFinite(n) && n >= 0) {
        totalBytes += n;
        objectCount += 1;
      }
    }
    const isTruncated = /<IsTruncated>true<\/IsTruncated>/i.test(xml);
    const tokenMatch = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml);
    if (isTruncated && tokenMatch?.[1]) {
      continuationToken = tokenMatch[1];
      truncated = true;
    } else {
      truncated = false;
      break;
    }
  }

  return { objectCount, totalBytes, truncated };
}

export function countMonthlyR2Uploads(posts: StoredInstagramPost[], nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  let count = 0;
  for (const post of posts) {
    const uploadedAt = post.reelConfig?.r2UploadedAt;
    if (!uploadedAt) continue;
    const ts = Date.parse(uploadedAt);
    if (!Number.isFinite(ts)) continue;
    const d = new Date(ts);
    if (d.getUTCFullYear() === year && d.getUTCMonth() === month) {
      count += 1;
    }
  }
  return count;
}

/**
 * Strictly conservative cleanup guard:
 * - Cleans ONLY confirmed published Reels after `retentionHours`, or explicitly retry-safe failed Reels after `retentionHours`.
 * - ALWAYS preserves drafts, active `publishing`, `scheduled`, uncertain outcomes, and recently published Reels.
 */
export function isReelVideoEligibleForCleanup(
  post: StoredInstagramPost,
  nowMs = Date.now(),
  retentionHours = DEFAULT_R2_RETENTION_HOURS
): boolean {
  if (post.postType !== 'reel') return false;
  const key = post.reelConfig?.r2ObjectKey;
  if (!isValidReelObjectKeySyntax(key)) return false;
  if (post.reelConfig?.r2CleanedUpAt) return false;

  const retentionMs = Math.max(1, retentionHours) * 3600_000;

  if (post.status === 'published' && post.igMediaId && post.publishedAt) {
    const publishedMs = Date.parse(post.publishedAt);
    return Number.isFinite(publishedMs) && nowMs - publishedMs >= retentionMs;
  }

  if (
    post.status === 'failed' &&
    post.retrySafe === true &&
    post.failureCode !== 'REEL_PUBLISH_OUTCOME_UNCERTAIN'
  ) {
    const updatedMs = Date.parse(post.updatedAt);
    return Number.isFinite(updatedMs) && nowMs - updatedMs >= retentionMs;
  }

  // Strictly preserve drafts, active publishing/processing, scheduled, cancelled-review, and uncertain failures
  return false;
}

export function isR2ObjectProtectedByPost(
  posts: StoredInstagramPost[],
  objectKey: string,
  nowMs = Date.now(),
  retentionHours = DEFAULT_R2_RETENTION_HOURS
): { protected: boolean; reason?: string } {
  for (const post of posts) {
    if (post.reelConfig?.r2ObjectKey !== objectKey) continue;
    if (post.status === 'publishing' || post.status === 'processing') {
      return { protected: true, reason: 'Video is actively being processed for Instagram publishing.' };
    }
    if (post.status === 'scheduled') {
      return { protected: true, reason: 'Video is attached to a scheduled Reel.' };
    }
    if (post.failureCode === 'REEL_PUBLISH_OUTCOME_UNCERTAIN' || (post.status === 'failed' && !post.retrySafe)) {
      return {
        protected: true,
        reason: 'Video is preserved because the last Meta publishing attempt had an uncertain outcome.',
      };
    }
    if (post.status === 'published' && !isReelVideoEligibleForCleanup(post, nowMs, retentionHours)) {
      return {
        protected: true,
        reason: `Video is within the ${retentionHours}-hour post-publication safety retention window.`,
      };
    }
  }
  return { protected: false };
}

export async function cleanupExpiredR2Reels(params: {
  config: R2RuntimeConfig;
  storage: InstagramStorageAdapter;
  ownerEmail: string;
  nowMs?: number;
  fetchImpl?: FetchLike;
}): Promise<{ deletedCount: number; skippedCount: number; failedCount: number; deletedKeys: string[] }> {
  const nowMs = params.nowMs ?? Date.now();
  const posts = await params.storage.listPosts();
  let deletedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const deletedKeys: string[] = [];

  for (const post of posts) {
    if (!isReelVideoEligibleForCleanup(post, nowMs, params.config.retentionHours)) {
      if (post.reelConfig?.r2ObjectKey && !post.reelConfig?.r2CleanedUpAt) {
        skippedCount += 1;
      }
      continue;
    }
    const ownership = validateR2ObjectKeyOwnership({
      objectKey: post.reelConfig?.r2ObjectKey,
      prefix: params.config.keyPrefix,
      ownerEmail: params.ownerEmail,
    });
    if (!ownership.valid || !ownership.key) {
      skippedCount += 1;
      continue;
    }

    try {
      const del = await deleteR2Object({
        config: params.config,
        objectKey: ownership.key,
        fetchImpl: params.fetchImpl,
      });
      if (del.ok) {
        await params.storage.updatePost(post.id, {
          reelConfig: {
            ...(post.reelConfig!),
            r2CleanedUpAt: new Date(nowMs).toISOString(),
          },
        });
        deletedCount += 1;
        deletedKeys.push(ownership.key);
      } else {
        failedCount += 1;
      }
    } catch {
      failedCount += 1;
    }
  }

  return { deletedCount, skippedCount, failedCount, deletedKeys };
}

export async function buildR2PublicStatus(params: {
  config: R2RuntimeConfig;
  storage: InstagramStorageAdapter;
  nowMs?: number;
  fetchImpl?: FetchLike;
}): Promise<R2PublicStatus> {
  const { config } = params;
  const nowMs = params.nowMs ?? Date.now();
  const billingNotice =
    'Cloudflare R2 requires a payment method on Cloudflare even for the free tier (10 GB/mo storage, 1M Class A ops, 10M Class B ops, $0 egress). Strict app caps (1 GB / 500 uploads/mo) help prevent overages.';

  let monthlyUploadCount = 0;
  let eligibleCleanupCount = 0;
  try {
    const posts = await params.storage.listPosts();
    monthlyUploadCount = countMonthlyR2Uploads(posts, nowMs);
    eligibleCleanupCount = posts.filter((p) =>
      isReelVideoEligibleForCleanup(p, nowMs, config.retentionHours)
    ).length;
  } catch {
    // Non-fatal; status remains usable
  }

  if (!config.configured) {
    return {
      configured: false,
      missingVars: config.missingVars,
      billingNotice,
      publicHost: null,
      maxFileBytes: config.maxFileBytes,
      maxStorageBytes: config.maxStorageBytes,
      maxMonthlyUploads: config.maxMonthlyUploads,
      retentionHours: config.retentionHours,
      presignTtlSeconds: config.presignTtlSeconds,
      currentStorageBytes: null,
      currentObjectCount: null,
      monthlyUploadCount,
      eligibleCleanupCount,
      usageBlocked: true,
      usageBlockReason: `Cloudflare R2 is not configured (${config.missingVars.join(', ')}).`,
      usageCheckError: null,
    };
  }

  let currentStorageBytes: number | null = null;
  let currentObjectCount: number | null = null;
  let usageCheckError: string | null = null;

  try {
    const usage = await listR2BucketUsage({ config, fetchImpl: params.fetchImpl });
    currentStorageBytes = usage.totalBytes;
    currentObjectCount = usage.objectCount;
  } catch (err) {
    usageCheckError = err instanceof Error ? err.message : 'Unable to check R2 usage.';
  }

  let usageBlocked = false;
  let usageBlockReason: string | null = null;
  if (monthlyUploadCount >= config.maxMonthlyUploads) {
    usageBlocked = true;
    usageBlockReason = `Monthly Reel upload cap reached (${monthlyUploadCount}/${config.maxMonthlyUploads}).`;
  } else if (currentStorageBytes !== null && currentStorageBytes >= config.maxStorageBytes) {
    usageBlocked = true;
    usageBlockReason = `Temporary R2 storage cap reached (${(currentStorageBytes / (1024 * 1024)).toFixed(1)} MB / ${(config.maxStorageBytes / (1024 * 1024)).toFixed(0)} MB). Clean up expired Reels first.`;
  }

  let publicHost: string | null = null;
  try {
    publicHost = new URL(config.publicBaseUrl).hostname;
  } catch {
    publicHost = null;
  }

  return {
    configured: true,
    missingVars: [],
    billingNotice,
    publicHost,
    maxFileBytes: config.maxFileBytes,
    maxStorageBytes: config.maxStorageBytes,
    maxMonthlyUploads: config.maxMonthlyUploads,
    retentionHours: config.retentionHours,
    presignTtlSeconds: config.presignTtlSeconds,
    currentStorageBytes,
    currentObjectCount,
    monthlyUploadCount,
    eligibleCleanupCount,
    usageBlocked,
    usageBlockReason,
    usageCheckError,
  };
}
