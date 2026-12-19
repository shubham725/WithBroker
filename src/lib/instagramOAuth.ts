import crypto from 'node:crypto';
import {
  resolveInstagramStorageAdapter,
  type InstagramStorageAdapter,
  type InstagramStorageBackendMode,
  type StoredInstagramConnection,
  type StoredInstagramOAuthState,
} from './instagramStorage.ts';

export const DEFAULT_META_APP_ID = '1501420784857085';
export const DEFAULT_META_INSTAGRAM_CONFIG_ID = '851853104689809';
export const PRODUCTION_INSTAGRAM_REDIRECT_URI = 'https://www.withbrokers.in/api/instagram/callback';
export const DEFAULT_META_GRAPH_VERSION = 'v22.0';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OAUTH_COOKIE_NAME = 'wb_ig_oauth_nonce';

export const UNIFIED_READ_PERMISSIONS = [
  'instagram_business_basic',
  'instagram_basic',
] as const;

export const UNIFIED_PUBLISH_PERMISSIONS = [
  'instagram_business_content_publish',
  'instagram_content_publish',
] as const;

const TOKEN_AAD = Buffer.from('withbroker-instagram-v1', 'utf8');
const META_FETCH_TIMEOUT_MS = 10000;

declare global {
  var _wbIgDevEphemeralKey: Buffer | undefined;
}

export type FetchLike = typeof fetch;

export interface MetaInstagramRuntimeConfig {
  appId: string;
  configId: string;
  appSecret: string;
  hasAppSecret: boolean;
  hasEncryptionKey: boolean;
  encryptionReady: boolean;
  graphVersion: string;
  redirectUri: string;
  oauthConfigured: boolean;
}

export interface InstagramPublicStatusResponse {
  connected: boolean;
  statusLabel: 'Not configured' | 'Disconnected' | 'Connected' | 'Expired' | 'Revoked' | 'Error';
  accountHandle: string | null;
  accountName: string | null;
  instagramAccountId: string | null;
  profilePictureUrl: string | null;
  followersCount: number | null;
  mediaCount: number | null;
  accountType: string | null;
  facebookPageName: string | null;
  grantedPermissions: string[];
  declinedPermissions: string[];
  oauthConfigured: boolean;
  hasAppSecret: boolean;
  hasEncryptionKey: boolean;
  persistentStorageConfigured: boolean;
  storageMode: InstagramStorageBackendMode;
  appId: string;
  configId: string;
  redirectUri: string;
  connectedAt: string | null;
  expiresAt: string | null;
  lastVerifiedAt: string | null;
  reason: string;
  error: string | null;
  autoPublishingEnabled: false;
  schedulingEnabled: false;
  publishPermissionGranted: boolean;
  publishPermissionName: string | null;
  canPublishNow: boolean;
  publicMediaOrigin: string;
  publicMediaReachable: boolean;
  publishingDisabledReason: string | null;
}

export class InstagramOAuthError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly statusLabel: 'Error' | 'Expired' | 'Revoked' | 'Disconnected';

  constructor(
    code: string,
    httpStatus: number,
    message: string,
    statusLabel: 'Error' | 'Expired' | 'Revoked' | 'Disconnected' = 'Error'
  ) {
    super(message);
    this.name = 'InstagramOAuthError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.statusLabel = statusLabel;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function sanitizeGraphVersion(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (/^v\d{2}\.\d$/.test(trimmed)) return trimmed;
  return DEFAULT_META_GRAPH_VERSION;
}

export function sanitizeMetaError(
  raw: unknown,
  secretsToRedact: Array<string | undefined | null> = []
): string {
  let msg = raw instanceof Error ? raw.message : String(raw ?? 'Unknown Meta API error.');
  for (const secret of secretsToRedact) {
    const clean = (secret || '').trim();
    if (clean.length >= 6) {
      msg = msg.split(clean).join('[REDACTED]');
    }
  }
  msg = msg
    .replace(/EAA[A-Za-z0-9_-]{12,}/g, '[REDACTED_TOKEN]')
    .replace(/(access_token|client_secret|code)=([^&\s]+)/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]');
  return msg.slice(0, 400);
}

function isValidCallbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveInstagramRedirectUri(options?: {
  reqHost?: string;
  reqProto?: string;
  env?: Record<string, string | undefined>;
}): string {
  const env = options?.env ?? process.env;
  const explicit =
    env.META_INSTAGRAM_REDIRECT_URI?.trim() || env.META_REDIRECT_URI?.trim() || '';
  if (explicit && isValidCallbackUrl(explicit)) {
    return explicit;
  }

  if (env.VERCEL === '1') {
    return PRODUCTION_INSTAGRAM_REDIRECT_URI;
  }

  const appUrl = env.APP_URL?.trim();
  if (appUrl && isValidCallbackUrl(appUrl)) {
    return `${appUrl.replace(/\/+$/, '')}/api/instagram/callback`;
  }

  const reqHost = options?.reqHost?.trim();
  if (reqHost) {
    const cleanHost = reqHost.split(',')[0].trim();
    const isLocal = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1');
    const proto = isLocal
      ? 'http'
      : options?.reqProto?.split(',')[0].trim() === 'https'
        ? 'https'
        : 'https';
    const candidate = `${proto}://${cleanHost}/api/instagram/callback`;
    if (isValidCallbackUrl(candidate)) {
      return candidate;
    }
  }

  return PRODUCTION_INSTAGRAM_REDIRECT_URI;
}

export function getMetaInstagramConfig(options?: {
  reqHost?: string;
  reqProto?: string;
  env?: Record<string, string | undefined>;
}): MetaInstagramRuntimeConfig {
  const env = options?.env ?? process.env;
  const appId = env.META_APP_ID?.trim() || DEFAULT_META_APP_ID;
  const configId = env.META_INSTAGRAM_CONFIG_ID?.trim() || DEFAULT_META_INSTAGRAM_CONFIG_ID;
  const appSecret = env.META_APP_SECRET?.trim() || '';
  const hasAppSecret = appSecret.length >= 10;
  const rawEncKey = env.INSTAGRAM_TOKEN_ENCRYPTION_KEY?.trim() || '';
  const hasEncryptionKey = rawEncKey.length >= 16;
  const isProd = env.VERCEL === '1' || env.NODE_ENV === 'production';
  const encryptionReady = isProd ? hasEncryptionKey : true;
  const graphVersion = sanitizeGraphVersion(env.META_GRAPH_API_VERSION);
  const redirectUri = resolveInstagramRedirectUri(options);

  return {
    appId,
    configId,
    appSecret,
    hasAppSecret,
    hasEncryptionKey,
    encryptionReady,
    graphVersion,
    redirectUri,
    oauthConfigured: Boolean(appId && configId && hasAppSecret && encryptionReady),
  };
}

