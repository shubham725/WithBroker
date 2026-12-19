import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCombinedInstagramCaption,
  executeOneClickInstagramCarouselPublish,
  executeOneClickInstagramPublish,
  executeOneClickInstagramReelPublish,
  getGrantedPublishPermission,
  hasInstagramPublishPermission,
  InstagramPublishError,
  isPrivateOrReservedIp,
  isPublicHttpsOrigin,
  MAX_POSTER_JPEG_BYTES,
  parseJpegDimensions,
  resolvePublicMediaOrigin,
  validatePosterJpegBuffer,
  validateSafeExternalImageUrl,
} from './instagramPublishing.ts';
import {
  buildPublicInstagramStatus,
  encryptSecretToken,
  getMetaInstagramConfig,
} from './instagramOAuth.ts';
import { handleInstagramRequest } from './instagramHttpHandler.ts';
import {
  createMemoryInstagramStorage,
  sanitizeStoredPosterDesign,
  type StoredInstagramConnection,
  type StoredPosterDesign,
} from './instagramStorage.ts';
import {
  buildPosterSpec,
  POSTER_TEMPLATES,
  POSTER_THEMES,
  resolveRestoredPosterDesign,
  wrapTextLines,
} from '../utils/instagramPosterSpec.ts';
import {
  DEFAULT_INSTAGRAM_CONNECTION,
  summarizeInstagramPublishingHistory,
  validateManualPublishPrerequisites,
} from '../utils/instagramMarketing.ts';

const TEST_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
const TEST_APP_SECRET = 'meta-test-secret-do-not-leak-987654';
const TEST_ACCESS_TOKEN = 'EAAG_TEST_SUPER_SECRET_TOKEN_1234567890';
const TEST_ENV = {
  META_APP_ID: '1501420784857085',
  META_APP_SECRET: TEST_APP_SECRET,
  META_INSTAGRAM_CONFIG_ID: '851853104689809',
  META_INSTAGRAM_REDIRECT_URI: 'https://www.withbrokers.in/api/instagram/callback',
  META_GRAPH_API_VERSION: 'v22.0',
  INSTAGRAM_TOKEN_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
  INSTAGRAM_PUBLIC_MEDIA_ORIGIN: 'https://www.withbrokers.in',
  NODE_ENV: 'test',
};

function makeMinimalJpeg(width: number, height: number): Buffer {
  // SOI + APP0 (minimal) + SOF0 (width x height) + SOS + EOI
  const buf = Buffer.alloc(32);
  let i = 0;
  buf[i++] = 0xff; buf[i++] = 0xd8; // SOI
  buf[i++] = 0xff; buf[i++] = 0xe0; // APP0
  buf.writeUInt16BE(4, i); i += 2;
  buf[i++] = 0x00; buf[i++] = 0x00;
  buf[i++] = 0xff; buf[i++] = 0xc0; // SOF0
  buf.writeUInt16BE(11, i); i += 2;
  buf[i++] = 0x08; // precision
  buf.writeUInt16BE(height, i); i += 2;
  buf.writeUInt16BE(width, i); i += 2;
  buf[i++] = 0x01; // 1 component
  buf[i++] = 0x01; buf[i++] = 0x11; buf[i++] = 0x00;
  buf[i++] = 0xff; buf[i++] = 0xda; // SOS
  buf.writeUInt16BE(2, i); i += 2;
  buf[i++] = 0xff; buf[i++] = 0xd9; // EOI
  return buf.subarray(0, i);
}

function makeStoredConnection(overrides: Partial<StoredInstagramConnection> = {}): StoredInstagramConnection {
  const now = new Date().toISOString();
  const encrypted = encryptSecretToken(TEST_ACCESS_TOKEN, TEST_ENV);
  return {
    provider: 'meta_unified',
    connectionStatus: 'Connected',
    encryptedAccessToken: encrypted,
    tokenType: 'bearer',
    expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
    instagramAccountId: '17841400000123456',
    username: 'with_brokers',
    accountName: 'WithBroker',
    profilePictureUrl: null,
    followersCount: 120,
    mediaCount: 12,
    accountType: 'BUSINESS',
    facebookPageId: '1000123456',
    facebookPageName: 'WithBroker Pune',
    grantedPermissions: ['pages_show_list', 'instagram_basic', 'instagram_content_publish'],
    declinedPermissions: [],
    connectedByEmail: 'admin@withbrokers.in',
    connectedAt: now,
    updatedAt: now,
    lastVerifiedAt: now,
    lastError: null,
    ...overrides,
  };
}

function getReqUrl(input: URL | RequestInfo): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function makeMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  let sentBody: string | Buffer | undefined = undefined;
  return {
    headers,
    get statusCode() { return statusCode; },
    get jsonBody() { return jsonBody; },
    get sentBody() { return sentBody; },
    setHeader(key: string, value: string) {
      headers.set(key.toLowerCase(), value);
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return this;
    },
    send(body: string | Buffer) {
      sentBody = body;
      return this;
    },
  };
}

function makeJsonResponse(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('poster spec supports 4:5 and 1:1 dimensions and all 3 WithBroker themes without inventing fields', () => {
  assert.deepEqual(Object.keys(POSTER_THEMES), ['purple', 'midnight', 'light']);

  const spec45 = buildPosterSpec(
    {
      id: 'property:WB-101',
      code: 'WB-101',
      title: '2BHK Semi-Furnished Flat in Baner',
      propertyType: '2BHK',
      locality: 'Baner',
      city: 'Pune',
      monthlyRent: 28000,
      deposit: 60000,
      furnishing: 'Semi-Furnished',
      availability: 'Immediate',
      imageUrl: '/api/property-image/abc',
      category: 'property',
    },
    { aspectRatio: '4:5', theme: 'midnight' }
  );

  assert.deepEqual(spec45.dimensions, { width: 1080, height: 1350 });
  assert.equal(spec45.theme.id, 'midnight');
  assert.equal(spec45.propertyCode, 'WB-101');
  assert.equal(spec45.monthlyRentLabel, '₹28,000 / month');
  assert.equal(spec45.depositLabel, 'Deposit: ₹60,000');
  assert.equal(spec45.brandDomain, 'withbrokers.in');
  assert.match(spec45.ctaText, /\+91 9834626078/);
  assert.equal(spec45.filename, 'withbroker-wb-101-luxury-black-gold-1080x1350.jpg');

  const specMinimal = buildPosterSpec(
    {
      id: 'room:RM-9',
      code: 'RM-9',
      title: 'Shared Room in Wakad',
      locality: 'Wakad',
      monthlyRent: 0,
      category: 'room',
    },
    { aspectRatio: '1:1', theme: 'light' }
  );
  assert.deepEqual(specMinimal.dimensions, { width: 1080, height: 1080 });
  assert.equal(specMinimal.depositLabel, '');
  assert.equal(specMinimal.monthlyRentLabel, '');
  assert.equal(specMinimal.furnishingLabel, '');
  assert.equal(specMinimal.filename, 'withbroker-rm-9-roommate-special-1080x1080.jpg');

  const lines = wrapTextLines('Spacious sunlit 2BHK apartment near Balewadi High Street in Pune', 22, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
});

test('JPEG parser and validator enforce real JPEG SOF dimensions and max size', () => {
  const jpeg45 = makeMinimalJpeg(1080, 1350);
  assert.deepEqual(parseJpegDimensions(jpeg45), { width: 1080, height: 1350 });
  const meta45 = validatePosterJpegBuffer(jpeg45);
  assert.equal(meta45.width, 1080);
  assert.equal(meta45.height, 1350);
  assert.equal(meta45.sha256.length, 64);

  const jpeg11 = makeMinimalJpeg(1080, 1080);
  assert.equal(validatePosterJpegBuffer(jpeg11).height, 1080);

  // Reject PNG
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.throws(() => validatePosterJpegBuffer(png), (err: unknown) => err instanceof InstagramPublishError && err.code === 'POSTER_INVALID_FORMAT');

  // Reject corrupt JPEG without SOF marker
  assert.throws(
    () => validatePosterJpegBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xd9])),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'POSTER_CORRUPT_JPEG'
  );

  // Reject wrong dimensions
  assert.throws(
    () => validatePosterJpegBuffer(makeMinimalJpeg(500, 500)),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'POSTER_INVALID_DIMENSIONS'
  );

  // Reject oversized buffer
  const oversized = Buffer.alloc(MAX_POSTER_JPEG_BYTES + 1, 0);
  oversized[0] = 0xff; oversized[1] = 0xd8; oversized[2] = 0xff;
  assert.throws(
    () => validatePosterJpegBuffer(oversized),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'POSTER_TOO_LARGE'
  );
});

