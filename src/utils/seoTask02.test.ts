import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CORE_PUNE_TARGET_AREA_SLUGS,
  PUNE_SEO_AREAS,
  STATIC_SEO_LASTMOD,
  propertyMatchesSeoArea,
  resolveSeoLandingRoute,
} from '../data/seoCatalog';
import { SAMPLE_PROPERTIES } from '../data/properties';
import { BASELINE_ROOMMATE_LISTINGS } from '../data/roommates';
import {
  buildSeoTitleWithBrand,
  buildSmartPropertyMeta,
  buildSmartRoommateMeta,
  extractCleanPrimaryLocality,
  isMalformedLocalityLabel,
  sanitizeSeoLocationText,
} from './seoText';
import { isRawCoordinateOrCode } from './propertyLogic';
import {
  ANALYTICS_DEDUP_MAX_KEYS,
  isAdminAnalyticsPath,
  isDuplicateAnalyticsEvent,
  resetAnalyticsDedupForTest,
  sanitizeAnalyticsExtras,
  sanitizeDataLayerPayload,
  shouldSendAnalyticsForConsent,
} from './analyticsPolicy';
import {
  buildPropertyOgMetadata,
  classifyFirestoreLookupFailure,
  fetchPublicPropertyForOgWithStatus,
  injectOwnerFormIntoHtml,
  injectPropertyOgIntoHtml,
  injectRoommateOgIntoHtml,
  injectSeoLandingIntoHtml,
  injectSpaRouteIntoHtml,
  resetSsrCachesForTest,
} from '../lib/propertyOg';
import { buildClientPageMetadata } from './seoMetadata';
import sitemapHandler, {
  buildSitemapXml,
  computeLocationLastmodMapFromRows,
  generateLiveSitemapOutcome,
  resetSitemapLastKnownGoodCacheForTest,
} from '../../api/sitemap';
import propertyHandler from '../../api/property';

