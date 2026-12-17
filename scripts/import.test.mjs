import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lead,
  parseResults,
  valid,
  fingerprint,
  sourceUrl,
} from '../src/lib/importLeads.ts';
import handler from '../api/admin/rental-search.ts';
import { searchRentals } from '../src/lib/rentalSearch.ts';

const line =
  'Kharadi|Demo|2BHK|31,000|62000|Unfurnished|Sample|?|Immediate|6|700|2|2|Lift|Today';
const fixture = {
  content: { parts: [{ text: line }] },
  groundingMetadata: {
    groundingSupports: [
      { segment: { text: line }, groundingChunkIndices: [0] },
    ],
    groundingChunks: [
      { web: { uri: 'https://example.org/test?utm_medium=feed' } },
    ],
  },
};
const [draft] = parseResults(fixture);
const complete = { ...draft, mobile: '9000000000', brokerage: '0' };

test('maps a grounded rental and removes tracking', () => {
  assert.equal(draft.rent, '31000');
  assert.equal(draft.source, 'https://example.org/test');
});

test('skips unsupported listings', () =>
  assert.deepEqual(parseResults({ content: fixture.content }), []));

test('rejects unsafe URLs', () => {
  for (const url of [
    'javascript:alert(1)',
    'http://example.org',
    'https://admin:secret@example.org',
  ])
    assert.equal(sourceUrl(url), '');
});

test('missing phone stays empty', () => {
  assert.equal(draft.mobile, '');
  assert.equal(valid(draft), false);
});

test('verified fields allow explicit zero fees', () =>
  assert.ok(valid(complete)));

test('reject missing or implausible values', () => {
  for (const pair of [
    { rent: '0' },
    { deposit: '' },
    { mobile: '12345' },
    { baths: '11' },
    { brokerage: '' },
    { available: ' ' },
  ])
    assert.ok(!valid({ ...complete, ...pair }));
});

test('normalizes Indian mobile format', () =>
  assert.equal(lead({ mobile: '+91 90000 00000' }).mobile, complete.mobile));

test('dedup across portals', () =>
  assert.equal(
    fingerprint(draft),
    fingerprint({ ...draft, source: 'https://example.com', society: 'DEMO' }),
  ));

for (const method of ['GET', 'POST', 'PUT'])
  test('blocks unauthenticated ' + method, async () => {
    const response = {
      writeHead(code) {
        this.code = code;
      },
      end() {},
    };
    await handler({ method, headers: {} }, response);
    assert.equal(response.code, method === 'PUT' ? 405 : 401);
  });

test('disables paid Gemini rental search by default', async () => {
  const prev = process.env.ENABLE_PAID_RENTAL_SEARCH;
  delete process.env.ENABLE_PAID_RENTAL_SEARCH;
  await assert.rejects(() => searchRentals(), /disabled by default/i);
  if (prev !== undefined) process.env.ENABLE_PAID_RENTAL_SEARCH = prev;
});