test('SSRF guards reject private IPs, HTTP, localhost, credentials, and cloud metadata endpoints', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.5', '192.168.1.1', '169.254.169.254', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

  assert.equal(isPublicHttpsOrigin('https://www.withbrokers.in'), true);
  assert.equal(isPublicHttpsOrigin('http://www.withbrokers.in'), false);
  assert.equal(isPublicHttpsOrigin('https://localhost:3000'), false);
  assert.equal(isPublicHttpsOrigin('https://127.0.0.1'), false);

  for (const badUrl of [
    'http://example.com/a.jpg',
    'https://localhost/a.jpg',
    'https://127.0.0.1/a.jpg',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/secret.jpg',
    'https://192.168.1.10/photo.jpg',
    'https://user:pass@example.com/a.jpg',
    'https://metadata.google.internal/computeMetadata/v1/',
  ]) {
    const check = await validateSafeExternalImageUrl(badUrl);
    assert.equal(check.ok, false, `Expected ${badUrl} to fail SSRF check`);
  }

  const localOrigin = resolvePublicMediaOrigin({ NODE_ENV: 'development' });
  assert.equal(localOrigin.reachable, false);
  const prodOrigin = resolvePublicMediaOrigin({ VERCEL: '1' });
  assert.equal(prodOrigin.reachable, true);
  assert.equal(prodOrigin.origin, 'https://www.withbrokers.in');
});

test('permission and caption helpers match Meta Unified Login contract', () => {
  assert.equal(getGrantedPublishPermission(['instagram_basic', 'pages_show_list']), null);
  assert.equal(hasInstagramPublishPermission(['instagram_basic']), false);
  assert.equal(getGrantedPublishPermission(['instagram_content_publish']), 'instagram_content_publish');
  assert.equal(
    getGrantedPublishPermission(['instagram_business_content_publish']),
    'instagram_business_content_publish'
  );

  const combined = buildCombinedInstagramCaption('2BHK Flat in Baner', ['#WithBroker', 'withbroker', '#PuneRentals']);
  assert.equal(combined, '2BHK Flat in Baner\n\n#WithBroker #PuneRentals');
});

test('HTTP routes enforce sole-admin auth on management routes and serve validated JPEGs publicly', async () => {
  const storage = createMemoryInstagramStorage();
  const denyAuth = async () => ({ ok: false as const, status: 403, error: 'Forbidden' });
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  for (const [action, method] of [
    ['poster', 'POST'],
    ['source-image', 'GET'],
    ['posts', 'GET'],
    ['posts', 'POST'],
    ['posts', 'DELETE'],
    ['publish', 'POST'],
  ] as const) {
    const res = makeMockRes();
    await handleInstagramRequest(action, { method, headers: {}, url: `/api/instagram/${action}` }, res, {
      verifyAdmin: denyAuth,
      storage,
      env: TEST_ENV,
    });
    assert.equal(res.statusCode, 403, `${method} ${action} must require admin auth`);
  }

  // Upload poster as admin
  const jpeg = makeMinimalJpeg(1080, 1350);
  const uploadRes = makeMockRes();
  await handleInstagramRequest(
    'poster',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: { imageBase64: `data:image/jpeg;base64,${jpeg.toString('base64')}`, listingCode: 'WB-101' },
    },
    uploadRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(uploadRes.statusCode, 200);
  const uploaded = uploadRes.jsonBody as { ok: boolean; posterId: string; posterUrl: string };
  assert.equal(uploaded.ok, true);
  assert.match(uploaded.posterUrl, new RegExp(`^https://www\\.withbrokers\\.in/api/instagram/poster/${uploaded.posterId}\\.jpg$`));

  // Public unauthenticated GET serves JPEG with immutable headers
  const publicGetRes = makeMockRes();
  await handleInstagramRequest(
    'poster',
    {
      method: 'GET',
      headers: {},
      url: `/api/instagram/poster/${uploaded.posterId}.jpg`,
      params: { id: `${uploaded.posterId}.jpg` },
    },
    publicGetRes,
    { verifyAdmin: denyAuth, storage, env: TEST_ENV }
  );
  assert.equal(publicGetRes.statusCode, 200);
  assert.equal(publicGetRes.headers.get('content-type'), 'image/jpeg');
  assert.equal(publicGetRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(publicGetRes.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(publicGetRes.sentBody, jpeg);

  // Reject malformed poster ID
  const badIdRes = makeMockRes();
  await handleInstagramRequest(
    'poster',
    { method: 'GET', headers: {}, url: '/api/instagram/poster/bad-id', params: { id: 'bad-id' } },
    badIdRes,
    { verifyAdmin: denyAuth, storage, env: TEST_ENV }
  );
  assert.equal(badIdRes.statusCode, 400);
});

test('full mocked one-click organic publish succeeds, persists published state, and never leaks secrets', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const posterId = crypto.randomUUID();
  const jpeg = makeMinimalJpeg(1080, 1350);
  await storage.savePoster({
    id: posterId,
    listingCode: 'WB-202',
    contentType: 'image/jpeg',
    bytes: jpeg,
    width: 1080,
    height: 1350,
    sizeBytes: jpeg.length,
    sha256: crypto.createHash('sha256').update(jpeg).digest('hex'),
    createdBy: 'admin@withbrokers.in',
    createdAt: new Date().toISOString(),
  });

  const calledUrls: string[] = [];
  const fetchImpl = async (input: URL | RequestInfo) => {
    const url = getReqUrl(input);
    calledUrls.push(url);
    if (url.includes('/me/permissions')) {
      return makeJsonResponse(200, {
        data: [
          { permission: 'instagram_basic', status: 'granted' },
          { permission: 'instagram_content_publish', status: 'granted' },
        ],
      });
    }
    if (url.includes('/content_publishing_limit')) {
      return makeJsonResponse(200, {
        data: [{ quota_usage: 3, config: { quota_total: 50, quota_duration: 86400 } }],
      });
    }
    if (url.endsWith('/media')) {
      return makeJsonResponse(200, { id: 'container-999' });
    }
    if (url.includes('/container-999?fields=status_code')) {
      return makeJsonResponse(200, { status_code: 'FINISHED' });
    }
    if (url.endsWith('/media_publish')) {
      return makeJsonResponse(200, { id: 'media-777' });
    }
    if (url.includes('/media-777?fields=id,permalink')) {
      return makeJsonResponse(200, {
        id: 'media-777',
        permalink: 'https://www.instagram.com/p/WB202POST/',
        timestamp: '2026-12-18T10:00:00+0000',
      });
    }
    return makeJsonResponse(404, { error: { message: 'Unexpected URL' } });
  };

  const result = await executeOneClickInstagramPublish({
    idempotencyKey: 'idem-key-wb202-001',
    listingKind: 'property',
    listingCode: 'WB-202',
    listingTitle: '2BHK Flat in Wakad',
    locality: 'Wakad',
    monthlyRent: 24000,
    deposit: 50000,
    propertyType: '2BHK',
    posterId,
    posterTheme: 'purple',
    posterAspect: '4:5',
    posterHeadline: '2BHK Flat in Wakad',
    posterSubheadline: 'Wakad · Semi-Furnished',
    posterBadgeText: 'Available Flat',
    sourceImageUrl: '/api/property-image/123',
    caption: 'Available 2BHK Flat in Wakad with covered parking.',
    hashtags: ['#WithBroker', '#PuneRentals'],
    expectedAccountHandle: '@with_brokers',
    adminEmail: 'admin@withbrokers.in',
    storage,
    fetchImpl,
    env: TEST_ENV,
    containerPollDelayMs: 0,
  });

  assert.equal(result.mediaId, 'media-777');
  assert.equal(result.containerId, 'container-999');
  assert.equal(result.permalink, 'https://www.instagram.com/p/WB202POST/');
  assert.equal(result.post.status, 'published');
  assert.equal(result.quota?.usage, 4);
  assert.ok(calledUrls.some((u) => u.includes('/media_publish')));

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(TEST_ACCESS_TOKEN), false);
  assert.equal(serialized.includes(TEST_APP_SECRET), false);

  // Repeating same idempotency key is rejected (409)
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        idempotencyKey: 'idem-key-wb202-001',
        listingKind: 'property',
        listingCode: 'WB-202',
        listingTitle: '2BHK Flat in Wakad',
        locality: 'Wakad',
        monthlyRent: 24000,
        deposit: 50000,
        propertyType: '2BHK',
        posterId,
        posterTheme: 'purple',
        posterAspect: '4:5',
        posterHeadline: '2BHK Flat in Wakad',
        posterSubheadline: 'Wakad · Semi-Furnished',
        posterBadgeText: 'Available Flat',
        sourceImageUrl: '/api/property-image/123',
        caption: 'Available 2BHK Flat in Wakad with covered parking.',
        hashtags: ['#WithBroker'],
        adminEmail: 'admin@withbrokers.in',
        storage,
        fetchImpl,
        env: TEST_ENV,
        containerPollDelayMs: 0,
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.httpStatus === 409
  );

  // Publishing same listing again with new key blocked unless allowDuplicateListing === true
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        idempotencyKey: 'idem-key-wb202-002',
        listingKind: 'property',
        listingCode: 'WB-202',
        listingTitle: '2BHK Flat in Wakad',
        locality: 'Wakad',
        monthlyRent: 24000,
        deposit: 50000,
        propertyType: '2BHK',
        posterId,
        posterTheme: 'purple',
        posterAspect: '4:5',
        posterHeadline: '2BHK Flat in Wakad',
        posterSubheadline: 'Wakad · Semi-Furnished',
        posterBadgeText: 'Available Flat',
        sourceImageUrl: '/api/property-image/123',
        caption: 'Available 2BHK Flat in Wakad with covered parking.',
        hashtags: ['#WithBroker'],
        adminEmail: 'admin@withbrokers.in',
        storage,
        fetchImpl,
        env: TEST_ENV,
        containerPollDelayMs: 0,
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'DUPLICATE_LISTING'
  );

  // Protected published post cannot be deleted
  const delResult = await storage.deletePost(result.post.id);
  assert.deepEqual(delResult, { deleted: false, reason: 'protected_status' });
});

