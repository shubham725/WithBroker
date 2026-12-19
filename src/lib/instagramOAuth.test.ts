import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildMetaUnifiedAuthorizeUrl,
  buildPublicInstagramStatus,
  classifyMetaApiFailure,
  completeInstagramOAuthCallback,
  createOAuthSessionChallenge,
  decryptSecretToken,
  DEFAULT_META_APP_ID,
  DEFAULT_META_INSTAGRAM_CONFIG_ID,
  disconnectStoredInstagramConnection,
  discoverInstagramAccount,
  encryptSecretToken,
  getMetaInstagramConfig,
  InstagramOAuthError,
  OAUTH_COOKIE_NAME,
  PRODUCTION_INSTAGRAM_REDIRECT_URI,
  resolveInstagramRedirectUri,
  sanitizeMetaError,
  validateAndConsumeOAuthChallenge,
  verifyStoredInstagramConnection,
} from './instagramOAuth.ts';
import {
  createMemoryInstagramStorage,
  InstagramStorageConfigError,
  parseCookies,
  resolveInstagramStorageAdapter,
  resolveVerifiedInstagramStorageAdapter,
} from './instagramStorage.ts';
import { handleInstagramRequest } from './instagramHttpHandler.ts';

function createMockRes() {
  const headers: Record<string, string | string[]> = {};
  const out = {
    statusCode: 200,
    headers,
    body: null as unknown,
    text: '' as string,
    setHeader(name: string, val: string | string[]) {
      headers[name.toLowerCase()] = val;
    },
    status(code: number) {
      out.statusCode = code;
      return out;
    },
    json(payload: unknown) {
      out.body = payload;
      return out;
    },
    send(html: string) {
      out.text = html;
      return out;
    },
  };
  return out;
}

const TEST_ENV = {
  NODE_ENV: 'test',
  META_APP_ID: DEFAULT_META_APP_ID,
  META_INSTAGRAM_CONFIG_ID: DEFAULT_META_INSTAGRAM_CONFIG_ID,
  META_APP_SECRET: 'test-meta-app-secret-12345',
  META_GRAPH_API_VERSION: 'v22.0',
  META_INSTAGRAM_REDIRECT_URI: PRODUCTION_INSTAGRAM_REDIRECT_URI,
  INSTAGRAM_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
};

test('AES-256-GCM encryption encrypts, decrypts, detects tampering, and fails closed in production without key', () => {
  const token = 'EAA_MOCK_NEVER_LOGGED_TOKEN_123456';
  const encrypted = encryptSecretToken(token, TEST_ENV);
  assert.ok(encrypted.startsWith('v1:'));
  assert.equal(encrypted.includes(token), false);

  const decrypted = decryptSecretToken(encrypted, TEST_ENV);
  assert.equal(decrypted, token);

  // Tampering ciphertext or auth tag fails
  const parts = encrypted.split(':');
  const tampered = `v1:${parts[1]}:${parts[2]}:${Buffer.from('tampered').toString('base64')}`;
  assert.throws(() => decryptSecretToken(tampered, TEST_ENV), /decrypt/i);

  // Production without encryption key fails closed
  assert.throws(
    () =>
      encryptSecretToken(token, {
        NODE_ENV: 'production',
        VERCEL: '1',
      }),
    /INSTAGRAM_TOKEN_ENCRYPTION_KEY/i
  );
});

test('Meta Unified Login authorize URL uses config_id without conflicting scope query param', () => {
  const url = buildMetaUnifiedAuthorizeUrl({
    appId: DEFAULT_META_APP_ID,
    configId: DEFAULT_META_INSTAGRAM_CONFIG_ID,
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    state: 'a'.repeat(64),
    graphVersion: 'v22.0',
  });

  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://www.facebook.com');
  assert.equal(parsed.pathname, '/v22.0/dialog/oauth');
  assert.equal(parsed.searchParams.get('client_id'), DEFAULT_META_APP_ID);
  assert.equal(parsed.searchParams.get('config_id'), DEFAULT_META_INSTAGRAM_CONFIG_ID);
  assert.equal(parsed.searchParams.get('redirect_uri'), PRODUCTION_INSTAGRAM_REDIRECT_URI);
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('override_default_response_type'), 'true');
  assert.equal(parsed.searchParams.get('scope'), null);
});

