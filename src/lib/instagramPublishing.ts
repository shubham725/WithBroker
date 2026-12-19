import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  classifyMetaApiFailure,
  decryptSecretToken,
  getMetaInstagramConfig,
  inspectGrantedPermissions,
  InstagramOAuthError,
  sanitizeGraphVersion,
  sanitizeMetaError,
  UNIFIED_PUBLISH_PERMISSIONS,
  type FetchLike,
  type MetaInstagramRuntimeConfig,
} from './instagramOAuth.ts';
import type {
  InstagramStorageAdapter,
  StoredInstagramConnection,
  StoredInstagramPost,
  StoredInstagramPoster,
  StoredPosterDesign,
} from './instagramStorage.ts';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_CAROUSEL_SLIDES,
  sanitizeCarouselConfig,
  type CarouselConfig,
} from '../utils/instagramCarousel.ts';
import {
  sanitizeReelConfig,
  validatePublicReelVideoUrl,
  type ReelConfig,
} from '../utils/instagramReels.ts';

export const PRODUCTION_PUBLIC_MEDIA_ORIGIN = 'https://www.withbrokers.in';
export const MAX_POSTER_JPEG_BYTES = 2_621_440; // 2.5 MB (well under Meta 8 MB & Vercel 4.5 MB limits)
export const MAX_CAPTION_CHARS = 2200;
export const MAX_HASHTAGS_COUNT = 30;
export const ALLOWED_POSTER_WIDTH = 1080;
export const ALLOWED_POSTER_HEIGHTS = new Set([1080, 1350]);
export const MAX_SOURCE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const PUBLISH_FETCH_TIMEOUT_MS = 15000;
const SOURCE_IMAGE_TIMEOUT_MS = 7000;
const DEFAULT_MAX_CONTAINER_POLLS = 8;
const DEFAULT_CONTAINER_POLL_DELAY_MS = 1500;
const CAROUSEL_POLL_BUDGET_MS = 42_000;
const CAROUSEL_CHILD_CONCURRENCY = 3;

export class InstagramPublishError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly retrySafe: boolean;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    httpStatus: number,
    message: string,
    options?: { retrySafe?: boolean; details?: Record<string, unknown> }
  ) {
    super(message);
    this.name = 'InstagramPublishError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.retrySafe = options?.retrySafe ?? false;
    this.details = options?.details;
  }
}

export function getGrantedPublishPermission(grantedPermissions: string[] = []): string | null {
  for (const perm of UNIFIED_PUBLISH_PERMISSIONS) {
    if (grantedPermissions.includes(perm)) {
      return perm;
    }
  }
  return null;
}

export function hasInstagramPublishPermission(grantedPermissions: string[] = []): boolean {
  return getGrantedPublishPermission(grantedPermissions) !== null;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe80') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local
    }
    if (normalized.startsWith('::ffff:')) {
      const v4 = normalized.slice('::ffff:'.length);
      if (net.isIP(v4) === 4) return isPrivateOrReservedIp(v4);
    }
    return false;
  }
  return true;
}

export function isPublicHttpsOrigin(rawOrigin: string): boolean {
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

export function resolvePublicMediaOrigin(
  env: Record<string, string | undefined> = process.env
): { origin: string; reachable: boolean } {
  const explicit = env.INSTAGRAM_PUBLIC_MEDIA_ORIGIN?.trim() || '';
  if (explicit) {
    const cleaned = explicit.replace(/\/+$/, '');
    return { origin: cleaned, reachable: isPublicHttpsOrigin(cleaned) };
  }
  if (env.VERCEL === '1' || env.NODE_ENV === 'production') {
    return { origin: PRODUCTION_PUBLIC_MEDIA_ORIGIN, reachable: true };
  }
  const appUrl = env.APP_URL?.trim() || '';
  if (appUrl && isPublicHttpsOrigin(appUrl)) {
    return { origin: appUrl.replace(/\/+$/, ''), reachable: true };
  }
  return { origin: PRODUCTION_PUBLIC_MEDIA_ORIGIN, reachable: false };
}

export function buildPublicPosterUrl(posterId: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/api/instagram/poster/${encodeURIComponent(posterId)}.jpg`;
}

/**
 * Parses actual pixel width & height from JPEG Start Of Frame (SOF0/SOF1/SOF2) markers.
 * Rejects non-JPEG buffers and malformed streams so dimensions cannot be spoofed.
 */
export function parseJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  // JPEG magic bytes FF D8 FF
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    return null;
  }

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    // Skip fill bytes FF FF ...
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) return null;
    const marker = buffer[offset];
    offset += 1;

    // Standalone markers without length field
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    // Start of scan reached before SOF
    if (marker === 0xda) {
      return null;
    }
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;

    // SOF0 (0xC0), SOF1 (0xC1), SOF2 (0xC2)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (offset + 7 > buffer.length) return null;
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    offset += segmentLength;
  }
  return null;
}

export function validatePosterJpegBuffer(buffer: Buffer): {
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
} {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new InstagramPublishError('POSTER_EMPTY', 400, 'Rendered poster image is empty.');
  }
  if (buffer.length > MAX_POSTER_JPEG_BYTES) {
    throw new InstagramPublishError(
      'POSTER_TOO_LARGE',
      400,
      `Poster JPEG exceeds the ${Math.round(MAX_POSTER_JPEG_BYTES / (1024 * 1024))} MB upload limit.`
    );
  }
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    throw new InstagramPublishError(
      'POSTER_INVALID_FORMAT',
      400,
      'Instagram Content Publishing requires a valid JPEG image (PNG and WebP are rejected by Meta).'
    );
  }
  const dims = parseJpegDimensions(buffer);
  if (!dims) {
    throw new InstagramPublishError(
      'POSTER_CORRUPT_JPEG',
      400,
      'Unable to read JPEG dimensions from the uploaded poster.'
    );
  }
  if (dims.width !== ALLOWED_POSTER_WIDTH || !ALLOWED_POSTER_HEIGHTS.has(dims.height)) {
    throw new InstagramPublishError(
      'POSTER_INVALID_DIMENSIONS',
      400,
      `Poster must be 1080×1350 (4:5) or 1080×1080 (1:1). Received ${dims.width}×${dims.height}.`
    );
  }
  return {
    width: dims.width,
    height: dims.height,
    sizeBytes: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
  };
}

export function buildCombinedInstagramCaption(caption: string, hashtags: string[]): string {
  const cleanCaption = String(caption || '').trim();
  const seen = new Set<string>();
  const cleanTags: string[] = [];
  for (const raw of Array.isArray(hashtags) ? hashtags : []) {
    const cleaned = String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/[^a-zA-Z0-9_]/g, '');
    if (!cleaned) continue;
    const tag = `#${cleaned}`;
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    cleanTags.push(tag);
    if (cleanTags.length >= MAX_HASHTAGS_COUNT) break;
  }

  const tagBlock = cleanTags.join(' ');
  const combined = tagBlock ? `${cleanCaption}\n\n${tagBlock}` : cleanCaption;
  return combined.slice(0, MAX_CAPTION_CHARS).trim();
}

export async function validateSafeExternalImageUrl(
  rawUrl: string
): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid image URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS external image URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Authenticated URLs are not allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'Blocked internal hostname.' };
  }
  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      return { ok: false, error: 'Blocked private or reserved IP address.' };
    }
    return { ok: true, url: parsed };
  }
  try {
    const resolved = await dns.lookup(host, { all: true, verbatim: true });
    if (!resolved.length) {
      return { ok: false, error: 'Unable to resolve image hostname.' };
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        return { ok: false, error: 'Image hostname resolved to a private or reserved network address.' };
      }
    }
  } catch {
    return { ok: false, error: 'Could not verify image hostname DNS.' };
  }
  return { ok: true, url: parsed };
}

