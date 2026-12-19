import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyContentPlanDrafts,
  canSchedulePostType,
  compareListingSnapshot,
  computeBackoffRetryIso,
  getIstDateKey,
  getNextSchedulerRunUtcIso,
  getNextSuggestedWindowsUtc,
  isScheduleMissedOrDelayed,
  istDateTimeLocalToUtcIso,
  utcIsoToIstDateTimeLocal,
  validateScheduledTimestamp,
} from './instagramScheduling.ts';

test('IST <-> UTC round-trip conversion handles +05:30 accurately', () => {
  // 2026-12-20 19:00 IST == 2026-12-20 13:30 UTC
  const utc = istDateTimeLocalToUtcIso('2026-12-20T19:00');
  assert.equal(utc, '2026-12-20T13:30:00.000Z');
  assert.equal(utcIsoToIstDateTimeLocal(utc!), '2026-12-20T19:00');
  assert.equal(getIstDateKey(utc!), '2026-12-20');

  // Day rollover across midnight IST: 2026-12-20 00:30 IST == 2026-12-19 19:00 UTC
  const rolloverUtc = istDateTimeLocalToUtcIso('2026-12-20T00:30');
  assert.equal(rolloverUtc, '2026-12-19T19:00:00.000Z');
  assert.equal(getIstDateKey(rolloverUtc!), '2026-12-20');

  // Rejects invalid calendar overflow
  assert.equal(istDateTimeLocalToUtcIso('2026-02-30T10:00'), null);
  assert.equal(istDateTimeLocalToUtcIso('not-a-date'), null);
});

test('validateScheduledTimestamp rejects past and overly far dates', () => {
  const nowMs = Date.parse('2026-12-20T10:00:00.000Z');
  assert.equal(
    validateScheduledTimestamp({ scheduledForUtcIso: '2026-12-20T09:59:00.000Z', nowMs }).valid,
    false
  );
  assert.equal(
    validateScheduledTimestamp({ scheduledForUtcIso: '2026-12-20T10:02:00.000Z', nowMs }).valid,
    false
  );
  assert.equal(
    validateScheduledTimestamp({ scheduledForUtcIso: '2026-12-20T10:30:00.000Z', nowMs }).valid,
    true
  );
  assert.equal(
    validateScheduledTimestamp({ scheduledForUtcIso: '2027-06-01T10:00:00.000Z', nowMs }).valid,
    false
  );
});

test('computeBackoffRetryIso applies bounded exponential backoff (15m -> 30m -> stop)', () => {
  const nowMs = Date.parse('2026-12-20T10:00:00.000Z');
  assert.equal(computeBackoffRetryIso(1, nowMs, 3), '2026-12-20T10:15:00.000Z');
  assert.equal(computeBackoffRetryIso(2, nowMs, 3), '2026-12-20T10:30:00.000Z');
  assert.equal(computeBackoffRetryIso(3, nowMs, 3), null);
});

test('isScheduleMissedOrDelayed flags overdue scheduled jobs past grace window', () => {
  const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
  assert.equal(
    isScheduleMissedOrDelayed({ status: 'scheduled', scheduledFor: '2026-12-20T11:00:00.000Z' }, nowMs, 45),
    true
  );
  assert.equal(
    isScheduleMissedOrDelayed({ status: 'scheduled', scheduledFor: '2026-12-20T11:30:00.000Z' }, nowMs, 45),
    false
  );
  assert.equal(
    isScheduleMissedOrDelayed({ status: 'published', scheduledFor: '2026-12-20T08:00:00.000Z' }, nowMs, 45),
    false
  );
});

test('getNextSchedulerRunUtcIso computes next 30-min offset tick (:13 / :43 UTC)', () => {
  assert.equal(
    getNextSchedulerRunUtcIso(Date.parse('2026-12-20T10:05:00.000Z')),
    '2026-12-20T10:13:00.000Z'
  );
  assert.equal(
    getNextSchedulerRunUtcIso(Date.parse('2026-12-20T10:20:00.000Z')),
    '2026-12-20T10:43:00.000Z'
  );
  assert.equal(
    getNextSchedulerRunUtcIso(Date.parse('2026-12-20T10:50:00.000Z')),
    '2026-12-20T11:13:00.000Z'
  );
});