test('resolveInstagramRedirectUri supports explicit override, Vercel production, and APP_URL preview', () => {
  assert.equal(
    resolveInstagramRedirectUri({
      env: { VERCEL: '1' },
    }),
    PRODUCTION_INSTAGRAM_REDIRECT_URI
  );

  assert.equal(
    resolveInstagramRedirectUri({
      env: {
        APP_URL: 'https://ais-dev-example.run.app/',
      },
    }),
    'https://ais-dev-example.run.app/api/instagram/callback'
  );

  assert.equal(
    resolveInstagramRedirectUri({
      env: {
        META_INSTAGRAM_REDIRECT_URI: PRODUCTION_INSTAGRAM_REDIRECT_URI,
        APP_URL: 'https://ais-dev-example.run.app',
      },
    }),
    PRODUCTION_INSTAGRAM_REDIRECT_URI
  );
});

test('OAuth state challenge is cryptographically random, browser-nonce bound, single-use, and expires cleanly', async () => {
  const storage = createMemoryInstagramStorage();
  const baseNow = 1_700_000_000_000;
  const { state, nonce } = await createOAuthSessionChallenge({
    adminEmail: 'yogeshbkumbhar0.2@gmail.com',
    adminUid: 'uid-admin-1',
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    storage,
    nowMs: baseNow,
  });

  assert.match(state, /^[a-f0-9]{64}$/);
  assert.match(nonce, /^[a-f0-9]{64}$/);

  // Wrong browser cookie nonce fails Login-CSRF check
  await assert.rejects(
    validateAndConsumeOAuthChallenge({
      state,
      nonce: 'f'.repeat(64),
      storage,
      nowMs: baseNow + 1000,
    }),
    (err: unknown) => err instanceof InstagramOAuthError && err.code === 'NONCE_MISMATCH'
  );

  // Replay of already-consumed state fails
  await assert.rejects(
    validateAndConsumeOAuthChallenge({
      state,
      nonce,
      storage,
      nowMs: baseNow + 2000,
    }),
    (err: unknown) => err instanceof InstagramOAuthError && err.code === 'EXPIRED_OR_REPLAYED_STATE'
  );

  // Fresh challenge succeeds once then rejects replay
  const second = await createOAuthSessionChallenge({
    adminEmail: 'yogeshbkumbhar0.2@gmail.com',
    adminUid: 'uid-admin-1',
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    storage,
    nowMs: baseNow,
  });

  const okChallenge = await validateAndConsumeOAuthChallenge({
    state: second.state,
    nonce: second.nonce,
    storage,
    nowMs: baseNow + 5000,
  });
  assert.equal(okChallenge.adminEmail, 'yogeshbkumbhar0.2@gmail.com');

  await assert.rejects(
    validateAndConsumeOAuthChallenge({
      state: second.state,
      nonce: second.nonce,
      storage,
      nowMs: baseNow + 6000,
    }),
    (err: unknown) => err instanceof InstagramOAuthError && err.code === 'EXPIRED_OR_REPLAYED_STATE'
  );

  // Expired challenge fails
  const expired = await createOAuthSessionChallenge({
    adminEmail: 'yogeshbkumbhar0.2@gmail.com',
    adminUid: 'uid-admin-1',
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    storage,
    nowMs: baseNow,
  });
  await assert.rejects(
    validateAndConsumeOAuthChallenge({
      state: expired.state,
      nonce: expired.nonce,
      storage,
      nowMs: baseNow + 11 * 60 * 1000,
    }),
    (err: unknown) => err instanceof InstagramOAuthError && err.code === 'EXPIRED_OR_REPLAYED_STATE'
  );
});

