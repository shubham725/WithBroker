import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  injectNoIndexIntoHtml,
  injectPropertyOgIntoHtml,
  injectSeoLandingIntoHtml,
} from '../lib/propertyOg';
import { buildSitemapXml } from '../../api/sitemap';
import { SAMPLE_PROPERTIES } from '../data/properties';

const MOCK_HTML = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Default</title><meta name="description" content="Default" /><link rel="canonical" href="https://www.withbrokers.in/" /><script type="application/ld+json">{"@type":"WebSite"}</script></head><body><div id="root"></div><noscript>Default</noscript></body></html>`;

test('SEO catalog covers 20 Pune areas, category hubs, and 7 rental guides with unique slugs', () => {
  assert.equal(PUNE_SEO_AREAS.length, 20);
  assert.equal(new Set(PUNE_SEO_AREAS.map((a) => a.slug)).size, 20);
  assert.ok(SEO_CATEGORY_PAGES.length >= 10);
  assert.equal(new Set(SEO_CATEGORY_PAGES.map((c) => c.path)).size, SEO_CATEGORY_PAGES.length);
  assert.equal(SEO_GUIDES.length, 7);
  assert.equal(new Set(SEO_GUIDES.map((g) => g.path)).size, 7);
});

test('resolveSeoLandingRoute resolves Pune location, category, guide, and /guides routes', () => {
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

test('parseAppRoute and buildClientPageMetadata produce unique titles, canonicals, and schema graphs', () => {
  const adminRoute = parseAppRoute('/admin', '', '');
  assert.equal(adminRoute.view, 'admin');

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

test('SSR HTML injectors replace default head tags and emit clean JSON-LD and noscript content', () => {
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
  assert.ok(locationHtml.includes('"@type":"FAQPage"'));
  assert.ok(locationHtml.includes('<h1>Flats for Rent in Wadgaon Sheri, Pune</h1>'));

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

test('sitemap includes Pune areas, categories, guides, and excludes admin routes', () => {
  const xml = buildSitemapXml({
    properties: [{ code: 'WB-1001', lastmod: '2026-11-29' }],
    roommates: [{ code: 'WB-RM-1001', lastmod: '2026-11-29' }],
    today: '2026-11-30',
  });
  assert.ok(xml.includes('https://www.withbrokers.in/flats-for-rent-in-wadgaon-sheri-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/roommates-in-viman-nagar-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/1bhk-flats-for-rent-in-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/guides/how-to-find-a-flat-for-rent-in-pune'));
  assert.ok(xml.includes('https://www.withbrokers.in/guides'));
  assert.ok(!xml.includes('/admin'));
  assert.ok(!xml.includes('/my-roommates'));
});
