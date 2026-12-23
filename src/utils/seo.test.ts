import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CORE_PUNE_TARGET_AREA_SLUGS,
  PUNE_SEO_AREAS,
  SEO_CATEGORY_PAGES,
  SEO_GUIDES,
  buildLocationSeoCopy,
  buildSeoPropertyAltText,
  extractPropertyCodeFromSlug,
  extractRoommateCodeFromSlug,
  resolveSeoLandingRoute,
} from '../data/seoCatalog';
import {
  buildClientPageMetadata,
  parseAppRoute,
} from './seoMetadata';
import {
  buildCoreEntityGraph,
  buildNotFoundHtml,
  buildPropertyOgMetadata,
  buildRoommateOgMetadata,
  classifyFirestoreLookupFailure,
  injectNoIndexIntoHtml,
  injectOwnerFormIntoHtml,
  injectPropertyOgIntoHtml,
  injectSeoLandingIntoHtml,
  injectSpaRouteIntoHtml,
  isNonCanonicalVercelHost,
} from '../lib/propertyOg';
import { buildSitemapXml } from '../../api/sitemap';
import {
  HOMEPAGE_SEO_DESCRIPTION,
  HOMEPAGE_SEO_TITLE,
  INSTAGRAM_URL,
  SAMPLE_PROPERTIES,
  SITE_NAME,
} from '../data/properties';