async function fetchJsonWithTimeout(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs = PUBLISH_FETCH_TIMEOUT_MS
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchExternalImageSafely(
  rawUrl: string,
  fetchImpl: FetchLike = fetch
): Promise<{ buffer: Buffer; mimeType: string }> {
  const check = await validateSafeExternalImageUrl(rawUrl);
  if (check.ok === false) {
    throw new InstagramPublishError('INVALID_SOURCE_IMAGE_URL', 400, check.error);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SOURCE_IMAGE_TIMEOUT_MS);
  try {
    const resp = await fetchImpl(check.url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'image/jpeg,image/png,image/webp' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new InstagramPublishError(
        'SOURCE_IMAGE_FETCH_FAILED',
        502,
        `Property source image returned HTTP ${resp.status}.`
      );
    }
    const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
      throw new InstagramPublishError(
        'SOURCE_IMAGE_INVALID_TYPE',
        400,
        'Source URL did not return a JPEG, PNG, or WebP image.'
      );
    }
    const contentLenHeader = Number(resp.headers.get('content-length') || 0);
    if (contentLenHeader > MAX_SOURCE_IMAGE_BYTES) {
      throw new InstagramPublishError('SOURCE_IMAGE_TOO_LARGE', 400, 'Source image exceeds 5 MB limit.');
    }
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0 || buffer.length > MAX_SOURCE_IMAGE_BYTES) {
      throw new InstagramPublishError('SOURCE_IMAGE_TOO_LARGE', 400, 'Source image size is invalid or exceeds 5 MB.');
    }
    return { buffer, mimeType: contentType };
  } finally {
    clearTimeout(timer);
  }
}

export interface InstagramPublishingQuota {
  usage: number;
  total: number;
  durationSeconds: number;
}

export async function checkInstagramPublishingQuota(params: {
  igUserId: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<InstagramPublishingQuota | null> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  try {
    const { status, data } = await fetchJsonWithTimeout(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.igUserId)}/content_publishing_limit?fields=quota_usage,config`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          Accept: 'application/json',
        },
      }
    );
    if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
      return null;
    }
    const rows = (data as { data?: Array<{ quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }> }).data;
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    const usage = typeof row.quota_usage === 'number' && Number.isFinite(row.quota_usage) ? row.quota_usage : 0;
    const total =
      typeof row.config?.quota_total === 'number' && Number.isFinite(row.config.quota_total)
        ? row.config.quota_total
        : 50;
    const durationSeconds =
      typeof row.config?.quota_duration === 'number' && Number.isFinite(row.config.quota_duration)
        ? row.config.quota_duration
        : 86400;
    return { usage, total, durationSeconds };
  } catch {
    return null;
  }
}

export async function createInstagramMediaContainer(params: {
  igUserId: string;
  imageUrl: string;
  caption: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ containerId: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const body = new URLSearchParams({
    image_url: params.imageUrl,
    caption: params.caption,
  });

  const { status, data } = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.igUserId)}/media`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    }
  );

  const parsed = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (status < 200 || status >= 300 || typeof parsed.id !== 'string' || !parsed.id.trim()) {
    const classified = classifyMetaApiFailure(parsed, status, [params.accessToken]);
    const isRateLimited = status === 429 || classified.code === 4 || classified.code === 17 || classified.code === 32 || classified.code === 613;
    throw new InstagramPublishError(
      isRateLimited
        ? 'META_RATE_LIMIT'
        : classified.statusLabel === 'Expired' || classified.statusLabel === 'Revoked'
          ? 'TOKEN_INVALID'
          : 'MEDIA_CONTAINER_FAILED',
      isRateLimited ? 429 : status === 401 ? 401 : 400,
      `Instagram media upload failed: ${classified.safeMessage}`,
      { retrySafe: status >= 400 && status < 500 && !isRateLimited }
    );
  }

  return { containerId: parsed.id.trim() };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForInstagramContainerReady(params: {
  containerId: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
  maxAttempts?: number;
  pollDelayMs?: number;
  deadlineMs?: number;
}): Promise<{ statusCode: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const maxAttempts = params.maxAttempts ?? DEFAULT_MAX_CONTAINER_POLLS;
  const pollDelayMs = params.pollDelayMs ?? DEFAULT_CONTAINER_POLL_DELAY_MS;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (params.deadlineMs && Date.now() >= params.deadlineMs) {
      break;
    }

    const { status, data } = await fetchJsonWithTimeout(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.containerId)}?fields=status_code,status`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          Accept: 'application/json',
        },
      }
    );

    if (status < 200 || status >= 300) {
      const classified = classifyMetaApiFailure(data, status, [params.accessToken]);
      throw new InstagramPublishError(
        'CONTAINER_STATUS_FAILED',
        status === 401 ? 401 : 502,
        `Could not check Instagram media processing status: ${classified.safeMessage}`,
        { retrySafe: status === 400 }
      );
    }

    const row = (data && typeof data === 'object' ? data : {}) as {
      status_code?: string;
      status?: string;
    };
    const statusCode = String(row.status_code || '').toUpperCase();

    if (statusCode === 'FINISHED' || statusCode === 'PUBLISHED') {
      return { statusCode };
    }
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      const detail = row.status ? ` (${sanitizeMetaError(row.status, [params.accessToken])})` : '';
      throw new InstagramPublishError(
        `CONTAINER_${statusCode}`,
        400,
        `Meta could not process the poster image${detail}. Verify the poster JPEG is publicly accessible at withbrokers.in.`,
        { retrySafe: true }
      );
    }

    if (attempt < maxAttempts && pollDelayMs > 0) {
      if (params.deadlineMs && Date.now() + pollDelayMs > params.deadlineMs) {
        break;
      }
      await sleep(pollDelayMs);
    }
  }

  throw new InstagramPublishError(
    'CONTAINER_TIMEOUT',
    504,
    'Instagram is still processing this image. Please check Instagram before retrying to avoid duplicate posts.',
    { retrySafe: false }
  );
}

export async function createInstagramCarouselChildContainer(params: {
  igUserId: string;
  imageUrl: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
  slideNumber?: number;
}): Promise<{ containerId: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  // Child carousel items MUST include is_carousel_item=true and MUST NOT carry a caption.
  const body = new URLSearchParams({
    image_url: params.imageUrl,
    is_carousel_item: 'true',
  });

  const { status, data } = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.igUserId)}/media`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    }
  );

  const parsed = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (status < 200 || status >= 300 || typeof parsed.id !== 'string' || !parsed.id.trim()) {
    const classified = classifyMetaApiFailure(parsed, status, [params.accessToken]);
    const isRateLimited =
      status === 429 ||
      classified.code === 4 ||
      classified.code === 17 ||
      classified.code === 32 ||
      classified.code === 613;
    const label = params.slideNumber ? `Slide ${params.slideNumber}` : 'Carousel slide';
    throw new InstagramPublishError(
      isRateLimited
        ? 'META_RATE_LIMIT'
        : classified.statusLabel === 'Expired' || classified.statusLabel === 'Revoked'
          ? 'TOKEN_INVALID'
          : 'CAROUSEL_CHILD_FAILED',
      isRateLimited ? 429 : status === 401 ? 401 : 400,
      `${label} upload to Meta failed: ${classified.safeMessage}`,
      { retrySafe: !isRateLimited && status !== 401 }
    );
  }

  return { containerId: parsed.id.trim() };
}