test('completeInstagramOAuthCallback exchanges code via POST, validates Unified Login permissions, discovers IG account, and encrypts stored token', async () => {
  const storage = createMemoryInstagramStorage();
  const challenge = await createOAuthSessionChallenge({
    adminEmail: 'yogeshbkumbhar0.2@gmail.com',
    adminUid: 'uid-admin-1',
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    storage,
  });

  const mockToken = 'EAA_SECRET_TEST_USER_TOKEN_987654321';
  const calls: Array<{ url: string; method: string; body?: string; authHeader?: string }> = [];

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const headers = (init?.headers || {}) as Record<string, string>;
    calls.push({
      url,
      method,
      body: typeof init?.body === 'string' ? init.body : undefined,
      authHeader: headers.Authorization || headers.authorization,
    });

    if (url.endsWith('/oauth/access_token')) {
      assert.equal(method, 'POST');
      assert.ok(String(init?.body).includes('client_secret=test-meta-app-secret-12345'));
      assert.equal(url.includes('client_secret'), false);
      return new Response(
        JSON.stringify({
          access_token: mockToken,
          token_type: 'bearer',
          expires_in: 5184000,
        }),
        { status: 200 }
      );
    }

    if (url.endsWith('/me/permissions')) {
      assert.equal(headers.Authorization, `Bearer ${mockToken}`);
      return new Response(
        JSON.stringify({
          data: [
            { permission: 'instagram_business_basic', status: 'granted' },
            { permission: 'instagram_business_content_publish', status: 'granted' },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('/me/assigned_instagram_accounts')) {
      return new Response(
        JSON.stringify({
          data: [{ id: '17841400001234567', username: 'withbrokers.in' }],
        }),
        { status: 200 }
      );
    }

    if (url.includes('/17841400001234567')) {
      return new Response(
        JSON.stringify({
          id: '17841400001234567',
          username: 'withbrokers.in',
          name: 'WithBroker Pune Rentals',
          followers_count: 1420,
          media_count: 38,
          account_type: 'BUSINESS',
        }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 404 });
  };

  const saved = await completeInstagramOAuthCallback({
    code: 'AQ_TEST_AUTH_CODE_123',
    state: challenge.state,
    nonce: challenge.nonce,
    config: getMetaInstagramConfig({ env: TEST_ENV }),
    storage,
    fetchImpl: fakeFetch,
    env: TEST_ENV,
  });

  assert.equal(saved.connectionStatus, 'Connected');
  assert.equal(saved.username, 'withbrokers.in');
  assert.equal(saved.instagramAccountId, '17841400001234567');
  assert.equal(saved.followersCount, 1420);
  assert.deepEqual(saved.grantedPermissions, [
    'instagram_business_basic',
    'instagram_business_content_publish',
  ]);
  assert.equal(saved.encryptedAccessToken.includes(mockToken), false);
  assert.equal(decryptSecretToken(saved.encryptedAccessToken, TEST_ENV), mockToken);

  // Public status projection MUST NEVER expose encrypted or plaintext tokens or app secrets
  const publicStatus = buildPublicInstagramStatus({
    connection: saved,
    config: getMetaInstagramConfig({ env: TEST_ENV }),
    storageMode: storage.mode,
  });
  const serialized = JSON.stringify(publicStatus);
  assert.equal(serialized.includes(mockToken), false);
  assert.equal(serialized.includes(saved.encryptedAccessToken), false);
  assert.equal(serialized.includes(TEST_ENV.META_APP_SECRET), false);
  assert.equal(publicStatus.connected, true);
  assert.equal(publicStatus.accountHandle, '@withbrokers.in');
  assert.equal(publicStatus.autoPublishingEnabled, false);
});

test('handles denied permissions, missing IG account, revoked tokens (code 190), and disconnect revocation cleanly', async () => {
  const storage = createMemoryInstagramStorage();
  const cfg = getMetaInstagramConfig({ env: TEST_ENV });

  // 1. User clicked Cancel in Meta Login
  const cancelledChallenge = await createOAuthSessionChallenge({
    adminEmail: 'yogeshbkumbhar0.2@gmail.com',
    adminUid: 'uid-admin-1',
    redirectUri: PRODUCTION_INSTAGRAM_REDIRECT_URI,
    storage,
  });
  await assert.rejects(
    completeInstagramOAuthCallback({
      state: cancelledChallenge.state,
      nonce: cancelledChallenge.nonce,
      metaError: 'access_denied',
      metaErrorReason: 'user_denied',
      config: cfg,
      storage,
      env: TEST_ENV,
    }),
    (err: unknown) => err instanceof InstagramOAuthError && err.code === 'USER_DENIED_ACCESS'
  );

  // 2. Fallback discovery via me/accounts when assigned_instagram_accounts is empty
  const fallbackFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/me/assigned_instagram_accounts')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (url.includes('/me/accounts')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: '999888777',
              name: 'WithBroker FB Page',
              instagram_business_account: {
                id: '17841499999',
                username: 'withbroker.pune',
                name: 'WithBroker',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ data: [] }), { status: 404 });
  };
  const fallbackAccount = await discoverInstagramAccount({
    accessToken: 'EAA_TEST_TOKEN',
    fetchImpl: fallbackFetch,
  });
  assert.equal(fallbackAccount.username, 'withbroker.pune');
  assert.equal(fallbackAccount.facebookPageName, 'WithBroker FB Page');

  // 3. Classify Meta error 190 revoked vs expired + scrub tokens from error output
  const revokedClass = classifyMetaApiFailure(
    {
      error: {
        message: 'Error validating access token: User revoked authorization EAA_SUPER_SECRET_LEAK',
        code: 190,
        error_subcode: 458,
      },
    },
    401,
    [TEST_ENV.META_APP_SECRET]
  );
  assert.equal(revokedClass.statusLabel, 'Revoked');
  assert.equal(revokedClass.safeMessage.includes('EAA_SUPER_SECRET_LEAK'), false);

  const sanitized = sanitizeMetaError(
    `Request failed with access_token=abc12345&client_secret=${TEST_ENV.META_APP_SECRET}`,
    [TEST_ENV.META_APP_SECRET]
  );
  assert.equal(sanitized.includes(TEST_ENV.META_APP_SECRET), false);
  assert.equal(sanitized.includes('abc12345'), false);

  // 4. Live verify marks revoked and strips token, and disconnect calls DELETE /me/permissions
  await storage.saveConnection({
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken: encryptSecretToken('EAA_LIVE_TOKEN_TO_REVOKE', TEST_ENV),
    tokenType: 'bearer',
    expiresAt: null,
    instagramAccountId: '17841400001234567',
    username: 'withbrokers.in',
    accountName: 'WithBroker',
    profilePictureUrl: null,
    followersCount: 100,
    mediaCount: 10,
    accountType: 'BUSINESS',
    facebookPageId: null,
    facebookPageName: null,
    grantedPermissions: ['instagram_business_basic'],
    declinedPermissions: [],
    connectedByEmail: 'yogeshbkumbhar0.2@gmail.com',
    connectedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastVerifiedAt: null,
    lastError: null,
  });

  const revokeVerifyFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        error: { message: 'Session invalid', code: 190, error_subcode: 463 },
      }),
      { status: 401 }
    );
  const verified = await verifyStoredInstagramConnection({
    storage,
    config: cfg,
    fetchImpl: revokeVerifyFetch,
    env: TEST_ENV,
  });
  assert.equal(verified?.connectionStatus, 'Expired');
  assert.equal(verified?.encryptedAccessToken, '');

  // Test disconnect calling DELETE /me/permissions
  let deletedAtMeta = false;
  await storage.saveConnection({
    ...verified!,
    connectionStatus: 'Connected',
    encryptedAccessToken: encryptSecretToken('EAA_LIVE_TOKEN_2', TEST_ENV),
  });
  const disconnectRes = await disconnectStoredInstagramConnection({
    storage,
    config: cfg,
    fetchImpl: async (_url, init) => {
      if ((init?.method || '').toUpperCase() === 'DELETE') {
        deletedAtMeta = true;
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    },
    env: TEST_ENV,
  });
  assert.equal(deletedAtMeta, true);
  assert.equal(disconnectRes.revokedAtMeta, true);
  assert.equal(await storage.getConnection(), null);
});