function resolveEncryptionKeyBuffer(env: Record<string, string | undefined> = process.env): Buffer {
  const raw = env.INSTAGRAM_TOKEN_ENCRYPTION_KEY?.trim() || '';
  if (raw) {
    if (/^[a-f0-9]{64}$/i.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    if (/^[A-Za-z0-9+/=]{43,44}$/.test(raw)) {
      const decoded = Buffer.from(raw, 'base64');
      if (decoded.length === 32) {
        return decoded;
      }
    }
    if (raw.length >= 16) {
      return crypto.createHash('sha256').update(raw, 'utf8').digest();
    }
    throw new InstagramOAuthError(
      'INVALID_ENCRYPTION_KEY',
      500,
      'INSTAGRAM_TOKEN_ENCRYPTION_KEY must be at least 16 characters (64-char hex recommended).'
    );
  }

  if (env.VERCEL === '1' || env.NODE_ENV === 'production') {
    throw new InstagramOAuthError(
      'MISSING_ENCRYPTION_KEY',
      500,
      'Server encryption key (INSTAGRAM_TOKEN_ENCRYPTION_KEY) is not configured for production.'
    );
  }

  if (!globalThis._wbIgDevEphemeralKey) {
    globalThis._wbIgDevEphemeralKey = crypto.randomBytes(32);
  }
  return globalThis._wbIgDevEphemeralKey;
}

export function encryptSecretToken(
  plainToken: string,
  env: Record<string, string | undefined> = process.env
): string {
  if (!plainToken || typeof plainToken !== 'string') {
    throw new InstagramOAuthError('INVALID_TOKEN', 500, 'Cannot encrypt empty access token.');
  }
  const key = resolveEncryptionKeyBuffer(env);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(TOKEN_AAD);
  const ciphertext = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptSecretToken(
  encryptedPayload: string,
  env: Record<string, string | undefined> = process.env
): string {
  if (!encryptedPayload || !encryptedPayload.startsWith('v1:')) {
    throw new InstagramOAuthError('TOKEN_CORRUPT', 500, 'Stored Instagram token format is invalid.');
  }
  const parts = encryptedPayload.split(':');
  if (parts.length !== 4) {
    throw new InstagramOAuthError('TOKEN_CORRUPT', 500, 'Stored Instagram token payload is malformed.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = resolveEncryptionKeyBuffer(env);
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAAD(TOKEN_AAD);
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    if (!plain) throw new Error('Empty decrypted token');
    return plain;
  } catch {
    throw new InstagramOAuthError(
      'TOKEN_DECRYPT_FAILED',
      500,
      'Stored Instagram authorization could not be decrypted. Please reconnect your Instagram account.',
      'Error'
    );
  }
}

export async function createOAuthSessionChallenge(options: {
  adminEmail: string;
  adminUid: string;
  redirectUri: string;
  storage?: InstagramStorageAdapter;
  env?: Record<string, string | undefined>;
  nowMs?: number;
}): Promise<{ state: string; nonce: string; expiresAt: number }> {
  const storage = options.storage ?? resolveInstagramStorageAdapter(options.env);
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const nowMs = options.nowMs ?? Date.now();
  const expiresAt = nowMs + OAUTH_STATE_TTL_MS;

  const record: StoredInstagramOAuthState = {
    stateHash: sha256Hex(state),
    nonceHash: sha256Hex(nonce),
    adminEmail: options.adminEmail,
    adminUid: options.adminUid,
    redirectUri: options.redirectUri,
    createdAt: nowMs,
    expiresAt,
    consumedAt: null,
  };

  await storage.saveOAuthState(record);
  return { state, nonce, expiresAt };
}

export async function validateAndConsumeOAuthChallenge(options: {
  state: string;
  nonce: string;
  storage?: InstagramStorageAdapter;
  env?: Record<string, string | undefined>;
  nowMs?: number;
}): Promise<StoredInstagramOAuthState> {
  const state = (options.state || '').trim();
  const nonce = (options.nonce || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(state) || !/^[a-f0-9]{64}$/i.test(nonce)) {
    throw new InstagramOAuthError(
      'INVALID_STATE',
      400,
      'Invalid or missing OAuth verification state. Please retry connecting from WithBroker CRM.'
    );
  }

  const storage = options.storage ?? resolveInstagramStorageAdapter(options.env);
  const nowMs = options.nowMs ?? Date.now();
  const consumed = await storage.consumeOAuthState(sha256Hex(state), nowMs);
  if (!consumed) {
    throw new InstagramOAuthError(
      'EXPIRED_OR_REPLAYED_STATE',
      400,
      'This OAuth authorization link has expired or was already used. Please click Connect Instagram again.'
    );
  }

  if (!timingSafeStringEqual(sha256Hex(nonce), consumed.nonceHash)) {
    throw new InstagramOAuthError(
      'NONCE_MISMATCH',
      403,
      'Browser OAuth session check failed (CSRF protection). Please retry from the WithBroker CRM tab.'
    );
  }

  return consumed;
}

/**
 * Builds the official Meta Unified Login (Facebook Login for Business) dialog URL.
 * Uses `config_id` + `override_default_response_type=true` with `response_type=code`.
 * Do NOT attach a manual `scope` query parameter when using `config_id`.
 */
export function buildMetaUnifiedAuthorizeUrl(params: {
  appId: string;
  configId: string;
  redirectUri: string;
  state: string;
  graphVersion?: string;
}): string {
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const url = new URL(`https://www.facebook.com/${graphVersion}/dialog/oauth`);
  url.searchParams.set('client_id', params.appId);
  url.searchParams.set('config_id', params.configId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('override_default_response_type', 'true');
  url.searchParams.set('state', params.state);
  url.searchParams.set('display', 'popup');
  return url.toString();
}

interface MetaGraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

export function classifyMetaApiFailure(
  payload: unknown,
  httpStatus: number,
  secretsToRedact: Array<string | undefined | null> = []
): {
  statusLabel: 'Revoked' | 'Expired' | 'Error';
  code: number | null;
  subcode: number | null;
  safeMessage: string;
} {
  const errObj =
    payload && typeof payload === 'object' ? (payload as MetaGraphErrorPayload).error : undefined;
  const code = typeof errObj?.code === 'number' ? errObj.code : null;
  const subcode = typeof errObj?.error_subcode === 'number' ? errObj.error_subcode : null;
  const rawMessage = errObj?.message || `Meta Graph API returned HTTP ${httpStatus}.`;
  const cleanMsg = sanitizeMetaError(rawMessage, secretsToRedact);
  const lower = cleanMsg.toLowerCase();

  if (code === 190 || httpStatus === 401) {
    if (subcode === 463 || lower.includes('expired')) {
      return {
        statusLabel: 'Expired',
        code,
        subcode,
        safeMessage: 'Instagram authorization has expired. Please reconnect your account.',
      };
    }
    if (subcode === 458 || subcode === 459 || subcode === 460 || subcode === 490 || lower.includes('revok') || lower.includes('authorized')) {
      return {
        statusLabel: 'Revoked',
        code,
        subcode,
        safeMessage: 'Instagram access was revoked in Meta settings. Please reconnect your account.',
      };
    }
    return {
      statusLabel: 'Revoked',
      code,
      subcode,
      safeMessage: `Instagram authorization is no longer valid (${cleanMsg}). Please reconnect.`,
    };
  }

  return {
    statusLabel: 'Error',
    code,
    subcode,
    safeMessage: cleanMsg,
  };
}

async function fetchJsonWithTimeout(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), META_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timeout);
  }
}

export async function exchangeCodeForAccessToken(params: {
  code: string;
  redirectUri: string;
  appId: string;
  appSecret: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ accessToken: string; tokenType: string; expiresIn: number | null }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);
  const body = new URLSearchParams({
    client_id: params.appId,
    client_secret: params.appSecret,
    redirect_uri: params.redirectUri,
    code: params.code,
  });

  const { status, data } = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/oauth/access_token`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    }
  );

  const parsed = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (status < 200 || status >= 300 || typeof parsed.access_token !== 'string' || !parsed.access_token) {
    const classified = classifyMetaApiFailure(parsed, status, [params.appSecret, params.code]);
    throw new InstagramOAuthError(
      'TOKEN_EXCHANGE_FAILED',
      status === 401 ? 401 : 400,
      `Meta OAuth token exchange failed: ${classified.safeMessage}`,
      classified.statusLabel === 'Error' ? 'Error' : classified.statusLabel
    );
  }

  return {
    accessToken: parsed.access_token,
    tokenType: typeof parsed.token_type === 'string' && parsed.token_type ? parsed.token_type : 'bearer',
    expiresIn: typeof parsed.expires_in === 'number' && Number.isFinite(parsed.expires_in) ? parsed.expires_in : null,
  };
}

export async function inspectGrantedPermissions(params: {
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<{ granted: string[]; declined: string[] }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);

  const { status, data } = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/me/permissions`,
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
    throw new InstagramOAuthError(
      'PERMISSIONS_CHECK_FAILED',
      status === 401 ? 401 : 400,
      classified.safeMessage,
      classified.statusLabel
    );
  }

  const rows =
    data && typeof data === 'object' && Array.isArray((data as { data?: unknown }).data)
      ? ((data as { data: Array<{ permission?: string; status?: string }> }).data)
      : [];

  const granted: string[] = [];
  const declined: string[] = [];

  for (const row of rows) {
    const perm = typeof row?.permission === 'string' ? row.permission.trim() : '';
    if (!perm) continue;
    if (row.status === 'granted') {
      granted.push(perm);
    } else if (row.status === 'declined') {
      declined.push(perm);
    }
  }

  const hasReadPermission = UNIFIED_READ_PERMISSIONS.some((p) => granted.includes(p));
  if (!hasReadPermission) {
    const deniedHint = declined.length > 0 ? ` Declined permissions: ${declined.join(', ')}.` : '';
    throw new InstagramOAuthError(
      'PERMISSIONS_DECLINED',
      403,
      `Required Instagram account permission (instagram_business_basic or instagram_basic) was not granted.${deniedHint} Please approve permissions in Meta Login and try again.`,
      'Error'
    );
  }

  return { granted, declined };
}

