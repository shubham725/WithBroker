import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildR2PublicHttpsUrl,
  buildR2PublicStatus,
  buildSafeReelObjectKey,
  cleanupExpiredR2Reels,
  DEFAULT_R2_MAX_FILE_BYTES,
  DEFAULT_R2_MAX_MONTHLY_UPLOADS,
  DEFAULT_R2_MAX_STORAGE_BYTES,
  getR2Config,
  hasMp4FtypSignature,
  isR2ObjectProtectedByPost,
  isReelVideoEligibleForCleanup,
  signR2PresignedPutUrl,
  validateR2ObjectKeyOwnership,
  verifyUploadedR2Object,
} from './r2Storage.ts';
import { createMemoryInstagramStorage, type StoredInstagramPost } from './instagramStorage.ts';
import { encryptSecretToken } from './instagramOAuth.ts';
import { handleInstagramRequest } from './instagramHttpHandler.ts';
import { isValidReelObjectKeySyntax, sanitizeReelConfig } from '../utils/instagramReels.ts';

const TEST_ENV = {
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_ACCESS_KEY_ID: 'test-r2-access-key-id-999',
  R2_SECRET_ACCESS_KEY: 'super-secret-r2-key-never-expose-xyz',
  R2_BUCKET_NAME: 'withbroker-reels-temp',
  R2_PUBLIC_BASE_URL: 'https://media.withbrokers.in',
  R2_KEY_PREFIX: 'reels/temp/',
  R2_RETENTION_HOURS: '24',
  R2_MAX_FILE_BYTES: String(DEFAULT_R2_MAX_FILE_BYTES),
  R2_MAX_STORAGE_BYTES: String(DEFAULT_R2_MAX_STORAGE_BYTES),
  R2_MAX_MONTHLY_UPLOADS: String(DEFAULT_R2_MAX_MONTHLY_UPLOADS),
  INSTAGRAM_TOKEN_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  INSTAGRAM_ALLOWED_USERNAME: 'with_brokers',
  META_APP_ID: '1234567890',
  META_APP_SECRET: 'meta-secret-never-expose-abc',
};

const ADMIN_EMAIL = 'admin@withbrokers.in';
const OTHER_EMAIL = 'other-user@example.com';

function createValidMp4Header(): Buffer {
  // Standard ISO BMFF header: 4-byte size + 'ftyp' + 'isom'
  const buf = Buffer.alloc(16);
  buf.writeUInt32BE(24, 0);
  buf.write('ftypisom', 4, 'ascii');
  buf.writeUInt32BE(512, 12);
  return buf;
}

function makeReelPost(overrides: Partial<StoredInstagramPost> = {}): StoredInstagramPost {
  const nowIso = new Date().toISOString();
  const key = buildSafeReelObjectKey({
    prefix: TEST_ENV.R2_KEY_PREFIX,
    ownerEmail: ADMIN_EMAIL,
    listingCode: 'WB-101',
    randomId: '11111111-2222-3333-4444-555555555555',
  });
  return {
    id: `post-${Math.random().toString(36).slice(2, 10)}`,
    idempotencyKey: `idem-${Math.random().toString(36).slice(2, 12)}`,
    listingKind: 'property',
    listingCode: 'WB-101',
    listingTitle: '2BHK Flat in Baner',
    locality: 'Baner',
    monthlyRent: 28000,
    deposit: 60000,
    propertyType: '2BHK',
    posterId: null,
    posterUrl: `https://media.withbrokers.in/${key}`,
    posterTheme: 'purple',
    posterAspect: '4:5',
    posterHeadline: 'Verified 2BHK in Baner',
    posterSubheadline: 'Baner',
    posterBadgeText: 'REEL',
    posterDesign: null,
    postType: 'reel',
    carouselConfig: null,
    reelConfig: sanitizeReelConfig({
      templateId: 'royal_purple',
      durationSec: 15,
      r2ObjectKey: key,
      r2UploadedAt: nowIso,
      r2FileSizeBytes: 8_200_000,
      publicVideoUrl: `https://media.withbrokers.in/${key}`,
    }),
    sourceImageUrl: 'https://www.withbrokers.in/logo.png',
    caption: 'Verified 2BHK flat in Baner, Pune.',
    hashtags: ['#PuneRentals', '#Baner'],
    fullCaption: 'Verified 2BHK flat in Baner, Pune.\n\n#PuneRentals #Baner',
    status: 'published',
    instagramAccountId: 'ig-123456',
    instagramUsername: '@with_brokers',
    igContainerId: 'container-1',
    igMediaId: 'media-1',
    permalink: 'https://www.instagram.com/reel/ABC123/',
    failureCode: null,
    failureReason: null,
    retrySafe: false,
    scheduledFor: null,
    publishedAt: nowIso,
    createdBy: ADMIN_EMAIL,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

function makeMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: any = null;
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return res;
    },
    send(body: unknown) {
      jsonBody = body;
      return res;
    },
  };
  return {
    res,
    getStatus: () => statusCode,
    getJson: () => jsonBody,
    getHeaders: () => headers,
  };
}