test('missing publish permission, container ERROR, quota limit, expired token, and uncertain media_publish fail safely', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection({ grantedPermissions: ['instagram_basic'] }));
  const posterId = crypto.randomUUID();
  const jpeg = makeMinimalJpeg(1080, 1080);
  await storage.savePoster({
    id: posterId,
    listingCode: 'WB-303',
    contentType: 'image/jpeg',
    bytes: jpeg,
    width: 1080,
    height: 1080,
    sizeBytes: jpeg.length,
    sha256: crypto.createHash('sha256').update(jpeg).digest('hex'),
    createdBy: 'admin@withbrokers.in',
    createdAt: new Date().toISOString(),
  });

  const baseInput = {
    listingKind: 'property' as const,
    listingCode: 'WB-303',
    listingTitle: '1BHK in Kothrud',
    locality: 'Kothrud',
    monthlyRent: 16000,
    deposit: 32000,
    propertyType: '1BHK',
    posterId,
    posterTheme: 'light' as const,
    posterAspect: '1:1' as const,
    posterHeadline: '1BHK in Kothrud',
    posterSubheadline: 'Kothrud · Furnished',
    posterBadgeText: 'Available',
    sourceImageUrl: '/api/property-image/123',
    caption: 'Furnished 1BHK in Kothrud near metro.',
    hashtags: ['#WithBroker'],
    adminEmail: 'admin@withbrokers.in',
    storage,
    env: TEST_ENV,
    containerPollDelayMs: 0,
  };

  // 1. Missing publish permission (live check)
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        ...baseInput,
        idempotencyKey: 'idem-missing-perm-1',
        fetchImpl: async () =>
          makeJsonResponse(200, { data: [{ permission: 'instagram_basic', status: 'granted' }] }),
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'PUBLISH_PERMISSION_MISSING' && err.httpStatus === 403
  );

  // Restore granted permission for remaining tests
  await storage.saveConnection(makeStoredConnection());

  // 2. Quota reached (429)
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        ...baseInput,
        idempotencyKey: 'idem-quota-limit-1',
        fetchImpl: async (input: URL | RequestInfo) => {
          const url = getReqUrl(input);
          if (url.includes('/me/permissions')) {
            return makeJsonResponse(200, {
              data: [
                { permission: 'instagram_basic', status: 'granted' },
                { permission: 'instagram_content_publish', status: 'granted' },
              ],
            });
          }
          if (url.includes('/content_publishing_limit')) {
            return makeJsonResponse(200, { data: [{ quota_usage: 50, config: { quota_total: 50, quota_duration: 86400 } }] });
          }
          return makeJsonResponse(404, {});
        },
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.httpStatus === 429
  );

  // 3. Container ERROR -> retrySafe: true
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        ...baseInput,
        idempotencyKey: 'idem-container-err-1',
        fetchImpl: async (input: URL | RequestInfo) => {
          const url = getReqUrl(input);
          if (url.includes('/me/permissions')) {
            return makeJsonResponse(200, {
              data: [
                { permission: 'instagram_basic', status: 'granted' },
                { permission: 'instagram_content_publish', status: 'granted' },
              ],
            });
          }
          if (url.includes('/content_publishing_limit')) {
            return makeJsonResponse(200, { data: [{ quota_usage: 1, config: { quota_total: 50, quota_duration: 86400 } }] });
          }
          if (url.endsWith('/media')) {
            return makeJsonResponse(200, { id: 'container-err' });
          }
          if (url.includes('/container-err')) {
            return makeJsonResponse(200, { status_code: 'ERROR', status: 'Image aspect ratio rejected' });
          }
          return makeJsonResponse(404, {});
        },
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.code === 'CONTAINER_ERROR' && err.retrySafe === true
  );

  // 4. Uncertain media_publish timeout/500 -> retrySafe: false and ZERO auto-retry
  let publishAttempts = 0;
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        ...baseInput,
        idempotencyKey: 'idem-uncertain-pub-1',
        fetchImpl: async (input: URL | RequestInfo) => {
          const url = getReqUrl(input);
          if (url.includes('/me/permissions')) {
            return makeJsonResponse(200, {
              data: [
                { permission: 'instagram_basic', status: 'granted' },
                { permission: 'instagram_content_publish', status: 'granted' },
              ],
            });
          }
          if (url.includes('/content_publishing_limit')) {
            return makeJsonResponse(200, { data: [{ quota_usage: 1, config: { quota_total: 50, quota_duration: 86400 } }] });
          }
          if (url.endsWith('/media')) {
            return makeJsonResponse(200, { id: 'container-uncertain' });
          }
          if (url.includes('/container-uncertain')) {
            return makeJsonResponse(200, { status_code: 'FINISHED' });
          }
          if (url.endsWith('/media_publish')) {
            publishAttempts += 1;
            throw new Error(`Socket hang up ${TEST_ACCESS_TOKEN}`);
          }
          return makeJsonResponse(404, {});
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof InstagramPublishError);
      assert.equal(err.code, 'PUBLISH_OUTCOME_UNCERTAIN');
      assert.equal(err.retrySafe, false);
      assert.equal(err.message.includes(TEST_ACCESS_TOKEN), false);
      return true;
    }
  );
  assert.equal(publishAttempts, 1, 'media_publish must never be auto-retried');

  const uncertainRow = await storage.getPostByIdempotencyKey('idem-uncertain-pub-1');
  assert.equal(uncertainRow?.status, 'failed');
  assert.equal(uncertainRow?.retrySafe, false);
  assert.equal(uncertainRow?.failureReason?.includes(TEST_ACCESS_TOKEN), false);

  // 5. Expired token check
  await assert.rejects(
    () =>
      executeOneClickInstagramPublish({
        ...baseInput,
        idempotencyKey: 'idem-expired-token-1',
        fetchImpl: async () =>
          makeJsonResponse(401, {
            error: { message: 'Error validating access token', code: 190 },
          }),
      }),
    (err: unknown) => err instanceof InstagramPublishError && err.httpStatus === 401
  );
});