export interface DiscoveredInstagramAccount {
  instagramAccountId: string;
  username: string;
  accountName: string | null;
  profilePictureUrl: string | null;
  followersCount: number | null;
  mediaCount: number | null;
  accountType: string | null;
  facebookPageId: string | null;
  facebookPageName: string | null;
}

async function fetchIgProfileNode(
  igId: string,
  accessToken: string,
  graphVersion: string,
  fetchImpl: FetchLike
): Promise<Partial<DiscoveredInstagramAccount>> {
  const fullFields = 'id,username,name,profile_picture_url,followers_count,media_count,account_type';
  let resp = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(igId)}?fields=${encodeURIComponent(fullFields)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (resp.status < 200 || resp.status >= 300) {
    const classified = classifyMetaApiFailure(resp.data, resp.status, [accessToken]);
    if (classified.statusLabel === 'Revoked' || classified.statusLabel === 'Expired') {
      throw new InstagramOAuthError('TOKEN_INVALID', 401, classified.safeMessage, classified.statusLabel);
    }
    // Retry with minimal fields if optional fields aren't supported for this IG node type
    const minimalFields = 'id,username,name,profile_picture_url,media_count';
    resp = await fetchJsonWithTimeout(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(igId)}?fields=${encodeURIComponent(minimalFields)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      }
    );
  }

  if (resp.status < 200 || resp.status >= 300 || !resp.data || typeof resp.data !== 'object') {
    return {};
  }

  const node = resp.data as Record<string, unknown>;
  return {
    instagramAccountId: typeof node.id === 'string' ? node.id : igId,
    username: typeof node.username === 'string' ? node.username : undefined,
    accountName: typeof node.name === 'string' && node.name.trim() ? node.name.trim() : null,
    profilePictureUrl:
      typeof node.profile_picture_url === 'string' && node.profile_picture_url.startsWith('https://')
        ? node.profile_picture_url
        : null,
    followersCount:
      typeof node.followers_count === 'number' && Number.isFinite(node.followers_count)
        ? node.followers_count
        : null,
    mediaCount:
      typeof node.media_count === 'number' && Number.isFinite(node.media_count)
        ? node.media_count
        : null,
    accountType:
      typeof node.account_type === 'string' && node.account_type.trim() ? node.account_type.trim() : null,
  };
}

