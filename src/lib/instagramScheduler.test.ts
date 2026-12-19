import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { encryptSecretToken } from './instagramOAuth.ts';
import { createMemoryInstagramStorage, type StoredInstagramPost } from './instagramStorage.ts';
import { runScheduledInstagramPublisher } from './instagramScheduler.ts';
import { handleInstagramRequest } from './instagramHttpHandler.ts';
import { isR2ObjectProtectedByPost, isReelVideoEligibleForCleanup } from './r2Storage.ts';

const TEST_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_CRON_SECRET = 'super-secret-cron-token-123456';

function createBaseEnv(extra?: Record<string, string | undefined>): Record<string, string | undefined> {
  return {
    META_APP_ID: '123456789',
    META_APP_SECRET: 'meta-secret-xyz',
    META_GRAPH_API_VERSION: 'v22.0',
    INSTAGRAM_TOKEN_ENCRYPTION_KEY: TEST_ENC_KEY,
    INSTAGRAM_ALLOWED_USERNAME: 'with_brokers',
    INSTAGRAM_SCHEDULER_ENABLED: 'true',
    INSTAGRAM_SCHEDULER_SECRET: TEST_CRON_SECRET,
    APP_URL: 'https://www.withbrokers.in',
    ...extra,
  };
}

function makeMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  return {
    headers,
    getStatus: () => statusCode,
    getBody: () => body as any,
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    },
    status: function (code: number) {
      statusCode = code;
      return this;
    },
    json: function (payload: unknown) {
      body = payload;
      return this;
    },
    send: function (payload: unknown) {
      body = payload;
      return this;
    },
  };
}

function makeValidJpegBuffer(): Buffer {
  // Valid minimal SOF0 JPEG header (1080x1350) accepted by validatePosterJpegBuffer
  const buf = Buffer.alloc(64);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xc0; // SOF0
  buf.writeUInt16BE(11, 4);
  buf[6] = 8; // precision
  buf.writeUInt16BE(1350, 7); // height
  buf.writeUInt16BE(1080, 9); // width
  buf[11] = 3;
  buf[buf.length - 2] = 0xff;
  buf[buf.length - 1] = 0xd9;
  return buf;
}

async function seedConnectedAccount(
  storage: ReturnType<typeof createMemoryInstagramStorage>,
  overrides?: { expiresAt?: string | null; username?: string; grantedPermissions?: string[] }
) {
  const env = createBaseEnv();
  await storage.saveConnection({
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken: encryptSecretToken('EAAG-test-token', env),
    tokenType: 'bearer',
    expiresAt: overrides?.expiresAt ?? '2027-06-01T00:00:00.000Z',
    instagramAccountId: '17841400000000001',
    username: overrides?.username ?? 'with_brokers',
    accountName: 'WithBroker',
    profilePictureUrl: null,
    followersCount: 1000,
    mediaCount: 10,
    accountType: 'BUSINESS',
    facebookPageId: 'page_1',
    facebookPageName: 'WithBroker Page',
    grantedPermissions: overrides?.grantedPermissions ?? ['instagram_basic', 'instagram_content_publish'],
    declinedPermissions: [],
    connectedByEmail: 'admin@withbrokers.in',
    connectedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    lastVerifiedAt: '2026-12-01T00:00:00.000Z',
    lastError: null,
  });
}