const MOCK_HTML = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Default</title><meta name="description" content="Default" /><link rel="canonical" href="https://www.withbrokers.in/" /><script type="application/ld+json">{"@type":"WebSite"}</script></head><body><div id="root"></div><noscript>Default</noscript></body></html>`;

test('SEO catalog covers 21 Pune areas (including Karve Nagar and all target localities), category hubs, and 7 rental guides with unique slugs', () => {
  assert.equal(PUNE_SEO_AREAS.length, 21);
  assert.equal(new Set(PUNE_SEO_AREAS.map((a) => a.slug)).size, 21);
  const slugSet = new Set(PUNE_SEO_AREAS.map((a) => a.slug));
  for (const requiredSlug of [
    'wadgaon-sheri',
    'viman-nagar',
    'kharadi',
    'chandan-nagar',
    'lohegaon',
    'mundhwa',
    'keshav-nagar',
    'kalyani-nagar',
    'koregaon-park',
    'dhanori',
    'hadapsar',
    'kothrud',
    'karve-nagar',
  ]) {
    assert.ok(slugSet.has(requiredSlug), `Missing priority Pune locality: ${requiredSlug}`);
    assert.ok(CORE_PUNE_TARGET_AREA_SLUGS.includes(requiredSlug as (typeof CORE_PUNE_TARGET_AREA_SLUGS)[number]));
  }
  assert.ok(SEO_CATEGORY_PAGES.length >= 10);
  assert.equal(new Set(SEO_CATEGORY_PAGES.map((c) => c.path)).size, SEO_CATEGORY_PAGES.length);
  assert.equal(SEO_GUIDES.length, 7);
  assert.equal(new Set(SEO_GUIDES.map((g) => g.path)).size, 7);
});

test('resolveSeoLandingRoute resolves About, Contact, FAQ, Pune location, category, guide, and /guides routes', () => {
  const about = resolveSeoLandingRoute('/about');
  assert.equal(about?.type, 'about');
  assert.equal(about?.canonicalPath, '/about');

  const aboutAlias = resolveSeoLandingRoute('/about-us/');
  assert.equal(aboutAlias?.type, 'about');
  assert.equal(aboutAlias?.canonicalPath, '/about');

  const contact = resolveSeoLandingRoute('/contact');
  assert.equal(contact?.type, 'contact');
  assert.equal(contact?.canonicalPath, '/contact');

  const contactAlias = resolveSeoLandingRoute('/contact-us');
  assert.equal(contactAlias?.type, 'contact');
  assert.equal(contactAlias?.canonicalPath, '/contact');

  const faq = resolveSeoLandingRoute('/faq');
  assert.equal(faq?.type, 'faq');
  assert.equal(faq?.canonicalPath, '/faq');

  const faqAlias = resolveSeoLandingRoute('/faqs');
  assert.equal(faqAlias?.type, 'faq');
  assert.equal(faqAlias?.canonicalPath, '/faq');

  const loc = resolveSeoLandingRoute('/flats-for-rent-in-wadgaon-sheri-pune/');
  assert.equal(loc?.type, 'location');
  assert.equal(loc?.type === 'location' ? loc.area.name : '', 'Wadgaon Sheri');
  assert.equal(loc?.type === 'location' ? loc.variant : '', 'flats');

  const rmLoc = resolveSeoLandingRoute('/roommates-in-viman-nagar-pune');
  assert.equal(rmLoc?.type, 'location');
  assert.equal(rmLoc?.type === 'location' ? rmLoc.variant : '', 'roommates');

  const cat = resolveSeoLandingRoute('/1bhk-flats-for-rent-in-pune');
  assert.equal(cat?.type, 'category');
  assert.equal(cat?.type === 'category' ? cat.category.filterPropertyType : '', '1BHK');

  const guide = resolveSeoLandingRoute('/guides/how-to-find-a-flat-for-rent-in-pune');
  assert.equal(guide?.type, 'guide');

  const guidesIndex = resolveSeoLandingRoute('/guides');
  assert.equal(guidesIndex?.type, 'guides-index');

  assert.equal(resolveSeoLandingRoute('/non-existent-pune-route'), null);
});

test('descriptive property and roommate slugs extract canonical listing codes', () => {
  assert.equal(extractPropertyCodeFromSlug('WB-1001'), 'WB-1001');
  assert.equal(
    extractPropertyCodeFromSlug('1bhk-flat-for-rent-wadgaon-sheri-pune-WB-1001'),
    'WB-1001'
  );
  assert.equal(extractPropertyCodeFromSlug('wb-flat-3'), 'wb-flat-3');
  assert.equal(extractRoommateCodeFromSlug('WB-RM-1001'), 'WB-RM-1001');
  assert.equal(
    extractRoommateCodeFromSlug('female-roommate-wakad-pune-WB-RM-1001'),
    'WB-RM-1001'
  );
});

test('WithBroker Pune brand identity, Organization + WebSite JSON-LD, and Instagram sameAs are consistent', () => {
  const homeMeta = buildClientPageMetadata(null, 'public', 'https://www.withbrokers.in');
  assert.equal(homeMeta.title, 'Flats for Rent in Pune | Rooms & Roommates | WithBroker Pune');
  assert.equal(
    homeMeta.description,
    'Find 1RK, 1BHK, 2BHK and 3BHK flats, rental rooms and roommates in Pune with WithBroker. Explore property listings or list your property for free.'
  );
  assert.equal(homeMeta.title, HOMEPAGE_SEO_TITLE);
  assert.equal(homeMeta.description, HOMEPAGE_SEO_DESCRIPTION);
  assert.equal(homeMeta.canonicalUrl, 'https://www.withbrokers.in/');

  const graph = (homeMeta.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
  const org = graph.find((item) => item['@type'] === 'Organization');
  const website = graph.find((item) => item['@type'] === 'WebSite');
  assert.ok(org, 'Homepage JSON-LD must include Organization');
  assert.ok(website, 'Homepage JSON-LD must include WebSite');
  assert.equal(org.name, 'WithBroker');
  assert.equal(org.url, 'https://www.withbrokers.in/');
  assert.ok(Array.isArray(org.sameAs) && org.sameAs.includes(INSTAGRAM_URL));
  assert.equal(website.name, SITE_NAME);
  assert.equal(website.url, 'https://www.withbrokers.in/');

  const ssrEntityGraph = buildCoreEntityGraph();
  const ssrOrg = ssrEntityGraph.find((item) => item['@type'] === 'Organization');
  const ssrSite = ssrEntityGraph.find((item) => item['@type'] === 'WebSite');
  assert.ok(ssrOrg && ssrSite);
  assert.ok(Array.isArray(ssrOrg.sameAs) && ssrOrg.sameAs.includes(INSTAGRAM_URL));
  assert.equal(ssrSite.name, 'WithBroker Pune');
});

test('canonical URLs are locked to https://www.withbrokers.in even when rendered on preview hostnames', () => {
  const propMeta = buildPropertyOgMetadata(
    {
      propertyCode: 'WB-1001',
      title: '1BHK Flat in Wadgaon Sheri',
      propertyType: '1BHK',
      locality: 'Wadgaon Sheri',
      subLocality: 'Near Phoenix Mall',
      monthlyRent: 15000,
      furnishing: 'Semi-Furnished',
      availabilityLabel: 'Available',
      workflowStatus: 'Available',
      shortDescription: 'Clean 1BHK flat',
      fullDescription: 'Clean 1BHK flat in Wadgaon Sheri',
      firstImage: '/assets/properties/flat-1/photo-1.jpeg',
      updatedAtVersion: '',
    },
    'https://preview-branch.vercel.app'
  );
  assert.equal(propMeta.ogUrl, 'https://www.withbrokers.in/property/WB-1001');

  const rmMeta = buildRoommateOgMetadata(
    {
      listingCode: 'WB-RM-1001',
      location: 'Viman Nagar',
      publicBuildingName: 'Clover Park',
      roomType: 'Private Room',
      furnishing: 'Fully Furnished',
      preferredGender: 'Female',
      peopleRequired: 1,
      rent: 11000,
      deposit: 22000,
      description: 'Roommate wanted in Viman Nagar',
      firstImage: '/assets/properties/flat-1/photo-1.jpeg',
      updatedAtVersion: '',
      status: 'Active',
      flatOccupancy: '2BHK',
      urgent: false,
    },
    'https://preview-branch.vercel.app'
  );
  assert.equal(rmMeta.ogUrl, 'https://www.withbrokers.in/roommate/WB-RM-1001');
});

test('parseAppRoute and buildClientPageMetadata produce unique titles, canonicals, and schema graphs', () => {
  const adminRoute = parseAppRoute('/admin', '', '');
  assert.equal(adminRoute.view, 'admin');

  const aboutRoute = parseAppRoute('/about', '', '');
  assert.equal(aboutRoute.seoPage?.type, 'about');
  const aboutMeta = buildClientPageMetadata(null, 'public', 'https://www.withbrokers.in', null, aboutRoute.seoPage);
  assert.equal(aboutMeta.canonicalUrl, 'https://www.withbrokers.in/about');
  const aboutGraph = (aboutMeta.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
  assert.ok(aboutGraph.some((schema) => schema['@type'] === 'AboutPage'));
  assert.ok(aboutGraph.some((schema) => schema['@type'] === 'Organization'));

  const contactRoute = parseAppRoute('/contact', '', '');
  assert.equal(contactRoute.seoPage?.type, 'contact');
  const contactMeta = buildClientPageMetadata(null, 'public', 'https://www.withbrokers.in', null, contactRoute.seoPage);
  assert.equal(contactMeta.canonicalUrl, 'https://www.withbrokers.in/contact');
  const contactGraph = (contactMeta.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
  assert.ok(contactGraph.some((schema) => schema['@type'] === 'ContactPage'));

  const faqRoute = parseAppRoute('/faq', '', '');
  assert.equal(faqRoute.seoPage?.type, 'faq');
  const faqMeta = buildClientPageMetadata(null, 'public', 'https://www.withbrokers.in', null, faqRoute.seoPage);
  assert.equal(faqMeta.canonicalUrl, 'https://www.withbrokers.in/faq');
  const faqGraph = (faqMeta.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
  assert.ok(faqGraph.some((schema) => schema['@type'] === 'FAQPage'));

  const locRoute = parseAppRoute('/flats-for-rent-in-kharadi-pune', '', '');
  assert.equal(locRoute.seoPage?.type, 'location');
  const locMeta = buildClientPageMetadata(
    null,
    'public',
    'https://www.withbrokers.in',
    null,
    locRoute.seoPage
  );
  assert.ok(locMeta.title.includes('Kharadi'));
  assert.equal(locMeta.canonicalUrl, 'https://www.withbrokers.in/flats-for-rent-in-kharadi-pune');
  const graph = (locMeta.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
  assert.ok(
    graph.some((schema) => schema['@type'] === 'Organization'),
    'Location page must emit Organization schema'
  );
  assert.ok(
    graph.some((schema) => schema['@type'] === 'BreadcrumbList'),
    'Location page must emit BreadcrumbList schema'
  );
  assert.ok(
    graph.some((schema) => schema['@type'] === 'FAQPage'),
    'Location page must emit FAQPage schema'
  );

  const propRoute = parseAppRoute('/property/1bhk-flat-for-rent-wadgaon-sheri-WB-1001', '', '');
  assert.equal(propRoute.propertyId, 'WB-1001');

  const flatMeta = buildClientPageMetadata(
    SAMPLE_PROPERTIES[0],
    'public',
    'https://www.withbrokers.in'
  );
  assert.equal(flatMeta.canonicalUrl, `https://www.withbrokers.in/property/${SAMPLE_PROPERTIES[0].propertyCode}`);
  assert.ok(flatMeta.description.includes('/month'));
});