test('R2 config validates safely and blocks private/HTTP public URLs', () => {
  const ok = getR2Config(TEST_ENV);
  assert.equal(ok.configured, true);
  assert.equal(ok.missingVars.length, 0);
  assert.equal(ok.maxStorageBytes, DEFAULT_R2_MAX_STORAGE_BYTES);
  assert.equal(ok.maxMonthlyUploads, DEFAULT_R2_MAX_MONTHLY_UPLOADS);

  const missing = getR2Config({});
  assert.equal(missing.configured, false);
  assert.ok(missing.missingVars.includes('R2_ACCOUNT_ID'));
  assert.ok(missing.missingVars.includes('R2_SECRET_ACCESS_KEY'));

  const insecureUrl = getR2Config({ ...TEST_ENV, R2_PUBLIC_BASE_URL: 'http://media.withbrokers.in' });
  assert.equal(insecureUrl.configured, false);
  assert.ok(insecureUrl.missingVars.includes('R2_PUBLIC_BASE_URL'));

  const localhostUrl = getR2Config({ ...TEST_ENV, R2_PUBLIC_BASE_URL: 'https://localhost:8443' });
  assert.equal(localhostUrl.configured, false);
});

test('R2 object key generation and ownership checks prevent traversal and cross-user access', () => {
  const key = buildSafeReelObjectKey({
    prefix: 'reels/temp/',
    ownerEmail: ADMIN_EMAIL,
    listingCode: '../WB 101/../../etc',
    nowMs: Date.UTC(2026, 11, 19),
    randomId: 'aaaa1111-bbbb-2222-cccc-333333333333',
  });
  assert.ok(key.startsWith('reels/temp/2026-12/'));
  assert.ok(key.endsWith('.mp4'));
  assert.ok(!key.includes('..'));
  assert.equal(isValidReelObjectKeySyntax(key), true);

  assert.equal(
    validateR2ObjectKeyOwnership({ objectKey: key, prefix: 'reels/temp/', ownerEmail: ADMIN_EMAIL }).valid,
    true
  );
  assert.equal(
    validateR2ObjectKeyOwnership({ objectKey: key, prefix: 'reels/temp/', ownerEmail: OTHER_EMAIL }).valid,
    false
  );
  assert.equal(
    validateR2ObjectKeyOwnership({ objectKey: 'other/prefix/file.mp4', prefix: 'reels/temp/', ownerEmail: ADMIN_EMAIL }).valid,
    false
  );
  assert.equal(
    validateR2ObjectKeyOwnership({ objectKey: 'reels/temp/../secret.mp4', prefix: 'reels/temp/', ownerEmail: ADMIN_EMAIL }).valid,
    false
  );
  assert.equal(
    validateR2ObjectKeyOwnership({ objectKey: 'reels/temp/file.exe', prefix: 'reels/temp/', ownerEmail: ADMIN_EMAIL }).valid,
    false
  );
});