function makeScheduledSinglePost(overrides?: Partial<StoredInstagramPost>): StoredInstagramPost {
  return {
    id: overrides?.id ?? 'igpost_sched_1',
    idempotencyKey: overrides?.idempotencyKey ?? `idem_${crypto.randomUUID().slice(0, 12)}`,
    listingKind: 'property',
    listingCode: 'WB-1001',
    listingTitle: '2BHK Flat in Baner',
    locality: 'Baner',
    monthlyRent: 28000,
    deposit: 60000,
    propertyType: '2BHK',
    posterId: 'poster_1',
    posterUrl: 'https://www.withbrokers.in/api/instagram/poster/poster_1.jpg',
    posterTheme: 'purple',
    posterAspect: '4:5',
    posterHeadline: '2BHK in Baner',
    posterSubheadline: 'Semi-Furnished · Immediate',
    posterBadgeText: 'VERIFIED',
    postType: 'single',
    sourceImageUrl: 'https://www.withbrokers.in/sample.jpg',
    caption: 'Verified 2BHK rental flat in Baner, Pune.',
    hashtags: ['#PuneRentals', '#Baner'],
    fullCaption: 'Verified 2BHK rental flat in Baner, Pune.\n\n#PuneRentals #Baner',
    status: 'scheduled',
    instagramAccountId: null,
    instagramUsername: null,
    igContainerId: null,
    igMediaId: null,
    permalink: null,
    failureCode: null,
    failureReason: null,
    retrySafe: true,
    scheduledFor: '2026-12-20T10:00:00.000Z',
    publishedAt: null,
    listingSnapshot: {
      listingKind: 'property',
      listingCode: 'WB-1001',
      listingTitle: '2BHK Flat in Baner',
      locality: 'Baner',
      monthlyRent: 28000,
      deposit: 60000,
      propertyType: '2BHK',
      availabilityStatus: 'Available',
      capturedAt: '2026-12-19T10:00:00.000Z',
    },
    scheduledTimezone: 'Asia/Kolkata',
    createdBy: 'admin@withbrokers.in',
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

test('scheduler stays disabled by default when INSTAGRAM_SCHEDULER_ENABLED is not true', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.upsertPost(makeScheduledSinglePost());
  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv({ INSTAGRAM_SCHEDULER_ENABLED: 'false' }),
    nowMs: Date.parse('2026-12-20T10:15:00.000Z'),
  });
  assert.equal(result.ok, true);
  assert.equal(result.disabled, true);
  assert.equal(result.run.status, 'disabled');
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.status, 'scheduled');
});

test('scheduler-run endpoint enforces cron secret authentication', async () => {
  const storage = createMemoryInstagramStorage();
  const env = createBaseEnv({ INSTAGRAM_SCHEDULER_ENABLED: 'false' });

  const unauthRes = makeMockRes();
  await handleInstagramRequest(
    'scheduler-run',
    { method: 'POST', headers: { authorization: 'Bearer wrong-secret' } },
    unauthRes,
    {
      storage,
      env,
      verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
    }
  );
  assert.equal(unauthRes.getStatus(), 401);

  const authRes = makeMockRes();
  await handleInstagramRequest(
    'scheduler-run',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
        'x-scheduler-source': 'github_actions',
      },
    },
    authRes,
    { storage, env }
  );
  assert.equal(authRes.getStatus(), 200);
  assert.equal(authRes.getBody().disabled, true);
  assert.equal(authRes.getBody().run.triggerSource, 'github_actions');
});

test('concurrent claimDueScheduledPosts prevents duplicate claiming of the same job', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.upsertPost(makeScheduledSinglePost());
  const nowIso = '2026-12-20T10:05:00.000Z';

  const [workerA, workerB] = await Promise.all([
    storage.claimDueScheduledPosts({ nowIso, leaseMs: 600_000, workerId: 'worker-A', limit: 5 }),
    storage.claimDueScheduledPosts({ nowIso, leaseMs: 600_000, workerId: 'worker-B', limit: 5 }),
  ]);

  assert.equal(workerA.length + workerB.length, 1);
});

test('expired Meta access token pauses due scheduled posts and creates an admin alert', async () => {
  const storage = createMemoryInstagramStorage();
  await seedConnectedAccount(storage, { expiresAt: '2026-12-19T00:00:00.000Z' });
  await storage.upsertPost(makeScheduledSinglePost());

  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv(),
    nowMs: Date.parse('2026-12-20T10:15:00.000Z'),
  });

  assert.equal(result.ok, false);
  assert.equal(result.run.pausedCount, 1);
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.status, 'failed');
  assert.equal(post?.failureCode, 'TOKEN_EXPIRED');
  assert.equal(post?.retrySafe, false);
  const alerts = await storage.listSchedulerAlerts();
  assert.equal(alerts.length >= 1, true);
  assert.equal(alerts[0].code, 'TOKEN_EXPIRED');
});