test('canSchedulePostType allows single/carousel without R2 and blocks unhosted Reels', () => {
  assert.equal(canSchedulePostType({ postType: 'single', r2Configured: false }).allowed, true);
  assert.equal(canSchedulePostType({ postType: 'carousel', r2Configured: false }).allowed, true);
  assert.equal(canSchedulePostType({ postType: 'reel', r2Configured: false }).allowed, false);
  assert.equal(canSchedulePostType({ postType: 'reel', r2Configured: true }).allowed, true);
  assert.equal(
    canSchedulePostType({
      postType: 'reel',
      r2Configured: false,
      publicVideoUrl: 'https://cdn.example.com/reel-1.mp4',
    }).allowed,
    true
  );
  assert.equal(
    canSchedulePostType({
      postType: 'reel',
      r2Configured: false,
      publicVideoUrl: 'http://localhost:3000/reel-1.mp4',
    }).allowed,
    false
  );
});

test('compareListingSnapshot pauses unavailable or materially edited listings', () => {
  const snapshot = {
    listingKind: 'property' as const,
    listingCode: 'WB-1001',
    listingTitle: '2BHK in Baner',
    locality: 'Baner',
    monthlyRent: 28000,
    deposit: 60000,
    propertyType: '2BHK',
    availabilityStatus: 'Available',
    capturedAt: '2026-12-20T10:00:00.000Z',
  };

  assert.equal(
    compareListingSnapshot(snapshot, {
      available: true,
      availabilityStatus: 'Available',
      locality: 'Baner',
      monthlyRent: 28000,
      propertyType: '2BHK',
    }).safeToPublish,
    true
  );

  const rented = compareListingSnapshot(snapshot, {
    available: false,
    availabilityStatus: 'Rented',
  });
  assert.equal(rented.safeToPublish, false);
  assert.equal(rented.reasonCode, 'LISTING_UNAVAILABLE');

  const rentChanged = compareListingSnapshot(snapshot, {
    available: true,
    availabilityStatus: 'Available',
    locality: 'Baner',
    monthlyRent: 31000,
    propertyType: '2BHK',
  });
  assert.equal(rentChanged.safeToPublish, false);
  assert.equal(rentChanged.reasonCode, 'LISTING_RENT_CHANGED');

  const localityChanged = compareListingSnapshot(snapshot, {
    available: true,
    availabilityStatus: 'Available',
    locality: 'Wakad',
    monthlyRent: 28000,
    propertyType: '2BHK',
  });
  assert.equal(localityChanged.safeToPublish, false);
  assert.equal(localityChanged.reasonCode, 'LISTING_LOCALITY_CHANGED');
});

test('buildWeeklyContentPlanDrafts returns draft-only plans excluding recently published listings', () => {
  const nowMs = Date.parse('2026-12-21T03:00:00.000Z'); // Monday 08:30 IST
  const slots = getNextSuggestedWindowsUtc({ count: 3, nowMs });
  assert.equal(slots.length, 3);

  const plan = buildWeeklyContentPlanDrafts({
    nowMs,
    maxPosts: 3,
    listings: [
      {
        listingKind: 'property',
        listingCode: 'WB-1001',
        title: 'Recent Post',
        locality: 'Baner',
        monthlyRent: 25000,
        deposit: 50000,
        propertyType: '2BHK',
        available: true,
        imageUrl: 'https://example.com/1.jpg',
        photoCount: 3,
      },
      {
        listingKind: 'property',
        listingCode: 'WB-1002',
        title: 'Multi-photo 1BHK',
        locality: 'Kharadi',
        monthlyRent: 22000,
        deposit: 44000,
        propertyType: '1BHK',
        available: true,
        imageUrl: 'https://example.com/2.jpg',
        photoCount: 4,
      },
      {
        listingKind: 'roommate',
        listingCode: 'WB-RM-1001',
        title: 'Single Room in Wakad',
        locality: 'Wakad',
        monthlyRent: 12000,
        deposit: 24000,
        propertyType: 'Private Room',
        available: true,
        imageUrl: 'https://example.com/3.jpg',
        photoCount: 1,
      },
    ],
    existingPosts: [
      {
        listingCode: 'WB-1001',
        status: 'published',
        publishedAt: '2026-12-18T10:00:00.000Z',
      },
    ],
  });

  assert.equal(plan.length, 2);
  assert.equal(plan[0].listingCode, 'WB-1002');
  assert.equal(plan[0].recommendedPostType, 'carousel');
  assert.equal(plan[0].status, 'draft');
  assert.equal(plan[1].listingCode, 'WB-RM-1001');
  assert.equal(plan[1].recommendedPostType, 'single');
  assert.equal(plan[1].status, 'draft');
});