test('SSR HTML injectors replace default head tags and emit clean JSON-LD and visible #root content', () => {
  const locationHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/flats-for-rent-in-wadgaon-sheri-pune',
    'https://www.withbrokers.in'
  );
  assert.ok(locationHtml);
  const expectedCopy = buildLocationSeoCopy(PUNE_SEO_AREAS[0], 'flats');
  assert.ok(locationHtml.includes(`<title>${expectedCopy.title.replace(/&/g, '&amp;')}</title>`));
  assert.ok(
    locationHtml.includes(
      'rel="canonical" href="https://www.withbrokers.in/flats-for-rent-in-wadgaon-sheri-pune"'
    )
  );
  assert.ok(locationHtml.includes('"@type":"Organization"'));
  assert.ok(locationHtml.includes('"@type":"FAQPage"'));
  assert.ok(locationHtml.includes('<h1>Flats for Rent in Wadgaon Sheri, Pune</h1>'));
  assert.ok(locationHtml.includes('content="WithBroker Pune"'));

  const aboutHtml = injectSeoLandingIntoHtml(MOCK_HTML, '/about-us', 'https://preview.vercel.app');
  assert.ok(aboutHtml);
  assert.ok(aboutHtml.includes('rel="canonical" href="https://www.withbrokers.in/about"'));
  assert.ok(aboutHtml.includes('"@type":"AboutPage"'));
  assert.ok(aboutHtml.includes(INSTAGRAM_URL));

  const contactHtml = injectSeoLandingIntoHtml(MOCK_HTML, '/contact', 'https://www.withbrokers.in');
  assert.ok(contactHtml);
  assert.ok(contactHtml.includes('rel="canonical" href="https://www.withbrokers.in/contact"'));
  assert.ok(contactHtml.includes('"@type":"ContactPage"'));

  const faqHtml = injectSeoLandingIntoHtml(MOCK_HTML, '/faq', 'https://www.withbrokers.in');
  assert.ok(faqHtml);
  assert.ok(faqHtml.includes('rel="canonical" href="https://www.withbrokers.in/faq"'));
  assert.ok(faqHtml.includes('"@type":"FAQPage"'));

  const ownerFormHtml = injectOwnerFormIntoHtml(MOCK_HTML, 'https://www.withbrokers.in');
  assert.ok(ownerFormHtml.includes('rel="canonical" href="https://www.withbrokers.in/owner-add-property"'));
  assert.ok(ownerFormHtml.includes('<meta name="robots" content="index, follow, max-image-preview:large" />'));

  const noIndexHtml = injectNoIndexIntoHtml(MOCK_HTML, 'Admin | WithBroker', 'Private');
  assert.ok(noIndexHtml.includes('<meta name="robots" content="noindex, nofollow" />'));

  const rentedHtml = injectPropertyOgIntoHtml(
    MOCK_HTML,
    {
      propertyCode: 'WB-1004',
      title: '2BHK Flat in Kharadi',
      propertyType: '2BHK',
      locality: 'Kharadi',
      subLocality: 'EON IT Park',
      monthlyRent: 24000,
      furnishing: 'Semi-Furnished',
      availabilityLabel: 'Rented Out',
      workflowStatus: 'Rented',
      shortDescription: 'Rented flat',
      fullDescription: 'Rented flat description',
      firstImage: '/assets/properties/flat-1/photo-1.jpeg',
      updatedAtVersion: '',
    },
    'https://www.withbrokers.in'
  );
  assert.ok(rentedHtml.includes('<meta name="robots" content="noindex, follow" />'));
  assert.ok(rentedHtml.includes('"@type":"RealEstateListing"'));
  assert.ok(rentedHtml.includes('"@type":"Organization"'));
});