test('HTTP handler enforces admin auth on status/connect/disconnect and sets HttpOnly Secure SameSite=None cookie on connect', async () => {
  const storage = createMemoryInstagramStorage();
  const denyVerify = async () => ({
    ok: false as const,
    status: 401,
    error: 'Unauthorized: Please sign in as Admin first.',
  });
  const allowVerify = async () => ({
    ok: true as const,
    email: 'yogeshbkumbhar0.2@gmail.com',
    uid: 'admin-uid-1',
  });

  // Unauthenticated access MUST be rejected (401)
  for (const action of ['status', 'connect', 'disconnect'] as const) {
    const res = createMockRes();
    await handleInstagramRequest(
      action,
      { method: action === 'status' ? 'GET' : 'POST', headers: {} },
      res,
      { verifyAdmin: denyVerify, storage, env: TEST_ENV }
    );
    assert.equal(res.statusCode, 401);
  }

  // Authenticated POST /connect sets unpartitioned SameSite=None; Secure; HttpOnly cookie & returns Meta Unified URL
  const connectRes = createMockRes();
  await handleInstagramRequest(
    'connect',
    { method: 'POST', headers: { authorization: 'Bearer valid-admin-id-token' } },
    connectRes,
    { verifyAdmin: allowVerify, storage, env: TEST_ENV }
  );
  assert.equal(connectRes.statusCode, 200);
  const setCookie = String(connectRes.headers['set-cookie'] || '');
  assert.ok(setCookie.includes(`${OAUTH_COOKIE_NAME}=`));
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('Secure'));
  assert.ok(setCookie.includes('SameSite=None'));
  assert.equal(setCookie.includes('Partitioned'), false);

  const connectBody = connectRes.body as { ok: boolean; authorizeUrl: string };
  assert.equal(connectBody.ok, true);
  const authUrl = new URL(connectBody.authorizeUrl);
  assert.equal(authUrl.searchParams.get('config_id'), DEFAULT_META_INSTAGRAM_CONFIG_ID);
  const stateParam = authUrl.searchParams.get('state') || '';
  const cookieMap = parseCookies(setCookie.split(';')[0]);
  const nonceValue = cookieMap[OAUTH_COOKIE_NAME];
  assert.ok(nonceValue && stateParam);

  // Invalid state on /callback returns 400 HTML (never 502/503/504)
  const badCallbackRes = createMockRes();
  await handleInstagramRequest(
    'callback',
    {
      method: 'GET',
      headers: { cookie: `${OAUTH_COOKIE_NAME}=${nonceValue}` },
      query: { code: 'TEST_CODE', state: 'bad_state' },
    },
    badCallbackRes,
    { verifyAdmin: allowVerify, storage, env: TEST_ENV }
  );
  assert.equal(badCallbackRes.statusCode, 400);
  assert.ok(badCallbackRes.text.includes('WB_INSTAGRAM_OAUTH_RESULT'));
  assert.ok(badCallbackRes.text.includes('"ok":false'));
});