export async function discoverInstagramAccount(params: {
  accessToken: string;
  graphVersion?: string;
  fetchImpl?: FetchLike;
}): Promise<DiscoveredInstagramAccount> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const graphVersion = sanitizeGraphVersion(params.graphVersion);

  // 1. Primary Unified Login (Business Integration) discovery edge
  const assignedResp = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/me/assigned_instagram_accounts?fields=id,username`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (assignedResp.status === 401) {
    const classified = classifyMetaApiFailure(assignedResp.data, assignedResp.status, [params.accessToken]);
    throw new InstagramOAuthError('TOKEN_INVALID', 401, classified.safeMessage, classified.statusLabel);
  }

  if (assignedResp.status >= 200 && assignedResp.status < 300) {
    const rows =
      assignedResp.data &&
      typeof assignedResp.data === 'object' &&
      Array.isArray((assignedResp.data as { data?: unknown }).data)
        ? (assignedResp.data as { data: Array<{ id?: string; username?: string }> }).data
        : [];
    const primary = rows.find((item) => typeof item?.id === 'string' && item.id.trim().length > 0);
    if (primary?.id) {
      const profile = await fetchIgProfileNode(
        primary.id,
        params.accessToken,
        graphVersion,
        fetchImpl
      );
      const username = profile.username || primary.username || '';
      if (!username) {
        throw new InstagramOAuthError(
          'INSTAGRAM_USERNAME_MISSING',
          400,
          'Meta returned an Instagram account ID without a readable username. Verify Business Asset permissions in Meta Business Suite.'
        );
      }
      return {
        instagramAccountId: profile.instagramAccountId || primary.id,
        username,
        accountName: profile.accountName ?? null,
        profilePictureUrl: profile.profilePictureUrl ?? null,
        followersCount: profile.followersCount ?? null,
        mediaCount: profile.mediaCount ?? null,
        accountType: profile.accountType ?? 'BUSINESS',
        facebookPageId: null,
        facebookPageName: null,
      };
    }
  }

  // 2. Fallback: Facebook Page linked Instagram Business Account (`me/accounts`)
  const pagesResp = await fetchJsonWithTimeout(
    fetchImpl,
    `https://graph.facebook.com/${graphVersion}/me/accounts?fields=${encodeURIComponent(
      'id,name,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}'
    )}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (pagesResp.status >= 200 && pagesResp.status < 300) {
    const pages =
      pagesResp.data &&
      typeof pagesResp.data === 'object' &&
      Array.isArray((pagesResp.data as { data?: unknown }).data)
        ? (
            pagesResp.data as {
              data: Array<{
                id?: string;
                name?: string;
                instagram_business_account?: {
                  id?: string;
                  username?: string;
                  name?: string;
                  profile_picture_url?: string;
                  followers_count?: number;
                  media_count?: number;
                };
              }>;
            }
          ).data
        : [];

    const matchedPage = pages.find((page) => Boolean(page?.instagram_business_account?.id));
    const ig = matchedPage?.instagram_business_account;
    if (matchedPage && ig?.id && ig.username) {
      return {
        instagramAccountId: ig.id,
        username: ig.username,
        accountName: typeof ig.name === 'string' && ig.name.trim() ? ig.name.trim() : null,
        profilePictureUrl:
          typeof ig.profile_picture_url === 'string' && ig.profile_picture_url.startsWith('https://')
            ? ig.profile_picture_url
            : null,
        followersCount:
          typeof ig.followers_count === 'number' && Number.isFinite(ig.followers_count)
            ? ig.followers_count
            : null,
        mediaCount:
          typeof ig.media_count === 'number' && Number.isFinite(ig.media_count)
            ? ig.media_count
            : null,
        accountType: 'BUSINESS',
        facebookPageId: matchedPage.id ?? null,
        facebookPageName: matchedPage.name ?? null,
      };
    }
  } else if (pagesResp.status === 401) {
    const classified = classifyMetaApiFailure(pagesResp.data, pagesResp.status, [params.accessToken]);
    throw new InstagramOAuthError('TOKEN_INVALID', 401, classified.safeMessage, classified.statusLabel);
  }

  throw new InstagramOAuthError(
    'NO_INSTAGRAM_ACCOUNT',
    400,
    'No Instagram Professional (Business/Creator) account was found for this Meta login. In Meta Login, ensure the Instagram account and Business Portfolio asset are selected and assigned to WithBroker CRM.'
  );
}