test('SigV4 presigned PUT URL is short-lived, HTTPS, content-type signed, and never leaks secrets', () => {
  const config = getR2Config(TEST_ENV);
  const key = buildSafeReelObjectKey({
    prefix: config.keyPrefix,
    ownerEmail: ADMIN_EMAIL,
    listingCode: 'WB-202',
  });
  const signed = signR2PresignedPutUrl({
    config,
    objectKey: key,
    contentType: 'video/mp4',
    expiresInSec: 99999, // must clamp to 900s max
    now: new Date('2026-12-19T10:00:00.000Z'),
  });

  const parsed = new URL(signed.uploadUrl);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.hostname, `${TEST_ENV.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host');
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '900');
  assert.ok(parsed.searchParams.get('X-Amz-Signature')?.match(/^[a-f0-9]{64}$/));
  assert.equal(signed.uploadUrl.includes(TEST_ENV.R2_SECRET_ACCESS_KEY), false);

  const publicUrl = buildR2PublicHttpsUrl(config, key);
  assert.ok(publicUrl.startsWith('https://media.withbrokers.in/reels/temp/'));
  assert.equal(publicUrl.includes('X-Amz-Signature'), false);
});

test('Post-upload verification checks MIME, size, and MP4 ftyp magic bytes and auto-deletes invalid uploads', async () => {
  const config = getR2Config(TEST_ENV);
  const key = buildSafeReelObjectKey({ prefix: config.keyPrefix, ownerEmail: ADMIN_EMAIL, listingCode: 'WB-303' });
  const validMp4 = createValidMp4Header();
  assert.equal(hasMp4FtypSignature(validMp4), true);
  assert.equal(hasMp4FtypSignature(Buffer.from('not-an-mp4-video-file')), false);

  // Valid upload passes
  const validFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': String(8 * 1024 * 1024) },
      });
    }
    return new Response(new Uint8Array(validMp4), { status: 206 });
  }) as typeof fetch;

  const okRes = await verifyUploadedR2Object({ config, objectKey: key, fetchImpl: validFetch });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.contentType, 'video/mp4');

  // Corrupt/fake upload triggers automatic DELETE
  let deleted = false;
  const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': String(500_000) },
      });
    }
    if (init?.method === 'DELETE') {
      deleted = true;
      return new Response(null, { status: 204 });
    }
    return new Response(Buffer.from('<html>not a video file</html>'), { status: 206 });
  }) as typeof fetch;

  const badRes = await verifyUploadedR2Object({ config, objectKey: key, fetchImpl: fakeFetch });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.deletedInvalid, true);
  assert.equal(deleted, true);
});

test('Cleanup policy deletes only confirmed expired Reels and strictly preserves active, recent, and uncertain videos', async () => {
  const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
  const oldIso = new Date(nowMs - 30 * 3600_000).toISOString(); // 30h ago (> 24h retention)
  const recentIso = new Date(nowMs - 4 * 3600_000).toISOString(); // 4h ago (< 24h retention)

  const expiredPublished = makeReelPost({ id: 'p-expired', status: 'published', publishedAt: oldIso });
  const recentPublished = makeReelPost({ id: 'p-recent', status: 'published', publishedAt: recentIso });
  const activePublishing = makeReelPost({ id: 'p-active', status: 'publishing', publishedAt: null });
  const draftPost = makeReelPost({ id: 'p-draft', status: 'draft', publishedAt: null });
  const uncertainPost = makeReelPost({
    id: 'p-uncertain',
    status: 'failed',
    retrySafe: false,
    failureCode: 'REEL_PUBLISH_OUTCOME_UNCERTAIN',
    publishedAt: null,
    updatedAt: oldIso,
  });
  const retrySafeFailedExpired = makeReelPost({
    id: 'p-failed-safe',
    status: 'failed',
    retrySafe: true,
    failureCode: 'REEL_CONTAINER_ERROR',
    publishedAt: null,
    updatedAt: oldIso,
  });

  // Give each a distinct owner-scoped key
  [
    expiredPublished,
    recentPublished,
    activePublishing,
    draftPost,
    uncertainPost,
    retrySafeFailedExpired,
  ].forEach((p, idx) => {
    const k = buildSafeReelObjectKey({
      prefix: TEST_ENV.R2_KEY_PREFIX,
      ownerEmail: ADMIN_EMAIL,
      listingCode: `WB-${idx}`,
      randomId: `00000000-0000-0000-0000-00000000000${idx}`,
    });
    p.reelConfig = { ...(p.reelConfig!), r2ObjectKey: k, publicVideoUrl: `https://media.withbrokers.in/${k}` };
  });

  assert.equal(isReelVideoEligibleForCleanup(expiredPublished, nowMs, 24), true);
  assert.equal(isReelVideoEligibleForCleanup(retrySafeFailedExpired, nowMs, 24), true);
  assert.equal(isReelVideoEligibleForCleanup(recentPublished, nowMs, 24), false);
  assert.equal(isReelVideoEligibleForCleanup(activePublishing, nowMs, 24), false);
  assert.equal(isReelVideoEligibleForCleanup(draftPost, nowMs, 24), false);
  assert.equal(isReelVideoEligibleForCleanup(uncertainPost, nowMs, 24), false);

  const storage = createMemoryInstagramStorage();
  for (const p of [
    expiredPublished,
    recentPublished,
    activePublishing,
    draftPost,
    uncertainPost,
    retrySafeFailedExpired,
  ]) {
    await storage.upsertPost(p);
  }

  const deletedUrls: string[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'DELETE') {
      deletedUrls.push(String(url));
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  const summary = await cleanupExpiredR2Reels({
    config: getR2Config(TEST_ENV),
    storage,
    ownerEmail: ADMIN_EMAIL,
    nowMs,
    fetchImpl,
  });

  assert.equal(summary.deletedCount, 2);
  assert.equal(summary.skippedCount, 4);
  assert.equal(deletedUrls.length, 2);
  assert.ok((await storage.getPost('p-expired'))?.reelConfig?.r2CleanedUpAt);
  assert.equal((await storage.getPost('p-uncertain'))?.reelConfig?.r2CleanedUpAt ?? null, null);
  assert.equal((await storage.getPost('p-active'))?.reelConfig?.r2CleanedUpAt ?? null, null);

  // Manual delete protection guard
  const prot = isR2ObjectProtectedByPost(
    await storage.listPosts(),
    uncertainPost.reelConfig!.r2ObjectKey!,
    nowMs,
    24
  );
  assert.equal(prot.protected, true);
});