test('index.html has exact homepage title, description, canonical, Instagram sameAs, and zero unrelated domain references', () => {
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(indexHtml.includes(`<title>${HOMEPAGE_SEO_TITLE.replace(/&/g, '&amp;')}</title>`));
  assert.ok(indexHtml.includes(`content="${HOMEPAGE_SEO_DESCRIPTION}"`));
  assert.ok(indexHtml.includes('rel="canonical" href="https://www.withbrokers.in/"'));
  assert.ok(indexHtml.includes('property="og:site_name" content="WithBroker Pune"'));
  assert.ok(indexHtml.includes(INSTAGRAM_URL));
  assert.ok(!/withbroker\.in\b/i.test(indexHtml), 'index.html must never reference unrelated withbroker.in');
});

test('buildSeoPropertyAltText generates descriptive Pune alt text', () => {
  const alt = buildSeoPropertyAltText(
    {
      propertyType: '1BHK',
      furnishing: 'Semi-Furnished',
      locality: 'Wadgaon Sheri',
      title: 'Sunny 1BHK',
    },
    1
  );
  assert.equal(alt, '1BHK semi-furnished flat for rent in Wadgaon Sheri, Pune — Photo 2');
});

test('sitemap includes About, Contact, FAQ, populated Pune areas, categories, guides, and excludes empty/duplicate areas and admin routes', () => {
  const xml = buildSitemapXml({
    properties: [{ code: 'WB-1001', lastmod: '2026-11-29' }],
    roommates: [{ code: 'WB-RM-1001', lastmod: '2026-11-29' }],
    today: '2026-12-05',
  });
  assert.ok(xml.includes('https://www.withbrokers.in/about'));
  assert.ok(xml.includes('https://www.withbrokers.in/contact'));
  assert.ok(xml.includes('https://www.withbrokers.in/faq'));
  assert.ok(xml.includes('https://www.withbrokers.in/flats-for-rent-in-wadgaon-sheri-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/roommates-in-wakad-pune'));
  assert.ok(!xml.includes('https://www.withbrokers.in/flats-for-rent-in-hadapsar-pune'));
  assert.ok(!/\/rooms-for-rent-in-(?!pune<)[a-z0-9-]+-pune/.test(xml));
  assert.ok(!xml.includes('/shared-room-in-'));
  assert.ok(xml.includes('https://www.withbrokers.in/rooms-for-rent-in-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/1bhk-flats-for-rent-in-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/guides/how-to-find-a-flat-for-rent-in-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/guides'));
  assert.ok(!xml.includes('/admin'));
  assert.ok(!xml.includes('/my-roommates'));
  assert.ok(!/withbroker\.in\b/i.test(xml));
});