test('summarizeInstagramPublishingHistory and validateManualPublishPrerequisites behave deterministically', () => {
  const counts = summarizeInstagramPublishingHistory([
    { status: 'published' },
    { status: 'draft' },
    { status: 'failed' },
    { status: 'publishing' },
    { status: 'scheduled' },
  ] as any);
  assert.deepEqual(counts, { published: 1, drafts: 1, publishing: 1, failed: 1, scheduled: 1 });

  const notConnected = validateManualPublishPrerequisites({
    connection: DEFAULT_INSTAGRAM_CONNECTION,
    listing: null,
    caption: 'Hello world',
    hashtags: [],
  });
  assert.equal(notConnected.ok, false);

  const missingPerm = validateManualPublishPrerequisites({
    connection: { ...DEFAULT_INSTAGRAM_CONNECTION, connected: true, publishPermissionGranted: false },
    listing: null,
    caption: 'Hello world',
    hashtags: [],
  });
  assert.equal(missingPerm.ok, false);
  assert.match(missingPerm.reason || '', /instagram_content_publish/);

  const localhostWarn = validateManualPublishPrerequisites({
    connection: {
      ...DEFAULT_INSTAGRAM_CONNECTION,
      connected: true,
      publishPermissionGranted: true,
      publicMediaReachable: false,
    },
    listing: null,
    caption: 'Hello world',
    hashtags: [],
  });
  assert.equal(localhostWarn.ok, false);
  assert.match(localhostWarn.reason || '', /HTTPS/i);

  const ready = validateManualPublishPrerequisites({
    connection: {
      ...DEFAULT_INSTAGRAM_CONNECTION,
      connected: true,
      accountHandle: '@with_brokers',
      publishPermissionGranted: true,
      publishPermissionName: 'instagram_content_publish',
      publicMediaReachable: true,
      canPublishNow: true,
    },
    listing: {
      id: 'property:WB-1',
      kind: 'property',
      code: 'WB-1',
      title: '2BHK in Baner',
      subtitle: '2BHK',
      locality: 'Baner',
      monthlyRent: 25000,
      deposit: 50000,
      furnishing: 'Semi-Furnished',
      availableFrom: 'Immediate',
      badgeText: 'Available',
      highlights: [],
      images: [],
      shareUrl: 'https://www.withbrokers.in/property/WB-1',
      updatedAt: new Date().toISOString(),
    },
    caption: '2BHK flat available in Baner.',
    hashtags: ['#WithBroker'],
  });
  assert.equal(ready.ok, true);
});

test('buildPublicInstagramStatus enforces INSTAGRAM_ALLOWED_USERNAME before enabling Publish Now', () => {
  const cfg = getMetaInstagramConfig({ env: TEST_ENV });
  const conn = makeStoredConnection({ username: 'with_brokers' });

  const allowed = buildPublicInstagramStatus({
    connection: conn,
    config: cfg,
    storageMode: 'postgres',
    publicMediaOrigin: 'https://www.withbrokers.in',
    publicMediaReachable: true,
    allowedUsername: 'with_brokers',
  });
  assert.equal(allowed.canPublishNow, true);

  const blocked = buildPublicInstagramStatus({
    connection: conn,
    config: cfg,
    storageMode: 'postgres',
    publicMediaOrigin: 'https://www.withbrokers.in',
    publicMediaReachable: true,
    allowedUsername: 'other_account',
  });
  assert.equal(blocked.canPublishNow, false);
  assert.match(blocked.publishingDisabledReason || '', /@other_account/);
});

test('draft save-and-restore preserves all 6 templates, custom colors, rent style, visibility, headline, photo, and aspect ratio', async () => {
  const storage = createMemoryInstagramStorage();
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });
  const rentStyles = ['solid', 'outlined', 'minimal'] as const;

  // Save a distinct draft for every single one of the 6 premium templates
  for (let i = 0; i < POSTER_TEMPLATES.length; i += 1) {
    const tpl = POSTER_TEMPLATES[i];
    const aspect = i % 2 === 0 ? '4:5' : '1:1';
    const customDesign: StoredPosterDesign = {
      templateId: tpl.id,
      brandColor: i % 2 === 0 ? '#0F6B4E' : '#312E81',
      rentHighlightStyle: rentStyles[i % rentStyles.length],
      fieldVisibility: {
        showDeposit: i % 2 === 0,
        showPropertyType: true,
        showFurnishing: i !== 1,
        showLocation: true,
        showListingId: i % 3 !== 0,
        showAvailability: i % 2 === 1,
        showBrokerage: i === 2 || i === 5,
        showContact: i !== 4,
      },
    };
    const saveRes = makeMockRes();
    await handleInstagramRequest(
      'posts',
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid' },
        body: {
          id: `draft-tpl-${tpl.id}`,
          listingKind: tpl.id === 'roommate_special' ? 'roommate' : 'property',
          listingCode: `WB-TPL-${i + 1}`,
          listingTitle: `Full Title for ${tpl.name}`,
          propertyType: '2BHK',
          locality: 'Baner',
          monthlyRent: 26000 + i * 1000,
          deposit: 52000,
          imageUrl: `https://www.withbrokers.in/api/property-image/photo-${i + 1}`,
          posterHeadline: `Headline ${tpl.shortLabel}`,
          posterSubheadline: `Sub ${tpl.shortLabel}`,
          posterBadgeText: `BADGE ${i + 1}`,
          posterTheme: 'purple', // Deliberately mismatched legacy hint; posterDesign must win!
          posterAspect: aspect,
          posterDesign: customDesign,
          caption: `Available rental listing using ${tpl.name} template.`,
          hashtags: ['#WithBroker', '#PuneRentals'],
        },
      },
      saveRes,
      { verifyAdmin: allowAuth, storage, env: TEST_ENV }
    );
    assert.equal(saveRes.statusCode, 200, `Save draft failed for ${tpl.id}`);
    const savedBody = saveRes.jsonBody as { ok: boolean; post: any };
    assert.equal(savedBody.ok, true);
    assert.equal(savedBody.post.posterTheme, tpl.dbTheme, 'Legacy posterTheme must sync to selected template');
    assert.deepEqual(savedBody.post.posterDesign, customDesign);
  }

  // Re-fetch all drafts via GET /api/instagram/posts and verify exact restoration
  const listRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    { method: 'GET', headers: { authorization: 'Bearer valid' } },
    listRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(listRes.statusCode, 200);
  const { posts } = listRes.jsonBody as { ok: boolean; posts: any[] };
  assert.equal(posts.length, 6);

  for (let i = 0; i < POSTER_TEMPLATES.length; i += 1) {
    const tpl = POSTER_TEMPLATES[i];
    const found = posts.find((p) => p.id === `draft-tpl-${tpl.id}`);
    assert.ok(found, `Draft missing for ${tpl.id}`);
    const restored = resolveRestoredPosterDesign(found);
    assert.equal(restored.usedLegacyFallback, false);
    assert.equal(restored.templateId, tpl.id);
    assert.equal(restored.brandColor, i % 2 === 0 ? '#0F6B4E' : '#312E81');
    assert.equal(restored.rentHighlightStyle, rentStyles[i % rentStyles.length]);
    assert.equal(restored.aspectRatio, i % 2 === 0 ? '4:5' : '1:1');
    assert.equal(restored.posterHeadline, `Headline ${tpl.shortLabel}`);
    assert.equal(restored.posterSubheadline, `Sub ${tpl.shortLabel}`);
    assert.equal(restored.posterBadgeText, `BADGE ${i + 1}`);
    assert.equal(restored.imageUrl, `https://www.withbrokers.in/api/property-image/photo-${i + 1}`);
    assert.equal(restored.fieldVisibility.showDeposit, i % 2 === 0);
    assert.equal(restored.fieldVisibility.showAvailability, i % 2 === 1);
    assert.equal(restored.fieldVisibility.showBrokerage, i === 2 || i === 5);
    assert.equal(restored.fieldVisibility.showContact, i !== 4);

    // Mutate restored visibility to confirm storage isolation
    restored.fieldVisibility.showContact = !restored.fieldVisibility.showContact;
  }

  // Re-reading a single draft proves storage wasn't mutated (index 4 saved showContact: false)
  const storedCheck = await storage.getPost('draft-tpl-bold_rent_highlight');
  assert.equal(storedCheck?.posterDesign?.fieldVisibility.showContact, false);

  // Overwriting an existing draft updates its design cleanly while preserving its id
  const updatedDesign: StoredPosterDesign = {
    templateId: 'luxury_black_gold',
    brandColor: '#701A75',
    rentHighlightStyle: 'minimal',
    fieldVisibility: {
      showDeposit: false,
      showPropertyType: true,
      showFurnishing: true,
      showLocation: false,
      showListingId: true,
      showAvailability: true,
      showBrokerage: false,
      showContact: true,
    },
  };
  const overwriteRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'draft-tpl-royal_purple',
        listingCode: 'WB-TPL-1',
        listingTitle: 'Updated Listing Title',
        imageUrl: 'https://www.withbrokers.in/api/property-image/photo-updated',
        posterHeadline: 'Updated Luxury Headline',
        posterAspect: '1:1',
        posterDesign: updatedDesign,
        caption: 'Updated caption after reopening saved draft.',
        hashtags: ['#WithBroker'],
      },
    },
    overwriteRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(overwriteRes.statusCode, 200);
  const overwritten = (overwriteRes.jsonBody as { post: any }).post;
  assert.equal(overwritten.id, 'draft-tpl-royal_purple');
  assert.equal(overwritten.posterTheme, 'midnight');
  assert.equal(overwritten.posterAspect, '1:1');
  assert.equal(overwritten.imageUrl, 'https://www.withbrokers.in/api/property-image/photo-updated');
  assert.deepEqual(overwritten.posterDesign, updatedDesign);
});