const MOCK_HTML = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Default</title><meta name="description" content="Default" /><link rel="canonical" href="https://www.withbrokers.in/" /><script type="application/ld+json">{"@type":"WebSite"}</script></head><body><div id="root"><!--ssr-outlet-start--><main>Fallback</main><!--ssr-outlet-end--></div></body></html>`;

function createMockRes() {
  const headers = new Map<string, string>();
  let body = '';
  return {
    statusCode: 200,
    headers,
    setHeader(key: string, value: string | number | readonly string[]) {
      headers.set(String(key).toLowerCase(), String(value));
    },
    end(chunk?: unknown) {
      if (chunk !== undefined) {
        body += String(chunk);
      }
    },
    getBody: () => body,
    getHeader: (k: string) => headers.get(k.toLowerCase()),
  };
}

test('Task 02: Karve Nagar resolves cleanly and is separated from Kothrud', () => {
  const route = resolveSeoLandingRoute('/flats-for-rent-in-karve-nagar-pune');
  assert.equal(route?.type, 'location');
  assert.equal(route?.canonicalPath, '/flats-for-rent-in-karve-nagar-pune');
  assert.equal(route?.type === 'location' ? route.area.name : '', 'Karve Nagar');

  const karve = PUNE_SEO_AREAS.find((a) => a.slug === 'karve-nagar');
  const kothrud = PUNE_SEO_AREAS.find((a) => a.slug === 'kothrud');
  assert.ok(karve && kothrud);
  assert.ok(!kothrud.matchKeywords.includes('karve nagar'));

  const karveFlat = {
    ...SAMPLE_PROPERTIES[0],
    locality: 'Karve Nagar, Pune',
    subLocality: 'Near Cummins College',
    localitySlug: 'karve-nagar',
    title: '1BHK Flat in Karve Nagar',
  };
  assert.equal(propertyMatchesSeoArea(karveFlat, karve), true);
  assert.equal(propertyMatchesSeoArea(karveFlat, kothrud), false);

  for (const target of [
    'wadgaon-sheri',
    'viman-nagar',
    'kharadi',
    'chandan-nagar',
    'lohegaon',
    'mundhwa',
    'keshav-nagar',
    'koregaon-park',
    'hadapsar',
    'kothrud',
    'karve-nagar',
  ]) {
    assert.ok(
      CORE_PUNE_TARGET_AREA_SLUGS.includes(target as (typeof CORE_PUNE_TARGET_AREA_SLUGS)[number]),
      `CORE_PUNE_TARGET_AREA_SLUGS must include ${target}`
    );
  }
});

test('Task 02: malformed locality labels like "2b" are rejected safely', () => {
  for (const bad of ['', '2b', '1a', 'b2', '411014', '31/2/3/31', 'a', '18.55, 73.92']) {
    assert.equal(isMalformedLocalityLabel(bad), true, `Expected malformed: ${bad}`);
  }
  assert.equal(isMalformedLocalityLabel('Kharadi'), false);
  assert.equal(isMalformedLocalityLabel('Karve Nagar'), false);
  assert.equal(isRawCoordinateOrCode('2b'), true);
  assert.equal(isRawCoordinateOrCode('Wadgaon Sheri'), false);
});

test('Task 02: SEO metadata sanitization strips Plus Codes, GPS, survey numbers, internal IDs, and duplicate brands', () => {
  const dirty = 'HV3F+9M4, Survey No. 45/2/1, Plot 31/2/3/31, 18.5523, 73.9345, WB-1009, Kharadi, Pune, Pune, Maharashtra, 411014';
  const cleaned = sanitizeSeoLocationText(dirty);
  assert.ok(!/HV3F\+9M4/i.test(cleaned));
  assert.ok(!/Survey No/i.test(cleaned));
  assert.ok(!/18\.5523/.test(cleaned));
  assert.ok(!/WB-1009/.test(cleaned));
  assert.ok(!/411014/.test(cleaned));
  assert.ok(cleaned.includes('Kharadi'));
  assert.equal(extractCleanPrimaryLocality(dirty), 'Kharadi, Pune');
  assert.equal(
    sanitizeSeoLocationText('Wadgaon Sheri, Somnath Nagar, Near Symbiosis, S.No. 14/2, Pune'),
    'Wadgaon Sheri, Somnath Nagar, Near Symbiosis, Pune'
  );

  const dedupBrand = buildSeoTitleWithBrand('1BHK Flat in Kharadi | WithBroker Pune', 'WithBroker', 65);
  assert.equal((dedupBrand.match(/WithBroker/g) || []).length, 1);
  assert.ok(dedupBrand.length <= 65);

  const smartProp = buildSmartPropertyMeta({
    title: 'HV3F+9M4 Spacious 2BHK Flat in Survey No. 12 Kharadi WB-1042 | WithBroker',
    propertyType: '2BHK',
    locality: dirty,
    monthlyRent: 24000,
    securityDeposit: 50000,
    furnishing: 'Semi-Furnished',
    shortDescription: 'Near EON IT Park, 18.5523, 73.9345 balcony and covered parking available for family or bachelors.',
  });
  assert.ok(smartProp.title.length <= 65, `Title too long: ${smartProp.title}`);
  assert.ok(smartProp.description.length <= 160, `Description too long: ${smartProp.description}`);
  assert.ok(!/HV3F\+9M4|18\.5523|Survey No|WB-1042/i.test(smartProp.title));
  assert.ok(!/HV3F\+9M4|18\.5523|Survey No|WB-1042/i.test(smartProp.description));

  const smartRm = buildSmartRoommateMeta({
    roomType: 'Private Room',
    location: 'HV3F+9M4 Viman Nagar, Pune',
    rent: 11000,
    deposit: 22000,
    furnishing: 'Fully Furnished',
    preferredGender: 'Female',
    peopleRequired: 1,
    description: 'Walkable from Symbiosis and Phoenix Mall, quiet flat.',
  });
  assert.ok(smartRm.title.length <= 65);
  assert.ok(smartRm.description.length <= 160);
  assert.ok(!/HV3F\+9M4/i.test(smartRm.title));
});

test('Task 02: client and SSR property metadata emit matching clean titles and RealEstateListing schema', () => {
  const prop = SAMPLE_PROPERTIES[0];
  const clientMeta = buildClientPageMetadata(prop, 'public', 'https://www.withbrokers.in');
  const ssrMeta = buildPropertyOgMetadata(
    {
      propertyCode: prop.propertyCode,
      title: prop.title,
      propertyType: prop.propertyType,
      locality: prop.locality,
      subLocality: prop.subLocality,
      monthlyRent: prop.monthlyRent,
      securityDeposit: prop.securityDeposit,
      brokerageStatus: prop.brokerageStatus,
      brokerageAmount: prop.brokerageAmount,
      furnishing: prop.furnishing,
      availabilityLabel: prop.availabilityLabel,
      workflowStatus: prop.workflowStatus || 'Available',
      shortDescription: prop.shortDescription,
      fullDescription: prop.fullDescription,
      facilities: prop.facilities,
      availableFrom: prop.availableFrom,
      suitableFor: prop.suitableFor,
      parking: prop.parking,
      firstImage: prop.images[0] || '',
      updatedAtVersion: '',
    },
    'https://www.withbrokers.in'
  );
  assert.equal(clientMeta.title, ssrMeta.ogTitle);
  assert.equal(clientMeta.description, ssrMeta.ogDescription);
  const clientGraph = clientMeta.jsonLd['@graph'] as Array<Record<string, unknown>>;
  assert.ok(clientGraph.some((node) => node['@type'] === 'RealEstateListing'));
});

test('Task 02: SSR #root HTML enriches property, roommate, category, guide, owner form, and homepage while escaping XSS', () => {
  const xssProp = {
    propertyCode: 'WB-9001',
    title: '1BHK <script>alert(1)</script> Flat',
    propertyType: '1BHK',
    locality: 'Wadgaon Sheri',
    subLocality: 'Near Bus Stop',
    monthlyRent: 16000,
    securityDeposit: 32000,
    brokerageStatus: 'No Brokerage',
    brokerageAmount: 0,
    furnishing: 'Semi-Furnished',
    availabilityLabel: 'Available',
    workflowStatus: 'Available',
    shortDescription: 'Clean flat with <img src=x onerror=alert(1)>',
    fullDescription: 'Full details with covered parking and lift.',
    facilities: ['Lift', 'Power Backup', '<svg onload=alert(1)>'],
    availableFrom: 'Immediate',
    suitableFor: 'Family / Bachelors',
    parking: 'Covered Bike Parking',
    firstImage: '/assets/properties/flat-1/photo-1.jpeg',
    updatedAtVersion: '100',
  };
  const propHtml = injectPropertyOgIntoHtml(MOCK_HTML, xssProp, 'https://www.withbrokers.in', {
    relatedProperties: [SAMPLE_PROPERTIES[1]],
  });
  assert.ok(!propHtml.includes('<script>alert(1)</script>'));
  assert.ok(!propHtml.includes('<img src=x onerror=alert(1)>'));
  assert.ok(!propHtml.includes('<svg onload=alert(1)>'));
  assert.ok(propHtml.includes('Property Highlights'));
  assert.ok(propHtml.includes('Facilities &amp; Amenities'));
  assert.ok(propHtml.includes('Similar Rental Flats in Pune'));
  assert.ok(propHtml.includes('/flats-for-rent-in-wadgaon-sheri-pune'));
  assert.ok(!propHtml.includes('og:image:width'), 'Do not emit hardcoded inaccurate og:image dimensions');

  const rmHtml = injectRoommateOgIntoHtml(
    MOCK_HTML,
    {
      listingCode: 'WB-RM-9001',
      roomType: 'Private Room',
      flatOccupancy: '2BHK',
      location: 'Viman Nagar',
      publicBuildingName: 'Clover Park',
      rent: 12000,
      deposit: 24000,
      furnishing: 'Fully Furnished',
      preferredGender: 'Female',
      peopleRequired: 1,
      urgent: false,
      status: 'Active',
      description: 'Clean room with <script>bad()</script>',
      firstImage: '/assets/properties/flat-1/photo-1.jpeg',
      updatedAtVersion: '',
    },
    'https://www.withbrokers.in',
    { relatedRoommates: BASELINE_ROOMMATE_LISTINGS }
  );
  assert.ok(!rmHtml.includes('<script>bad()</script>'));
  assert.ok(rmHtml.includes('Roommate Vacancy Details'));
  assert.ok(rmHtml.includes('/roommates-in-viman-nagar-pune'));

  const categoryHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/1bhk-flats-for-rent-in-pune',
    'https://www.withbrokers.in',
    { matchedProperties: SAMPLE_PROPERTIES, matchedRoommates: BASELINE_ROOMMATE_LISTINGS }
  );
  assert.ok(categoryHtml?.includes('Live 1BHK Properties in Pune'));

  const guideHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/guides/how-to-find-a-flat-for-rent-in-pune',
    'https://www.withbrokers.in',
    { matchedProperties: SAMPLE_PROPERTIES.slice(0, 2) }
  );
  assert.ok(guideHtml?.includes('Active Pune Rental Listings to Explore'));
  assert.ok(guideHtml?.includes('<h2>'));

  const ownerHtml = injectOwnerFormIntoHtml(MOCK_HTML, 'https://www.withbrokers.in');
  assert.ok(ownerHtml.includes('How Free Property Listing Works'));
  assert.ok(ownerHtml.includes('Owner Submission FAQ'));

  const homeHtml = injectSpaRouteIntoHtml(MOCK_HTML, '/', 'https://www.withbrokers.in', {
    properties: SAMPLE_PROPERTIES.slice(0, 2),
    roommates: BASELINE_ROOMMATE_LISTINGS.slice(0, 1),
    source: 'firestore',
  });
  assert.ok(homeHtml?.includes('Active Rental Flats in Pune'));
  assert.ok(homeHtml?.includes('Popular Pune Localities with Live Flats'));
});

test('Task 02: sitemap omits fake today lastmod when unknown, computes real area dates, and handles DB outage safely', async () => {
  const xmlUnknownDate = buildSitemapXml({
    properties: [{ code: 'WB-1001', lastmod: '' }],
    roommates: [{ code: 'WB-RM-1001', lastmod: '' }],
    today: '2099-01-01',
  });
  assert.ok(!xmlUnknownDate.includes('<lastmod>2099-01-01</lastmod>'), 'Sitemap must never stamp fake today dates');
  assert.ok(xmlUnknownDate.includes(`<lastmod>${STATIC_SEO_LASTMOD}</lastmod>`));

  const areaDates = computeLocationLastmodMapFromRows(
    [
      {
        document: {
          name: 'projects/test/databases/(default)/documents/public_properties/WB-1001',
          fields: {
            propertyCode: { stringValue: 'WB-1001' },
            workflowStatus: { stringValue: 'Available' },
            availabilityLabel: { stringValue: 'Available' },
            locality: { stringValue: 'Wadgaon Sheri' },
            updatedAt: { timestampValue: '2026-12-10T00:00:00Z' },
          },
        },
      },
    ],
    []
  );
  assert.equal(areaDates['/flats-for-rent-in-wadgaon-sheri-pune'], '2026-12-10');

  const originalFetch = globalThis.fetch;
  try {
    resetSitemapLastKnownGoodCacheForTest();
    // 1. Outage with empty cache -> 503 + Retry-After + no-store
    globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch;
    const outageOutcome = await generateLiveSitemapOutcome();
    assert.equal(outageOutcome.status, 503);
    assert.equal(outageOutcome.cacheState, 'unavailable');

    const res503 = createMockRes();
    await sitemapHandler({ headers: {} } as never, res503 as never);
    assert.equal(res503.statusCode, 503);
    assert.equal(res503.getHeader('retry-after'), '30');
    assert.equal(res503.getHeader('cache-control'), 'no-store');

    // 2. Healthy DB fetch -> 200 + cached as LKG
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const bodyStr = String(init?.body || '');
      if (bodyStr.includes('public_properties')) {
        return new Response(
          JSON.stringify([
            {
              document: {
                fields: {
                  propertyCode: { stringValue: 'WB-7777' },
                  locality: { stringValue: 'Kharadi' },
                  workflowStatus: { stringValue: 'Available' },
                  availabilityLabel: { stringValue: 'Available' },
                  updatedAt: { timestampValue: '2026-12-12T10:00:00Z' },
                },
              },
            },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const res200 = createMockRes();
    await sitemapHandler({ headers: {} } as never, res200 as never);
    assert.equal(res200.statusCode, 200);
    assert.ok(res200.getBody().includes('https://www.withbrokers.in/property/WB-7777'));
    assert.ok(res200.getBody().includes('<lastmod>2026-12-12</lastmod>'));
    assert.equal(res200.getHeader('x-sitemap-cache'), 'live');

    // 3. Subsequent DB outage -> serves stale LKG safely instead of fake fallback
    globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch;
    const resStale = createMockRes();
    await sitemapHandler({ headers: {} } as never, resStale as never);
    assert.equal(resStale.statusCode, 200);
    assert.equal(resStale.getHeader('x-sitemap-cache'), 'stale-lkg');
    assert.ok(resStale.getBody().includes('WB-7777'));
  } finally {
    globalThis.fetch = originalFetch;
    resetSitemapLastKnownGoodCacheForTest();
  }
});

test('Task 02: Firestore retry, 404/403/500/timeout handling, and HTTP 503 Retry-After headers', async () => {
  const originalFetch = globalThis.fetch;
  try {
    resetSsrCachesForTest();
    let calls = 0;
    // Transient 500 followed by 200 succeeds cleanly
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) return new Response('transient', { status: 500 });
      return new Response(
        JSON.stringify({
          fields: {
            propertyCode: { stringValue: 'WB-5555' },
            title: { stringValue: 'Sunny 1BHK Flat' },
            propertyType: { stringValue: '1BHK' },
            locality: { stringValue: 'Kharadi' },
            monthlyRent: { integerValue: '18000' },
            workflowStatus: { stringValue: 'Available' },
            availabilityLabel: { stringValue: 'Available' },
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const okRes = await fetchPublicPropertyForOgWithStatus('WB-5555');
    assert.equal(okRes.status, 'found');
    assert.equal(calls, 2);

    // Persistent 500 returns error -> api/property returns HTTP 503 + Retry-After + no-store
    resetSsrCachesForTest();
    globalThis.fetch = (async () => new Response('boom', { status: 500 })) as typeof fetch;
    const errRes = createMockRes();
    await propertyHandler(
      { url: '/property/WB-9999', query: { id: 'WB-9999' }, headers: { host: 'www.withbrokers.in' } } as never,
      errRes as never
    );
    assert.equal(errRes.statusCode, 503);
    assert.equal(errRes.getHeader('retry-after'), '30');
    assert.equal(errRes.getHeader('cache-control'), 'no-store');

    // Missing document 404 returns not_found (HTTP 404)
    resetSsrCachesForTest();
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 404, status: 'NOT_FOUND', message: 'Document not found' } }), {
        status: 404,
      })) as typeof fetch;
    const notFoundRes = createMockRes();
    await propertyHandler(
      { url: '/property/WB-4040', query: { id: 'WB-4040' }, headers: { host: 'www.withbrokers.in' } } as never,
      notFoundRes as never
    );
    assert.equal(notFoundRes.statusCode, 404);
    assert.equal(notFoundRes.getHeader('cache-control'), 'no-store');
    assert.equal(notFoundRes.getHeader('x-robots-tag'), 'noindex, nofollow');

    // Expired deadline aborts immediately without cascading calls
    let timeoutCalls = 0;
    globalThis.fetch = (async () => {
      timeoutCalls += 1;
      return new Response('never', { status: 500 });
    }) as typeof fetch;
    const expired = await fetchPublicPropertyForOgWithStatus('WB-8888', Date.now() - 10);
    assert.equal(expired.status, 'error');
    assert.equal(timeoutCalls, 0);

    // Classifier double-check
    assert.equal(
      classifyFirestoreLookupFailure(403, { code: 403, status: 'PERMISSION_DENIED', message: 'Missing permissions', reasons: [] }, false),
      'error'
    );
  } finally {
    globalThis.fetch = originalFetch;
    resetSsrCachesForTest();
  }
});

test('Task 02: analytics consent treats unset as NOT granted, scrubs PII, and deduplicates with bounded Map', () => {
  assert.equal(shouldSendAnalyticsForConsent('unset', false), false);
  assert.equal(shouldSendAnalyticsForConsent('opted_out', false), false);
  assert.equal(shouldSendAnalyticsForConsent('accepted', false), true);
  assert.equal(shouldSendAnalyticsForConsent('unset', true), true);

  assert.equal(isAdminAnalyticsPath('/admin'), true);
  assert.equal(isAdminAnalyticsPath('/admin/instagram'), true);
  assert.equal(isAdminAnalyticsPath('/flats-for-rent-in-pune'), false);

  const cleanExtras = sanitizeAnalyticsExtras({
    searchQuery: 'call me at +91 9834626078 or test@example.com in Kharadi',
    locality: 'Kharadi',
  });
  assert.ok(!cleanExtras.searchQuery.includes('9834626078'));
  assert.ok(!cleanExtras.searchQuery.includes('test@example.com'));
  assert.ok(cleanExtras.searchQuery.includes('Kharadi'));

  const dl = sanitizeDataLayerPayload({
    property_code: 'WB-1001',
    locality: 'Kharadi',
    owner_phone: '9834626078',
    user_email: 'secret@example.com',
    contact_name: 'Rahul',
    message: 'private note',
  });
  assert.equal(dl.property_code, 'WB-1001');
  assert.equal(dl.locality, 'Kharadi');
  assert.equal('owner_phone' in dl, false);
  assert.equal('user_email' in dl, false);
  assert.equal('contact_name' in dl, false);
  assert.equal('message' in dl, false);

  resetAnalyticsDedupForTest();
  assert.equal(isDuplicateAnalyticsEvent('evA', 1000), false);
  assert.equal(isDuplicateAnalyticsEvent('evB', 1050), false);
  assert.equal(isDuplicateAnalyticsEvent('evA', 1200), true, 'Distinct interleaved event must not reset dedup for evA');
  assert.equal(isDuplicateAnalyticsEvent('evA', 1900), false, 'Event after 800ms window must be allowed');

  // Verify bounded eviction never throws
  for (let i = 0; i < ANALYTICS_DEDUP_MAX_KEYS + 10; i += 1) {
    assert.equal(isDuplicateAnalyticsEvent(`k-${i}`, 2000 + i), false);
  }
  resetAnalyticsDedupForTest();
});

test('Task 02: robots.txt blocks /api/instagram/, index.html sets Consent Mode default denied before GTM, and vercel.json routes homepage through SSR', () => {
  const robots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.ok(robots.includes('Disallow: /api/instagram/'));
  assert.ok(robots.includes('Allow: /api/property-image/'));

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  const consentPos = indexHtml.indexOf("gtag('consent', 'default'");
  const gtmPos = indexHtml.indexOf('gtm.js?id=GTM-KFV72PMK');
  assert.ok(consentPos > 0 && gtmPos > consentPos, 'Consent Mode v2 default denied must run before GTM');
  assert.ok(indexHtml.includes("analytics_storage: 'denied'"));
  assert.ok(!indexHtml.includes('/flats-for-rent-in-lohegaon-pune'));
  assert.ok(!indexHtml.includes('/flats-for-rent-in-kalyani-nagar-pune'));
  assert.ok(!indexHtml.includes('/flats-for-rent-in-dhanori-pune'));
  assert.ok(indexHtml.includes('/flats-for-rent-in-karve-nagar-pune'));

  const vercel = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
    rewrites?: Array<{ source?: string; destination?: string }>;
  };
  assert.ok(vercel.rewrites?.some((r) => r.source === '/' && r.destination === '/api/seo-page?path=/'));
});