test('SSR #root content, 404 HTML, SPA utility routes, and preview-host checks behave safely', () => {
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<div id="root"><!--ssr-outlet-start--><main'));
  assert.ok(!/<noscript>/i.test(indexHtml), 'index.html should keep fallback copy inside #root instead of hidden <noscript>');

  const locationHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/flats-for-rent-in-kharadi-pune',
    'https://www.withbrokers.in'
  );
  assert.ok(locationHtml);
  assert.ok(locationHtml.includes('<div id="root"><!--ssr-outlet-start--><main'));
  assert.ok(locationHtml.includes('<h1>Flats for Rent in Kharadi, Pune</h1>'));
  assert.ok(!/<noscript>/i.test(locationHtml));

  const notFound = buildNotFoundHtml(MOCK_HTML, 'https://www.withbrokers.in', 'Property WB-999999');
  assert.ok(notFound.includes('<meta name="robots" content="noindex, nofollow" />'));
  assert.ok(notFound.includes('<h1>404 — Page Not Found</h1>'));
  assert.ok(!notFound.includes('rel="canonical"'), '404 pages must never emit a canonical URL pointing to /');
  assert.ok(!notFound.includes('http-equiv="refresh"'), '404 pages must never meta-refresh redirect');

  const homeSsr = injectSpaRouteIntoHtml(MOCK_HTML, '/', 'https://www.withbrokers.in');
  assert.ok(homeSsr);
  assert.ok(homeSsr.includes('rel="canonical" href="https://www.withbrokers.in/"'));
  assert.ok(homeSsr.includes('<meta name="robots" content="index, follow'));

  const flatsAliasSsr = injectSpaRouteIntoHtml(MOCK_HTML, '/flats', 'https://www.withbrokers.in');
  assert.ok(flatsAliasSsr);
  assert.ok(flatsAliasSsr.includes('rel="canonical" href="https://www.withbrokers.in/flats-for-rent-in-pune"'));
  assert.ok(flatsAliasSsr.includes('<meta name="robots" content="noindex, follow" />'));

  assert.equal(injectSpaRouteIntoHtml(MOCK_HTML, '/unknown-fake-route', 'https://www.withbrokers.in'), null);

  assert.equal(isNonCanonicalVercelHost({ host: 'withbroker-git-main.vercel.app' }), true);
  assert.equal(isNonCanonicalVercelHost({ host: 'www.withbrokers.in' }), false);
  assert.equal(isNonCanonicalVercelHost({ host: 'withbrokers.in' }), false);
  assert.equal(isNonCanonicalVercelHost({ host: 'localhost:3000' }), false);
});