test('malformed posterDesign is sanitized safely, legacy posts remain compatible, and publish preserves design + protection', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  // 1. Direct sanitizer safety
  assert.equal(sanitizeStoredPosterDesign({ templateId: 'hacked' }), null);
  const sanitized = sanitizeStoredPosterDesign({
    templateId: 'bold_rent_highlight',
    brandColor: 'javascript:alert(1)',
    rentHighlightStyle: 'invalid',
    fieldVisibility: { showDeposit: 'yes', showBrokerage: true },
  });
  assert.deepEqual(sanitized, {
    templateId: 'bold_rent_highlight',
    brandColor: '#6B1CD4',
    rentHighlightStyle: 'solid',
    fieldVisibility: {
      showDeposit: true,
      showPropertyType: true,
      showFurnishing: true,
      showLocation: true,
      showListingId: true,
      showAvailability: false,
      showBrokerage: true,
      showContact: true,
    },
  });

  // 2. Legacy draft without posterDesign restores cleanly via posterTheme fallback
  const legacyRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'draft-legacy-01',
        listingKind: 'property',
        listingCode: 'WB-LEG-1',
        listingTitle: 'Legacy Draft Flat',
        posterTheme: 'light',
        posterAspect: '4:5',
        posterHeadline: 'Legacy Draft Headline',
        imageUrl: '/api/property-image/leg',
        caption: 'Legacy draft saved before migration 004.',
        hashtags: ['#WithBroker'],
      },
    },
    legacyRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(legacyRes.statusCode, 200);
  const legacyPost = (legacyRes.jsonBody as { post: any }).post;
  assert.equal(legacyPost.posterDesign, null);
  const legacyRestored = resolveRestoredPosterDesign(legacyPost);
  assert.equal(legacyRestored.usedLegacyFallback, true);
  assert.equal(legacyRestored.templateId, 'minimal_clean_white');

  // 3. Publish via HTTP preserves exact posterDesign and blocks overwriting published post as draft (409)
  const posterId = crypto.randomUUID();
  const jpeg = makeMinimalJpeg(1080, 1080);
  await storage.savePoster({
    id: posterId,
    listingCode: 'WB-PUB-404',
    contentType: 'image/jpeg',
    bytes: jpeg,
    width: 1080,
    height: 1080,
    sizeBytes: jpeg.length,
    sha256: crypto.createHash('sha256').update(jpeg).digest('hex'),
    createdBy: 'admin@withbrokers.in',
    createdAt: new Date().toISOString(),
  });

  const publishDesign: StoredPosterDesign = {
    templateId: 'modern_real_estate',
    brandColor: '#1E293B',
    rentHighlightStyle: 'outlined',
    fieldVisibility: {
      showDeposit: true,
      showPropertyType: true,
      showFurnishing: true,
      showLocation: true,
      showListingId: true,
      showAvailability: true,
      showBrokerage: false,
      showContact: true,
    },
  };

  const fetchImpl = async (input: URL | RequestInfo) => {
    const url = getReqUrl(input);
    if (url.includes('/me/permissions')) {
      return makeJsonResponse(200, {
        data: [
          { permission: 'instagram_basic', status: 'granted' },
          { permission: 'instagram_content_publish', status: 'granted' },
        ],
      });
    }
    if (url.includes('/content_publishing_limit')) {
      return makeJsonResponse(200, { data: [{ quota_usage: 0, config: { quota_total: 50, quota_duration: 86400 } }] });
    }
    if (url.endsWith('/media')) return makeJsonResponse(200, { id: 'c-404' });
    if (url.includes('/c-404')) return makeJsonResponse(200, { status_code: 'FINISHED' });
    if (url.endsWith('/media_publish')) return makeJsonResponse(200, { id: 'm-404' });
    if (url.includes('/m-404')) {
      return makeJsonResponse(200, { id: 'm-404', permalink: 'https://www.instagram.com/p/WB404/' });
    }
    return makeJsonResponse(404, {});
  };

  const pubRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postId: 'post-pub-404',
        idempotencyKey: 'idem-pub-design-404',
        listingKind: 'property',
        listingCode: 'WB-PUB-404',
        listingTitle: 'Modern 2BHK in Kharadi',
        locality: 'Kharadi',
        monthlyRent: 32000,
        deposit: 64000,
        propertyType: '2BHK',
        posterId,
        posterTheme: 'purple',
        posterAspect: '1:1',
        posterHeadline: 'Modern 2BHK',
        posterSubheadline: 'Kharadi · Furnished',
        posterBadgeText: 'FOR RENT',
        posterDesign: publishDesign,
        imageUrl: 'https://www.withbrokers.in/api/property-image/pub-404',
        caption: 'Spacious modern 2BHK flat available in Kharadi.',
        hashtags: ['#WithBroker'],
        expectedAccountHandle: '@with_brokers',
      },
    },
    pubRes,
    { verifyAdmin: allowAuth, storage, fetchImpl, env: TEST_ENV }
  );
  assert.equal(pubRes.statusCode, 200);
  const pubPost = (pubRes.jsonBody as { post: any }).post;
  assert.equal(pubPost.status, 'published');
  assert.equal(pubPost.posterTheme, 'light');
  assert.deepEqual(pubPost.posterDesign, publishDesign);

  // Attempting to overwrite published post as a draft must still fail with 409 POST_PROTECTED
  const protectRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'post-pub-404',
        listingCode: 'WB-PUB-404',
        caption: 'Trying to overwrite published post.',
        hashtags: ['#WithBroker'],
      },
    },
    protectRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(protectRes.statusCode, 409);
  assert.equal((protectRes.jsonBody as { code: string }).code, 'POST_PROTECTED');
});

test('migration 004_instagram_poster_design.sql is additive, idempotent, and preserves existing constraints', () => {
  const migrationPath = path.resolve(process.cwd(), 'migrations', '004_instagram_poster_design.sql');
  assert.ok(fs.existsSync(migrationPath), 'Expected migrations/004_instagram_poster_design.sql to exist');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /ALTER\s+TABLE\s+crm_instagram_posts/i);
  assert.match(sql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+poster_design\s+JSONB\s+NULL/i);
  assert.equal(/\b(DROP|TRUNCATE|DELETE|ALTER\s+COLUMN)\b/i.test(sql), false);
});

/* ==================== CAROUSEL PUBLISHING TESTS (TASK 07) ==================== */

async function seedTestPoster(
  storage: ReturnType<typeof createMemoryInstagramStorage>,
  listingCode: string,
  width: number,
  height: number,
  seedByte = 1
): Promise<string> {
  const id = crypto.randomUUID();
  const base = makeMinimalJpeg(width, height);
  // Append unique tail byte outside header so distinct slides have distinct SHA-256 hashes
  const jpeg = Buffer.concat([base, Buffer.from([seedByte & 0xff])]);
  await storage.savePoster({
    id,
    listingCode,
    contentType: 'image/jpeg',
    bytes: jpeg,
    width,
    height,
    sizeBytes: jpeg.length,
    sha256: crypto.createHash('sha256').update(jpeg).digest('hex'),
    createdBy: 'admin@withbrokers.in',
    createdAt: new Date().toISOString(),
  });
  return id;
}

test('POST /api/instagram/poster deduplicates identical JPEG bytes per listing via SHA-256', async () => {
  const storage = createMemoryInstagramStorage();
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });
  const jpegBase64 = makeMinimalJpeg(1080, 1350).toString('base64');

  const firstRes = makeMockRes();
  await handleInstagramRequest(
    'poster',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: { imageBase64: jpegBase64, listingCode: 'WB-DEDUP-1' },
    },
    firstRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(firstRes.statusCode, 200);
  const firstBody = firstRes.jsonBody as { ok: boolean; posterId: string; deduplicated: boolean };
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.deduplicated, false);

  // Re-uploading the exact same image for the same listing returns the existing posterId
  const secondRes = makeMockRes();
  await handleInstagramRequest(
    'poster',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: { imageBase64: jpegBase64, listingCode: 'WB-DEDUP-1' },
    },
    secondRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(secondRes.statusCode, 200);
  const secondBody = secondRes.jsonBody as { ok: boolean; posterId: string; deduplicated: boolean };
  assert.equal(secondBody.ok, true);
  assert.equal(secondBody.deduplicated, true);
  assert.equal(secondBody.posterId, firstBody.posterId);
});