test('unavailable or rent-changed listing pauses post without calling Meta API', async () => {
  const storage = createMemoryInstagramStorage();
  await seedConnectedAccount(storage);
  await storage.savePoster({
    id: 'poster_1',
    listingCode: 'WB-1001',
    contentType: 'image/jpeg',
    bytes: makeValidJpegBuffer(),
    width: 1080,
    height: 1350,
    sizeBytes: 64,
    sha256: 'abc',
    createdBy: 'admin@withbrokers.in',
    createdAt: '2026-12-19T00:00:00.000Z',
  });
  await storage.upsertPost(makeScheduledSinglePost());

  let metaCalled = false;
  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv(),
    nowMs: Date.parse('2026-12-20T10:15:00.000Z'),
    resolveLiveListing: async () => ({
      available: false,
      availabilityStatus: 'Rented',
    }),
    fetchImpl: (async () => {
      metaCalled = true;
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(metaCalled, false);
  assert.equal(result.run.pausedCount, 1);
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.status, 'failed');
  assert.equal(post?.failureCode, 'LISTING_UNAVAILABLE');
});

test('missing poster media pauses scheduled post safely', async () => {
  const storage = createMemoryInstagramStorage();
  await seedConnectedAccount(storage);
  await storage.upsertPost(makeScheduledSinglePost({ posterId: 'poster_missing' }));

  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv(),
    nowMs: Date.parse('2026-12-20T10:15:00.000Z'),
    resolveLiveListing: async () => ({
      available: true,
      availabilityStatus: 'Available',
      locality: 'Baner',
      monthlyRent: 28000,
      propertyType: '2BHK',
    }),
  });

  assert.equal(result.run.pausedCount, 1);
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.failureCode, 'MISSING_POSTER_MEDIA');
});

