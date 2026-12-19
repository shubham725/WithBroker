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
  executeOneClickInstagramCarouselPublish,
  executeOneClickInstagramPublish,
  fetchExternalImageSafely,
  InstagramPublishError,
  MAX_CAPTION_CHARS,
  MAX_HASHTAGS_COUNT,
  resolvePublicMediaOrigin,
  validatePosterJpegBuffer,
} from './instagramPublishing.ts';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_CAROUSEL_SLIDES,
  sanitizeCarouselConfig,
} from '../utils/instagramCarousel.ts';
import {
  deriveLegacyPosterTheme,
  InstagramStorageConfigError,
  parseCookies,
  resolveVerifiedInstagramStorageAdapter,
  sanitizeStoredPosterDesign,
  type InstagramStorageAdapter,
  type StoredInstagramPost,
} from './instagramStorage.ts';

export type InstagramAction =
  | 'connect'
  | 'callback'
  | 'status'
  | 'disconnect'
  | 'poster'
  | 'source-image'
  | 'posts'
  | 'publish';

export interface InstagramHandlerDeps {
  verifyAdmin?: typeof verifySoleAdminFirebaseToken;
  storage?: InstagramStorageAdapter;
  fetchImpl?: FetchLike;
  env?: Record<string, string | undefined>;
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
    postType: post.postType === 'carousel' ? 'carousel' : 'single',
    carouselConfig: post.carouselConfig ?? null,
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
        const postType = body.postType === 'carousel' ? 'carousel' : 'single';
        const carouselConfig =
          postType === 'carousel' ? sanitizeCarouselConfig(body.carouselConfig) : null;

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
    const postType = body.postType === 'carousel' ? 'carousel' : 'single';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const posterId = typeof body.posterId === 'string' ? body.posterId.trim() : '';
    const rawPosterIds = Array.isArray(body.posterIds)
      ? body.posterIds.filter((id): id is string => typeof id === 'string').map((id) => id.trim())
      : [];
    const listingCode = typeof body.listingCode === 'string' ? body.listingCode.trim() : '';
    const listingTitle = typeof body.listingTitle === 'string' ? body.listingTitle.trim() : '';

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

  res.status(404).json({ error: 'Unknown Instagram API action.' });
}