test('carousel publish creates captionless children in exact order, parent CAROUSEL container, publishes once, and saves permalink', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  const slide1 = await seedTestPoster(storage, 'WB-CAR-1', 1080, 1350, 11);
  const slide2 = await seedTestPoster(storage, 'WB-CAR-1', 1080, 1350, 22);
  const slide3 = await seedTestPoster(storage, 'WB-CAR-1', 1080, 1350, 33);

  const childCalls: URLSearchParams[] = [];
  const captured: { parentCall: URLSearchParams | null } = { parentCall: null };
  let publishCallCount = 0;

  const fetchImpl = async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = getReqUrl(input);
    const bodyStr = typeof init?.body === 'string' ? init.body : '';
    const params = new URLSearchParams(bodyStr);

    if (url.includes('/me/permissions')) {
      return makeJsonResponse(200, {
        data: [
          { permission: 'instagram_basic', status: 'granted' },
          { permission: 'instagram_content_publish', status: 'granted' },
        ],
      });
    }
    if (url.includes('/content_publishing_limit')) {
      return makeJsonResponse(200, {
        data: [{ quota_usage: 2, config: { quota_total: 50, quota_duration: 86400 } }],
      });
    }
    if (url.endsWith('/media')) {
      if (params.get('is_carousel_item') === 'true') {
        childCalls.push(params);
        const imgUrl = params.get('image_url') || '';
        const idx = imgUrl.includes(slide1) ? 1 : imgUrl.includes(slide2) ? 2 : 3;
        return makeJsonResponse(200, { id: `child_${idx}` });
      }
      if (params.get('media_type') === 'CAROUSEL') {
        captured.parentCall = params;
        return makeJsonResponse(200, { id: 'parent_carousel_99' });
      }
    }
    if (url.includes('/child_') || url.includes('/parent_carousel_99')) {
      return makeJsonResponse(200, { status_code: 'FINISHED' });
    }
    if (url.endsWith('/media_publish')) {
      publishCallCount += 1;
      assert.equal(params.get('creation_id'), 'parent_carousel_99');
      return makeJsonResponse(200, { id: 'ig_carousel_media_777' });
    }
    if (url.includes('/ig_carousel_media_777')) {
      return makeJsonResponse(200, {
        id: 'ig_carousel_media_777',
        permalink: 'https://www.instagram.com/p/WBCAR777/',
        media_type: 'CAROUSEL_ALBUM',
      });
    }
    return makeJsonResponse(404, {});
  };

  const res = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'carousel',
        postId: 'post-car-1',
        idempotencyKey: 'idem-car-publish-001',
        listingKind: 'property',
        listingCode: 'WB-CAR-1',
        listingTitle: '3BHK Spacious Flat in Wakad',
        locality: 'Wakad',
        monthlyRent: 38000,
        deposit: 76000,
        propertyType: '3BHK',
        posterIds: [slide1, slide2, slide3],
        carouselConfig: {
          includeContactSlide: true,
          slides: [
            { id: 'cover', kind: 'cover', label: 'Cover Poster' },
            { id: 'p1', kind: 'photo', photoUrl: 'https://images.example.com/living.jpg', label: 'Photo 1' },
            { id: 'contact', kind: 'contact', label: 'Contact & Enquiry' },
          ],
        },
        posterTheme: 'purple',
        posterAspect: '4:5',
        posterHeadline: '3BHK in Wakad',
        posterSubheadline: 'Wakad · Fully Furnished',
        posterBadgeText: 'Available Flat',
        caption: 'Spacious 3BHK flat available in Wakad, Pune.',
        hashtags: ['#WithBroker', '#WakadPune'],
        expectedAccountHandle: '@with_brokers',
      },
    },
    res,
    { verifyAdmin: allowAuth, storage, fetchImpl, env: TEST_ENV }
  );

  assert.equal(res.statusCode, 200);
  const body = res.jsonBody as {
    ok: boolean;
    postType: string;
    mediaId: string;
    containerId: string;
    childContainerIds: string[];
    permalink: string;
    post: any;
  };
  assert.equal(body.ok, true);
  assert.equal(body.postType, 'carousel');
  assert.equal(body.mediaId, 'ig_carousel_media_777');
  assert.equal(body.containerId, 'parent_carousel_99');
  assert.deepEqual(body.childContainerIds, ['child_1', 'child_2', 'child_3']);
  assert.equal(body.permalink, 'https://www.instagram.com/p/WBCAR777/');
  assert.equal(body.post.postType, 'carousel');
  assert.deepEqual(body.post.carouselConfig.childContainerIds, ['child_1', 'child_2', 'child_3']);
  assert.equal(JSON.stringify(body).includes(TEST_ACCESS_TOKEN), false);

  // Child containers MUST NOT carry captions
  assert.equal(childCalls.length, 3);
  for (const child of childCalls) {
    assert.equal(child.get('is_carousel_item'), 'true');
    assert.equal(child.get('caption'), null);
  }
  // Parent container MUST preserve exact slide order & caption
  assert.ok(captured.parentCall);
  assert.equal(captured.parentCall.get('media_type'), 'CAROUSEL');
  assert.equal(captured.parentCall.get('children'), 'child_1,child_2,child_3');
  assert.match(captured.parentCall.get('caption') || '', /Spacious 3BHK flat available in Wakad/);
  assert.equal(publishCallCount, 1);

  // Duplicate carousel publish for same listing must be blocked (409)
  const dupRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'carousel',
        idempotencyKey: 'idem-car-publish-002',
        listingKind: 'property',
        listingCode: 'WB-CAR-1',
        posterIds: [slide1, slide2],
        caption: 'Attempting duplicate carousel.',
        hashtags: ['#WithBroker'],
      },
    },
    dupRes,
    { verifyAdmin: allowAuth, storage, fetchImpl, env: TEST_ENV }
  );
  assert.equal(dupRes.statusCode, 409);
  assert.equal((dupRes.jsonBody as { code: string }).code, 'DUPLICATE_LISTING');
});

test('carousel validation rejects <2 slides, >10 slides, mixed aspect ratios, and unauthorized callers', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });
  const denyAuth = async () => ({ ok: false as const, status: 403 as const, error: 'Admin only' });

  const s1 = await seedTestPoster(storage, 'WB-VAL-1', 1080, 1350, 1);
  const sSquare = await seedTestPoster(storage, 'WB-VAL-1', 1080, 1080, 2);

  // 1. Unauthorized caller gets 403
  const unauthRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: {},
      body: { postType: 'carousel', idempotencyKey: 'idem-unauth-1', listingCode: 'WB-VAL-1', posterIds: [s1, sSquare] },
    },
    unauthRes,
    { verifyAdmin: denyAuth, storage, env: TEST_ENV }
  );
  assert.equal(unauthRes.statusCode, 403);

  // 2. Fewer than 2 slides rejected with 400
  const tooFewRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'carousel',
        idempotencyKey: 'idem-toofew-1',
        listingCode: 'WB-VAL-1',
        posterIds: [s1],
        caption: 'Too few slides.',
      },
    },
    tooFewRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(tooFewRes.statusCode, 400);

  // 3. More than 10 slides rejected with 400
  const elevenIds = Array.from({ length: 11 }, () => crypto.randomUUID());
  const tooManyRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'carousel',
        idempotencyKey: 'idem-toomany-1',
        listingCode: 'WB-VAL-1',
        posterIds: elevenIds,
        caption: 'Too many slides.',
      },
    },
    tooManyRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(tooManyRes.statusCode, 400);

  // 4. Mixed 4:5 and 1:1 slides rejected with 400 CAROUSEL_ASPECT_MISMATCH
  const mismatchRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'carousel',
        idempotencyKey: 'idem-mismatch-1',
        listingCode: 'WB-VAL-1',
        posterIds: [s1, sSquare],
        caption: 'Mismatched aspect ratios.',
      },
    },
    mismatchRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(mismatchRes.statusCode, 400);
  assert.equal((mismatchRes.jsonBody as { code: string }).code, 'CAROUSEL_ASPECT_MISMATCH');
});