export async function completeInstagramOAuthCallback(options: {
  code?: string;
  state?: string;
  nonce?: string;
  metaError?: string;
  metaErrorReason?: string;
  metaErrorDescription?: string;
  config?: MetaInstagramRuntimeConfig;
  storage?: InstagramStorageAdapter;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}): Promise<StoredInstagramConnection> {
  if (options.metaError) {
    const reason = (options.metaErrorReason || '').toLowerCase();
    const desc = sanitizeMetaError(
      options.metaErrorDescription || options.metaError,
      [options.config?.appSecret]
    );
    if (options.metaError === 'access_denied' || reason === 'user_denied') {
      throw new InstagramOAuthError(
        'USER_DENIED_ACCESS',
        403,
        'Instagram connection was cancelled because permissions were denied in Meta Login.',
        'Disconnected'
      );
    }
    throw new InstagramOAuthError('META_OAUTH_ERROR', 400, desc);
  }

  const code = (options.code || '').trim();
  if (!code) {
    throw new InstagramOAuthError(
      'MISSING_AUTH_CODE',
      400,
      'Meta did not return an authorization code. Please try connecting again.'
    );
  }

  const storage = options.storage ?? resolveInstagramStorageAdapter(options.env);
  const challenge = await validateAndConsumeOAuthChallenge({
    state: options.state || '',
    nonce: options.nonce || '',
    storage,
    env: options.env,
  });

  const cfg = options.config ?? getMetaInstagramConfig({ env: options.env });
  if (!cfg.appSecret) {
    throw new InstagramOAuthError(
      'MISSING_APP_SECRET',
      500,
      'META_APP_SECRET is not configured on the server.'
    );
  }

  const tokenData = await exchangeCodeForAccessToken({
    code,
    redirectUri: challenge.redirectUri || cfg.redirectUri,
    appId: cfg.appId,
    appSecret: cfg.appSecret,
    graphVersion: cfg.graphVersion,
    fetchImpl: options.fetchImpl,
  });

  const permissions = await inspectGrantedPermissions({
    accessToken: tokenData.accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl: options.fetchImpl,
  });

  const account = await discoverInstagramAccount({
    accessToken: tokenData.accessToken,
    graphVersion: cfg.graphVersion,
    fetchImpl: options.fetchImpl,
  });

  const encryptedAccessToken = encryptSecretToken(tokenData.accessToken, options.env);
  const nowIso = new Date().toISOString();
  const expiresAt =
    tokenData.expiresIn !== null
      ? new Date(Date.now() + tokenData.expiresIn * 1000).toISOString()
      : null;

  const record: StoredInstagramConnection = {
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken,
    tokenType: tokenData.tokenType,
    expiresAt,
    instagramAccountId: account.instagramAccountId,
    username: account.username,
    accountName: account.accountName,
    profilePictureUrl: account.profilePictureUrl,
    followersCount: account.followersCount,
    mediaCount: account.mediaCount,
    accountType: account.accountType,
    facebookPageId: account.facebookPageId,
    facebookPageName: account.facebookPageName,
    grantedPermissions: permissions.granted,
    declinedPermissions: permissions.declined,
    connectedByEmail: challenge.adminEmail,
    connectedAt: nowIso,
    updatedAt: nowIso,
    lastVerifiedAt: nowIso,
    lastError: null,
  };

  await storage.saveConnection(record);
  return record;
}