export async function createInstagramCarouselParentContainer(params: {
  igUserId: string;
  childrenIds: string[];
  caption: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ containerId: string }> {
  if (params.childrenIds.length < MIN_CAROUSEL_SLIDES || params.childrenIds.length > MAX_CAROUSEL_SLIDES) {
    throw new InstagramPublishError(
      'INVALID_CAROUSEL_COUNT',
      400,
      `Instagram carousels require between ${MIN_CAROUSEL_SLIDES} and ${MAX_CAROUSEL_SLIDES} slides.`,
      { retrySafe: true }
    );
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const body = new URLSearchParams({
    media_type: 'CAROUSEL',
    children: params.childrenIds.join(','),
    caption: params.caption,
  });

  const { status, data } = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.igUserId)}/media`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    }
  );

  const parsed = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (status < 200 || status >= 300 || typeof parsed.id !== 'string' || !parsed.id.trim()) {
    const classified = classifyMetaApiFailure(parsed, status, [params.accessToken]);
    const isRateLimited =
      status === 429 ||
      classified.code === 4 ||
      classified.code === 17 ||
      classified.code === 32 ||
      classified.code === 613;
    throw new InstagramPublishError(
      isRateLimited
        ? 'META_RATE_LIMIT'
        : classified.statusLabel === 'Expired' || classified.statusLabel === 'Revoked'
          ? 'TOKEN_INVALID'
          : 'CAROUSEL_PARENT_FAILED',
      isRateLimited ? 429 : status === 401 ? 401 : 400,
      `Could not create Instagram carousel container: ${classified.safeMessage}`,
      { retrySafe: !isRateLimited && status !== 401 }
    );
  }

  return { containerId: parsed.id.trim() };
}

export async function publishInstagramMediaContainer(params: {
  igUserId: string;
  containerId: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ mediaId: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const body = new URLSearchParams({
    creation_id: params.containerId,
  });

  let resp: { status: number; data: unknown };
  try {
    resp = await fetchJsonWithTimeout(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
      }
    );
  } catch (err) {
    // Network timeout/abort during media_publish is UNCERTAIN — never auto-retry!
    throw new InstagramPublishError(
      'PUBLISH_OUTCOME_UNCERTAIN',
      504,
      `Instagram publish request timed out or lost connection (${sanitizeMetaError(err, [params.accessToken])}). Check your Instagram profile before publishing again to prevent duplicate posts.`,
      { retrySafe: false }
    );
  }

  const parsed = (resp.data && typeof resp.data === 'object' ? resp.data : {}) as Record<string, unknown>;
  if (resp.status < 200 || resp.status >= 300 || typeof parsed.id !== 'string' || !parsed.id.trim()) {
    const classified = classifyMetaApiFailure(parsed, resp.status, [params.accessToken]);
    const isRateLimited =
      resp.status === 429 ||
      classified.code === 4 ||
      classified.code === 17 ||
      classified.code === 32 ||
      classified.code === 613;
    const isUncertain = resp.status >= 500;
    throw new InstagramPublishError(
      isRateLimited
        ? 'META_RATE_LIMIT'
        : classified.statusLabel === 'Expired' || classified.statusLabel === 'Revoked'
          ? 'TOKEN_INVALID'
          : isUncertain
            ? 'PUBLISH_OUTCOME_UNCERTAIN'
            : 'MEDIA_PUBLISH_FAILED',
      isRateLimited ? 429 : resp.status === 401 ? 401 : isUncertain ? 502 : 400,
      isUncertain
        ? `Meta returned a temporary server error (${classified.safeMessage}). Check your Instagram profile before retrying to avoid duplicate posts.`
        : `Instagram publishing failed: ${classified.safeMessage}`,
      { retrySafe: !isUncertain && resp.status < 500 && !isRateLimited && resp.status !== 401 }
    );
  }

  return { mediaId: parsed.id.trim() };
}

export async function fetchInstagramMediaPermalink(params: {
  mediaId: string;
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ permalink: string | null; timestamp: string | null }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  try {
    const { status, data } = await fetchJsonWithTimeout(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(params.mediaId)}?fields=id,permalink,timestamp,media_type`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          Accept: 'application/json',
        },
      }
    );
    if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
      return { permalink: null, timestamp: null };
    }
    const row = data as { permalink?: unknown; timestamp?: unknown };
    const permalink =
      typeof row.permalink === 'string' && row.permalink.startsWith('https://')
        ? row.permalink
        : null;
    const timestamp = typeof row.timestamp === 'string' ? row.timestamp : null;
    return { permalink, timestamp };
  } catch {
    return { permalink: null, timestamp: null };
  }
}

export interface ExecutePublishInput {
  postId?: string;
  idempotencyKey: string;
  listingKind: 'property' | 'roommate';
  listingCode: string;
  listingTitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  posterId: string;
  posterTheme: 'purple' | 'midnight' | 'light';
  posterAspect: '4:5' | '1:1';
  posterHeadline: string;
  posterSubheadline: string;
  posterBadgeText: string;
  posterDesign?: StoredPosterDesign | null;
  sourceImageUrl: string;
  caption: string;
  hashtags: string[];
  expectedAccountHandle?: string | null;
  allowDuplicateListing?: boolean;
  adminEmail: string;
  storage: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
  maxContainerPolls?: number;
  containerPollDelayMs?: number;
}