test('HTTP handler enforces auth, caps, zero secret leakage, ownership, delete protection, and end-to-end presign→verify→publish', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection({
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken: encryptSecretToken('EAAG-MOCK-META-TOKEN', TEST_ENV),
    tokenType: 'bearer',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    instagramAccountId: 'ig-999',
    username: 'with_brokers',
    accountName: 'WithBroker',
    profilePictureUrl: null,
    followersCount: 100,
    mediaCount: 10,
    accountType: 'BUSINESS',
    facebookPageId: null,
    facebookPageName: null,
    grantedPermissions: ['instagram_basic', 'instagram_content_publish'],
    declinedPermissions: [],
    connectedByEmail: ADMIN_EMAIL,
    connectedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastVerifiedAt: new Date().toISOString(),
    lastError: null,
  });

  const validMp4 = createValidMp4Header();
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('r2.cloudflarestorage.com')) {
      if (u.includes('list-type=2')) {
        return new Response('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>', {
          status: 200,
        });
      }
      if (init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'video/mp4', 'content-length': String(8_200_000) },
        });
      }
      if (init?.method === 'GET') {
        return new Response(new Uint8Array(validMp4), { status: 206 });
      }
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
    }
    if (u.includes('/me/permissions')) {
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
    if (u.includes('/content_publishing_limit')) {
      return new Response(JSON.stringify({ data: [{ quota_usage: 1, config: { quota_total: 25 } }] }), {
        status: 200,
      });
    }
    if (u.includes('/ig-999/media') && !u.includes('media_publish')) {
      return new Response(JSON.stringify({ id: 'reel-ctr-123' }), { status: 200 });
    }
    if (u.includes('/reel-ctr-123')) {
      return new Response(JSON.stringify({ status_code: 'FINISHED' }), { status: 200 });
    }
    if (u.includes('/ig-999/media_publish')) {
      return new Response(JSON.stringify({ id: 'ig-media-reel-999' }), { status: 200 });
    }
    if (u.includes('/ig-media-reel-999')) {
      return new Response(JSON.stringify({ permalink: 'https://www.instagram.com/reel/TEST/' }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  // 1. Unauthenticated blocked
  const unauth = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'GET', headers: {} },
    unauth.res,
    {
      verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
      storage,
      env: TEST_ENV,
      fetchImpl: mockFetch,
    }
  );
  assert.equal(unauth.getStatus(), 401);

  const okAdmin = async () => ({ ok: true as const, uid: 'u1', email: ADMIN_EMAIL });

  // 2. GET status never exposes R2 secrets
  const statusRes = makeMockRes();
  await handleInstagramRequest('reel-upload', { method: 'GET', headers: {} }, statusRes.res, {
    verifyAdmin: okAdmin,
    storage,
    env: TEST_ENV,
    fetchImpl: mockFetch,
  });
  assert.equal(statusRes.getStatus(), 200);
  const statusStr = JSON.stringify(statusRes.getJson());
  assert.equal(statusStr.includes(TEST_ENV.R2_SECRET_ACCESS_KEY), false);
  assert.equal(statusStr.includes(TEST_ENV.R2_ACCESS_KEY_ID), false);
  assert.equal(statusRes.getJson().configured, true);

  // 3. Reject non-MP4 & oversized uploads
  const badMime = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'presign', contentType: 'text/html', fileSizeBytes: 50000, listingCode: 'WB-1' } },
    badMime.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(badMime.getStatus(), 400);

  const tooBig = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'presign', contentType: 'video/mp4', fileSizeBytes: 99_000_000, listingCode: 'WB-1' } },
    tooBig.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(tooBig.getStatus(), 413);

  // 4. Valid presign
  const presign = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'presign', contentType: 'video/mp4', fileSizeBytes: 8_200_000, listingCode: 'WB-99' } },
    presign.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(presign.getStatus(), 200);
  const { objectKey, publicVideoUrl, uploadUrl } = presign.getJson();
  assert.ok(uploadUrl.startsWith('https://'));
  assert.equal(uploadUrl.includes(TEST_ENV.R2_SECRET_ACCESS_KEY), false);
  assert.ok(publicVideoUrl.startsWith('https://media.withbrokers.in/'));

  // 5. Cross-user verify blocked (403)
  const crossUser = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'verify', objectKey } },
    crossUser.res,
    {
      verifyAdmin: async () => ({ ok: true as const, uid: 'u2', email: OTHER_EMAIL }),
      storage,
      env: TEST_ENV,
      fetchImpl: mockFetch,
    }
  );
  assert.equal(crossUser.getStatus(), 403);

  // 6. Owner verify succeeds
  const verify = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'verify', objectKey } },
    verify.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(verify.getStatus(), 200);

  // 7. Pass verified URL into existing 3-phase Reel publishing pipeline (start -> status -> finalize)
  const startRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: {},
      body: {
        postType: 'reel',
        reelPhase: 'start',
        idempotencyKey: 'reel-r2-e2e-0001',
        listingKind: 'property',
        listingCode: 'WB-99',
        listingTitle: '2BHK Baner',
        locality: 'Baner',
        monthlyRent: 28000,
        videoUrl: publicVideoUrl,
        reelConfig: {
          templateId: 'royal_purple',
          durationSec: 15,
          r2ObjectKey: objectKey,
          r2UploadedAt: verify.getJson().uploadedAt,
          r2FileSizeBytes: 8_200_000,
        },
        caption: 'Verified 2BHK in Baner',
        hashtags: ['#PuneRentals'],
      },
    },
    startRes.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(startRes.getStatus(), 200);
  const postId = startRes.getJson().post.id;
  const containerId = startRes.getJson().containerId;
  assert.equal(startRes.getJson().post.reelConfig.r2ObjectKey, objectKey);

  // 8. Manual delete MUST be blocked while publishing (409)
  const delDuringPub = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'delete', objectKey } },
    delDuringPub.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(delDuringPub.getStatus(), 409);

  // 9. Seed an older expired published Reel (>24h) before finalizing the new Reel
  const oldPublished = makeReelPost({
    id: 'p-auto-expire',
    status: 'published',
    publishedAt: new Date(Date.now() - 48 * 3600_000).toISOString(),
  });
  await storage.upsertPost(oldPublished);

  // Status poll -> Finalize -> Auto-cleans old expired Reel, preserves new Reel within 24h retention!
  const finRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    { method: 'POST', headers: {}, body: { postType: 'reel', reelPhase: 'finalize', postId, containerId } },
    finRes.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(finRes.getStatus(), 200);
  assert.equal(finRes.getJson().mediaId, 'ig-media-reel-999');
  assert.equal(finRes.getJson().autoCleanupDeleted, 1);
  assert.ok((await storage.getPost('p-auto-expire'))?.reelConfig?.r2CleanedUpAt);
  assert.equal((await storage.getPost(postId))?.reelConfig?.r2CleanedUpAt ?? null, null);

  const delWithinRetention = makeMockRes();
  await handleInstagramRequest(
    'reel-upload',
    { method: 'POST', headers: {}, body: { action: 'delete', objectKey } },
    delWithinRetention.res,
    { verifyAdmin: okAdmin, storage, env: TEST_ENV, fetchImpl: mockFetch }
  );
  assert.equal(delWithinRetention.getStatus(), 409);

  // 10. Monthly cap & storage cap enforcement
  const cappedStatus = await buildR2PublicStatus({
    config: getR2Config({ ...TEST_ENV, R2_MAX_MONTHLY_UPLOADS: '1' }),
    storage,
    fetchImpl: mockFetch,
  });
  assert.equal(cappedStatus.usageBlocked, true);
});