test('uncertain Meta publish outcome is NEVER auto-retried', async () => {
  const storage = createMemoryInstagramStorage();
  await seedConnectedAccount(storage);
  await storage.savePoster({
    id: 'poster_1',
    listingCode: 'WB-1001',
    contentType: 'image/jpeg',
    bytes: makeValidJpegBuffer(),
    width: 1080,
    height: 1350,
    sizeBytes: 64,
    sha256: 'abc',
    createdBy: 'admin@withbrokers.in',
    createdAt: '2026-12-19T00:00:00.000Z',
  });
  await storage.upsertPost(makeScheduledSinglePost());

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/me/permissions')) {
      return new Response(
        JSON.stringify({
          data: [
            { permission: 'instagram_basic', status: 'granted' },
            { permission: 'instagram_content_publish', status: 'granted' },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes('content_publishing_limit')) {
      return new Response(
        JSON.stringify({ data: [{ quota_usage: 0, config: { quota_total: 100 } }] }),
        { status: 200 }
      );
    }
    if (url.endsWith('/media')) {
      return new Response(JSON.stringify({ id: 'cont_123' }), { status: 200 });
    }
    if (url.includes('/cont_123?')) {
      return new Response(JSON.stringify({ status_code: 'FINISHED' }), { status: 200 });
    }
    if (url.endsWith('/media_publish')) {
      throw new Error('Network socket hang up during media_publish');
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv(),
    nowMs: Date.parse('2026-12-20T10:15:00.000Z'),
    containerPollDelayMs: 1,
    maxContainerPolls: 2,
    resolveLiveListing: async () => ({
      available: true,
      availabilityStatus: 'Available',
      locality: 'Baner',
      monthlyRent: 28000,
      propertyType: '2BHK',
    }),
    fetchImpl: mockFetch,
  });

  assert.equal(result.run.failedCount, 1);
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.status, 'failed');
  assert.equal(post?.retrySafe, false);
  assert.equal(post?.nextRetryAt, null);
});

test('transient pre-publish error schedules bounded exponential backoff retry', async () => {
  const storage = createMemoryInstagramStorage();
  await seedConnectedAccount(storage);
  await storage.savePoster({
    id: 'poster_1',
    listingCode: 'WB-1001',
    contentType: 'image/jpeg',
    bytes: makeValidJpegBuffer(),
    width: 1080,
    height: 1350,
    sizeBytes: 64,
    sha256: 'abc',
    createdBy: 'admin@withbrokers.in',
    createdAt: '2026-12-19T00:00:00.000Z',
  });
  await storage.upsertPost(makeScheduledSinglePost());

  const nowMs = Date.parse('2026-12-20T10:15:00.000Z');
  const result = await runScheduledInstagramPublisher({
    storage,
    env: createBaseEnv(),
    nowMs,
    resolveLiveListing: async () => {
      throw new Error('Temporary Firestore network error');
    },
  });

  assert.equal(result.run.skippedCount, 1);
  const post = await storage.getPost('igpost_sched_1');
  assert.equal(post?.status, 'scheduled');
  assert.equal(post?.nextRetryAt, '2026-12-20T10:30:00.000Z');
});

test('R2 cleanup strictly protects scheduled and processing Reel videos', () => {
  const scheduledReel = makeScheduledSinglePost({
    postType: 'reel',
    status: 'scheduled',
    reelConfig: {
      templateId: 'royal_purple',
      durationSec: 15,
      fps: 30,
      transitionSpeed: 'normal',
      transitionStyle: 'slide',
      musicTrackId: 'none',
      musicVolume: 0,
      muted: true,
      openingHook: 'New Listing',
      ctaText: 'DM now',
      selectedPhotos: ['https://example.com/1.jpg'],
      showSafeZones: false,
      width: 1080,
      height: 1920,
      r2ObjectKey: 'reels/temp/2026-12/wb-1001-abcdef123456-uuid1.mp4',
      publicVideoUrl: 'https://media.withbrokers.in/reels/temp/2026-12/wb-1001-abcdef123456-uuid1.mp4',
    },
  });
  const processingReel = { ...scheduledReel, status: 'processing' as const };
  const key = scheduledReel.reelConfig!.r2ObjectKey!;

  assert.equal(isReelVideoEligibleForCleanup(scheduledReel, Date.now() + 99 * 3600_000, 24), false);
  assert.equal(isReelVideoEligibleForCleanup(processingReel, Date.now() + 99 * 3600_000, 24), false);
  assert.equal(isR2ObjectProtectedByPost([scheduledReel], key).protected, true);
  assert.equal(isR2ObjectProtectedByPost([processingReel], key).protected, true);
});

test('schedule API blocks Reel scheduling when R2 is unconfigured and allows cancel/reschedule', async () => {
  const storage = createMemoryInstagramStorage();
  const env = createBaseEnv({ INSTAGRAM_SCHEDULER_ENABLED: 'false' });
  const verifyAdmin = async () => ({ ok: true as const, email: 'admin@withbrokers.in', uid: 'u1' });

  await storage.upsertPost(
    makeScheduledSinglePost({
      id: 'reel_no_r2',
      postType: 'reel',
      status: 'draft',
      scheduledFor: null,
      reelConfig: {
        templateId: 'royal_purple',
        durationSec: 15,
        fps: 30,
        transitionSpeed: 'normal',
        transitionStyle: 'slide',
        musicTrackId: 'none',
        musicVolume: 0,
        muted: true,
        openingHook: 'Hook',
        ctaText: 'CTA',
        selectedPhotos: ['https://example.com/1.jpg'],
        showSafeZones: false,
        width: 1080,
        height: 1920,
        publicVideoUrl: null,
      },
    })
  );

  const futureIso = new Date(Date.now() + 4 * 3600_000).toISOString();
  const reelRes = makeMockRes();
  await handleInstagramRequest(
    'schedule',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ok' },
      body: { action: 'schedule', postId: 'reel_no_r2', scheduledFor: futureIso },
    },
    reelRes,
    { storage, env, verifyAdmin }
  );
  assert.equal(reelRes.getStatus(), 400);
  assert.equal(reelRes.getBody().code, 'REEL_HOSTING_REQUIRED');

  await storage.savePoster({
    id: 'poster_ok',
    listingCode: 'WB-1001',
    contentType: 'image/jpeg',
    bytes: makeValidJpegBuffer(),
    width: 1080,
    height: 1350,
    sizeBytes: 64,
    sha256: 'abc2',
    createdBy: 'admin@withbrokers.in',
    createdAt: new Date().toISOString(),
  });
  await storage.upsertPost(
    makeScheduledSinglePost({ id: 'single_ok', status: 'draft', scheduledFor: null, posterId: 'poster_ok' })
  );

  const schedRes = makeMockRes();
  await handleInstagramRequest(
    'schedule',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ok' },
      body: { action: 'schedule', postId: 'single_ok', scheduledFor: futureIso },
    },
    schedRes,
    { storage, env, verifyAdmin }
  );
  assert.equal(schedRes.getStatus(), 200);
  assert.equal(schedRes.getBody().post.status, 'scheduled');
  assert.equal(schedRes.getBody().schedulerEnabled, false);

  const cancelRes = makeMockRes();
  await handleInstagramRequest(
    'schedule',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ok' },
      body: { action: 'cancel', postId: 'single_ok', reason: 'Admin paused' },
    },
    cancelRes,
    { storage, env, verifyAdmin }
  );
  assert.equal(cancelRes.getStatus(), 200);
  assert.equal(cancelRes.getBody().post.status, 'cancelled');
});