test('vercel.json and public/robots.txt enforce canonical redirects, 404 catch-all, and private API blocks', () => {
  const vercelRaw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(vercelRaw) as {
    trailingSlash?: boolean;
    headers?: Array<{ source?: string; headers?: Array<{ key?: string; value?: string }> }>;
    redirects?: Array<{ source?: string; destination?: string }>;
    rewrites?: Array<{ source?: string; destination?: string }>;
  };
  assert.equal(vercelCfg.trailingSlash, false);
  assert.ok(vercelCfg.redirects?.some((r) => r.source === '/index.html' && r.destination === '/'));
  assert.ok(vercelCfg.redirects?.some((r) => r.source === '/roommates/:id' && r.destination === '/roommate/:id'));
  assert.ok(vercelCfg.redirects?.some((r) => r.source === '/owner-form' && r.destination === '/owner-add-property'));
  assert.ok(vercelCfg.rewrites?.some((r) => r.destination === '/api/seo-page?path=/:path'));
  assert.ok(
    vercelCfg.headers?.some((h) =>
      h.headers?.some((hdr) => hdr.key === 'X-Robots-Tag' && hdr.value === 'noindex, nofollow')
    )
  );

  const robotsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
  assert.ok(robotsTxt.includes('Disallow: /admin'));
  assert.ok(robotsTxt.includes('Disallow: /api/admin/'));
  assert.ok(robotsTxt.includes('Disallow: /api/properties'));
  assert.ok(robotsTxt.includes('Disallow: /api/photos/'));
  assert.ok(robotsTxt.includes('Disallow: /api/submissions'));
  assert.ok(robotsTxt.includes('Allow: /api/property-image/'));
  assert.ok(robotsTxt.includes('Sitemap: https://www.withbrokers.in/sitemap.xml'));
});