export async function verifyStoredInstagramConnection(options?: {
  storage?: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}): Promise<StoredInstagramConnection | null> {
  const storage = options?.storage ?? resolveInstagramStorageAdapter(options?.env);
  const cfg = options?.config ?? getMetaInstagramConfig({ env: options?.env });
  const existing = await storage.getConnection();
  if (!existing) return null;

  if (!existing.encryptedAccessToken) {
    return existing;
  }

  let accessToken = '';
  try {
    accessToken = decryptSecretToken(existing.encryptedAccessToken, options?.env);
  } catch (err) {
    const failed: StoredInstagramConnection = {
      ...existing,
      connectionStatus: 'Error',
      encryptedAccessToken: '',
      updatedAt: new Date().toISOString(),
      lastError: sanitizeMetaError(err),
    };
    await storage.saveConnection(failed);
    return failed;
  }

  try {
    const perms = await inspectGrantedPermissions({
      accessToken,
      graphVersion: cfg.graphVersion,
      fetchImpl: options?.fetchImpl,
    });
    const profile = await fetchIgProfileNode(
      existing.instagramAccountId,
      accessToken,
      cfg.graphVersion,
      options?.fetchImpl ?? fetch
    );
    const nowIso = new Date().toISOString();
    const refreshed: StoredInstagramConnection = {
      ...existing,
      connectionStatus: 'Connected',
      username: profile.username || existing.username,
      accountName: profile.accountName ?? existing.accountName,
      profilePictureUrl: profile.profilePictureUrl ?? existing.profilePictureUrl,
      followersCount: profile.followersCount ?? existing.followersCount,
      mediaCount: profile.mediaCount ?? existing.mediaCount,
      accountType: profile.accountType ?? existing.accountType,
      grantedPermissions: perms.granted,
      declinedPermissions: perms.declined,
      updatedAt: nowIso,
      lastVerifiedAt: nowIso,
      lastError: null,
    };
    await storage.saveConnection(refreshed);
    return refreshed;
  } catch (err) {
    const nowIso = new Date().toISOString();
    const statusLabel =
      err instanceof InstagramOAuthError &&
      (err.statusLabel === 'Revoked' || err.statusLabel === 'Expired')
        ? err.statusLabel
        : 'Error';
    const updated: StoredInstagramConnection = {
      ...existing,
      connectionStatus: statusLabel,
      encryptedAccessToken:
        statusLabel === 'Revoked' || statusLabel === 'Expired' ? '' : existing.encryptedAccessToken,
      updatedAt: nowIso,
      lastVerifiedAt: nowIso,
      lastError: sanitizeMetaError(err, [accessToken, cfg.appSecret]),
    };
    await storage.saveConnection(updated);
    return updated;
  }
}

export async function disconnectStoredInstagramConnection(options?: {
  storage?: InstagramStorageAdapter;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
}): Promise<{ revokedAtMeta: boolean }> {
  const storage = options?.storage ?? resolveInstagramStorageAdapter(options?.env);
  const cfg = options?.config ?? getMetaInstagramConfig({ env: options?.env });
  const fetchImpl = options?.fetchImpl ?? fetch;
  const existing = await storage.getConnection();

  let revokedAtMeta = false;
  if (existing?.encryptedAccessToken) {
    try {
      const accessToken = decryptSecretToken(existing.encryptedAccessToken, options?.env);
      const { status } = await fetchJsonWithTimeout(
        fetchImpl,
        `https://graph.facebook.com/${cfg.graphVersion}/me/permissions`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );
      revokedAtMeta = status >= 200 && status < 300;
    } catch {
      revokedAtMeta = false;
    }
  }

  await storage.deleteConnection();
  return { revokedAtMeta };
}

/**
 * Projects stored server state to a safe public/admin API payload.
 * Never contains encryptedAccessToken, plaintext accessToken, or appSecret.
 */
