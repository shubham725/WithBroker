import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecretToken } from './instagramOAuth.ts';
import { createMemoryInstagramStorage } from './instagramStorage.ts';
import { createMemoryAnalyticsStorage, hashAttributionSession, syncInstagramAnalytics } from './instagramAnalytics.ts';
import { handleInstagramRequest } from './instagramHttpHandler.ts';

const TEST_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_CRON_SECRET = 'analytics-cron-secret-987654';

function makeEnv(extra?: Record<string, string | undefined>): Record<string, string | undefined> {
  return {
    META_APP_ID: '1501420784857085',
    META_APP_SECRET: 'test-meta-secret',
    META_INSTAGRAM_CONFIG_ID: '851853104689809',
    META_GRAPH_API_VERSION: 'v22.0',
    INSTAGRAM_TOKEN_ENCRYPTION_KEY: TEST_ENC_KEY,
    INSTAGRAM_ALLOWED_USERNAME: 'with_brokers',
    INSTAGRAM_SCHEDULER_SECRET: TEST_CRON_SECRET,
    INSTAGRAM_ANALYTICS_SYNC_ENABLED: 'false',
    APP_URL: 'https://www.withbrokers.in',
    ...extra,
  };
}

function makeMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  return {
    headers,
    getStatus: () => statusCode,
    getBody: () => body,
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
    send(payload: unknown) {
      body = payload;
      return this;
    },
  };
}

async function seedConnection(
  storage: ReturnType<typeof createMemoryInstagramStorage>,
  permissions: string[]
) {
  const env = makeEnv();
  await storage.saveConnection({
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken: encryptSecretToken('EAAG-analytics-token', env),
    tokenType: 'bearer',
    expiresAt: '2027-06-01T00:00:00.000Z',
    instagramAccountId: '17841400000000001',
    username: 'with_brokers',
    accountName: 'WithBroker',
    profilePictureUrl: null,
    followersCount: 1200,
    mediaCount: 14,
    accountType: 'BUSINESS',
    facebookPageId: 'page_1',
    facebookPageName: 'WithBroker Page',
    grantedPermissions: permissions,
    declinedPermissions: [],
    connectedByEmail: 'admin@withbrokers.in',
    connectedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-01T00:00:00.000Z',
    lastError: null,
  });
}

test('syncInstagramAnalytics flags missing insights permission cleanly', async () => {
  const igStorage = createMemoryInstagramStorage();
  const analyticsStorage = createMemoryAnalyticsStorage();
  await seedConnection(igStorage, ['instagram_basic', 'instagram_content_publish']);

  const res = await syncInstagramAnalytics({
    igStorage,
    analyticsStorage,
    env: makeEnv(),
    fetchImpl: async () => {
      throw new Error('Should not call Graph API when permission is missing');
    },
  });
  assert.equal(res.ok, false);
  assert.equal(res.permissionMissing, true);
  assert.equal(res.reconnectionRequired, true);
  assert.equal(res.run.status, 'permission_missing');
});