test('Node 22.x engine, Firestore 403 vs 404/503 classification, locality noindex/unique content, and Vercel catch-all exclusions', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
    engines?: { node?: string };
  };
  assert.equal(pkg.engines?.node, '22.x');

  // 1. Confirmed doc-level 403 under healthy collection rules -> not_found (404)
  assert.equal(
    classifyFirestoreLookupFailure(
      403,
      { code: 403, status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.', reasons: [] },
      true
    ),
    'not_found'
  );
  // 2. Systemic 403 when collection health probe fails -> error (503)
  assert.equal(
    classifyFirestoreLookupFailure(
      403,
      { code: 403, status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.', reasons: [] },
      false
    ),
    'error'
  );
  // 3. Billing / disabled API / App Check 403 even if collection probe skipped -> error (503)
  assert.equal(
    classifyFirestoreLookupFailure(
      403,
      { code: 403, status: 'PERMISSION_DENIED', message: 'Cloud Firestore API has not been used in project', reasons: ['SERVICE_DISABLED'] },
      true
    ),
    'error'
  );
  // 4. Missing database 404 -> error (503), missing doc 404 -> not_found (404)
  assert.equal(
    classifyFirestoreLookupFailure(
      404,
      { code: 404, status: 'NOT_FOUND', message: 'The database bad-db does not exist for project arcane-fort-qvc14.', reasons: [] },
      true
    ),
    'error'
  );
  assert.equal(
    classifyFirestoreLookupFailure(
      404,
      { code: 404, status: 'NOT_FOUND', message: 'Document not found', reasons: [] },
      true
    ),
    'not_found'
  );

  // Secondary duplicate locality variants must always stay noindex, follow
  const roomsHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/rooms-for-rent-in-wadgaon-sheri-pune',
    'https://www.withbrokers.in',
    { matchedProperties: [SAMPLE_PROPERTIES[0]], isIndexable: true }
  );
  assert.ok(roomsHtml?.includes('<meta name="robots" content="noindex, follow" />'));

  // Empty primary locality page must stay noindex, follow
  const emptyBanerHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/flats-for-rent-in-baner-pune',
    'https://www.withbrokers.in',
    { matchedProperties: [], isIndexable: false }
  );
  assert.ok(emptyBanerHtml?.includes('<meta name="robots" content="noindex, follow" />'));
  assert.ok(emptyBanerHtml?.includes('No live rental properties are currently open in Baner'));

  // Populated primary locality page must be indexable and contain live listing summary
  const populatedWadgaonHtml = injectSeoLandingIntoHtml(
    MOCK_HTML,
    '/flats-for-rent-in-wadgaon-sheri-pune',
    'https://www.withbrokers.in',
    { matchedProperties: [SAMPLE_PROPERTIES[0]], isIndexable: true }
  );
  assert.ok(populatedWadgaonHtml?.includes('<meta name="robots" content="index, follow, max-image-preview:large" />'));
  assert.ok(populatedWadgaonHtml?.includes(SAMPLE_PROPERTIES[0].title));
  assert.ok(populatedWadgaonHtml?.includes(`/property/${SAMPLE_PROPERTIES[0].propertyCode}`));

  // Verify Vercel catch-all negative lookahead excludes auth, static src, API, well-known, and favicons
  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
    redirects?: Array<{ source?: string; destination?: string; has?: Array<{ value?: string }> }>;
    rewrites?: Array<{ source?: string; destination?: string }>;
  };
  const catchAll = vercelCfg.rewrites?.find((r) => r.destination === '/api/seo-page?path=/:path');
  assert.ok(catchAll?.source);
  for (const token of ['api/', 'assets/', 'src/', '__/', 'favicon\\.', 'manifest\\.']) {
    assert.ok(catchAll.source.includes(token), `Catch-all rewrite must exclude ${token}`);
  }
  for (const r of vercelCfg.redirects || []) {
    assert.notEqual(r.source, r.destination);
  }
});