test('disallows in-memory storage fallback in production and fails closed cleanly across endpoints', async () => {
  const prodNoDbEnv = {
    ...TEST_ENV,
    NODE_ENV: 'production',
    VERCEL: '1',
  };

  assert.throws(
    () => resolveInstagramStorageAdapter(prodNoDbEnv),
    (err: unknown) => err instanceof InstagramStorageConfigError && err.code === 'STORAGE_NOT_CONFIGURED'
  );

  await assert.rejects(
    resolveVerifiedInstagramStorageAdapter(prodNoDbEnv),
    (err: unknown) => err instanceof InstagramStorageConfigError && err.code === 'STORAGE_NOT_CONFIGURED'
  );

  // Non-production dev preview without DB still allows ephemeral memory mode
  const devStorage = resolveInstagramStorageAdapter({ NODE_ENV: 'development' });
  assert.equal(devStorage.mode, 'memory');

  const allowVerify = async () => ({
    ok: true as const,
    email: 'yogeshbkumbhar0.2@gmail.com',
    uid: 'admin-uid-1',
  });

  // Production status without persistent DB reports unconfigured honestly
  const statusRes = createMockRes();
  await handleInstagramRequest(
    'status',
    { method: 'GET', headers: { authorization: 'Bearer valid-admin-id-token' } },
    statusRes,
    { verifyAdmin: allowVerify, env: prodNoDbEnv }
  );
  assert.equal(statusRes.statusCode, 200);
  const statusBody = statusRes.body as Record<string, unknown>;
  assert.equal(statusBody.statusLabel, 'Not configured');
  assert.equal(statusBody.storageMode, 'unconfigured');
  assert.equal(statusBody.persistentStorageConfigured, false);
  assert.equal(statusBody.oauthConfigured, false);
  assert.equal(statusBody.autoPublishingEnabled, false);

  // Production connect/disconnect/callback without persistent DB MUST fail closed (500), never memory fallback
  const connectRes = createMockRes();
  await handleInstagramRequest(
    'connect',
    { method: 'POST', headers: { authorization: 'Bearer valid-admin-id-token' } },
    connectRes,
    { verifyAdmin: allowVerify, env: prodNoDbEnv }
  );
  assert.equal(connectRes.statusCode, 500);
  assert.equal((connectRes.body as { code?: string }).code, 'STORAGE_NOT_CONFIGURED');

  const disconnectRes = createMockRes();
  await handleInstagramRequest(
    'disconnect',
    { method: 'POST', headers: { authorization: 'Bearer valid-admin-id-token' } },
    disconnectRes,
    { verifyAdmin: allowVerify, env: prodNoDbEnv }
  );
  assert.equal(disconnectRes.statusCode, 500);
  assert.equal((disconnectRes.body as { code?: string }).code, 'STORAGE_NOT_CONFIGURED');

  const callbackRes = createMockRes();
  await handleInstagramRequest(
    'callback',
    {
      method: 'GET',
      headers: { cookie: `${OAUTH_COOKIE_NAME}=${'a'.repeat(64)}` },
      query: { code: 'TEST_CODE', state: 'b'.repeat(64) },
    },
    callbackRes,
    { verifyAdmin: allowVerify, env: prodNoDbEnv }
  );
  assert.equal(callbackRes.statusCode, 500);
  assert.ok(callbackRes.text.includes('STORAGE_NOT_CONFIGURED'));
});
