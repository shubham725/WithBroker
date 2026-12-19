import crypto from 'node:crypto';
import { verifySoleAdminFirebaseToken } from './adminAiPropertyChat.ts';
import {
  buildMetaUnifiedAuthorizeUrl,
  buildPublicInstagramStatus,
  completeInstagramOAuthCallback,
  createOAuthSessionChallenge,
  disconnectStoredInstagramConnection,
  getMetaInstagramConfig,
  InstagramOAuthError,
  OAUTH_COOKIE_NAME,
  sanitizeMetaError,
  verifyStoredInstagramConnection,
  type FetchLike,
} from './instagramOAuth.ts';
import {
  buildCombinedInstagramCaption,
  buildPublicPosterUrl,
  checkInstagramReelContainerStatus,
  executeOneClickInstagramCarouselPublish,
  executeOneClickInstagramPublish,
  fetchExternalImageSafely,
  finalizeInstagramReelPublish,
  InstagramPublishError,
  MAX_CAPTION_CHARS,
  MAX_HASHTAGS_COUNT,
  resolvePublicMediaOrigin,
  startInstagramReelPublish,
  validatePosterJpegBuffer,
} from './instagramPublishing.ts';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_CAROUSEL_SLIDES,
  sanitizeCarouselConfig,
} from '../utils/instagramCarousel.ts';
import {
  sanitizeReelConfig,
  validatePublicReelVideoUrl,
} from '../utils/instagramReels.ts';
import { decryptSecretToken } from './instagramOAuth.ts';
import {
  deriveLegacyPosterTheme,
  InstagramStorageConfigError,
  parseCookies,
  resolveVerifiedInstagramStorageAdapter,
  sanitizeStoredPosterDesign,
  type InstagramStorageAdapter,
  type StoredInstagramPost,
} from './instagramStorage.ts';

import {
  buildR2PublicHttpsUrl,
  buildR2PublicStatus,
  buildSafeReelObjectKey,
  cleanupExpiredR2Reels,
  countMonthlyR2Uploads,
  deleteR2Object,
  getR2Config,
  isR2ObjectProtectedByPost,
  listR2BucketUsage,
  signR2PresignedPutUrl,
  validateR2ObjectKeyOwnership,
  verifyUploadedR2Object,
} from './r2Storage.ts';
import { verifyCronSecret } from './crmServer.ts';
import {
  buildSchedulerHealthSummary,
  isSchedulerEnabled,
  runScheduledInstagramPublisher,
  type LiveListingResolver,
} from './instagramScheduler.ts';
import {
  canSchedulePostType,
  normalizeScheduleNote,
  validateScheduledTimestamp,
  type ScheduleListingSnapshot,
} from '../utils/instagramScheduling.ts';
import {
  ANALYTICS_RETENTION_POLICY,
  INSIGHTS_PERMISSIONS,
  META_INSIGHTS_METRIC_CATALOG,
  hasInstagramInsightsPermission,
} from '../utils/instagramAnalytics.ts';
import {
  hashAttributionSession,
  resolveAnalyticsStorageAdapter,
  syncInstagramAnalytics,
  type AnalyticsStorageAdapter,
} from './instagramAnalytics.ts';

export type InstagramAction =
  | 'connect'
  | 'callback'
  | 'status'
  | 'disconnect'
  | 'poster'
  | 'source-image'
  | 'posts'
  | 'publish'
  | 'reel-upload'
  | 'schedule'
  | 'scheduler-run'
  | 'analytics'
  | 'attribution';

export interface InstagramHandlerDeps {
  verifyAdmin?: typeof verifySoleAdminFirebaseToken;
  storage?: InstagramStorageAdapter;
  analyticsStorage?: AnalyticsStorageAdapter;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
  resolveLiveListing?: LiveListingResolver;
}

const ATTR_RATE_LIMIT_WINDOW_MS = 60_000;
const ATTR_RATE_LIMIT_MAX = 60;
const ATTR_EPHEMERAL_SALT = crypto.randomBytes(16).toString('hex');
const attributionHits = new Map<string, number[]>();

function isAttributionRateLimited(rawHint: string): boolean {
  const bucket = crypto
    .createHash('sha256')
    .update(`${ATTR_EPHEMERAL_SALT}:${rawHint}`)
    .digest('hex')
    .slice(0, 16);
  const now = Date.now();
  const recent = (attributionHits.get(bucket) ?? []).filter((ts) => now - ts < ATTR_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= ATTR_RATE_LIMIT_MAX) {
    attributionHits.set(bucket, recent);
    return true;
  }
  recent.push(now);
  attributionHits.set(bucket, recent);
  if (attributionHits.size > 2000) {
    for (const [k, vals] of attributionHits.entries()) {
      if (vals.every((ts) => now - ts >= ATTR_RATE_LIMIT_WINDOW_MS)) attributionHits.delete(k);
    }
  }
  return false;
}

