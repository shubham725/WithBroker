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
  InstagramStorageConfigError,
  parseCookies,
  resolveVerifiedInstagramStorageAdapter,
  type InstagramStorageAdapter,
} from './instagramStorage.ts';

export type InstagramAction = 'connect' | 'callback' | 'status' | 'disconnect';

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

      res.status(200).json(
        buildPublicInstagramStatus({
          connection,
          config,
          storageMode: storage.mode,
        })
      );
      return;
    } catch (err) {
      const safeError = sanitizeMetaError(err, [config.appSecret]);
      if (err instanceof InstagramStorageConfigError) {
        res.status(200).json(
          buildPublicInstagramStatus({
            connection: null,
            config: { ...config, oauthConfigured: false },
            storageMode: 'unconfigured',
            storageError: safeError,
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

  res.status(404).json({ error: 'Unknown Instagram API action.' });
}