test('pruneSchedulerLogs removes runs and alerts older than 90 days and keeps recent records', async () => {
  const storage = createMemoryInstagramStorage();
  const oldIso = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
  const freshIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

  await storage.recordSchedulerRun({
    id: 'run_old',
    triggerSource: 'cron',
    startedAt: oldIso,
    finishedAt: oldIso,
    status: 'completed',
    dueCount: 0,
    claimedCount: 0,
    publishedCount: 0,
    pausedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    errorSummary: null,
    details: [],
  });
  await storage.recordSchedulerRun({
    id: 'run_fresh',
    triggerSource: 'cron',
    startedAt: freshIso,
    finishedAt: freshIso,
    status: 'completed',
    dueCount: 0,
    claimedCount: 0,
    publishedCount: 0,
    pausedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    errorSummary: null,
    details: [],
  });
  await storage.addSchedulerAlert({
    id: 'alert_old',
    postId: null,
    listingCode: null,
    severity: 'warning',
    code: 'OLD_TEST',
    message: 'Old alert',
    createdAt: oldIso,
    acknowledgedAt: null,
    acknowledgedBy: null,
  });
  await storage.addSchedulerAlert({
    id: 'alert_fresh',
    postId: null,
    listingCode: null,
    severity: 'info',
    code: 'FRESH_TEST',
    message: 'Fresh alert',
    createdAt: freshIso,
    acknowledgedAt: null,
    acknowledgedBy: null,
  });

  const pruned = await storage.pruneSchedulerLogs(90);
  assert.equal(pruned.runsDeleted, 1);
  assert.equal(pruned.alertsDeleted, 1);

  const runs = await storage.listSchedulerRuns(10);
  const alerts = await storage.listSchedulerAlerts(10);
  assert.deepEqual(
    runs.map((r) => r.id),
    ['run_fresh']
  );
  assert.deepEqual(
    alerts.map((a) => a.id),
    ['alert_fresh']
  );
});