function readHeader(req: any, name: string): string | undefined {
  const val = req?.headers?.[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return undefined;
}

function readQueryParam(req: any, key: string): string {
  const fromQuery = req?.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery;
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') return fromQuery[0];

  const rawUrl = typeof req?.url === 'string' ? req.url : '';
  if (rawUrl.includes('?')) {
    try {
      const parsed = new URL(rawUrl, 'https://localhost');
      return parsed.searchParams.get(key) || '';
    } catch {
      return '';
    }
  }
  return '';
}

function readJsonBody(req: any): Record<string, unknown> {
  if (req?.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req?.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

function extractPosterId(req: any): string {
  const fromParams = req?.params?.id;
  if (typeof fromParams === 'string' && fromParams.trim()) {
    return fromParams.replace(/\.jpg$/i, '').trim();
  }
  const fromQuery = readQueryParam(req, 'id');
  if (fromQuery) {
    return fromQuery.replace(/\.jpg$/i, '').trim();
  }
  const rawUrl = typeof req?.url === 'string' ? req.url : '';
  const pathPart = rawUrl.split('?')[0] || '';
  const match = /\/api\/instagram\/poster\/([^/]+?)(?:\.jpg)?\/?$/i.exec(pathPart);
  return match?.[1] ? decodeURIComponent(match[1]).replace(/\.jpg$/i, '').trim() : '';
}

function isValidPosterId(id: string): boolean {
  return /^[a-f0-9-]{16,64}$/i.test(id);
}

function mapStoredPostToApiPost(post: StoredInstagramPost) {
  return {
    id: post.id,
    idempotencyKey: post.idempotencyKey,
    listingKind: post.listingKind,
    listingCode: post.listingCode,
    listingTitle: post.listingTitle,
    propertyType: post.propertyType,
    locality: post.locality,
    monthlyRent: post.monthlyRent,
    deposit: post.deposit,
    imageUrl: post.sourceImageUrl,
    posterHeadline: post.posterHeadline,
    posterSubheadline: post.posterSubheadline,
    posterBadgeText: post.posterBadgeText,
    posterTheme: post.posterTheme,
    posterAspect: post.posterAspect,
    posterDesign: post.posterDesign ?? null,
    postType:
      post.postType === 'carousel'
        ? 'carousel'
        : post.postType === 'reel'
          ? 'reel'
          : 'single',
    carouselConfig: post.carouselConfig ?? null,
    reelConfig: post.reelConfig ?? null,
    posterId: post.posterId,
    posterUrl: post.posterUrl,
    igContainerId: post.igContainerId,
    igMediaId: post.igMediaId,
    permalink: post.permalink,
    instagramUsername: post.instagramUsername,
    failureCode: post.failureCode,
    failureReason: post.failureReason,
    retrySafe: post.retrySafe,
    caption: post.caption,
    hashtags: post.hashtags,
    status: post.status,
    scheduledFor: post.scheduledFor,
    publishedAt: post.publishedAt,
    scheduleAttemptCount: post.scheduleAttemptCount ?? 0,
    scheduleMaxAttempts: post.scheduleMaxAttempts ?? 3,
    nextRetryAt: post.nextRetryAt ?? null,
    cancelledAt: post.cancelledAt ?? null,
    pausedReason: post.pausedReason ?? null,
    listingSnapshot: post.listingSnapshot ?? null,
    scheduledTimezone: post.scheduledTimezone || 'Asia/Kolkata',
    scheduleNote: post.scheduleNote ?? null,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    createdBy: post.createdBy,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildCookieHeader(value: string, maxAgeSeconds: number): string {
  return `${OAUTH_COOKIE_NAME}=${encodeURIComponent(
    value
  )}; HttpOnly; Secure; SameSite=None; Path=/api/instagram; Max-Age=${maxAgeSeconds}`;
}

function renderCallbackHtml(result: {
  ok: boolean;
  username?: string;
  error?: string;
  code?: string;
}): string {
  const title = result.ok ? 'Instagram Connected — WithBroker' : 'Instagram Connection Issue — WithBroker';
  const heading = result.ok
    ? `Connected @${result.username || 'Instagram'}`
    : 'Could Not Connect Instagram';
  const message = result.ok
    ? 'Your Instagram Business account is linked to WithBroker CRM. You can close this window.'
    : result.error || 'Authorization could not be completed.';

  const fallbackParams = new URLSearchParams({
    ig_oauth: result.ok ? 'success' : 'error',
  });
  if (result.ok && result.username) {
    fallbackParams.set('ig_user', result.username);
  }
  if (!result.ok && result.error) {
    fallbackParams.set('ig_message', result.error.slice(0, 220));
  }
  const fallbackUrl = `/admin?${fallbackParams.toString()}`;
  const serializedPayload = safeJsonForScript({
    type: 'WB_INSTAGRAM_OAUTH_RESULT',
    ok: result.ok,
    username: result.username || null,
    error: result.error || null,
    code: result.code || null,
  });
  const serializedFallbackUrl = safeJsonForScript(fallbackUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #FAF9FE;
      color: #18122B;
      display: flex;
      min-height: 100vh;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      max-width: 440px;
      width: 100%;
      background: #FFFFFF;
      border: 1px solid #ECE8F6;
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 10px 30px rgba(24, 18, 43, 0.06);
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 6px 12px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 700;
      background: ${result.ok ? '#ECFDF5' : '#FEF2F2'};
      color: ${result.ok ? '#065F46' : '#B91C1C'};
      margin-bottom: 14px;
    }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 14px; line-height: 1.5; color: #645E78; margin: 0 0 20px; }
    a.btn {
      display: inline-block;
      background: #6B1CD4;
      color: #FFFFFF;
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      padding: 10px 18px;
      border-radius: 10px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${result.ok ? 'Connected' : 'Authorization Failed'}</div>
    <h1>${escapeHtml(heading)}</h1>
    <p>${escapeHtml(message)}</p>
    <a class="btn" href="${escapeHtml(fallbackUrl)}">Return to WithBroker CRM</a>
  </div>
  <script>
    (function () {
      var payload = ${serializedPayload};
      var fallbackUrl = ${serializedFallbackUrl};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          setTimeout(function () { window.close(); }, 350);
          return;
        }
      } catch (e) {}
      setTimeout(function () {
        window.location.replace(fallbackUrl);
      }, 1500);
    })();
  </script>
</body>
</html>`;
}

export async function handleInstagramRequest(
  action: InstagramAction,
  req: any,
  res: any,
  deps: InstagramHandlerDeps = {}
): Promise<void> {
  const verifyAdmin = deps.verifyAdmin ?? verifySoleAdminFirebaseToken;
  const env = deps.env ?? process.env;
  const method = String(req?.method || 'GET').toUpperCase();

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const config = getMetaInstagramConfig({
    reqHost: readHeader(req, 'x-forwarded-host') || readHeader(req, 'host'),
    reqProto: readHeader(req, 'x-forwarded-proto'),
    env,
  });

  // 0. POST /api/instagram/scheduler-run — Secured background cron runner
  //    Authenticated strictly via server-only INSTAGRAM_SCHEDULER_SECRET / CRM_CRON_SECRET
  //    or sole-admin Firebase token. Disabled by default unless INSTAGRAM_SCHEDULER_ENABLED=true.
  if (action === 'scheduler-run') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const authHeader = readHeader(req, 'authorization');
    const cronSecret = env.INSTAGRAM_SCHEDULER_SECRET || env.CRM_CRON_SECRET;
    const cronAuthorized = verifyCronSecret(authHeader, cronSecret);
    let triggerSource: 'cron' | 'github_actions' | 'manual_admin' = 'cron';
    let adminEmail = String(env.ADMIN_EMAIL || 'scheduler@withbrokers.in');

    if (cronAuthorized) {
      const ghHeader = readHeader(req, 'x-scheduler-source');
      if (ghHeader && ghHeader.toLowerCase() === 'github_actions') {
        triggerSource = 'github_actions';
      }
    } else {
      const adminCheck = await verifyAdmin(authHeader);
      if (adminCheck.ok === false) {
        res.status(401).json({
          ok: false,
          code: 'UNAUTHORIZED_SCHEDULER',
          error: 'Valid scheduler cron secret or sole-admin authorization is required.',
        });
        return;
      }
      triggerSource = 'manual_admin';
      adminEmail = adminCheck.email;
    }

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const result = await runScheduledInstagramPublisher({
        storage,
        env,
        config,
        fetchImpl: deps.fetchImpl,
        triggerSource,
        resolveLiveListing: deps.resolveLiveListing,
        adminEmail,
      });
      res.status(200).json(result);
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret, cronSecret].filter(Boolean));
      res.status(500).json({
        ok: false,
        code: 'SCHEDULER_RUN_FAILED',
        error: safeError,
      });
      return;
    }
  }

  // 1. OAuth Callback (Meta browser redirect; verified by single-use state + cookie nonce)
  if (action === 'callback') {
    if (method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const cookies = parseCookies(readHeader(req, 'cookie'));
    const nonce = cookies[OAUTH_COOKIE_NAME] || '';
    const state = readQueryParam(req, 'state');
    const code = readQueryParam(req, 'code');
    const metaError = readQueryParam(req, 'error');
    const metaErrorReason = readQueryParam(req, 'error_reason');
    const metaErrorDescription = readQueryParam(req, 'error_description');

    // Clear single-use OAuth nonce cookie immediately
    res.setHeader('Set-Cookie', buildCookieHeader('', 0));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const connection = await completeInstagramOAuthCallback({
        code,
        state,
        nonce,
        metaError,
        metaErrorReason,
        metaErrorDescription,
        config,
        storage,
        fetchImpl: deps.fetchImpl,
        env,
      });

      res.status(200).send(
        renderCallbackHtml({
          ok: true,
          username: connection.username,
        })
      );
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret, code]);
      const statusCode =
        err instanceof InstagramOAuthError || err instanceof InstagramStorageConfigError
          ? Math.min(500, Math.max(400, err.httpStatus))
          : 500;
      const errCode =
        err instanceof InstagramOAuthError || err instanceof InstagramStorageConfigError
          ? err.code
          : 'OAUTH_CALLBACK_FAILED';
      console.error('[Instagram OAuth callback] Failed:', errCode, safeError);
      res.status(statusCode).send(
        renderCallbackHtml({
          ok: false,
          error: safeError,
          code: errCode,
        })
      );
      return;
    }
  }

  // 1b. Public read-only JPEG poster fetch for Meta Content Publishing crawler
  if (action === 'poster' && method === 'GET') {
    const posterId = extractPosterId(req);
    if (!isValidPosterId(posterId)) {
      res.status(400).json({ error: 'Invalid poster identifier.' });
      return;
    }
    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const poster = await storage.getPoster(posterId);
      if (!poster || !Buffer.isBuffer(poster.bytes) || poster.bytes.length < 3) {
        res.status(404).json({ error: 'Poster image not found.' });
        return;
      }
      if (poster.bytes[0] !== 0xff || poster.bytes[1] !== 0xd8 || poster.bytes[2] !== 0xff) {
        res.status(500).json({ error: 'Stored poster data is corrupted.' });
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(poster.bytes.length));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(poster.bytes);
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Poster GET] Error:', safeError);
      res.status(500).json({ error: 'Failed to load poster image.' });
      return;
    }
  }

  // 1c. Public privacy-safe attribution beacon (website_visit | whatsapp_click).
  //     Strictly requires valid utm_source=instagram + utm_campaign. NEVER stores raw IP addresses.
  if (action === 'attribution') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const body = readJsonBody(req);
    const eventType = String(body.eventType || '').trim();
    if (eventType !== 'website_visit' && eventType !== 'whatsapp_click') {
      res.status(400).json({ ok: false, error: 'Invalid attribution event type.' });
      return;
    }

    const rawSource = String(body.utmSource || '').trim().toLowerCase();
    const utmSource = rawSource === 'ig' ? 'instagram' : rawSource;
    const utmCampaign = String(body.utmCampaign || '').trim().slice(0, 80);
    const sessionId = String(body.sessionId || '').trim().slice(0, 128);

    if (utmSource !== 'instagram' || !utmCampaign || !/^[a-zA-Z0-9._-]{1,80}$/.test(utmCampaign)) {
      res.status(200).json({ ok: true, recorded: false, reason: 'missing_campaign' });
      return;
    }
    if (!sessionId || !/^[a-zA-Z0-9_-]{8,128}$/.test(sessionId)) {
      res.status(400).json({ ok: false, error: 'Invalid attribution session identifier.' });
      return;
    }

    const rateHint =
      readHeader(req, 'x-forwarded-for')?.split(',')[0]?.trim() ||
      String(req?.socket?.remoteAddress || 'anon');
    if (isAttributionRateLimited(`${rateHint}:${sessionId.slice(0, 12)}`)) {
      res.status(429).json({ ok: false, error: 'Too many attribution events.' });
      return;
    }

    const cleanMedium =
      typeof body.utmMedium === 'string' && body.utmMedium.trim()
        ? body.utmMedium.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40)
        : null;
    const cleanContent =
      typeof body.utmContent === 'string' && body.utmContent.trim()
        ? body.utmContent.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64)
        : null;
    const cleanListingCode =
      typeof body.listingCode === 'string' && body.listingCode.trim()
        ? body.listingCode.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
        : null;
    const cleanMediaId =
      typeof body.igMediaId === 'string' && /^\d{8,32}$/.test(body.igMediaId.trim())
        ? body.igMediaId.trim()
        : null;
    const cleanLandingPath =
      typeof body.landingPath === 'string' && body.landingPath.startsWith('/')
        ? body.landingPath.split('?')[0].slice(0, 200)
        : null;

    const nowMs = Date.now();
    const sessionHash = hashAttributionSession(sessionId, nowMs);
    const dedupeKey = `${sessionHash}:${eventType}:${utmCampaign}:${cleanListingCode || 'site'}`;

    try {
      const analyticsStorage = deps.analyticsStorage ?? resolveAnalyticsStorageAdapter(env);
      const saved = await analyticsStorage.recordAttributionEvent({
        id: `igattr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        eventType,
        sessionHash,
        dedupeKey,
        utmSource: 'instagram',
        utmMedium: cleanMedium,
        utmCampaign,
        utmContent: cleanContent,
        listingCode: cleanListingCode,
        igMediaId: cleanMediaId,
        landingPath: cleanLandingPath,
        createdAt: new Date(nowMs).toISOString(),
      });
      res.status(200).json({ ok: true, recorded: saved.inserted });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      console.error('[Instagram Attribution POST] Error:', safeError);
      res.status(500).json({ ok: false, error: 'Failed to record attribution event.' });
      return;
    }
  }

  // 1d. Optional cron-triggered analytics sync (disabled by default until approved)
  if (action === 'analytics' && method === 'POST') {
    const preBody = readJsonBody(req);
    const op = typeof preBody.action === 'string' ? preBody.action.trim().toLowerCase() : 'sync';
    const authHeader = readHeader(req, 'authorization');
    const cronSecret = env.INSTAGRAM_SCHEDULER_SECRET || env.CRM_CRON_SECRET;
    const cronAuthorized = op === 'sync' && verifyCronSecret(authHeader, cronSecret);
    if (cronAuthorized) {
      const autoSyncEnabled =
        String(env.INSTAGRAM_ANALYTICS_SYNC_ENABLED || '').trim().toLowerCase() === 'true';
      if (!autoSyncEnabled) {
        res.status(200).json({
          ok: false,
          status: 'disabled',
          error:
            'Automatic analytics sync is disabled by default. Set INSTAGRAM_ANALYTICS_SYNC_ENABLED=true only after approval.',
        });
        return;
      }
      try {
        const igStorage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
        const analyticsStorage = deps.analyticsStorage ?? resolveAnalyticsStorageAdapter(env);
        const result = await syncInstagramAnalytics({
          igStorage,
          analyticsStorage,
          env,
          config,
          fetchImpl: deps.fetchImpl,
          triggerSource: 'cron',
        });
        res.status(200).json(result);
        return;
      } catch (err) {
        const safeError = sanitizeMetaError(err, [config.appSecret, cronSecret].filter(Boolean));
        res.status(500).json({ ok: false, error: safeError });
        return;
      }
    }
  }

  // All remaining management endpoints MUST pass sole-admin Firebase ID Token auth
  const authCheck = await verifyAdmin(readHeader(req, 'authorization'));
  if (authCheck.ok === false) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  // 2. GET /api/instagram/status
  if (action === 'status') {
    if (method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const verifyLive = readQueryParam(req, 'verify') === 'true';
    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const connection = verifyLive
        ? await verifyStoredInstagramConnection({
            storage,
            config,
            fetchImpl: deps.fetchImpl,
            env,
          })
        : await storage.getConnection();

      const mediaOrigin = resolvePublicMediaOrigin(env);
      res.status(200).json(
        buildPublicInstagramStatus({
          connection,
          config,
          storageMode: storage.mode,
          publicMediaOrigin: mediaOrigin.origin,
          publicMediaReachable: mediaOrigin.reachable,
          allowedUsername: env.INSTAGRAM_ALLOWED_USERNAME,
        })
      );
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        const mediaOrigin = resolvePublicMediaOrigin(env);
        res.status(200).json(
          buildPublicInstagramStatus({
            connection: null,
            config: { ...config, oauthConfigured: false },
            storageMode: 'unconfigured',
            storageError: safeError,
            publicMediaOrigin: mediaOrigin.origin,
            publicMediaReachable: mediaOrigin.reachable,
            allowedUsername: env.INSTAGRAM_ALLOWED_USERNAME,
          })
        );
        return;
      }
      console.error('[Instagram OAuth status] Error:', safeError);
      res.status(500).json({ error: safeError });
      return;
    }
  }

  // 3. POST / GET /api/instagram/connect
  if (action === 'connect') {
    if (method !== 'POST' && method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    if (!config.oauthConfigured) {
      const missing: string[] = [];
      if (!config.hasAppSecret) missing.push('META_APP_SECRET');
      if (!config.encryptionReady) missing.push('INSTAGRAM_TOKEN_ENCRYPTION_KEY');
      res.status(400).json({
        code: 'OAUTH_NOT_CONFIGURED',
        error: `Meta Unified Login cannot start until server environment variables are configured: ${missing.join(', ')}.`,
      });
      return;
    }

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const challenge = await createOAuthSessionChallenge({
        adminEmail: authCheck.email,
        adminUid: authCheck.uid,
        redirectUri: config.redirectUri,
        storage,
        env,
      });

      const authorizeUrl = buildMetaUnifiedAuthorizeUrl({
        appId: config.appId,
        configId: config.configId,
        redirectUri: config.redirectUri,
        state: challenge.state,
        graphVersion: config.graphVersion,
      });

      res.setHeader('Set-Cookie', buildCookieHeader(challenge.nonce, 600));
      res.status(200).json({
        ok: true,
        authorizeUrl,
        redirectUri: config.redirectUri,
        expiresAt: new Date(challenge.expiresAt).toISOString(),
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(500).json({
          code: err.code,
          error: safeError,
        });
        return;
      }
      console.error('[Instagram OAuth connect] Failed to initialize OAuth challenge:', safeError);
      res.status(500).json({ error: safeError });
      return;
    }
  }

  // 4. POST /api/instagram/disconnect
  if (action === 'disconnect') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const { revokedAtMeta } = await disconnectStoredInstagramConnection({
        storage,
        config,
        fetchImpl: deps.fetchImpl,
        env,
      });

      res.status(200).json({
        ok: true,
        revokedAtMeta,
        status: buildPublicInstagramStatus({
          connection: null,
          config,
          storageMode: storage.mode,
          allowedUsername: env.INSTAGRAM_ALLOWED_USERNAME,
        }),
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(500).json({
          code: err.code,
          error: safeError,
        });
        return;
      }
      console.error('[Instagram OAuth disconnect] Failed:', safeError);
      res.status(500).json({ error: safeError });
      return;
    }
  }

  // 5. POST /api/instagram/poster — Upload validated 1080×1350 or 1080×1080 JPEG to Neon
  if (action === 'poster') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }
    const body = readJsonBody(req);
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const listingCode = typeof body.listingCode === 'string' ? body.listingCode.trim().slice(0, 64) : '';
    if (!rawBase64) {
      res.status(400).json({ code: 'POSTER_EMPTY', error: 'Missing poster image data.' });
      return;
    }

    const stripped = rawBase64.replace(/^data:image\/jpeg;base64,/i, '').replace(/\s+/g, '');
    if (!stripped || /[^A-Za-z0-9+/=]/.test(stripped)) {
      res.status(400).json({ code: 'POSTER_INVALID_FORMAT', error: 'Poster image must be valid base64-encoded JPEG data.' });
      return;
    }

    try {
      const buffer = Buffer.from(stripped, 'base64');
      const meta = validatePosterJpegBuffer(buffer);
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const cleanListingCode = listingCode || 'listing';
      const mediaOrigin = resolvePublicMediaOrigin(env);

      // Deduplicate identical JPEG bytes per listing to protect Neon Free Tier storage
      const existingPoster = await storage.findPosterBySha256(cleanListingCode, meta.sha256);
      if (existingPoster) {
        res.status(200).json({
          ok: true,
          posterId: existingPoster.id,
          posterUrl: buildPublicPosterUrl(existingPoster.id, mediaOrigin.origin),
          width: existingPoster.width,
          height: existingPoster.height,
          sizeBytes: existingPoster.sizeBytes,
          deduplicated: true,
          publicMediaReachable: mediaOrigin.reachable,
        });
        return;
      }

      const posterId = crypto.randomUUID();
      await storage.savePoster({
        id: posterId,
        listingCode: cleanListingCode,
        contentType: 'image/jpeg',
        bytes: buffer,
        width: meta.width,
        height: meta.height,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        createdBy: authCheck.email,
        createdAt: new Date().toISOString(),
      });
      const posterUrl = buildPublicPosterUrl(posterId, mediaOrigin.origin);
      res.status(200).json({
        ok: true,
        posterId,
        posterUrl,
        width: meta.width,
        height: meta.height,
        sizeBytes: meta.sizeBytes,
        deduplicated: false,
        publicMediaReachable: mediaOrigin.reachable,
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramPublishError) {
        res.status(err.httpStatus).json({ code: err.code, error: safeError });
        return;
      }
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Poster POST] Failed:', safeError);
      res.status(500).json({ error: safeError });
      return;
    }
  }

  // 6. GET /api/instagram/source-image?url=... — Admin-only SSRF-safe proxy for canvas poster rendering
  if (action === 'source-image') {
    if (method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }
    const targetUrl = readQueryParam(req, 'url').trim();
    if (!targetUrl) {
      res.status(400).json({ error: 'Missing image url parameter.' });
      return;
    }
    try {
      const fetched = await fetchExternalImageSafely(targetUrl, deps.fetchImpl ?? fetch);
      res.setHeader('Content-Type', fetched.mimeType);
      res.setHeader('Content-Length', String(fetched.buffer.length));
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(fetched.buffer);
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramPublishError) {
        res.status(err.httpStatus).json({ code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Source Image] Failed:', safeError);
      res.status(502).json({ error: 'Unable to fetch source image.' });
      return;
    }
  }

  // 7. GET/POST/DELETE /api/instagram/posts — Persistent publishing history & drafts
  if (action === 'posts') {
    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));

      if (method === 'GET') {
        const posts = await storage.listPosts();
        res.status(200).json({
          ok: true,
          posts: posts.map(mapStoredPostToApiPost),
        });
        return;
      }

      if (method === 'POST') {
        const body = readJsonBody(req);
        const listingCode = typeof body.listingCode === 'string' ? body.listingCode.trim() : '';
        const listingTitle = typeof body.listingTitle === 'string' ? body.listingTitle.trim() : '';
        const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
        const hashtags = Array.isArray(body.hashtags)
          ? body.hashtags.filter((t): t is string => typeof t === 'string').slice(0, MAX_HASHTAGS_COUNT)
          : [];

        if (!listingCode || caption.length < 5) {
          res.status(400).json({
            code: 'INVALID_DRAFT',
            error: 'Listing code and caption (at least 5 characters) are required to save a draft.',
          });
          return;
        }
        const fullCaption = buildCombinedInstagramCaption(caption, hashtags);
        if (fullCaption.length > MAX_CAPTION_CHARS) {
          res.status(400).json({
            code: 'CAPTION_TOO_LONG',
            error: `Combined caption and hashtags exceed Instagram's ${MAX_CAPTION_CHARS}-character limit.`,
          });
          return;
        }

        const requestedId =
          typeof body.id === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(body.id.trim())
            ? body.id.trim()
            : crypto.randomUUID();
        const existing = await storage.getPost(requestedId);
        if (existing && (existing.status === 'published' || existing.status === 'publishing')) {
          res.status(409).json({
            code: 'POST_PROTECTED',
            error: 'Published or in-progress posts cannot be overwritten as drafts.',
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const posterDesign = sanitizeStoredPosterDesign(body.posterDesign);
        const posterTheme = deriveLegacyPosterTheme(posterDesign?.templateId, body.posterTheme);
        const posterAspect = body.posterAspect === '1:1' ? '1:1' : '4:5';
        const listingKind = body.listingKind === 'roommate' ? 'roommate' : 'property';
        const postType =
          body.postType === 'carousel'
            ? 'carousel'
            : body.postType === 'reel'
              ? 'reel'
              : 'single';
        const carouselConfig =
          postType === 'carousel' ? sanitizeCarouselConfig(body.carouselConfig) : null;
        const reelConfig = postType === 'reel' ? sanitizeReelConfig(body.reelConfig) : null;

        const saved = await storage.upsertPost({
          id: requestedId,
          idempotencyKey: existing?.idempotencyKey || `draft-${crypto.randomUUID()}`,
          listingKind,
          listingCode: listingCode.slice(0, 64),
          listingTitle: listingTitle.slice(0, 200) || listingCode,
          locality: typeof body.locality === 'string' ? body.locality.trim().slice(0, 120) : '',
          monthlyRent: typeof body.monthlyRent === 'number' && Number.isFinite(body.monthlyRent) ? body.monthlyRent : 0,
          deposit: typeof body.deposit === 'number' && Number.isFinite(body.deposit) ? body.deposit : null,
          propertyType: typeof body.propertyType === 'string' ? body.propertyType.trim().slice(0, 80) : '',
          posterId: typeof body.posterId === 'string' && isValidPosterId(body.posterId.trim()) ? body.posterId.trim() : null,
          posterUrl: typeof body.posterUrl === 'string' && body.posterUrl.startsWith('https://') ? body.posterUrl.trim().slice(0, 500) : null,
          posterTheme,
          posterAspect,
          posterHeadline: typeof body.posterHeadline === 'string' ? body.posterHeadline.trim().slice(0, 160) : listingTitle.slice(0, 160),
          posterSubheadline: typeof body.posterSubheadline === 'string' ? body.posterSubheadline.trim().slice(0, 200) : '',
          posterBadgeText: typeof body.posterBadgeText === 'string' ? body.posterBadgeText.trim().slice(0, 60) : '',
          posterDesign,
          postType,
          carouselConfig,
          reelConfig,
          sourceImageUrl: typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 1000) : '',
          caption,
          hashtags,
          fullCaption,
          status: 'draft', // Never allow clients to forge published/publishing states
          instagramAccountId: existing?.instagramAccountId ?? null,
          instagramUsername: existing?.instagramUsername ?? null,
          igContainerId: existing?.igContainerId ?? null,
          igMediaId: existing?.igMediaId ?? null,
          permalink: existing?.permalink ?? null,
          failureCode: null,
          failureReason: null,
          retrySafe: true,
          scheduledFor: null,
          publishedAt: null,
          createdBy: existing?.createdBy || authCheck.email,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        });

        res.status(200).json({ ok: true, post: mapStoredPostToApiPost(saved) });
        return;
      }

      if (method === 'DELETE') {
        const postId = readQueryParam(req, 'id').trim();
        if (!postId) {
          res.status(400).json({ error: 'Missing post id.' });
          return;
        }
        const result = await storage.deletePost(postId);
        if (!result.deleted) {
          if (result.reason === 'protected_status') {
            res.status(409).json({
              code: 'POST_PROTECTED',
              error: 'Published or currently publishing posts cannot be deleted from history.',
            });
            return;
          }
          res.status(404).json({ error: 'Post not found.' });
          return;
        }
        res.status(200).json({ ok: true, deletedId: postId });
        return;
      }

      res.status(405).json({ error: 'Method not allowed.' });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Posts API] Error:', safeError);
      res.status(500).json({ error: safeError });
      return;
    }
  }

  // 8. POST /api/instagram/publish — Manual, one-click organic Instagram publishing pipeline
  if (action === 'publish') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }
    const body = readJsonBody(req);
    const postType =
      body.postType === 'carousel'
        ? 'carousel'
        : body.postType === 'reel'
          ? 'reel'
          : 'single';
    const reelPhase =
      body.reelPhase === 'status' || body.reelPhase === 'finalize' ? body.reelPhase : 'start';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const posterId = typeof body.posterId === 'string' ? body.posterId.trim() : '';
    const rawPosterIds = Array.isArray(body.posterIds)
      ? body.posterIds.filter((id): id is string => typeof id === 'string').map((id) => id.trim())
      : [];
    const listingCode = typeof body.listingCode === 'string' ? body.listingCode.trim() : '';
    const listingTitle = typeof body.listingTitle === 'string' ? body.listingTitle.trim() : '';

    // Non-blocking Reel status check & finalize phases avoid Vercel 60s timeout
    if (postType === 'reel' && (reelPhase === 'status' || reelPhase === 'finalize')) {
      const targetPostId = typeof body.postId === 'string' ? body.postId.trim() : '';
      const targetContainerId = typeof body.containerId === 'string' ? body.containerId.trim() : '';
      if (!targetContainerId) {
        res.status(400).json({ ok: false, code: 'MISSING_CONTAINER_ID', error: 'Reel container ID is required.', retrySafe: false });
        return;
      }
      try {
        const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
        if (reelPhase === 'status') {
          const conn = await storage.getConnection();
          if (!conn || conn.connectionStatus !== 'Connected') {
            res.status(400).json({ ok: false, code: 'INSTAGRAM_NOT_CONNECTED', error: 'Instagram account is disconnected.', retrySafe: false });
            return;
          }
          const accessToken = decryptSecretToken(conn.encryptedAccessToken, env);
          const status = await checkInstagramReelContainerStatus({
            containerId: targetContainerId,
            accessToken,
            graphVersion: config.graphVersion,
            fetchImpl: deps.fetchImpl,
          });
          res.status(200).json({ ok: true, postType: 'reel', phase: 'status', containerId: targetContainerId, ...status });
          return;
        }
        if (!targetPostId) {
          res.status(400).json({ ok: false, code: 'MISSING_POST_ID', error: 'Reel post ID is required to finalize publishing.', retrySafe: false });
          return;
        }
        const finalized = await finalizeInstagramReelPublish({
          postId: targetPostId,
          containerId: targetContainerId,
          storage,
          config,
          fetchImpl: deps.fetchImpl,
          env,
        });
        // Best-effort automatic cleanup of previously published expired Reels (> retention window).
        // The just-published Reel is strictly preserved by isReelVideoEligibleForCleanup.
        let autoCleanupDeleted = 0;
        const r2Cfg = getR2Config(env);
        if (r2Cfg.configured) {
          try {
            const cleanup = await cleanupExpiredR2Reels({
              config: r2Cfg,
              storage,
              ownerEmail: authCheck.email,
              fetchImpl: deps.fetchImpl,
            });
            autoCleanupDeleted = cleanup.deletedCount;
          } catch {
            // Non-fatal: never fail an already-confirmed Instagram publication
          }
        }
        res.status(200).json({
          ok: true,
          postType: 'reel',
          phase: 'finalize',
          post: mapStoredPostToApiPost(finalized.post),
          mediaId: finalized.mediaId,
          containerId: finalized.containerId,
          permalink: finalized.permalink,
          autoCleanupDeleted,
        });
        return;
      } catch (err) {
        const safeError = sanitizeMetaError(err, [config.appSecret]);
        if (err instanceof InstagramPublishError) {
          res.status(err.httpStatus).json({ ok: false, code: err.code, error: safeError, retrySafe: err.retrySafe, details: err.details });
          return;
        }
        res.status(500).json({ ok: false, code: 'REEL_FINALIZE_FAILED', error: safeError, retrySafe: false });
        return;
      }
    }

    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      res.status(400).json({
        code: 'INVALID_IDEMPOTENCY_KEY',
        error: 'A valid idempotency key is required for safe publishing.',
        retrySafe: true,
      });
      return;
    }
    if (postType === 'carousel') {
      if (
        rawPosterIds.length < MIN_CAROUSEL_SLIDES ||
        rawPosterIds.length > MAX_CAROUSEL_SLIDES ||
        rawPosterIds.some((id) => !isValidPosterId(id))
      ) {
        res.status(400).json({
          code: 'INVALID_CAROUSEL_POSTER_IDS',
          error: `Provide between ${MIN_CAROUSEL_SLIDES} and ${MAX_CAROUSEL_SLIDES} valid uploaded JPEG slide IDs to publish a carousel.`,
          retrySafe: true,
        });
        return;
      }
    } else if (postType === 'reel') {
      const videoCheck = validatePublicReelVideoUrl(body.videoUrl);
      if (!videoCheck.valid || !videoCheck.url) {
        res.status(400).json({
          code: 'INVALID_REEL_VIDEO_URL',
          error: videoCheck.reason || 'A public HTTPS MP4 video URL is required to publish a Reel.',
          retrySafe: true,
        });
        return;
      }
    } else if (!isValidPosterId(posterId)) {
      res.status(400).json({
        code: 'INVALID_POSTER_ID',
        error: 'A valid uploaded JPEG poster ID is required.',
        retrySafe: true,
      });
      return;
    }
    if (!listingCode) {
      res.status(400).json({
        code: 'INVALID_LISTING',
        error: 'Select a valid property or roommate listing before publishing.',
        retrySafe: true,
      });
      return;
    }

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const posterDesign = sanitizeStoredPosterDesign(body.posterDesign);
      const posterTheme = deriveLegacyPosterTheme(posterDesign?.templateId, body.posterTheme);
      const commonInput = {
        postId: typeof body.postId === 'string' && body.postId.trim() ? body.postId.trim() : undefined,
        idempotencyKey,
        listingKind: (body.listingKind === 'roommate' ? 'roommate' : 'property') as 'property' | 'roommate',
        listingCode: listingCode.slice(0, 64),
        listingTitle: listingTitle.slice(0, 200) || listingCode,
        locality: typeof body.locality === 'string' ? body.locality.trim().slice(0, 120) : '',
        monthlyRent: typeof body.monthlyRent === 'number' && Number.isFinite(body.monthlyRent) ? body.monthlyRent : 0,
        deposit: typeof body.deposit === 'number' && Number.isFinite(body.deposit) ? body.deposit : null,
        propertyType: typeof body.propertyType === 'string' ? body.propertyType.trim().slice(0, 80) : '',
        posterTheme,
        posterAspect: (body.posterAspect === '1:1' ? '1:1' : '4:5') as '4:5' | '1:1',
        posterHeadline: typeof body.posterHeadline === 'string' ? body.posterHeadline.trim().slice(0, 160) : listingTitle.slice(0, 160),
        posterSubheadline: typeof body.posterSubheadline === 'string' ? body.posterSubheadline.trim().slice(0, 200) : '',
        posterBadgeText: typeof body.posterBadgeText === 'string' ? body.posterBadgeText.trim().slice(0, 60) : '',
        posterDesign,
        sourceImageUrl: typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 1000) : '',
        caption: typeof body.caption === 'string' ? body.caption : '',
        hashtags: Array.isArray(body.hashtags)
          ? body.hashtags.filter((t): t is string => typeof t === 'string')
          : [],
        expectedAccountHandle:
          typeof body.expectedAccountHandle === 'string' ? body.expectedAccountHandle.trim() : null,
        allowDuplicateListing: body.allowDuplicateListing === true,
        adminEmail: authCheck.email,
        storage,
        config,
        fetchImpl: deps.fetchImpl,
        env,
      };

      if (postType === 'reel') {
        const started = await startInstagramReelPublish({
          postId: commonInput.postId,
          idempotencyKey: commonInput.idempotencyKey,
          listingKind: commonInput.listingKind,
          listingCode: commonInput.listingCode,
          listingTitle: commonInput.listingTitle,
          locality: commonInput.locality,
          monthlyRent: commonInput.monthlyRent,
          deposit: commonInput.deposit,
          propertyType: commonInput.propertyType,
          videoUrl: String(body.videoUrl || ''),
          coverUrl: typeof body.coverUrl === 'string' ? body.coverUrl.trim() : null,
          reelConfig: sanitizeReelConfig(body.reelConfig),
          sourceImageUrl: commonInput.sourceImageUrl,
          caption: commonInput.caption,
          hashtags: commonInput.hashtags,
          expectedAccountHandle: commonInput.expectedAccountHandle,
          allowDuplicateListing: commonInput.allowDuplicateListing,
          adminEmail: commonInput.adminEmail,
          storage,
          config,
          fetchImpl: deps.fetchImpl,
          env,
        });
        res.status(200).json({
          ok: true,
          postType: 'reel',
          phase: 'start',
          post: mapStoredPostToApiPost(started.post),
          containerId: started.containerId,
          statusCode: started.statusCode,
          quota: started.quota,
        });
        return;
      }

      if (postType === 'carousel') {
        const result = await executeOneClickInstagramCarouselPublish({
          ...commonInput,
          posterIds: rawPosterIds,
          carouselConfig: sanitizeCarouselConfig(body.carouselConfig),
        });
        res.status(200).json({
          ok: true,
          postType: 'carousel',
          post: mapStoredPostToApiPost(result.post),
          mediaId: result.mediaId,
          containerId: result.containerId,
          childContainerIds: result.childContainerIds,
          permalink: result.permalink,
          quota: result.quota,
        });
        return;
      }

      const result = await executeOneClickInstagramPublish({
        ...commonInput,
        posterId,
      });

      res.status(200).json({
        ok: true,
        postType: 'single',
        post: mapStoredPostToApiPost(result.post),
        mediaId: result.mediaId,
        containerId: result.containerId,
        permalink: result.permalink,
        quota: result.quota,
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramPublishError) {
        res.status(err.httpStatus).json({
          ok: false,
          code: err.code,
          error: safeError,
          retrySafe: err.retrySafe,
          details: err.details,
        });
        return;
      }
      if (err instanceof InstagramOAuthError) {
        res.status(err.httpStatus).json({
          ok: false,
          code: err.code,
          error: safeError,
          retrySafe: false,
        });
        return;
      }
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({
          ok: false,
          code: err.code,
          error: safeError,
          retrySafe: true,
        });
        return;
      }
      console.error('[Instagram Publish API] Unexpected failure:', safeError);
      res.status(500).json({
        ok: false,
        code: 'PUBLISH_FAILED',
        error: safeError,
        retrySafe: false,
      });
      return;
    }
  }

  // 9. GET / POST /api/instagram/reel-upload — Direct-to-R2 presigned upload, verification, and safe cleanup
  if (action === 'reel-upload') {
    const r2Config = getR2Config(env);
    const r2Secrets = [config.appSecret, r2Config.secretAccessKey, r2Config.accessKeyId].filter(Boolean);

    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));

      if (method === 'GET') {
        const status = await buildR2PublicStatus({
          config: r2Config,
          storage,
          fetchImpl: deps.fetchImpl,
        });
        res.status(200).json({ ok: true, ...status });
        return;
      }

      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed.' });
        return;
      }

      if (!r2Config.configured) {
        res.status(503).json({
          ok: false,
          code: 'R2_NOT_CONFIGURED',
          error: `Cloudflare R2 is not configured (${r2Config.missingVars.join(', ')}). Use MP4 download or paste a public HTTPS URL instead.`,
          missingVars: r2Config.missingVars,
        });
        return;
      }

      const body = readJsonBody(req);
      const op = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'presign';

      if (op === 'presign') {
        const contentType =
          typeof body.contentType === 'string' ? body.contentType.split(';')[0].trim().toLowerCase() : '';
        const fileSizeBytes = Number(body.fileSizeBytes);
        const listingCode = typeof body.listingCode === 'string' ? body.listingCode.trim() : '';

        if (contentType !== 'video/mp4') {
          res.status(400).json({
            ok: false,
            code: 'INVALID_CONTENT_TYPE',
            error: 'Only MP4 (video/mp4) Reel videos can be uploaded to Cloudflare R2.',
          });
          return;
        }
        if (!Number.isFinite(fileSizeBytes) || fileSizeBytes < 1024) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_FILE_SIZE',
            error: 'Invalid MP4 file size.',
          });
          return;
        }
        if (fileSizeBytes > r2Config.maxFileBytes) {
          res.status(413).json({
            ok: false,
            code: 'FILE_TOO_LARGE',
            error: `MP4 file (${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB) exceeds the ${(r2Config.maxFileBytes / (1024 * 1024)).toFixed(0)} MB safety limit.`,
          });
          return;
        }
        if (!listingCode) {
          res.status(400).json({
            ok: false,
            code: 'MISSING_LISTING_CODE',
            error: 'Select a valid property listing before uploading a Reel.',
          });
          return;
        }

        // Enforce monthly upload count limit & live bucket storage ceiling
        const existingPosts = await storage.listPosts();
        const monthlyCount = countMonthlyR2Uploads(existingPosts);
        if (monthlyCount >= r2Config.maxMonthlyUploads) {
          res.status(429).json({
            ok: false,
            code: 'MONTHLY_UPLOAD_CAP_REACHED',
            error: `Monthly R2 Reel upload cap reached (${monthlyCount}/${r2Config.maxMonthlyUploads}) to prevent overages.`,
          });
          return;
        }

        // Best-effort automatic cleanup of expired Reels before checking the live storage cap
        try {
          await cleanupExpiredR2Reels({
            config: r2Config,
            storage,
            ownerEmail: authCheck.email,
            fetchImpl: deps.fetchImpl,
          });
        } catch {
          // Non-fatal; storage cap check below still enforces safety limit
        }

        const usage = await listR2BucketUsage({ config: r2Config, fetchImpl: deps.fetchImpl });
        if (usage.totalBytes + fileSizeBytes > r2Config.maxStorageBytes) {
          res.status(507).json({
            ok: false,
            code: 'STORAGE_CAP_REACHED',
            error: `Uploading this video would exceed the ${(r2Config.maxStorageBytes / (1024 * 1024)).toFixed(0)} MB temporary R2 storage cap. Clean up expired Reels first.`,
          });
          return;
        }

        const objectKey = buildSafeReelObjectKey({
          prefix: r2Config.keyPrefix,
          ownerEmail: authCheck.email,
          listingCode,
        });
        const presigned = signR2PresignedPutUrl({
          config: r2Config,
          objectKey,
          contentType: 'video/mp4',
        });
        const publicVideoUrl = buildR2PublicHttpsUrl(r2Config, objectKey);

        res.status(200).json({
          ok: true,
          objectKey,
          uploadUrl: presigned.uploadUrl,
          publicVideoUrl,
          expiresAt: presigned.expiresAt,
          requiredHeaders: presigned.requiredHeaders,
          maxFileBytes: r2Config.maxFileBytes,
          retentionHours: r2Config.retentionHours,
        });
        return;
      }

      if (op === 'verify') {
        const ownership = validateR2ObjectKeyOwnership({
          objectKey: body.objectKey,
          prefix: r2Config.keyPrefix,
          ownerEmail: authCheck.email,
        });
        if (!ownership.valid || !ownership.key) {
          res.status(403).json({
            ok: false,
            code: 'INVALID_OBJECT_OWNERSHIP',
            error: ownership.reason || 'Object key ownership check failed.',
          });
          return;
        }

        const check = await verifyUploadedR2Object({
          config: r2Config,
          objectKey: ownership.key,
          expectedMaxBytes: r2Config.maxFileBytes,
          fetchImpl: deps.fetchImpl,
        });
        if (!check.ok) {
          res.status(400).json({
            ok: false,
            code: 'UPLOAD_VERIFICATION_FAILED',
            error: check.reason || 'Uploaded MP4 failed integrity verification.',
            deletedInvalid: Boolean(check.deletedInvalid),
          });
          return;
        }

        const publicVideoUrl = buildR2PublicHttpsUrl(r2Config, ownership.key);
        res.status(200).json({
          ok: true,
          objectKey: ownership.key,
          publicVideoUrl,
          sizeBytes: check.sizeBytes,
          contentType: check.contentType,
          uploadedAt: new Date().toISOString(),
        });
        return;
      }

      if (op === 'delete') {
        const ownership = validateR2ObjectKeyOwnership({
          objectKey: body.objectKey,
          prefix: r2Config.keyPrefix,
          ownerEmail: authCheck.email,
        });
        if (!ownership.valid || !ownership.key) {
          res.status(403).json({
            ok: false,
            code: 'INVALID_OBJECT_OWNERSHIP',
            error: ownership.reason || 'Object key ownership check failed.',
          });
          return;
        }

        const posts = await storage.listPosts();
        const protection = isR2ObjectProtectedByPost(
          posts,
          ownership.key,
          Date.now(),
          r2Config.retentionHours
        );
        if (protection.protected) {
          res.status(409).json({
            ok: false,
            code: 'VIDEO_PROTECTED',
            error: protection.reason || 'Video is still required for an active or uncertain publish operation.',
          });
          return;
        }

        const del = await deleteR2Object({
          config: r2Config,
          objectKey: ownership.key,
          fetchImpl: deps.fetchImpl,
        });
        if (!del.ok) {
          res.status(502).json({
            ok: false,
            code: 'R2_DELETE_FAILED',
            error: `Cloudflare R2 deletion failed (HTTP ${del.status}).`,
          });
          return;
        }

        res.status(200).json({ ok: true, deletedKey: ownership.key });
        return;
      }

      if (op === 'cleanup') {
        const summary = await cleanupExpiredR2Reels({
          config: r2Config,
          storage,
          ownerEmail: authCheck.email,
          fetchImpl: deps.fetchImpl,
        });
        res.status(200).json({ ok: true, ...summary });
        return;
      }

      res.status(400).json({
        ok: false,
        code: 'UNKNOWN_REEL_UPLOAD_ACTION',
        error: 'Unsupported reel-upload action. Use presign, verify, delete, or cleanup.',
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, r2Secrets);
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ ok: false, code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram R2 Upload API] Error:', safeError);
      res.status(500).json({ ok: false, code: 'R2_OPERATION_FAILED', error: safeError });
      return;
    }
  }

  // 10. GET / POST /api/instagram/schedule — Admin-only Content Calendar, Health Dashboard & Scheduling CRUD
  if (action === 'schedule') {
    try {
      const storage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));

      if (method === 'GET') {
        const [health, posts] = await Promise.all([
          buildSchedulerHealthSummary({ storage, env }),
          storage.listPosts(),
        ]);
        res.status(200).json({
          ok: true,
          health,
          scheduledPosts: posts.map(mapStoredPostToApiPost),
        });
        return;
      }

      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed.' });
        return;
      }

      const body = readJsonBody(req);
      const op = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'schedule';
      const r2Config = getR2Config(env);

      if (op === 'ack-alert') {
        const alertId = typeof body.alertId === 'string' ? body.alertId.trim() : '';
        if (!alertId) {
          res.status(400).json({ ok: false, error: 'Missing alertId.' });
          return;
        }
        const updated = await storage.acknowledgeSchedulerAlert(alertId, authCheck.email);
        if (!updated) {
          res.status(404).json({ ok: false, error: 'Alert not found.' });
          return;
        }
        res.status(200).json({ ok: true, alert: updated });
        return;
      }

      if (op === 'cancel') {
        const postId = typeof body.postId === 'string' ? body.postId.trim() : '';
        const existing = await storage.getPost(postId);
        if (!existing) {
          res.status(404).json({ ok: false, error: 'Scheduled post not found.' });
          return;
        }
        if (existing.status === 'published' || existing.status === 'publishing' || existing.status === 'processing') {
          res.status(409).json({
            ok: false,
            code: 'POST_NOT_CANCELLABLE',
            error: `Cannot cancel a post that is already ${existing.status}.`,
          });
          return;
        }
        const updated = await storage.updatePost(postId, {
          status: 'cancelled',
          cancelledAt: new Date().toISOString(),
          scheduleLockedAt: null,
          scheduleLockedBy: null,
          scheduleLeaseExpiresAt: null,
          nextRetryAt: null,
          pausedReason: normalizeScheduleNote(body.reason) || 'Cancelled by admin.',
        });
        res.status(200).json({
          ok: true,
          post: updated ? mapStoredPostToApiPost(updated) : null,
        });
        return;
      }

      if (op === 'reschedule' || op === 'schedule') {
        const postId = typeof body.postId === 'string' ? body.postId.trim() : '';
        const scheduledForUtcIso =
          typeof body.scheduledFor === 'string' ? body.scheduledFor.trim() : '';
        const timeCheck = validateScheduledTimestamp({ scheduledForUtcIso });
        if (!timeCheck.valid) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_SCHEDULE_TIME',
            error: timeCheck.reason || 'Invalid schedule timestamp.',
          });
          return;
        }

        const existing = postId ? await storage.getPost(postId) : null;
        if (!existing) {
          res.status(404).json({
            ok: false,
            code: 'POST_NOT_FOUND',
            error: 'Save your approved draft first before scheduling it.',
          });
          return;
        }

        if (existing.status === 'published' || existing.status === 'publishing' || existing.status === 'processing') {
          res.status(409).json({
            ok: false,
            code: 'POST_NOT_SCHEDULABLE',
            error: `Cannot schedule a post that is already ${existing.status}.`,
          });
          return;
        }

        const postType = existing.postType || 'single';
        const typeCheck = canSchedulePostType({
          postType,
          r2Configured: r2Config.configured,
          publicVideoUrl: existing.reelConfig?.publicVideoUrl || null,
        });
        if (!typeCheck.allowed) {
          res.status(400).json({
            ok: false,
            code: 'REEL_HOSTING_REQUIRED',
            error: typeCheck.reason,
          });
          return;
        }

        // Verify approved media is attached so we never schedule an empty/broken post
        if (postType === 'single' && !existing.posterId) {
          res.status(400).json({
            ok: false,
            code: 'POSTER_REQUIRED',
            error: 'Upload/save the approved poster JPEG before scheduling this single-image post.',
          });
          return;
        }
        if (postType === 'carousel') {
          const slides = existing.carouselConfig?.slides || [];
          const posterIds = (existing.carouselConfig?.posterIds || []).filter((id): id is string =>
            Boolean(id)
          );
          if (posterIds.length < MIN_CAROUSEL_SLIDES || (slides.length > 0 && posterIds.length !== slides.length)) {
            res.status(400).json({
              ok: false,
              code: 'CAROUSEL_SLIDES_REQUIRED',
              error: `Save all ${slides.length || MIN_CAROUSEL_SLIDES} approved carousel slides before scheduling.`,
            });
            return;
          }
        }

        const snapshot: ScheduleListingSnapshot = {
          listingKind: existing.listingKind,
          listingCode: existing.listingCode,
          listingTitle: existing.listingTitle,
          locality: existing.locality,
          monthlyRent: existing.monthlyRent,
          deposit: existing.deposit,
          propertyType: existing.propertyType,
          availabilityStatus:
            typeof body.availabilityStatus === 'string' && body.availabilityStatus.trim()
              ? body.availabilityStatus.trim()
              : 'Available',
          capturedAt: new Date().toISOString(),
        };

        const updated = await storage.updatePost(existing.id, {
          status: 'scheduled',
          scheduledFor: scheduledForUtcIso,
          scheduledTimezone: 'Asia/Kolkata',
          scheduleNote: normalizeScheduleNote(body.scheduleNote) ?? existing.scheduleNote ?? null,
          listingSnapshot: existing.listingSnapshot && op === 'reschedule' ? existing.listingSnapshot : snapshot,
          cancelledAt: null,
          pausedReason: null,
          failureCode: null,
          failureReason: null,
          nextRetryAt: null,
          scheduleLockedAt: null,
          scheduleLockedBy: null,
          scheduleLeaseExpiresAt: null,
          scheduleAttemptCount: 0,
        });

        res.status(200).json({
          ok: true,
          schedulerEnabled: isSchedulerEnabled(env),
          post: updated ? mapStoredPostToApiPost(updated) : null,
        });
        return;
      }

      res.status(400).json({
        ok: false,
        code: 'UNKNOWN_SCHEDULE_ACTION',
        error: 'Unsupported schedule action. Use schedule, reschedule, cancel, or ack-alert.',
      });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ ok: false, code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Schedule API] Error:', safeError);
      res.status(500).json({ ok: false, code: 'SCHEDULE_OPERATION_FAILED', error: safeError });
      return;
    }
  }

  // 11. GET / POST /api/instagram/analytics — Sole-admin Meta Insights & Attribution Dashboard API
  if (action === 'analytics') {
    try {
      const igStorage = deps.storage ?? (await resolveVerifiedInstagramStorageAdapter(env));
      const analyticsStorage = deps.analyticsStorage ?? resolveAnalyticsStorageAdapter(env);
      const autoSyncEnabled =
        String(env.INSTAGRAM_ANALYTICS_SYNC_ENABLED || '').trim().toLowerCase() === 'true';

      if (method === 'GET') {
        const [connection, snapshots, mediaMetrics, attributionEvents, syncRuns] = await Promise.all([
          igStorage.getConnection(),
          analyticsStorage.listAccountSnapshots(365),
          analyticsStorage.listMediaMetrics(200),
          analyticsStorage.listAttributionEvents(1000),
          analyticsStorage.listSyncRuns(20),
        ]);
        const connected = Boolean(connection && connection.connectionStatus === 'Connected');
        const hasPerm = connected
          ? hasInstagramInsightsPermission(connection?.grantedPermissions || [])
          : false;
        const lastCompleted = syncRuns.find(
          (r) => r.status === 'completed' || r.status === 'partial'
        );

        res.status(200).json({
          ok: true,
          storageMode: analyticsStorage.mode,
          autoSyncEnabled,
          lastSyncedAt: lastCompleted?.finishedAt || snapshots[0]?.syncedAt || null,
          account: {
            connected,
            username: connection?.username || null,
            followersCount: connection?.followersCount ?? null,
            mediaCount: connection?.mediaCount ?? null,
            apiVersion: config.graphVersion,
          },
          permission: {
            hasInsightsPermission: hasPerm,
            requiredPermissions: INSIGHTS_PERMISSIONS,
            reconnectionRequired: !connected || !hasPerm,
            metaAppId: config.appId,
            metaConfigId: config.configId,
            standardAccessNote:
              'Standard Access supports reading insights strictly for the connected owner account (@with_brokers) with app roles — no new Meta App or paid review required.',
          },
          metricCatalog: META_INSIGHTS_METRIC_CATALOG,
          retentionPolicy: ANALYTICS_RETENTION_POLICY,
          snapshots,
          mediaMetrics,
          attributionEvents,
          syncRuns,
        });
        return;
      }

      if (method === 'POST') {
        const body = readJsonBody(req);
        const op = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'sync';

        if (op === 'cleanup-retention') {
          const cleanup = await analyticsStorage.cleanupExpiredData();
          res.status(200).json({
            ok: true,
            cleanup,
            retentionPolicy: ANALYTICS_RETENTION_POLICY,
          });
          return;
        }

        if (op === 'sync') {
          const result = await syncInstagramAnalytics({
            igStorage,
            analyticsStorage,
            env,
            config,
            fetchImpl: deps.fetchImpl,
            triggerSource: 'manual_admin',
          });
          res.status(200).json(result);
          return;
        }

        res.status(400).json({
          ok: false,
          code: 'UNKNOWN_ANALYTICS_ACTION',
          error: 'Unsupported analytics action. Use sync or cleanup-retention.',
        });
        return;
      }

      res.status(405).json({ error: 'Method not allowed.' });
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(503).json({ ok: false, code: err.code, error: safeError });
        return;
      }
      console.error('[Instagram Analytics API] Error:', safeError);
      res.status(500).json({ ok: false, code: 'ANALYTICS_API_ERROR', error: safeError });
      return;
    }
  }

  res.status(404).json({ error: 'Unknown Instagram API action.' });
}