test('carousel handles partial child upload failure (retrySafe=true) and uncertain parent publish timeout (retrySafe=false)', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const s1 = await seedTestPoster(storage, 'WB-ERR-1', 1080, 1350, 5);
  const s2 = await seedTestPoster(storage, 'WB-ERR-1', 1080, 1350, 6);

  // A. Child #2 fails -> parent MUST NOT be created or published, retrySafe MUST be true
  let parentCreated = false;
  let publishCalled = false;
  await assert.rejects(
    () =>
      executeOneClickInstagramCarouselPublish({
        postId: 'post-car-partial-fail',
        idempotencyKey: 'idem-car-partial-1',
        listingKind: 'property',
        listingCode: 'WB-ERR-1',
        listingTitle: 'Partial Fail Test',
        locality: 'Baner',
        monthlyRent: 25000,
        deposit: 50000,
        propertyType: '2BHK',
        posterIds: [s1, s2],
        posterTheme: 'purple',
        posterAspect: '4:5',
        posterHeadline: '2BHK Baner',
        posterSubheadline: 'Baner',
        posterBadgeText: 'Available',
        sourceImageUrl: 'https://images.example.com/1.jpg',
        caption: 'Testing partial child upload failure.',
        hashtags: ['#WithBroker'],
        adminEmail: 'admin@withbrokers.in',
        storage,
        env: TEST_ENV,
        containerPollDelayMs: 0,
        fetchImpl: async (input: URL | RequestInfo, init?: RequestInit) => {
          const url = getReqUrl(input);
          const params = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
          if (url.includes('/me/permissions')) {
            return makeJsonResponse(200, {
              data: [
                { permission: 'instagram_basic', status: 'granted' },
                { permission: 'instagram_content_publish', status: 'granted' },
              ],
            });
          }
          if (url.includes('/content_publishing_limit')) {
            return makeJsonResponse(200, { data: [{ quota_usage: 0, config: { quota_total: 50 } }] });
          }
          if (url.endsWith('/media')) {
            if (params.get('media_type') === 'CAROUSEL') {
              parentCreated = true;
              return makeJsonResponse(200, { id: 'should_not_happen' });
            }
            if ((params.get('image_url') || '').includes(s2)) {
              return makeJsonResponse(400, {
                error: { message: `Image could not be fetched (${TEST_ACCESS_TOKEN})`, code: 9004 },
              });
            }
            return makeJsonResponse(200, { id: 'ok_child_1' });
          }
          if (url.endsWith('/media_publish')) {
            publishCalled = true;
          }
          return makeJsonResponse(404, {});
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof InstagramPublishError);
      assert.equal(err.retrySafe, true);
      assert.match(err.message, /Slide 2/);
      assert.equal(err.message.includes(TEST_ACCESS_TOKEN), false);
      return true;
    }
  );
  assert.equal(parentCreated, false);
  assert.equal(publishCalled, false);
  const partialRow = await storage.getPost('post-car-partial-fail');
  assert.equal(partialRow?.status, 'failed');
  assert.equal(partialRow?.retrySafe, true);

  // B. Uncertain timeout during parent media_publish -> retrySafe MUST be false, never auto-retry
  let parentPublishAttempts = 0;
  await assert.rejects(
    () =>
      executeOneClickInstagramCarouselPublish({
        postId: 'post-car-uncertain',
        idempotencyKey: 'idem-car-uncertain-1',
        listingKind: 'property',
        listingCode: 'WB-ERR-2',
        listingTitle: 'Uncertain Publish Test',
        locality: 'Kothrud',
        monthlyRent: 28000,
        deposit: 56000,
        propertyType: '2BHK',
        posterIds: [s1, s2],
        posterTheme: 'purple',
        posterAspect: '4:5',
        posterHeadline: '2BHK Kothrud',
        posterSubheadline: 'Kothrud',
        posterBadgeText: 'Available',
        sourceImageUrl: 'https://images.example.com/1.jpg',
        caption: 'Testing uncertain carousel publish timeout.',
        hashtags: ['#WithBroker'],
        adminEmail: 'admin@withbrokers.in',
        storage,
        env: TEST_ENV,
        containerPollDelayMs: 0,
        fetchImpl: async (input: URL | RequestInfo, init?: RequestInit) => {
          const url = getReqUrl(input);
          const params = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
          if (url.includes('/me/permissions')) {
            return makeJsonResponse(200, {
              data: [
                { permission: 'instagram_basic', status: 'granted' },
                { permission: 'instagram_content_publish', status: 'granted' },
              ],
            });
          }
          if (url.includes('/content_publishing_limit')) {
            return makeJsonResponse(200, { data: [{ quota_usage: 0, config: { quota_total: 50 } }] });
          }
          if (url.endsWith('/media')) {
            if (params.get('media_type') === 'CAROUSEL') {
              return makeJsonResponse(200, { id: 'parent_timeout_1' });
            }
            return makeJsonResponse(200, { id: `child_${crypto.randomUUID().slice(0, 6)}` });
          }
          if (url.includes('/child_') || url.includes('/parent_timeout_1')) {
            return makeJsonResponse(200, { status_code: 'FINISHED' });
          }
          if (url.endsWith('/media_publish')) {
            parentPublishAttempts += 1;
            throw new Error(`network timeout token=${TEST_ACCESS_TOKEN}`);
          }
          return makeJsonResponse(404, {});
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof InstagramPublishError);
      assert.equal(err.code, 'PUBLISH_OUTCOME_UNCERTAIN');
      assert.equal(err.retrySafe, false);
      assert.equal(err.message.includes(TEST_ACCESS_TOKEN), false);
      return true;
    }
  );
  assert.equal(parentPublishAttempts, 1);
  const uncertainRow = await storage.getPost('post-car-uncertain');
  assert.equal(uncertainRow?.status, 'failed');
  assert.equal(uncertainRow?.retrySafe, false);
});

test('carousel draft save-and-restore preserves exact slide order, contact slide toggle, and cover design', async () => {
  const storage = createMemoryInstagramStorage();
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  const carouselConfig = {
    includeContactSlide: true,
    slides: [
      { id: 'cover', kind: 'cover', label: 'Cover Poster' },
      { id: 'photo-b', kind: 'photo', photoUrl: 'https://images.example.com/bedroom.jpg', label: 'Photo 2' },
      { id: 'photo-a', kind: 'photo', photoUrl: 'https://images.example.com/living.jpg', label: 'Photo 1' },
      { id: 'contact', kind: 'contact', label: 'Contact & Enquiry' },
    ],
  };

  const design: StoredPosterDesign = {
    templateId: 'luxury_black_gold',
    brandColor: '#C9A227',
    rentHighlightStyle: 'outlined',
    fieldVisibility: {
      showDeposit: true,
      showPropertyType: true,
      showFurnishing: true,
      showLocation: true,
      showListingId: true,
      showAvailability: true,
      showBrokerage: false,
      showContact: true,
    },
  };

  const saveRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'draft-carousel-roundtrip',
        postType: 'carousel',
        carouselConfig,
        listingKind: 'property',
        listingCode: 'WB-CAR-DRAFT',
        listingTitle: 'Luxury 3BHK Koregaon Park',
        locality: 'Koregaon Park',
        monthlyRent: 65000,
        deposit: 130000,
        propertyType: '3BHK',
        posterAspect: '1:1',
        posterHeadline: 'Luxury 3BHK KP',
        posterDesign: design,
        imageUrl: 'https://images.example.com/bedroom.jpg',
        caption: 'Carousel draft with custom slide ordering.',
        hashtags: ['#WithBroker', '#KoregaonPark'],
      },
    },
    saveRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(saveRes.statusCode, 200);

  const listRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    { method: 'GET', headers: { authorization: 'Bearer valid' } },
    listRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(listRes.statusCode, 200);
  const loaded = (listRes.jsonBody as { posts: any[] }).posts.find(
    (p) => p.id === 'draft-carousel-roundtrip'
  );
  assert.ok(loaded);
  assert.equal(loaded.postType, 'carousel');
  assert.equal(loaded.posterAspect, '1:1');
  assert.deepEqual(loaded.posterDesign, design);
  assert.equal(loaded.carouselConfig.includeContactSlide, true);
  assert.deepEqual(
    loaded.carouselConfig.slides.map((s: any) => s.id),
    ['cover', 'photo-b', 'photo-a', 'contact']
  );

  // Backward compatibility: saving a single-image draft sets postType='single' and carouselConfig=null
  const singleRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'draft-single-compat',
        listingCode: 'WB-SINGLE-1',
        caption: 'Legacy single post without postType specified.',
        hashtags: ['#WithBroker'],
      },
    },
    singleRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(singleRes.statusCode, 200);
  const singlePost = (singleRes.jsonBody as { post: any }).post;
  assert.equal(singlePost.postType, 'single');
  assert.equal(singlePost.carouselConfig, null);
});