export async function executeOneClickInstagramPublish(
  input: ExecutePublishInput
): Promise<{
  post: StoredInstagramPost;
  mediaId: string;
  containerId: string;
  permalink: string | null;
  quota: InstagramPublishingQuota | null;
}> {
  const env = input.env ?? process.env;
  const cfg = input.config ?? getMetaInstagramConfig({ env });
  const fetchImpl = input.fetchImpl ?? fetch;

  // 1. Validate caption & hashtags strictly
  const cleanCaption = String(input.caption || '').trim();
  if (cleanCaption.length < 5) {
    throw new InstagramPublishError('INVALID_CAPTION', 400, 'Caption must be at least 5 characters.', { retrySafe: true });
  }
  const fullCaption = buildCombinedInstagramCaption(cleanCaption, input.hashtags);
  if (fullCaption.length > MAX_CAPTION_CHARS) {
    throw new InstagramPublishError(
      'CAPTION_TOO_LONG',
      400,
      `Combined caption and hashtags exceed Instagram's ${MAX_CAPTION_CHARS}-character limit.`,
      { retrySafe: true }
    );
  }
  if ((input.hashtags || []).length > MAX_HASHTAGS_COUNT) {
    throw new InstagramPublishError(
      'TOO_MANY_HASHTAGS',
      400,
      `Instagram allows at most ${MAX_HASHTAGS_COUNT} hashtags per post.`,
      { retrySafe: true }
    );
  }

  // 2. Verify public HTTPS media URL origin (Meta cannot fetch localhost/private URLs)
  const mediaOrigin = resolvePublicMediaOrigin(env);
  if (!mediaOrigin.reachable) {
    throw new InstagramPublishError(
      'PUBLIC_MEDIA_URL_UNAVAILABLE',
      400,
      'Meta cannot fetch poster images from localhost or private URLs. Publish from https://www.withbrokers.in (or configure INSTAGRAM_PUBLIC_MEDIA_ORIGIN).',
      { retrySafe: true }
    );
  }

  // 3. Verify poster exists & is a valid stored JPEG
  const poster: StoredInstagramPoster | null = await input.storage.getPoster(input.posterId);
  if (!poster) {
    throw new InstagramPublishError(
      'POSTER_NOT_FOUND',
      400,
      'Poster image was not found on the server. Please regenerate the poster and try again.',
      { retrySafe: true }
    );
  }
  const posterUrl = buildPublicPosterUrl(poster.id, mediaOrigin.origin);

  // 4. Verify connected Instagram account & restrict strictly to expected handle / connected account
  const connection: StoredInstagramConnection | null = await input.storage.getConnection();
  if (!connection || connection.connectionStatus !== 'Connected' || !connection.encryptedAccessToken) {
    throw new InstagramPublishError(
      'INSTAGRAM_NOT_CONNECTED',
      400,
      'No active Instagram Business account is connected. Click Connect Instagram first.',
      { retrySafe: true }
    );
  }
  if (
    connection.expiresAt &&
    Number.isFinite(new Date(connection.expiresAt).getTime()) &&
    new Date(connection.expiresAt).getTime() <= Date.now()
  ) {
    throw new InstagramPublishError(
      'TOKEN_EXPIRED',
      401,
      'Instagram authorization has expired. Please reconnect your Instagram account.',
      { retrySafe: true }
    );
  }

  const allowedUsernameEnv = env.INSTAGRAM_ALLOWED_USERNAME?.trim().replace(/^@/, '').toLowerCase() || '';
  const connectedUsernameClean = connection.username.replace(/^@/, '').toLowerCase();
  if (allowedUsernameEnv && connectedUsernameClean !== allowedUsernameEnv) {
    throw new InstagramPublishError(
      'ACCOUNT_RESTRICTED',
      403,
      `Publishing is restricted to @${allowedUsernameEnv}. Currently connected: @${connectedUsernameClean}.`,
      { retrySafe: true }
    );
  }
  if (input.expectedAccountHandle) {
    const expectedClean = input.expectedAccountHandle.replace(/^@/, '').toLowerCase();
    if (expectedClean && expectedClean !== connectedUsernameClean) {
      throw new InstagramPublishError(
        'ACCOUNT_MISMATCH',
        409,
        `Connected Instagram account changed to @${connectedUsernameClean}. Refresh the dashboard before publishing.`,
        { retrySafe: true }
      );
    }
  }

  // 5. Decrypt token server-side ONLY
  const accessToken = decryptSecretToken(connection.encryptedAccessToken, env);

  // 6. Verify LIVE publishing permission via Meta Graph API /me/permissions
  let livePermissions: { granted: string[]; declined: string[] };
  try {
    livePermissions = await inspectGrantedPermissions({
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
  } catch (err) {
    const isAuthErr = err instanceof InstagramOAuthError && err.httpStatus === 401;
    throw new InstagramPublishError(
      isAuthErr ? 'TOKEN_INVALID' : 'PERMISSIONS_CHECK_FAILED',
      isAuthErr ? 401 : 400,
      sanitizeMetaError(err, [accessToken, cfg.appSecret]),
      { retrySafe: true }
    );
  }

  const publishPerm = getGrantedPublishPermission(livePermissions.granted);
  if (!publishPerm) {
    // Update stored permissions honestly
    await input.storage.saveConnection({
      ...connection,
      grantedPermissions: livePermissions.granted,
      declinedPermissions: livePermissions.declined,
      lastVerifiedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    throw new InstagramPublishError(
      'PUBLISH_PERMISSION_MISSING',
      403,
      'Missing Meta publishing permission (instagram_content_publish or instagram_business_content_publish). Add it to Facebook Login for Business Configuration 851853104689809 in Meta Developer Dashboard, then click Reconnect Instagram.',
      {
        retrySafe: true,
        details: {
          requiredPermissions: [...UNIFIED_PUBLISH_PERMISSIONS],
          grantedPermissions: livePermissions.granted,
        },
      }
    );
  }

  // 7. Check Meta 24-hour organic publishing limit
  const quota = await checkInstagramPublishingQuota({
    igUserId: connection.instagramAccountId,
    accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl,
  });
  if (quota && quota.usage >= quota.total) {
    throw new InstagramPublishError(
      'DAILY_QUOTA_REACHED',
      429,
      `Meta 24-hour publishing limit reached (${quota.usage}/${quota.total} posts). Please wait for the rolling quota window to reset.`,
      { retrySafe: true, details: { quota } }
    );
  }

  // 8. Atomic idempotency & duplicate claim BEFORE calling Meta /media
  const nowIso = new Date().toISOString();
  const postId = input.postId?.trim() || `ig-${crypto.randomUUID()}`;
  const claimDraft: StoredInstagramPost = {
    id: postId,
    idempotencyKey: input.idempotencyKey,
    listingKind: input.listingKind,
    listingCode: input.listingCode,
    listingTitle: input.listingTitle,
    locality: input.locality,
    monthlyRent: input.monthlyRent,
    deposit: input.deposit,
    propertyType: input.propertyType,
    posterId: poster.id,
    posterUrl,
    posterTheme: input.posterTheme,
    posterAspect: input.posterAspect,
    posterHeadline: input.posterHeadline,
    posterSubheadline: input.posterSubheadline,
    posterBadgeText: input.posterBadgeText,
    posterDesign: input.posterDesign ?? null,
    sourceImageUrl: input.sourceImageUrl,
    caption: cleanCaption,
    hashtags: input.hashtags,
    fullCaption,
    status: 'publishing',
    instagramAccountId: connection.instagramAccountId,
    instagramUsername: `@${connection.username.replace(/^@/, '')}`,
    igContainerId: null,
    igMediaId: null,
    permalink: null,
    failureCode: null,
    failureReason: null,
    retrySafe: false,
    scheduledFor: null,
    publishedAt: null,
    createdBy: input.adminEmail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const claim = await input.storage.claimPostForPublishing({
    post: claimDraft,
    allowDuplicateListing: input.allowDuplicateListing,
  });
  if (claim.claimed === false) {
    const messages: Record<typeof claim.reason, string> = {
      already_published: `This post was already published to Instagram${claim.existing.igMediaId ? ` (Media ID: ${claim.existing.igMediaId})` : ''}.`,
      already_publishing: 'This post is currently being published. Please wait for it to finish to avoid duplicates.',
      idempotency_conflict: 'A publish request with this idempotency key already exists.',
      duplicate_listing: `${input.listingCode} was already published to Instagram. Enable "Publish again as a new post" only if you intentionally want a second post for this listing.`,
    };
    throw new InstagramPublishError(
      claim.reason.toUpperCase(),
      409,
      messages[claim.reason],
      {
        retrySafe: false,
        details: { existingPost: claim.existing },
      }
    );
  }

  // 9. Create Media Container → Poll Status → Publish → Fetch Permalink
  let containerId = '';
  try {
    const container = await createInstagramMediaContainer({
      igUserId: connection.instagramAccountId,
      imageUrl: posterUrl,
      caption: fullCaption,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
    containerId = container.containerId;
    await input.storage.updatePost(postId, { igContainerId: containerId });

    await waitForInstagramContainerReady({
      containerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
      maxAttempts: input.maxContainerPolls,
      pollDelayMs: input.containerPollDelayMs,
    });

    const published = await publishInstagramMediaContainer({
      igUserId: connection.instagramAccountId,
      containerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });

    const publishedAt = new Date().toISOString();
    // Save published state IMMEDIATELY before fetching permalink so a permalink glitch never loses the record!
    let finalRecord =
      (await input.storage.updatePost(postId, {
        status: 'published',
        igContainerId: containerId,
        igMediaId: published.mediaId,
        publishedAt,
        failureCode: null,
        failureReason: null,
        retrySafe: false,
      })) || claim.record;

    const permalinkInfo = await fetchInstagramMediaPermalink({
      mediaId: published.mediaId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
    if (permalinkInfo.permalink) {
      finalRecord =
        (await input.storage.updatePost(postId, {
          permalink: permalinkInfo.permalink,
        })) || finalRecord;
    }

    // Keep cached media count & granted permissions up to date (non-fatal)
    await input.storage.saveConnection({
      ...connection,
      grantedPermissions: livePermissions.granted,
      declinedPermissions: livePermissions.declined,
      mediaCount: typeof connection.mediaCount === 'number' ? connection.mediaCount + 1 : connection.mediaCount,
      lastVerifiedAt: publishedAt,
      updatedAt: publishedAt,
    }).catch(() => undefined);

    return {
      post: finalRecord,
      mediaId: published.mediaId,
      containerId,
      permalink: permalinkInfo.permalink,
      quota: quota ? { ...quota, usage: quota.usage + 1 } : null,
    };
  } catch (err) {
    const safeMsg = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    const code = err instanceof InstagramPublishError ? err.code : 'PUBLISH_FAILED';
    const retrySafe = err instanceof InstagramPublishError ? err.retrySafe : false;
    await input.storage.updatePost(postId, {
      status: 'failed',
      igContainerId: containerId || null,
      failureCode: code,
      failureReason: safeMsg,
      retrySafe,
    });
    if (err instanceof InstagramPublishError) {
      throw err;
    }
    throw new InstagramPublishError(code, 500, safeMsg, { retrySafe });
  }
}

export interface ExecuteCarouselPublishInput {
  postId?: string;
  idempotencyKey: string;
  listingKind: 'property' | 'roommate';
  listingCode: string;
  listingTitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  posterIds: string[];
  posterTheme: 'purple' | 'midnight' | 'light';
  posterAspect: '4:5' | '1:1';
  posterHeadline: string;
  posterSubheadline: string;
  posterBadgeText: string;
  posterDesign?: StoredPosterDesign | null;
  carouselConfig?: CarouselConfig | null;
  sourceImageUrl: string;
  caption: string;
  hashtags: string[];
  expectedAccountHandle?: string | null;
  allowDuplicateListing?: boolean;
  adminEmail: string;
  storage: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
  maxContainerPolls?: number;
  containerPollDelayMs?: number;
  pollBudgetMs?: number;
}

export async function executeOneClickInstagramCarouselPublish(
  input: ExecuteCarouselPublishInput
): Promise<{
  post: StoredInstagramPost;
  mediaId: string;
  containerId: string;
  childContainerIds: string[];
  permalink: string | null;
  quota: InstagramPublishingQuota | null;
}> {
  const env = input.env ?? process.env;
  const cfg = input.config ?? getMetaInstagramConfig({ env });
  const fetchImpl = input.fetchImpl ?? fetch;

  // 1. Validate caption, hashtags, and slide count (2..10)
  const cleanCaption = String(input.caption || '').trim();
  if (cleanCaption.length < 5) {
    throw new InstagramPublishError('INVALID_CAPTION', 400, 'Caption must be at least 5 characters.', {
      retrySafe: true,
    });
  }
  const fullCaption = buildCombinedInstagramCaption(cleanCaption, input.hashtags);
  if (fullCaption.length > MAX_CAPTION_CHARS) {
    throw new InstagramPublishError(
      'CAPTION_TOO_LONG',
      400,
      `Combined caption and hashtags exceed Instagram's ${MAX_CAPTION_CHARS}-character limit.`,
      { retrySafe: true }
    );
  }
  if ((input.hashtags || []).length > MAX_HASHTAGS_COUNT) {
    throw new InstagramPublishError(
      'TOO_MANY_HASHTAGS',
      400,
      `Instagram allows at most ${MAX_HASHTAGS_COUNT} hashtags per post.`,
      { retrySafe: true }
    );
  }

  const posterIds = Array.isArray(input.posterIds)
    ? input.posterIds.map((id) => String(id || '').trim()).filter(Boolean)
    : [];
  if (posterIds.length < MIN_CAROUSEL_SLIDES || posterIds.length > MAX_CAROUSEL_SLIDES) {
    throw new InstagramPublishError(
      'INVALID_CAROUSEL_COUNT',
      400,
      `Instagram carousels require between ${MIN_CAROUSEL_SLIDES} and ${MAX_CAROUSEL_SLIDES} slides. Received ${posterIds.length}.`,
      { retrySafe: true }
    );
  }

  // 2. Verify public HTTPS media URL origin
  const mediaOrigin = resolvePublicMediaOrigin(env);
  if (!mediaOrigin.reachable) {
    throw new InstagramPublishError(
      'PUBLIC_MEDIA_URL_UNAVAILABLE',
      400,
      'Meta cannot fetch carousel images from localhost or private URLs. Publish from https://www.withbrokers.in (or configure INSTAGRAM_PUBLIC_MEDIA_ORIGIN).',
      { retrySafe: true }
    );
  }

  // 3. Load ALL slide posters in exact order and enforce uniform aspect ratio
  const posters: StoredInstagramPoster[] = [];
  for (let i = 0; i < posterIds.length; i += 1) {
    const poster = await input.storage.getPoster(posterIds[i]);
    if (!poster) {
      throw new InstagramPublishError(
        'POSTER_NOT_FOUND',
        400,
        `Carousel slide ${i + 1} image was not found on the server. Please rebuild and retry.`,
        { retrySafe: true }
      );
    }
    if (
      i > 0 &&
      (poster.width !== posters[0].width || poster.height !== posters[0].height)
    ) {
      throw new InstagramPublishError(
        'CAROUSEL_ASPECT_MISMATCH',
        400,
        `All carousel slides must share the same aspect ratio. Slide 1 is ${posters[0].width}×${posters[0].height}, but Slide ${i + 1} is ${poster.width}×${poster.height}.`,
        { retrySafe: true }
      );
    }
    posters.push(poster);
  }
  const posterUrls = posters.map((p) => buildPublicPosterUrl(p.id, mediaOrigin.origin));

  // 4. Verify connected Instagram account & restrict to allowed username
  const connection: StoredInstagramConnection | null = await input.storage.getConnection();
  if (!connection || connection.connectionStatus !== 'Connected' || !connection.encryptedAccessToken) {
    throw new InstagramPublishError(
      'INSTAGRAM_NOT_CONNECTED',
      400,
      'No active Instagram Business account is connected. Click Connect Instagram first.',
      { retrySafe: true }
    );
  }
  if (
    connection.expiresAt &&
    Number.isFinite(new Date(connection.expiresAt).getTime()) &&
    new Date(connection.expiresAt).getTime() <= Date.now()
  ) {
    throw new InstagramPublishError(
      'TOKEN_EXPIRED',
      401,
      'Instagram authorization has expired. Please reconnect your Instagram account.',
      { retrySafe: true }
    );
  }

  const allowedUsernameEnv = env.INSTAGRAM_ALLOWED_USERNAME?.trim().replace(/^@/, '').toLowerCase() || '';
  const connectedUsernameClean = connection.username.replace(/^@/, '').toLowerCase();
  if (allowedUsernameEnv && connectedUsernameClean !== allowedUsernameEnv) {
    throw new InstagramPublishError(
      'ACCOUNT_RESTRICTED',
      403,
      `Publishing is restricted to @${allowedUsernameEnv}. Currently connected: @${connectedUsernameClean}.`,
      { retrySafe: true }
    );
  }
  if (input.expectedAccountHandle) {
    const expectedClean = input.expectedAccountHandle.replace(/^@/, '').toLowerCase();
    if (expectedClean && expectedClean !== connectedUsernameClean) {
      throw new InstagramPublishError(
        'ACCOUNT_MISMATCH',
        409,
        `Connected Instagram account changed to @${connectedUsernameClean}. Refresh the dashboard before publishing.`,
        { retrySafe: true }
      );
    }
  }

  // 5. Decrypt token server-side ONLY
  const accessToken = decryptSecretToken(connection.encryptedAccessToken, env);

  // 6. Verify LIVE publishing permission via Meta Graph API /me/permissions
  let livePermissions: { granted: string[]; declined: string[] };
  try {
    livePermissions = await inspectGrantedPermissions({
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
  } catch (err) {
    const isAuthErr = err instanceof InstagramOAuthError && err.httpStatus === 401;
    throw new InstagramPublishError(
      isAuthErr ? 'TOKEN_INVALID' : 'PERMISSIONS_CHECK_FAILED',
      isAuthErr ? 401 : 400,
      sanitizeMetaError(err, [accessToken, cfg.appSecret]),
      { retrySafe: true }
    );
  }

  const publishPerm = getGrantedPublishPermission(livePermissions.granted);
  if (!publishPerm) {
    await input.storage.saveConnection({
      ...connection,
      grantedPermissions: livePermissions.granted,
      declinedPermissions: livePermissions.declined,
      lastVerifiedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    throw new InstagramPublishError(
      'PUBLISH_PERMISSION_MISSING',
      403,
      'Missing Meta publishing permission (instagram_content_publish or instagram_business_content_publish). Add it to Facebook Login for Business Configuration 851853104689809 in Meta Developer Dashboard, then click Reconnect Instagram.',
      {
        retrySafe: true,
        details: {
          requiredPermissions: [...UNIFIED_PUBLISH_PERMISSIONS],
          grantedPermissions: livePermissions.granted,
        },
      }
    );
  }

  // 7. Check Meta 24-hour organic publishing quota (a carousel counts as 1 published post)
  const quota = await checkInstagramPublishingQuota({
    igUserId: connection.instagramAccountId,
    accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl,
  });
  if (quota && quota.usage >= quota.total) {
    throw new InstagramPublishError(
      'DAILY_QUOTA_REACHED',
      429,
      `Meta 24-hour publishing limit reached (${quota.usage}/${quota.total} posts). Please wait for the rolling quota window to reset.`,
      { retrySafe: true, details: { quota } }
    );
  }

  // 8. Atomic idempotency & duplicate claim BEFORE creating any Meta containers
  const nowIso = new Date().toISOString();
  const postId = input.postId?.trim() || `ig-${crypto.randomUUID()}`;
  const baseCarousel = sanitizeCarouselConfig(input.carouselConfig) || {
    slides: [],
    includeContactSlide: false,
    slideCount: posters.length,
  };
  const carouselConfig: CarouselConfig = {
    ...baseCarousel,
    slideCount: posters.length,
    posterIds: posters.map((p) => p.id),
    posterUrls,
  };

  const claimDraft: StoredInstagramPost = {
    id: postId,
    idempotencyKey: input.idempotencyKey,
    listingKind: input.listingKind,
    listingCode: input.listingCode,
    listingTitle: input.listingTitle,
    locality: input.locality,
    monthlyRent: input.monthlyRent,
    deposit: input.deposit,
    propertyType: input.propertyType,
    posterId: posters[0].id,
    posterUrl: posterUrls[0],
    posterTheme: input.posterTheme,
    posterAspect: input.posterAspect,
    posterHeadline: input.posterHeadline,
    posterSubheadline: input.posterSubheadline,
    posterBadgeText: input.posterBadgeText,
    posterDesign: input.posterDesign ?? null,
    postType: 'carousel',
    carouselConfig,
    sourceImageUrl: input.sourceImageUrl,
    caption: cleanCaption,
    hashtags: input.hashtags,
    fullCaption,
    status: 'publishing',
    instagramAccountId: connection.instagramAccountId,
    instagramUsername: `@${connection.username.replace(/^@/, '')}`,
    igContainerId: null,
    igMediaId: null,
    permalink: null,
    failureCode: null,
    failureReason: null,
    retrySafe: false,
    scheduledFor: null,
    publishedAt: null,
    createdBy: input.adminEmail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const claim = await input.storage.claimPostForPublishing({
    post: claimDraft,
    allowDuplicateListing: input.allowDuplicateListing,
  });
  if (claim.claimed === false) {
    const messages: Record<typeof claim.reason, string> = {
      already_published: `This carousel was already published to Instagram${claim.existing.igMediaId ? ` (Media ID: ${claim.existing.igMediaId})` : ''}.`,
      already_publishing: 'This carousel is currently being published. Please wait for it to finish to avoid duplicates.',
      idempotency_conflict: 'A publish request with this idempotency key already exists.',
      duplicate_listing: `${input.listingCode} was already published to Instagram. Enable "Publish again as a new post" only if you intentionally want a second post for this listing.`,
    };
    throw new InstagramPublishError(
      claim.reason.toUpperCase(),
      409,
      messages[claim.reason],
      {
        retrySafe: false,
        details: { existingPost: claim.existing },
      }
    );
  }

  // 9. Create Child Containers -> Poll Children -> Create Parent CAROUSEL -> Poll Parent -> Publish -> Permalink
  const childContainerIds: string[] = new Array(posters.length).fill('');
  let parentContainerId = '';
  let parentPublishStarted = false;
  const deadlineMs = Date.now() + (input.pollBudgetMs ?? CAROUSEL_POLL_BUDGET_MS);

  try {
    // 9a. Create child containers in bounded batches to stay fast & polite to Meta rate limits
    for (let start = 0; start < posterUrls.length; start += CAROUSEL_CHILD_CONCURRENCY) {
      const batch = posterUrls.slice(start, start + CAROUSEL_CHILD_CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map((url, offset) =>
          createInstagramCarouselChildContainer({
            igUserId: connection.instagramAccountId,
            imageUrl: url,
            accessToken,
            graphVersion: cfg.graphVersion,
            fetchImpl,
            slideNumber: start + offset + 1,
          })
        )
      );
      for (let offset = 0; offset < batchResults.length; offset += 1) {
        const res = batchResults[offset];
        if (res.status === 'fulfilled') {
          childContainerIds[start + offset] = res.value.containerId;
        }
      }
      const firstRejected = batchResults.findIndex((r) => r.status === 'rejected');
      if (firstRejected >= 0) {
        const rej = batchResults[firstRejected] as PromiseRejectedResult;
        const slideNum = start + firstRejected + 1;
        const reason = sanitizeMetaError(rej.reason, [accessToken, cfg.appSecret]);
        throw new InstagramPublishError(
          rej.reason instanceof InstagramPublishError ? rej.reason.code : 'CAROUSEL_CHILD_FAILED',
          rej.reason instanceof InstagramPublishError ? rej.reason.httpStatus : 400,
          reason.startsWith('Slide ') ? reason : `Slide ${slideNum} failed during upload: ${reason}`,
          { retrySafe: true }
        );
      }
    }

    carouselConfig.childContainerIds = [...childContainerIds];
    await input.storage.updatePost(postId, { carouselConfig });

    // 9b. Wait for all child containers to finish processing in parallel within shared deadline
    const pollResults = await Promise.allSettled(
      childContainerIds.map((cid) =>
        waitForInstagramContainerReady({
          containerId: cid,
          accessToken,
          graphVersion: cfg.graphVersion,
          fetchImpl,
          maxAttempts: input.maxContainerPolls,
          pollDelayMs: input.containerPollDelayMs,
          deadlineMs,
        })
      )
    );
    const failedPollIdx = pollResults.findIndex((r) => r.status === 'rejected');
    if (failedPollIdx >= 0) {
      const rej = pollResults[failedPollIdx] as PromiseRejectedResult;
      const reason = sanitizeMetaError(rej.reason, [accessToken, cfg.appSecret]);
      throw new InstagramPublishError(
        rej.reason instanceof InstagramPublishError ? rej.reason.code : 'CAROUSEL_CHILD_PROCESSING_FAILED',
        rej.reason instanceof InstagramPublishError ? rej.reason.httpStatus : 400,
        `Slide ${failedPollIdx + 1} failed during Meta processing: ${reason}`,
        { retrySafe: true }
      );
    }

    // 9c. Create parent CAROUSEL container referencing ordered children
    const parent = await createInstagramCarouselParentContainer({
      igUserId: connection.instagramAccountId,
      childrenIds: childContainerIds,
      caption: fullCaption,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
    parentContainerId = parent.containerId;
    await input.storage.updatePost(postId, {
      igContainerId: parentContainerId,
      carouselConfig,
    });

    // 9d. Poll parent CAROUSEL container readiness
    await waitForInstagramContainerReady({
      containerId: parentContainerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
      maxAttempts: input.maxContainerPolls,
      pollDelayMs: input.containerPollDelayMs,
      deadlineMs,
    });

    // 9e. Publish parent carousel — past this point, any uncertain error MUST set retrySafe=false!
    parentPublishStarted = true;
    const published = await publishInstagramMediaContainer({
      igUserId: connection.instagramAccountId,
      containerId: parentContainerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });

    const publishedAt = new Date().toISOString();
    let finalRecord =
      (await input.storage.updatePost(postId, {
        status: 'published',
        igContainerId: parentContainerId,
        igMediaId: published.mediaId,
        carouselConfig,
        publishedAt,
        failureCode: null,
        failureReason: null,
        retrySafe: false,
      })) || claim.record;

    const permalinkInfo = await fetchInstagramMediaPermalink({
      mediaId: published.mediaId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
    if (permalinkInfo.permalink) {
      finalRecord =
        (await input.storage.updatePost(postId, {
          permalink: permalinkInfo.permalink,
        })) || finalRecord;
    }

    await input.storage
      .saveConnection({
        ...connection,
        grantedPermissions: livePermissions.granted,
        declinedPermissions: livePermissions.declined,
        mediaCount:
          typeof connection.mediaCount === 'number'
            ? connection.mediaCount + 1
            : connection.mediaCount,
        lastVerifiedAt: publishedAt,
        updatedAt: publishedAt,
      })
      .catch(() => undefined);

    return {
      post: finalRecord,
      mediaId: published.mediaId,
      containerId: parentContainerId,
      childContainerIds,
      permalink: permalinkInfo.permalink,
      quota: quota ? { ...quota, usage: quota.usage + 1 } : null,
    };
  } catch (err) {
    const safeMsg = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    const code = err instanceof InstagramPublishError ? err.code : 'CAROUSEL_PUBLISH_FAILED';
    // Before parent media_publish is attempted, failures are safe to retry because nothing is published!
    const retrySafe = parentPublishStarted
      ? err instanceof InstagramPublishError
        ? err.retrySafe
        : false
      : err instanceof InstagramPublishError
        ? err.retrySafe
        : true;
    const partialChildren = childContainerIds.filter(Boolean);
    await input.storage.updatePost(postId, {
      status: 'failed',
      igContainerId: parentContainerId || null,
      carouselConfig: {
        ...carouselConfig,
        ...(partialChildren.length > 0 ? { childContainerIds: partialChildren } : {}),
      },
      failureCode: code,
      failureReason: safeMsg,
      retrySafe,
    });
    if (err instanceof InstagramPublishError) {
      throw err;
    }
    throw new InstagramPublishError(code, 500, safeMsg, { retrySafe });
  }
}

/* ============================================================================
 * Official Meta Graph API — Organic Instagram REELS Publishing
 * Uses validated public HTTPS video_url (zero video blobs stored in Neon/Vercel)
 * Supports non-blocking 3-phase flow (start -> status -> finalize) for Vercel 60s limit
 * ============================================================================ */

export interface CreateReelContainerParams {
  igUserId: string;
  videoUrl: string;
  caption: string;
  coverUrl?: string | null;
  shareToFeed?: boolean;
  accessToken: string;
  graphVersion: string;
  fetchImpl?: FetchLike;
}

export async function createInstagramReelContainer(
  params: CreateReelContainerParams
): Promise<{ containerId: string }> {
  const urlCheck = validatePublicReelVideoUrl(params.videoUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    throw new InstagramPublishError(
      'INVALID_REEL_VIDEO_URL',
      400,
      urlCheck.reason || 'A public HTTPS MP4 video URL is required for Instagram Reels.',
      { retrySafe: true }
    );
  }

  const version = sanitizeGraphVersion(params.graphVersion);
  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(params.igUserId)}/media`;
  const form = new URLSearchParams({
    media_type: 'REELS',
    video_url: urlCheck.url,
    caption: params.caption,
    share_to_feed: params.shareToFeed === false ? 'false' : 'true',
    access_token: params.accessToken,
  });

  if (params.coverUrl) {
    const coverCheck = validatePublicReelVideoUrl(params.coverUrl);
    if (coverCheck.valid && coverCheck.url) {
      form.set('cover_url', coverCheck.url);
    }
  }

  const fetcher = params.fetchImpl ?? fetch;
  const { status, data } = await fetchJsonWithTimeout(fetcher, endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const parsed = data as { id?: string; error?: { message?: string; code?: number } } | null;

  if (status < 200 || status >= 300 || !parsed?.id) {
    const safeMsg = sanitizeMetaError(
      parsed?.error?.message || `Meta rejected REELS container creation (HTTP ${status}).`,
      [params.accessToken]
    );
    throw new InstagramPublishError('REEL_CONTAINER_FAILED', status >= 400 ? status : 400, safeMsg, {
      retrySafe: true,
    });
  }

  return { containerId: String(parsed.id) };
}

export async function checkInstagramReelContainerStatus(params: {
  containerId: string;
  accessToken: string;
  graphVersion: string;
  fetchImpl?: FetchLike;
}): Promise<{ statusCode: string; statusMessage: string }> {
  const version = sanitizeGraphVersion(params.graphVersion);
  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(
    params.containerId
  )}?fields=status_code,status&access_token=${encodeURIComponent(params.accessToken)}`;
  const fetcher = params.fetchImpl ?? fetch;
  const { status, data } = await fetchJsonWithTimeout(fetcher, endpoint, { method: 'GET' });
  const parsed = data as { status_code?: string; status?: string; error?: { message?: string } } | null;

  if (status < 200 || status >= 300) {
    const safeMsg = sanitizeMetaError(
      parsed?.error?.message || `Failed to inspect Reel container status (HTTP ${status}).`,
      [params.accessToken]
    );
    throw new InstagramPublishError('REEL_STATUS_CHECK_FAILED', 502, safeMsg, { retrySafe: true });
  }

  const statusCode = String(parsed?.status_code || 'IN_PROGRESS').toUpperCase();
  const statusMessage = sanitizeMetaError(parsed?.status || statusCode, [params.accessToken]);
  return { statusCode, statusMessage };
}

export interface StartReelPublishInput {
  postId?: string;
  idempotencyKey: string;
  listingKind: 'property' | 'roommate';
  listingCode: string;
  listingTitle: string;
  locality: string;
  monthlyRent: number;
  deposit: number | null;
  propertyType: string;
  videoUrl: string;
  coverUrl?: string | null;
  reelConfig?: ReelConfig | null;
  sourceImageUrl?: string;
  caption: string;
  hashtags: string[];
  expectedAccountHandle?: string | null;
  allowDuplicateListing?: boolean;
  adminEmail: string;
  storage: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}

export async function startInstagramReelPublish(input: StartReelPublishInput): Promise<{
  post: StoredInstagramPost;
  containerId: string;
  statusCode: string;
  quota: { usage: number; total: number } | null;
}> {
  const env = input.env ?? process.env;
  const cfg = input.config ?? getMetaInstagramConfig(env);
  const fetchImpl = input.fetchImpl ?? fetch;

  const videoCheck = validatePublicReelVideoUrl(input.videoUrl);
  if (!videoCheck.valid || !videoCheck.url) {
    throw new InstagramPublishError(
      'INVALID_REEL_VIDEO_URL',
      400,
      videoCheck.reason || 'Provide a valid public HTTPS MP4 URL for Meta Reels.',
      { retrySafe: true }
    );
  }
  const safeHostCheck = new URL(videoCheck.url).hostname;
  if (net.isIP(safeHostCheck) !== 0 && isPrivateOrReservedIp(safeHostCheck)) {
    throw new InstagramPublishError(
      'INVALID_REEL_VIDEO_URL',
      400,
      'Video URL must resolve to a public IP address.',
      { retrySafe: true }
    );
  }
  if (!input.fetchImpl) {
    const addrs = await dns.lookup(safeHostCheck, { all: true }).catch(() => []);
    if (addrs.some((a) => isPrivateOrReservedIp(a.address))) {
      throw new InstagramPublishError(
        'INVALID_REEL_VIDEO_URL',
        400,
        'Video URL hostname resolves to a private/reserved network address.',
        { retrySafe: true }
      );
    }
  }

  const cleanCaption = input.caption.trim();
  const fullCaption = buildCombinedInstagramCaption(cleanCaption, input.hashtags);
  if (fullCaption.length > MAX_CAPTION_CHARS) {
    throw new InstagramPublishError(
      'CAPTION_TOO_LONG',
      400,
      `Caption exceeds Instagram's ${MAX_CAPTION_CHARS}-character limit.`,
      { retrySafe: true }
    );
  }

  const connection = await input.storage.getConnection();
  if (!connection || connection.connectionStatus !== 'Connected') {
    throw new InstagramPublishError(
      'INSTAGRAM_NOT_CONNECTED',
      400,
      'Connect the @with_brokers Instagram account before publishing a Reel.',
      { retrySafe: true }
    );
  }

  const allowedUser = (env.INSTAGRAM_ALLOWED_USERNAME || '').trim().replace(/^@/, '').toLowerCase();
  const actualUser = connection.username.replace(/^@/, '').toLowerCase();
  if (allowedUser && actualUser !== allowedUser) {
    throw new InstagramPublishError(
      'ACCOUNT_NOT_ALLOWED',
      403,
      `Connected account @${actualUser} is not allowed to publish (expected @${allowedUser}).`,
      { retrySafe: true }
    );
  }

  if (input.expectedAccountHandle) {
    const expected = input.expectedAccountHandle.replace(/^@/, '').toLowerCase();
    if (expected && actualUser !== expected) {
      throw new InstagramPublishError(
        'ACCOUNT_MISMATCH',
        409,
        `Connected account changed to @${actualUser}. Refresh status and confirm before publishing.`,
        { retrySafe: true }
      );
    }
  }

  const accessToken = decryptSecretToken(connection.encryptedAccessToken, env);
  const livePermissions = await inspectGrantedPermissions({
    accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl,
  });
  if (
    !livePermissions.granted.includes('instagram_basic') &&
    !livePermissions.granted.includes('instagram_business_basic')
  ) {
    throw new InstagramPublishError(
      'MISSING_BASIC_PERMISSION',
      403,
      'Required Instagram account permission (instagram_business_basic or instagram_basic) was not granted. Please approve permissions in Meta Login and try again.',
      { retrySafe: true }
    );
  }
  if (!hasInstagramPublishPermission(livePermissions.granted)) {
    throw new InstagramPublishError(
      'MISSING_PUBLISH_PERMISSION',
      403,
      'Missing instagram_content_publish permission. Reconnect Instagram after granting publishing access.',
      { retrySafe: true }
    );
  }

  const quota = await checkInstagramPublishingQuota({
    igUserId: connection.instagramAccountId,
    accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl,
  });
  if (quota && quota.total > 0 && quota.usage >= quota.total) {
    throw new InstagramPublishError(
      'QUOTA_EXCEEDED',
      429,
      `Instagram 24-hour publishing limit reached (${quota.usage}/${quota.total}). Try again later.`,
      { retrySafe: true }
    );
  }

  const postId = input.postId?.trim() || `ig-reel-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const baseReelConfig = sanitizeReelConfig({
    ...(input.reelConfig || {}),
    publicVideoUrl: videoCheck.url,
    coverUrl: input.coverUrl ?? input.reelConfig?.coverUrl ?? null,
  });

  const claimDraft: StoredInstagramPost = {
    id: postId,
    idempotencyKey: input.idempotencyKey,
    listingKind: input.listingKind,
    listingCode: input.listingCode,
    listingTitle: input.listingTitle,
    locality: input.locality,
    monthlyRent: input.monthlyRent,
    deposit: input.deposit,
    propertyType: input.propertyType,
    posterId: null,
    posterUrl: videoCheck.url,
    posterTheme: 'purple',
    posterAspect: '4:5',
    posterHeadline: baseReelConfig?.openingHook || input.listingTitle,
    posterSubheadline: input.locality,
    posterBadgeText: 'REEL',
    posterDesign: null,
    postType: 'reel',
    carouselConfig: null,
    reelConfig: baseReelConfig,
    sourceImageUrl: input.sourceImageUrl || '',
    caption: cleanCaption,
    hashtags: input.hashtags,
    fullCaption,
    status: 'publishing',
    instagramAccountId: connection.instagramAccountId,
    instagramUsername: `@${actualUser}`,
    igContainerId: null,
    igMediaId: null,
    permalink: null,
    failureCode: null,
    failureReason: null,
    retrySafe: false,
    scheduledFor: null,
    publishedAt: null,
    createdBy: input.adminEmail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const claim = await input.storage.claimPostForPublishing({
    post: claimDraft,
    allowDuplicateListing: input.allowDuplicateListing,
  });
  if (claim.claimed === false) {
    throw new InstagramPublishError(
      claim.reason.toUpperCase(),
      409,
      `Cannot publish Reel (${claim.reason.replace(/_/g, ' ')}).`,
      { retrySafe: false, details: { existingPost: claim.existing } }
    );
  }

  try {
    const created = await createInstagramReelContainer({
      igUserId: connection.instagramAccountId,
      videoUrl: videoCheck.url,
      caption: fullCaption,
      coverUrl: baseReelConfig?.coverUrl ?? null,
      shareToFeed: true,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });

    const updated =
      (await input.storage.updatePost(postId, {
        igContainerId: created.containerId,
        reelConfig: baseReelConfig,
      })) || claim.record;

    return {
      post: updated,
      containerId: created.containerId,
      statusCode: 'IN_PROGRESS',
      quota: quota ? { usage: quota.usage, total: quota.total } : null,
    };
  } catch (err) {
    const safeMsg = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    const code = err instanceof InstagramPublishError ? err.code : 'REEL_CONTAINER_FAILED';
    await input.storage.updatePost(postId, {
      status: 'failed',
      failureCode: code,
      failureReason: safeMsg,
      retrySafe: true,
    });
    if (err instanceof InstagramPublishError) throw err;
    throw new InstagramPublishError(code, 502, safeMsg, { retrySafe: true });
  }
}

export async function finalizeInstagramReelPublish(params: {
  postId: string;
  containerId: string;
  storage: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}): Promise<{
  post: StoredInstagramPost;
  mediaId: string;
  containerId: string;
  permalink: string | null;
}> {
  const env = params.env ?? process.env;
  const cfg = params.config ?? getMetaInstagramConfig(env);
  const fetchImpl = params.fetchImpl ?? fetch;

  const existing = await params.storage.getPost(params.postId);
  if (!existing) {
    throw new InstagramPublishError('POST_NOT_FOUND', 404, 'Reel draft/publishing record not found.', {
      retrySafe: false,
    });
  }
  if (existing.status === 'published' && existing.igMediaId) {
    return {
      post: existing,
      mediaId: existing.igMediaId,
      containerId: existing.igContainerId || params.containerId,
      permalink: existing.permalink,
    };
  }

  const connection = await params.storage.getConnection();
  if (!connection || connection.connectionStatus !== 'Connected') {
    throw new InstagramPublishError('INSTAGRAM_NOT_CONNECTED', 400, 'Instagram account is disconnected.', {
      retrySafe: false,
    });
  }

  const accessToken = decryptSecretToken(connection.encryptedAccessToken, env);

  // Confirm Meta container is FINISHED before calling media_publish
  const statusInfo = await checkInstagramReelContainerStatus({
    containerId: params.containerId,
    accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl,
  });
  if (statusInfo.statusCode === 'ERROR' || statusInfo.statusCode === 'EXPIRED') {
    await params.storage.updatePost(existing.id, {
      status: 'failed',
      failureCode: `REEL_CONTAINER_${statusInfo.statusCode}`,
      failureReason: `Meta video processing failed: ${statusInfo.statusMessage}`,
      retrySafe: true,
    });
    throw new InstagramPublishError(
      `REEL_CONTAINER_${statusInfo.statusCode}`,
      400,
      `Meta video processing failed: ${statusInfo.statusMessage}`,
      { retrySafe: true }
    );
  }
  if (statusInfo.statusCode !== 'FINISHED') {
    throw new InstagramPublishError(
      'REEL_NOT_READY',
      409,
      `Meta is still processing the Reel (${statusInfo.statusCode}). Please check again shortly.`,
      { retrySafe: true, details: { statusCode: statusInfo.statusCode } }
    );
  }

  try {
    const published = await publishInstagramMediaContainer({
      igUserId: connection.instagramAccountId,
      containerId: params.containerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });

    const publishedAt = new Date().toISOString();
    let finalRecord =
      (await params.storage.updatePost(existing.id, {
        status: 'published',
        igContainerId: params.containerId,
        igMediaId: published.mediaId,
        publishedAt,
        failureCode: null,
        failureReason: null,
        retrySafe: false,
      })) || existing;

    const permalinkInfo = await fetchInstagramMediaPermalink({
      mediaId: published.mediaId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl,
    });
    if (permalinkInfo.permalink) {
      finalRecord =
        (await params.storage.updatePost(existing.id, {
          permalink: permalinkInfo.permalink,
        })) || finalRecord;
    }

    await params.storage
      .saveConnection({
        ...connection,
        mediaCount:
          typeof connection.mediaCount === 'number'
            ? connection.mediaCount + 1
            : connection.mediaCount,
        lastVerifiedAt: publishedAt,
        updatedAt: publishedAt,
      })
      .catch(() => undefined);

    return {
      post: finalRecord,
      mediaId: published.mediaId,
      containerId: params.containerId,
      permalink: permalinkInfo.permalink,
    };
  } catch (err) {
    const safeMsg = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    await params.storage.updatePost(existing.id, {
      status: 'failed',
      igContainerId: params.containerId,
      failureCode: 'REEL_PUBLISH_OUTCOME_UNCERTAIN',
      failureReason: safeMsg,
      retrySafe: false,
    });
    if (err instanceof InstagramPublishError) throw err;
    throw new InstagramPublishError('REEL_PUBLISH_OUTCOME_UNCERTAIN', 502, safeMsg, {
      retrySafe: false,
    });
  }
}

export async function executeOneClickInstagramReelPublish(
  input: StartReelPublishInput & { maxContainerPolls?: number; containerPollDelayMs?: number }
): Promise<{
  post: StoredInstagramPost;
  mediaId: string;
  containerId: string;
  permalink: string | null;
  quota: { usage: number; total: number } | null;
}> {
  const started = await startInstagramReelPublish(input);
  const env = input.env ?? process.env;
  const cfg = input.config ?? getMetaInstagramConfig(env);
  const connection = await input.storage.getConnection();
  if (!connection) {
    throw new InstagramPublishError('INSTAGRAM_NOT_CONNECTED', 400, 'Instagram account not connected.', {
      retrySafe: false,
    });
  }
  const accessToken = decryptSecretToken(connection.encryptedAccessToken, env);
  try {
    await waitForInstagramContainerReady({
      containerId: started.containerId,
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl: input.fetchImpl ?? fetch,
      maxAttempts: input.maxContainerPolls ?? DEFAULT_MAX_CONTAINER_POLLS,
      pollDelayMs: input.containerPollDelayMs ?? DEFAULT_CONTAINER_POLL_DELAY_MS,
    });
  } catch (err) {
    const safeMsg = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    await input.storage.updatePost(started.post.id, {
      status: 'failed',
      igContainerId: started.containerId,
      failureCode: err instanceof InstagramPublishError ? err.code : 'REEL_PROCESSING_FAILED',
      failureReason: safeMsg,
      retrySafe: true,
    });
    throw err;
  }

  const finalized = await finalizeInstagramReelPublish({
    postId: started.post.id,
    containerId: started.containerId,
    storage: input.storage,
    config: cfg,
    fetchImpl: input.fetchImpl,
    env,
  });

  return {
    ...finalized,
    quota: started.quota ? { ...started.quota, usage: started.quota.usage + 1 } : null,
  };
}