test('syncInstagramAnalytics uses v22+ views metric, NEVER queries deprecated impressions/plays, and keeps websiteClicks null', async () => {
  const igStorage = createMemoryInstagramStorage();
  const analyticsStorage = createMemoryAnalyticsStorage();
  await seedConnection(igStorage, ['instagram_basic', 'instagram_manage_insights']);

  const queriedUrls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    queriedUrls.push(url);
    assert.ok(!url.includes('impressions'), `Deprecated metric impressions queried in ${url}`);
    assert.ok(!url.includes('plays'), `Deprecated metric plays queried in ${url}`);

    if (url.includes('fields=followers_count')) {
      return new Response(JSON.stringify({ followers_count: 1250, follows_count: 120, media_count: 15 }), { status: 200 });
    }
    if (url.includes('/insights?metric=reach,views,accounts_engaged')) {
      return new Response(
        JSON.stringify({
          data: [
            { name: 'reach', total_value: { value: 3000 } },
            { name: 'views', total_value: { value: 7500 } },
            { name: 'total_interactions', total_value: { value: 210 } },
            { name: 'profile_views', total_value: { value: 140 } },
            { name: 'profile_links_taps', total_value: { value: 34 } },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes('/media?fields=')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'media_1',
              caption: '2BHK in Wakad',
              media_type: 'CAROUSEL_ALBUM',
              media_product_type: 'FEED',
              permalink: 'https://www.instagram.com/p/media1/',
              timestamp: '2026-12-10T10:00:00.000Z',
              like_count: 40,
              comments_count: 5,
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes('/media_1/insights?')) {
      return new Response(
        JSON.stringify({
          data: [
            { name: 'reach', values: [{ value: 1000 }] },
            { name: 'views', values: [{ value: 2100 }] },
            { name: 'saved', values: [{ value: 15 }] },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const result = await syncInstagramAnalytics({
    igStorage,
    analyticsStorage,
    env: makeEnv(),
    fetchImpl: fakeFetch,
    nowMs: Date.parse('2026-12-19T12:00:00.000Z'),
  });

  assert.equal(result.ok, true);
  assert.equal(result.run.status, 'completed');
  assert.equal(result.run.postsSynced, 1);

  const snaps = await analyticsStorage.listAccountSnapshots();
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].reach, 3000);
  assert.equal(snaps[0].views, 7500);
  assert.equal(snaps[0].followersCount, 1250);
  assert.equal(snaps[0].profileLinksTaps, 34);
  assert.equal(snaps[0].websiteClicks, null); // MUST remain null, never 0

  const media = await analyticsStorage.listMediaMetrics();
  assert.equal(media.length, 1);
  assert.equal(media[0].reach, 1000);
  assert.equal(media[0].views, 2100);
  assert.equal(media[0].shares, null); // unavailable stays null
  assert.equal(media[0].totalInteractions, 60); // 40 likes + 5 comments + 15 saves
  assert.equal(media[0].engagementRate, 6); // 60 / 1000 * 100

  // Second sync on same day deduplicates snapshot instead of creating duplicate row
  await syncInstagramAnalytics({
    igStorage,
    analyticsStorage,
    env: makeEnv(),
    fetchImpl: fakeFetch,
    nowMs: Date.parse('2026-12-19T14:00:00.000Z'),
  });
  assert.equal((await analyticsStorage.listAccountSnapshots()).length, 1);
  assert.ok(queriedUrls.length > 0);
});

test('syncInstagramAnalytics handles Meta rate limit (429 / code 4) gracefully', async () => {
  const igStorage = createMemoryInstagramStorage();
  const analyticsStorage = createMemoryAnalyticsStorage();
  await seedConnection(igStorage, ['instagram_business_manage_insights']);

  const res = await syncInstagramAnalytics({
    igStorage,
    analyticsStorage,
    env: makeEnv(),
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { code: 4, message: 'Application request limit reached' } }), {
        status: 429,
      }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.rateLimited, true);
  assert.equal(res.run.status, 'rate_limited');
});

test('analytics storage retention cleanup prunes 90d events/runs and 730d snapshots', async () => {
  const analyticsStorage = createMemoryAnalyticsStorage();
  const nowMs = Date.parse('2026-12-19T00:00:00.000Z');
  const oldEvIso = new Date(nowMs - 100 * 86_400_000).toISOString();
  const freshEvIso = new Date(nowMs - 5 * 86_400_000).toISOString();

  await analyticsStorage.recordAttributionEvent({
    id: 'old',
    eventType: 'website_visit',
    sessionHash: 'a',
    dedupeKey: 'k_old',
    utmSource: 'instagram',
    utmMedium: 'bio',
    utmCampaign: 'old_c',
    utmContent: null,
    listingCode: null,
    igMediaId: null,
    landingPath: '/',
    createdAt: oldEvIso,
  });
  await analyticsStorage.recordAttributionEvent({
    id: 'fresh',
    eventType: 'website_visit',
    sessionHash: 'b',
    dedupeKey: 'k_fresh',
    utmSource: 'instagram',
    utmMedium: 'bio',
    utmCampaign: 'fresh_c',
    utmContent: null,
    listingCode: null,
    igMediaId: null,
    landingPath: '/',
    createdAt: freshEvIso,
  });
  await analyticsStorage.recordSyncRun({
    id: 'r_old',
    triggerSource: 'manual_admin',
    startedAt: oldEvIso,
    finishedAt: oldEvIso,
    status: 'completed',
    accountSynced: true,
    postsSynced: 1,
    postsSkipped: 0,
    rateLimited: false,
    errorSummary: null,
  });
  await analyticsStorage.saveAccountSnapshot({
    id: 's_old',
    instagramAccountId: 'ig1',
    snapshotDate: '2024-01-01',
    periodWindow: 'days_28',
    followersCount: 100,
    followsCount: null,
    mediaCount: 1,
    reach: 500,
    views: 900,
    accountsEngaged: null,
    totalInteractions: null,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    profileViews: null,
    profileLinksTaps: null,
    websiteClicks: null,
    metricAvailability: {},
    apiVersion: 'v22.0',
    syncedAt: '2024-01-01T00:00:00.000Z',
  });

  const cleanup = await analyticsStorage.cleanupExpiredData(nowMs);
  assert.equal(cleanup.deletedEvents, 1);
  assert.equal(cleanup.deletedSyncRuns, 1);
  assert.equal(cleanup.deletedSnapshots, 1);
  assert.equal((await analyticsStorage.listAttributionEvents()).length, 1);
});

test('GET /api/instagram/analytics enforces sole-admin Firebase auth', async () => {
  const res = makeMockRes();
  await handleInstagramRequest(
    'analytics',
    { method: 'GET', headers: {} },
    res,
    {
      env: makeEnv(),
      storage: createMemoryInstagramStorage(),
      analyticsStorage: createMemoryAnalyticsStorage(),
      verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
    }
  );
  assert.equal(res.getStatus(), 401);
});

test('POST /api/instagram/analytics cron sync stays disabled by default', async () => {
  const res = makeMockRes();
  await handleInstagramRequest(
    'analytics',
    {
      method: 'POST',
      headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      body: { action: 'sync' },
    },
    res,
    {
      env: makeEnv({ INSTAGRAM_ANALYTICS_SYNC_ENABLED: 'false' }),
      storage: createMemoryInstagramStorage(),
      analyticsStorage: createMemoryAnalyticsStorage(),
      verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
    }
  );
  assert.equal(res.getStatus(), 200);
  assert.equal(res.getBody().status, 'disabled');
});

test('POST /api/instagram/attribution validates campaign, rejects forged enquiries, deduplicates, and stores zero raw IP', async () => {
  const analyticsStorage = createMemoryAnalyticsStorage();
  const deps = {
    env: makeEnv(),
    storage: createMemoryInstagramStorage(),
    analyticsStorage,
    verifyAdmin: async () => ({ ok: false as const, status: 401, error: 'Unauthorized' }),
  };

  // Reject forged enquiry_submitted from public endpoint
  const rForged = makeMockRes();
  await handleInstagramRequest(
    'attribution',
    { method: 'POST', headers: {}, body: { eventType: 'enquiry_submitted', sessionId: 'sess_12345678', utmSource: 'instagram', utmCampaign: 'bio' } },
    rForged,
    deps
  );
  assert.equal(rForged.getStatus(), 400);

  // Ignore non-Instagram visit
  const rOrganic = makeMockRes();
  await handleInstagramRequest(
    'attribution',
    { method: 'POST', headers: {}, body: { eventType: 'website_visit', sessionId: 'sess_12345678', utmSource: 'direct', utmCampaign: '' } },
    rOrganic,
    deps
  );
  assert.equal(rOrganic.getStatus(), 200);
  assert.equal(rOrganic.getBody().recorded, false);

  // Valid attribution event with IP header present — verify IP is NEVER stored
  const payload = {
    eventType: 'whatsapp_click',
    sessionId: 'sess_abcdef123456',
    utmSource: 'instagram',
    utmMedium: 'bio',
    utmCampaign: 'wakad_2bhk',
    listingCode: 'WB-555',
    landingPath: '/property/WB-555',
  };
  const r1 = makeMockRes();
  await handleInstagramRequest(
    'attribution',
    { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.42' }, body: payload },
    r1,
    deps
  );
  assert.equal(r1.getStatus(), 200);
  assert.equal(r1.getBody().recorded, true);

  // Duplicate submission deduped cleanly
  const r2 = makeMockRes();
  await handleInstagramRequest(
    'attribution',
    { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.42' }, body: payload },
    r2,
    deps
  );
  assert.equal(r2.getBody().recorded, false);

  const stored = await analyticsStorage.listAttributionEvents();
  assert.equal(stored.length, 1);
  assert.ok(!JSON.stringify(stored[0]).includes('203.0.113.42'));
  assert.equal(stored[0].sessionHash, hashAttributionSession(payload.sessionId));
});

test('PostgreSQL analytics schema and adapter persist poster_template_id and reel_template_id', async () => {
  const { readFileSync } = await import('node:fs');
  const migrationSql = readFileSync('migrations/008_instagram_analytics.sql', 'utf8');
  const analyticsSource = readFileSync('src/lib/instagramAnalytics.ts', 'utf8');

  assert.match(migrationSql, /poster_template_id\s+TEXT\s+NULL/i);
  assert.match(migrationSql, /reel_template_id\s+TEXT\s+NULL/i);
  assert.match(migrationSql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+poster_template_id/i);
  assert.match(migrationSql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+reel_template_id/i);
  assert.ok(analyticsSource.includes('poster_template_id = COALESCE(EXCLUDED.poster_template_id'));
  assert.ok(analyticsSource.includes('reel_template_id = COALESCE(EXCLUDED.reel_template_id'));
  assert.ok(analyticsSource.includes('posterTemplateId: r.poster_template_id ?? null'));
  assert.ok(analyticsSource.includes('reelTemplateId: r.reel_template_id ?? null'));
});