test('migration 005_instagram_carousel.sql is additive, idempotent, and safe to execute', () => {
  const migrationPath = path.resolve(process.cwd(), 'migrations', '005_instagram_carousel.sql');
  assert.ok(fs.existsSync(migrationPath), 'Expected migrations/005_instagram_carousel.sql to exist');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+post_type/i);
  assert.match(sql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+carousel_config\s+JSONB\s+NULL/i);
  assert.match(sql, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_crm_instagram_posters_listing_sha256/i);
  assert.equal(/\b(DROP|TRUNCATE|DELETE|ALTER\s+COLUMN)\b/i.test(sql), false);
});

test('Reel publishing executes non-blocking start -> status -> finalize, blocks duplicates, and never leaks secrets', async () => {
  const storage = createMemoryInstagramStorage();
  await storage.saveConnection(makeStoredConnection());
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  const captured: { createBody: URLSearchParams | null; publishCalls: number } = {
    createBody: null,
    publishCalls: 0,
  };

  const fetchImpl = async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = getReqUrl(input);
    const params = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
    if (url.includes('/me/permissions')) {
      return makeJsonResponse(200, {
        data: [
          { permission: 'instagram_basic', status: 'granted' },
          { permission: 'instagram_content_publish', status: 'granted' },
        ],
      });
    }
    if (url.includes('/content_publishing_limit')) {
      return makeJsonResponse(200, { data: [{ quota_usage: 1, config: { quota_total: 50 } }] });
    }
    if (url.endsWith('/media')) {
      captured.createBody = params;
      return makeJsonResponse(200, { id: 'reel_container_42' });
    }
    if (url.includes('/reel_container_42')) {
      return makeJsonResponse(200, { status_code: 'FINISHED', status: 'Finished' });
    }
    if (url.endsWith('/media_publish')) {
      captured.publishCalls += 1;
      assert.equal(params.get('creation_id'), 'reel_container_42');
      return makeJsonResponse(200, { id: 'ig_reel_media_888' });
    }
    if (url.includes('/ig_reel_media_888')) {
      return makeJsonResponse(200, {
        id: 'ig_reel_media_888',
        permalink: 'https://www.instagram.com/reel/WBREEL888/',
      });
    }
    return makeJsonResponse(404, {});
  };

  const result = await executeOneClickInstagramReelPublish({
    postId: 'post-reel-1',
    idempotencyKey: 'idem-reel-001',
    listingKind: 'property',
    listingCode: 'WB-REEL-1',
    listingTitle: '2BHK Luxury Flat in Baner',
    locality: 'Baner',
    monthlyRent: 32000,
    deposit: 64000,
    propertyType: '2BHK',
    videoUrl: 'https://cdn.withbrokers.in/reels/wb-reel-1.mp4',
    reelConfig: {
      templateId: 'royal_purple',
      durationSec: 15,
      fps: 30,
      width: 1080,
      height: 1920,
      transitionSpeed: 'normal',
      transitionStyle: 'crossfade',
      musicTrackId: 'upbeat_modern',
      musicVolume: 0.45,
      muted: false,
      openingHook: 'Verified 2BHK in Baner',
      ctaText: 'DM WB-REEL-1 for visit',
      selectedPhotos: ['https://images.example.com/1.jpg'],
    },
    caption: 'Tour this spacious 2BHK in Baner, Pune.',
    hashtags: ['#WithBroker', '#BanerPune'],
    expectedAccountHandle: '@with_brokers',
    adminEmail: 'admin@withbrokers.in',
    storage,
    env: TEST_ENV,
    containerPollDelayMs: 0,
    fetchImpl,
  });

  assert.equal(result.mediaId, 'ig_reel_media_888');
  assert.equal(result.permalink, 'https://www.instagram.com/reel/WBREEL888/');
  assert.equal(result.post.postType, 'reel');
  assert.ok(captured.createBody);
  assert.equal(captured.createBody.get('media_type'), 'REELS');
  assert.equal(captured.createBody.get('video_url'), 'https://cdn.withbrokers.in/reels/wb-reel-1.mp4');
  assert.equal(captured.createBody.get('share_to_feed'), 'true');
  assert.equal(captured.publishCalls, 1);
  assert.equal(JSON.stringify(result).includes(TEST_ACCESS_TOKEN), false);

  // HTTP route validation: rejects unauthorized 403 and insecure HTTP video URL 400
  const unauthRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: {},
      body: { postType: 'reel', idempotencyKey: 'idem-reel-unauth', listingCode: 'WB-REEL-1' },
    },
    unauthRes,
    { verifyAdmin: async () => ({ ok: false as const, status: 403 as const, error: 'Admin only' }), storage, env: TEST_ENV }
  );
  assert.equal(unauthRes.statusCode, 403);

  const badUrlRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'reel',
        idempotencyKey: 'idem-reel-badurl',
        listingCode: 'WB-REEL-2',
        videoUrl: 'http://insecure.example.com/reel.mp4',
      },
    },
    badUrlRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(badUrlRes.statusCode, 400);
  assert.equal((badUrlRes.jsonBody as { code: string }).code, 'INVALID_REEL_VIDEO_URL');

  // Duplicate Reel publish for same listing returns 409
  const dupRes = makeMockRes();
  await handleInstagramRequest(
    'publish',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        postType: 'reel',
        idempotencyKey: 'idem-reel-dup',
        listingCode: 'WB-REEL-1',
        videoUrl: 'https://cdn.withbrokers.in/reels/wb-reel-1.mp4',
      },
    },
    dupRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV, fetchImpl }
  );
  assert.equal(dupRes.statusCode, 409);
});

test('Reel draft save-and-restore preserves exact config metadata without video bytes', async () => {
  const storage = createMemoryInstagramStorage();
  const allowAuth = async () => ({ ok: true as const, uid: 'admin-1', email: 'admin@withbrokers.in' });

  const saveRes = makeMockRes();
  await handleInstagramRequest(
    'posts',
    {
      method: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: {
        id: 'draft-reel-restore-1',
        postType: 'reel',
        listingKind: 'roommate',
        listingCode: 'WB-RM-55',
        listingTitle: 'Shared Master Room in Wakad',
        locality: 'Wakad',
        monthlyRent: 14500,
        caption: 'Looking for a friendly flatmate in Wakad.',
        hashtags: ['#WithBroker', '#FlatmatesPune'],
        reelConfig: {
          templateId: 'roommate_flatmate',
          durationSec: 20,
          transitionSpeed: 'fast',
          transitionStyle: 'slide',
          musicTrackId: 'warm_pulse',
          musicVolume: 0.6,
          muted: false,
          openingHook: 'Flatmate wanted in Wakad!',
          ctaText: 'DM WB-RM-55',
          selectedPhotos: ['https://images.example.com/r1.jpg', 'https://images.example.com/r2.jpg'],
        },
      },
    },
    saveRes,
    { verifyAdmin: allowAuth, storage, env: TEST_ENV }
  );
  assert.equal(saveRes.statusCode, 200);
  const saved = (saveRes.jsonBody as { post: any }).post;
  assert.equal(saved.postType, 'reel');
  assert.equal(saved.reelConfig.templateId, 'roommate_flatmate');
  assert.equal(saved.reelConfig.durationSec, 20);
  assert.equal(saved.reelConfig.musicTrackId, 'warm_pulse');
  assert.deepEqual(saved.reelConfig.selectedPhotos, [
    'https://images.example.com/r1.jpg',
    'https://images.example.com/r2.jpg',
  ]);
});

test('migration 006_instagram_reels.sql is additive, idempotent, and safe to execute', () => {
  const migrationPath = path.resolve(process.cwd(), 'migrations', '006_instagram_reels.sql');
  assert.ok(fs.existsSync(migrationPath), 'Expected migrations/006_instagram_reels.sql to exist');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+reel_config\s+JSONB\s+NULL/i);
  assert.match(sql, /CHECK\s*\(\s*post_type\s+IN\s*\(\s*'single'\s*,\s*'carousel'\s*,\s*'reel'\s*\)\s*\)/i);
  assert.equal(/\b(TRUNCATE|DELETE|DROP\s+TABLE|DROP\s+COLUMN|BYTEA)\b/i.test(sql), false);
});


