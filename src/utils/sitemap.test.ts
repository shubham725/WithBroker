import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASELINE_PROPERTY_CODES,
  CANONICAL_ORIGIN,
  buildSitemapXml,
  escapeXml,
  extractPropertyEntriesFromRunQuery,
  extractRoommateEntriesFromRunQuery,
  normalizeLastmod,
} from '../../api/sitemap';

test('escapeXml escapes all XML special characters', () => {
  assert.equal(escapeXml(`A&B <"tag"> 'x'`), 'A&amp;B &lt;&quot;tag&quot;&gt; &apos;x&apos;');
});

test('normalizeLastmod accepts valid ISO dates and falls back otherwise', () => {
  assert.equal(normalizeLastmod('2026-11-28T10:00:00Z', '2026-11-29'), '2026-11-28');
  assert.equal(normalizeLastmod('invalid-date', '2026-11-29'), '2026-11-29');
  assert.equal(normalizeLastmod(undefined, '2026-11-29'), '2026-11-29');
});

test('extractPropertyEntriesFromRunQuery includes only Available non-rented properties and deduplicates', () => {
  const entries = extractPropertyEntriesFromRunQuery([
    {
      document: {
        name: 'projects/p/databases/d/documents/public_properties/WB-1001',
        updateTime: '2026-11-25T06:01:30Z',
        fields: {
          propertyCode: { stringValue: 'WB-1001' },
          workflowStatus: { stringValue: 'Available' },
          availabilityLabel: { stringValue: 'Available' },
        },
      },
    },
    {
      document: {
        name: 'projects/p/databases/d/documents/public_properties/WB-1004',
        updateTime: '2026-11-25T06:01:30Z',
        fields: {
          propertyCode: { stringValue: 'WB-1004' },
          workflowStatus: { stringValue: 'Rented' },
          availabilityLabel: { stringValue: 'Rented Out' },
        },
      },
    },
    {
      document: {
        name: 'projects/p/databases/d/documents/public_properties/WB-9999',
        updateTime: '2026-11-25T06:01:30Z',
        fields: {
          propertyCode: { stringValue: 'WB-9999' },
          workflowStatus: { stringValue: 'Pending' },
        },
      },
    },
    {
      document: {
        name: 'projects/p/databases/d/documents/public_properties/WB-385631',
        updateTime: '2026-11-26T13:13:15Z',
        fields: {
          propertyCode: { stringValue: 'WB-385631' },
          workflowStatus: { stringValue: 'Available' },
          updatedAt: { timestampValue: '2026-11-27T09:00:00Z' },
        },
      },
    },
  ]);

  assert.deepEqual(entries, [
    { code: 'WB-1001', lastmod: '2026-11-25' },
    { code: 'WB-385631', lastmod: '2026-11-27' },
  ]);
});

test('extractRoommateEntriesFromRunQuery excludes expired and non-Active roommate listings', () => {
  const nowMs = Date.parse('2026-11-29T12:00:00Z');
  const entries = extractRoommateEntriesFromRunQuery(
    [
      {
        document: {
          name: 'projects/p/databases/d/documents/public_roommates/WB-RM-775554',
          updateTime: '2026-11-28T16:42:26Z',
          fields: {
            listingCode: { stringValue: 'WB-RM-775554' },
            status: { stringValue: 'Active' },
            expiresAt: { timestampValue: '2026-12-28T09:36:12Z' },
          },
        },
      },
      {
        document: {
          name: 'projects/p/databases/d/documents/public_roommates/WB-RM-EXPIRED',
          updateTime: '2026-11-01T10:00:00Z',
          fields: {
            listingCode: { stringValue: 'WB-RM-EXPIRED' },
            status: { stringValue: 'Active' },
            expiresAt: { timestampValue: '2026-11-15T00:00:00Z' },
          },
        },
      },
      {
        document: {
          name: 'projects/p/databases/d/documents/public_roommates/WB-RM-FULFILLED',
          updateTime: '2026-11-28T10:00:00Z',
          fields: {
            listingCode: { stringValue: 'WB-RM-FULFILLED' },
            status: { stringValue: 'Fulfilled' },
            expiresAt: { timestampValue: '2026-12-28T09:36:12Z' },
          },
        },
      },
    ],
    nowMs
  );

  assert.deepEqual(entries, [{ code: 'WB-RM-775554', lastmod: '2026-11-28' }]);
});

test('buildSitemapXml generates valid XML with static routes, live properties, live + baseline roommates, and populated locations only', () => {
  const xml = buildSitemapXml({
    properties: [
      { code: 'WB-1001', lastmod: '2026-11-25' },
      { code: 'WB-385631', lastmod: '2026-11-26' },
    ],
    roommates: [{ code: 'WB-RM-775554', lastmod: '2026-11-28' }],
    activeLocationPaths: [
      '/flats-for-rent-in-wadgaon-sheri-pune',
      '/roommates-in-wakad-pune',
    ],
    today: '2026-11-29',
  });

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommates-in-pune</loc>`));
  assert.ok(!xml.includes(`<loc>${CANONICAL_ORIGIN}/roommates</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/owner-add-property</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/flats-for-rent-in-wadgaon-sheri-pune</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommates-in-wakad-pune</loc>`));
  assert.ok(!/\/rooms-for-rent-in-(?!pune<)[a-z0-9-]+-pune/.test(xml));
  assert.ok(!xml.includes(`/shared-room-in-`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/rooms-for-rent-in-pune</loc>`));
  assert.ok(!xml.includes(`/flats-for-rent-in-baner-pune</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/property/WB-1001</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/property/WB-385631</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommate/WB-RM-1001</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommate/WB-RM-775554</loc>`));
  // Does not force-inject rented or absent baseline properties when live properties exist
  assert.ok(!xml.includes(`/property/WB-1006</loc>`));
  assert.ok(!xml.includes(`/property/WB-1004</loc>`));
});

test('buildSitemapXml falls back to baseline properties and their locations when Firestore query returns empty', () => {
  const xml = buildSitemapXml({
    properties: [],
    roommates: [],
    today: '2026-11-29',
  });

  for (const code of BASELINE_PROPERTY_CODES) {
    assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/property/${code}</loc>`), `Missing fallback ${code}`);
  }
  assert.ok(!BASELINE_PROPERTY_CODES.includes('WB-1004' as never));
  assert.ok(!BASELINE_PROPERTY_CODES.includes('WB-1007' as never));
  assert.ok(!BASELINE_PROPERTY_CODES.includes('WB-1009' as never));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommate/WB-RM-1001</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/flats-for-rent-in-wadgaon-sheri-pune</loc>`));
  assert.ok(xml.includes(`<loc>${CANONICAL_ORIGIN}/roommates-in-wakad-pune</loc>`));
  assert.ok(!xml.includes(`/flats-for-rent-in-baner-pune</loc>`));
});