test('Meta compliance legal pages (/privacy-policy, /terms, /data-deletion) resolve, render SSR SEO HTML, appear in sitemap, and have Vercel rewrites', () => {
  const cases = [
    {
      path: '/privacy-policy',
      alias: '/privacy/',
      type: 'privacy-policy',
      canonical: 'https://www.withbrokers.in/privacy-policy',
      requiredTerms: [
        'Firebase Authentication',
        'AES-256-GCM',
        'Neon PostgreSQL',
        'crm_instagram_connections',
        'crm_instagram_oauth_states',
        'instagram_business_basic',
        '10-minute',
        '+91 9834626078',
      ],
    },
    {
      path: '/terms',
      alias: '/terms-of-service',
      type: 'terms',
      canonical: 'https://www.withbrokers.in/terms',
      requiredTerms: [
        'Terms of Service',
        'Roommate Connect',
        'Meta Unified Login',
        'WithBroker Pune',
      ],
    },
    {
      path: '/data-deletion',
      alias: '/user-data-deletion',
      type: 'data-deletion',
      canonical: 'https://www.withbrokers.in/data-deletion',
      requiredTerms: [
        'Disconnect Instagram',
        'DELETE /me/permissions',
        'Business Integrations',
        'crm_instagram_connections',
        '+91 9834626078',
      ],
    },
  ] as const;

  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
    rewrites?: Array<{ source?: string; destination?: string }>;
  };
  const sitemapXml = buildSitemapXml({ today: '2026-12-18', properties: [], roommates: [] });

  for (const item of cases) {
    const resolved = resolveSeoLandingRoute(item.path);
    assert.equal(resolved?.type, item.type);
    assert.equal(resolved?.canonicalPath, item.path);

    const aliasResolved = resolveSeoLandingRoute(item.alias);
    assert.equal(aliasResolved?.type, item.type);
    assert.equal(aliasResolved?.canonicalPath, item.path);

    const parsed = parseAppRoute(item.path, '', '');
    assert.equal(parsed.view, 'public');
    assert.equal(parsed.isUnknownRoute, false);
    assert.equal(parsed.seoPage?.type, item.type);

    const clientMeta = buildClientPageMetadata(null, 'public', 'https://www.withbrokers.in', null, resolved);
    assert.equal(clientMeta.canonicalUrl, item.canonical);
    assert.ok(clientMeta.title.includes('WithBroker'));

    const ssrHtml = injectSeoLandingIntoHtml(MOCK_HTML, item.path, 'https://preview.vercel.app');
    assert.ok(ssrHtml, `SSR HTML must be generated for ${item.path}`);
    assert.ok(ssrHtml.includes(`<link rel="canonical" href="${item.canonical}" />`));
    assert.ok(ssrHtml.includes('<meta name="robots" content="index, follow, max-image-preview:large" />'));
    assert.ok(!ssrHtml.includes('admin@withbrokers.in'), `Must not expose fallback placeholder email on ${item.path}`);
    for (const term of item.requiredTerms) {
      assert.ok(ssrHtml.includes(term), `${item.path} SSR HTML must include "${term}"`);
    }

    assert.ok(
      sitemapXml.includes(`<loc>${item.canonical}</loc>`),
      `sitemap.xml must include ${item.canonical}`
    );
    assert.ok(
      vercelCfg.rewrites?.some(
        (r) => r.source === item.path && r.destination === `/api/seo-page?path=${item.path}`
      ),
      `vercel.json must rewrite ${item.path} to /api/seo-page?path=${item.path}`
    );
  }
});