export function buildPublicInstagramStatus(options: {
  connection: StoredInstagramConnection | null;
  config: MetaInstagramRuntimeConfig;
  storageMode: InstagramStorageBackendMode;
  storageError?: string | null;
  publicMediaOrigin?: string;
  publicMediaReachable?: boolean;
  allowedUsername?: string | null;
}): InstagramPublicStatusResponse {
  const { connection, config, storageMode, storageError } = options;
  const publicMediaOrigin = options.publicMediaOrigin || 'https://www.withbrokers.in';
  const publicMediaReachable = options.publicMediaReachable ?? true;
  const allowedUsernameClean = (options.allowedUsername || '').trim().replace(/^@/, '').toLowerCase();
  const persistentStorageConfigured = storageMode !== 'memory' && storageMode !== 'unconfigured';
  const effectiveOauthConfigured = config.oauthConfigured && storageMode !== 'unconfigured';

  if (connection) {
    const isExpiredByTime =
      Boolean(connection.expiresAt) &&
      Number.isFinite(new Date(connection.expiresAt as string).getTime()) &&
      new Date(connection.expiresAt as string).getTime() <= Date.now();

    const effectiveStatus: InstagramPublicStatusResponse['statusLabel'] =
      connection.connectionStatus === 'Connected' && isExpiredByTime
        ? 'Expired'
        : connection.connectionStatus;

    const isConnected = effectiveStatus === 'Connected';
    const connectedUsernameClean = (connection.username || '').trim().replace(/^@/, '').toLowerCase();
    const accountMatchesAllowed =
      !allowedUsernameClean || connectedUsernameClean === allowedUsernameClean;
    const publishPermissionName =
      UNIFIED_PUBLISH_PERMISSIONS.find((p) => (connection.grantedPermissions || []).includes(p)) ||
      null;
    const publishPermissionGranted = publishPermissionName !== null;
    const publishingDisabledReason = !isConnected
      ? 'Connect or reconnect your Instagram Business account first.'
      : !accountMatchesAllowed
        ? `Publishing is restricted to @${allowedUsernameClean}. Currently connected: @${connectedUsernameClean || 'unknown'}.`
        : !publishPermissionGranted
          ? 'Missing Meta publishing permission (instagram_content_publish or instagram_business_content_publish). Add it in Meta Developer Dashboard and click Reconnect Instagram.'
          : storageMode === 'firestore'
            ? 'Configure Neon PostgreSQL (DATABASE_URL) to store rendered posters and publishing history.'
            : !publicMediaReachable
              ? 'Meta cannot fetch poster images from localhost. Publish from https://www.withbrokers.in.'
              : null;
    const canPublishNow =
      isConnected &&
      accountMatchesAllowed &&
      publishPermissionGranted &&
      storageMode !== 'firestore' &&
      publicMediaReachable;

    const reason = isConnected
      ? !accountMatchesAllowed
        ? `Connected to @${connection.username}, but publishing is restricted to @${allowedUsernameClean}.`
        : publishPermissionGranted
          ? `Connected to @${connection.username} with ${publishPermissionName}. One-click organic publishing is ready; scheduled/unattended publishing remains disabled.`
          : `Connected to @${connection.username} via Meta Unified Login (read-only). Add instagram_content_publish in Meta Dashboard and reconnect to enable one-click publishing.`
      : connection.lastError ||
        (effectiveStatus === 'Expired'
          ? 'Your Instagram authorization has expired. Please reconnect your Instagram account.'
          : effectiveStatus === 'Revoked'
            ? 'Instagram access was revoked. Please reconnect your account.'
            : 'Instagram connection encountered an error. Please reconnect your account.');

    return {
      connected: isConnected,
      statusLabel: effectiveStatus,
      accountHandle: connection.username ? `@${connection.username.replace(/^@/, '')}` : null,
      accountName: connection.accountName,
      instagramAccountId: connection.instagramAccountId,
      profilePictureUrl: connection.profilePictureUrl,
      followersCount: connection.followersCount,
      mediaCount: connection.mediaCount,
      accountType: connection.accountType,
      facebookPageName: connection.facebookPageName,
      grantedPermissions: connection.grantedPermissions,
      declinedPermissions: connection.declinedPermissions,
      oauthConfigured: effectiveOauthConfigured,
      hasAppSecret: config.hasAppSecret,
      hasEncryptionKey: config.hasEncryptionKey,
      persistentStorageConfigured,
      storageMode,
      appId: config.appId,
      configId: config.configId,
      redirectUri: config.redirectUri,
      connectedAt: connection.connectedAt,
      expiresAt: connection.expiresAt,
      lastVerifiedAt: connection.lastVerifiedAt,
      reason,
      error: connection.lastError,
      autoPublishingEnabled: false,
      schedulingEnabled: false,
      publishPermissionGranted,
      publishPermissionName,
      canPublishNow,
      publicMediaOrigin,
      publicMediaReachable,
      publishingDisabledReason,
    };
  }

  const missingParts: string[] = [];
  if (!config.hasAppSecret) missingParts.push('META_APP_SECRET');
  if (!config.encryptionReady) missingParts.push('INSTAGRAM_TOKEN_ENCRYPTION_KEY');
  if (storageMode === 'unconfigured') {
    missingParts.push('Persistent Storage (FIREBASE_SERVICE_ACCOUNT_JSON or PostgreSQL)');
  }

  const statusLabel: InstagramPublicStatusResponse['statusLabel'] = effectiveOauthConfigured
    ? 'Disconnected'
    : 'Not configured';

  const reason = effectiveOauthConfigured
    ? 'Meta Unified Login is configured. Click Connect Instagram to link your Instagram Business account.'
    : storageError
      ? storageError
      : `Missing server environment configuration (${missingParts.join(', ')}). Configure secrets to enable Meta Unified Login.`;

  return {
    connected: false,
    statusLabel,
    accountHandle: null,
    accountName: null,
    instagramAccountId: null,
    profilePictureUrl: null,
    followersCount: null,
    mediaCount: null,
    accountType: null,
    facebookPageName: null,
    grantedPermissions: [],
    declinedPermissions: [],
    oauthConfigured: effectiveOauthConfigured,
    hasAppSecret: config.hasAppSecret,
    hasEncryptionKey: config.hasEncryptionKey,
    persistentStorageConfigured,
    storageMode,
    appId: config.appId,
    configId: config.configId,
    redirectUri: config.redirectUri,
    connectedAt: null,
    expiresAt: null,
    lastVerifiedAt: null,
    reason,
    error: storageError || null,
    autoPublishingEnabled: false,
    schedulingEnabled: false,
    publishPermissionGranted: false,
    publishPermissionName: null,
    canPublishNow: false,
    publicMediaOrigin,
    publicMediaReachable,
    publishingDisabledReason: 'Connect an Instagram Business account first.',
  };
}
