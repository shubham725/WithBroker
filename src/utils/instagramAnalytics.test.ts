import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendAttributionRefToWhatsAppUrl,
  buildInstagramCampaignUrl,
  buildInstagramCrmFunnel,
  computeEngagementRate,
  computeMetricDelta,
  computeTotalInteractions,
  generateSmartMarketingInsights,
  hasInstagramInsightsPermission,
  parseAttributionFromUrl,
  summarizeFormatPerformance,
  type AccountAnalyticsSnapshot,
  type AttributionEventRecord,
  type MediaAnalyticsRecord,
} from './instagramAnalytics.ts';

function makeMedia(overrides: Partial<MediaAnalyticsRecord>): MediaAnalyticsRecord {
  return {
    igMediaId: overrides.igMediaId ?? 'm1',
    postId: overrides.postId ?? null,
    instagramAccountId: 'ig_1',
    listingCode: overrides.listingCode ?? 'WB-101',
    listingKind: 'property',
    locality: overrides.locality ?? 'Wakad',
    propertyType: overrides.propertyType ?? '2BHK',
    mediaType: overrides.mediaType ?? 'IMAGE',
    mediaProductType: overrides.mediaProductType ?? 'FEED',
    permalink: 'https://www.instagram.com/p/abc/',
    thumbnailUrl: null,
    captionExcerpt: 'Test caption',
    publishedAt: overrides.publishedAt ?? '2026-12-01T12:00:00.000Z',
    reach: overrides.reach ?? null,
    views: overrides.views ?? null,
    likes: overrides.likes ?? null,
    comments: overrides.comments ?? null,
    shares: overrides.shares ?? null,
    saves: overrides.saves ?? null,
    totalInteractions: overrides.totalInteractions ?? null,
    engagementRate: overrides.engagementRate ?? null,
    metricAvailability: {},
    apiVersion: 'v22.0',
    syncedAt: '2026-12-02T00:00:00.000Z',
    posterTemplateId: overrides.posterTemplateId ?? null,
    reelTemplateId: overrides.reelTemplateId ?? null,
  };
}

test('hasInstagramInsightsPermission accepts classic and unified business insights scopes', () => {
  assert.equal(hasInstagramInsightsPermission(['instagram_basic']), false);
  assert.equal(hasInstagramInsightsPermission(['instagram_content_publish']), false);
  assert.equal(hasInstagramInsightsPermission(['instagram_manage_insights']), true);
  assert.equal(hasInstagramInsightsPermission(['instagram_business_manage_insights']), true);
});

test('computeEngagementRate returns null when reach is zero, null, or interactions missing', () => {
  assert.equal(computeEngagementRate({ totalInteractions: 10, reach: 0 }), null);
  assert.equal(computeEngagementRate({ totalInteractions: 10, reach: null }), null);
  assert.equal(computeEngagementRate({ totalInteractions: null, reach: 500 }), null);
  assert.equal(computeEngagementRate({ totalInteractions: 45, reach: 900 }), 5);
  assert.equal(computeEngagementRate({ totalInteractions: 12, reach: 333 }), 3.6);
});

test('computeTotalInteractions prefers reportedTotal, falls back to sum, else null', () => {
  assert.equal(computeTotalInteractions({ reportedTotal: 55, likes: 10, comments: 2 }), 55);
  assert.equal(computeTotalInteractions({ likes: 10, comments: 2, shares: 3, saves: 5 }), 20);
  assert.equal(computeTotalInteractions({ likes: null, comments: null }), null);
});

test('computeMetricDelta handles zero baseline safely without Infinity/NaN', () => {
  assert.deepEqual(computeMetricDelta(120, 100), { value: 20, percent: 20 });
  assert.deepEqual(computeMetricDelta(50, 0), { value: 50, percent: null });
  assert.deepEqual(computeMetricDelta(null, 100), { value: null, percent: null });
});

test('summarizeFormatPerformance groups single, carousel, and reel correctly', () => {
  const stats = summarizeFormatPerformance([
    makeMedia({ igMediaId: '1', mediaType: 'IMAGE', reach: 400, engagementRate: 3 }),
    makeMedia({ igMediaId: '2', mediaType: 'CAROUSEL_ALBUM', reach: 600, engagementRate: 5 }),
    makeMedia({ igMediaId: '3', mediaType: 'REEL', mediaProductType: 'REELS', reach: 1000, engagementRate: 7 }),
  ]);
  assert.equal(stats.find((s) => s.format === 'single')?.avgReach, 400);
  assert.equal(stats.find((s) => s.format === 'carousel')?.avgReach, 600);
  assert.equal(stats.find((s) => s.format === 'reel')?.avgEngagementRate, 7);
});

test('generateSmartMarketingInsights refuses claims when fewer than 3 posts exist', () => {
  const out = generateSmartMarketingInsights({
    media: [makeMedia({ igMediaId: '1', reach: 500, engagementRate: 4 })],
    snapshots: [],
  });
  assert.equal(out.sufficientData, false);
  assert.equal(out.items.length, 0);
  assert.ok(out.notice?.includes('Insufficient data'));
});

test('generateSmartMarketingInsights separates observations and recommendations', () => {
  const snaps: AccountAnalyticsSnapshot[] = [
    {
      id: 's1',
      instagramAccountId: 'ig_1',
      snapshotDate: '2026-12-01',
      periodWindow: 'days_28',
      followersCount: 1000,
      followsCount: null,
      mediaCount: 10,
      reach: 2000,
      views: 4000,
      accountsEngaged: 200,
      totalInteractions: 180,
      likes: null,
      comments: null,
      shares: null,
      saves: null,
      profileViews: null,
      profileLinksTaps: null,
      websiteClicks: null,
      metricAvailability: {},
      apiVersion: 'v22.0',
      syncedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 's2',
      instagramAccountId: 'ig_1',
      snapshotDate: '2026-12-10',
      periodWindow: 'days_28',
      followersCount: 1042,
      followsCount: null,
      mediaCount: 13,
      reach: 2600,
      views: 5000,
      accountsEngaged: 260,
      totalInteractions: 240,
      likes: null,
      comments: null,
      shares: null,
      saves: null,
      profileViews: null,
      profileLinksTaps: null,
      websiteClicks: null,
      metricAvailability: {},
      apiVersion: 'v22.0',
      syncedAt: '2026-12-10T00:00:00Z',
    },
  ];
  const out = generateSmartMarketingInsights({
    media: [
      makeMedia({ igMediaId: '1', mediaType: 'IMAGE', locality: 'Wakad', reach: 400, engagementRate: 2.5 }),
      makeMedia({ igMediaId: '2', mediaType: 'REEL', mediaProductType: 'REELS', locality: 'Baner', reach: 1400, engagementRate: 6.5 }),
      makeMedia({ igMediaId: '3', mediaType: 'REEL', mediaProductType: 'REELS', locality: 'Baner', reach: 1600, engagementRate: 7.5 }),
    ],
    snapshots: snaps,
  });
  assert.equal(out.sufficientData, true);
  assert.ok(out.items.some((i) => i.kind === 'observation' && i.category === 'format'));
  assert.ok(out.items.some((i) => i.kind === 'recommendation' && i.category === 'weekly_plan'));
  assert.ok(out.items.some((i) => i.kind === 'observation' && i.category === 'trend' && i.title.includes('+42')));
});

test('campaign URL builder and parser strictly require instagram source and campaign', () => {
  const url = buildInstagramCampaignUrl({
    listingCode: 'WB-204',
    medium: 'story',
    campaign: 'Baner 2BHK Launch',
    igMediaId: '179999999999999',
  });
  assert.equal(
    url,
    'https://www.withbrokers.in/property/WB-204?utm_source=instagram&utm_medium=story&utm_campaign=baner_2bhk_launch&utm_content=179999999999999'
  );
  const parsed = parseAttributionFromUrl(url);
  assert.equal(parsed?.utmSource, 'instagram');
  assert.equal(parsed?.utmCampaign, 'baner_2bhk_launch');
  assert.equal(parsed?.listingCode, 'WB-204');
  assert.equal(parsed?.igMediaId, '179999999999999');

  // Non-Instagram or missing campaign MUST return null
  assert.equal(parseAttributionFromUrl('https://www.withbrokers.in/property/WB-204'), null);
  assert.equal(parseAttributionFromUrl('https://www.withbrokers.in/?utm_source=google&utm_campaign=ads'), null);
  assert.equal(parseAttributionFromUrl('https://www.withbrokers.in/?utm_source=instagram'), null);
});

test('appendAttributionRefToWhatsAppUrl appends subtle IG ref once without mutating other URLs', () => {
  const base = 'https://wa.me/919999999999?text=Hi%2C%20interested%20in%20WB-204';
  const once = appendAttributionRefToWhatsAppUrl(base, { utmCampaign: 'wakad_bio', listingCode: 'WB-204' });
  const twice = appendAttributionRefToWhatsAppUrl(once, { utmCampaign: 'wakad_bio', listingCode: 'WB-204' });
  assert.ok(decodeURIComponent(once.replace(/\+/g, ' ')).includes('[IG Ref: wakad_bio | WB-204]'));
  assert.equal(once, twice);
  assert.equal(appendAttributionRefToWhatsAppUrl('https://example.com/?text=hi', { utmCampaign: 'x', listingCode: null }), 'https://example.com/?text=hi');
});

test('buildInstagramCrmFunnel separates WhatsApp clicks from enquiries, deduplicates leads, and sums revenue', () => {
  const events: AttributionEventRecord[] = [
    {
      id: 'e1',
      eventType: 'website_visit',
      sessionHash: 'h1',
      dedupeKey: 'h1:website_visit:c1:WB-101',
      utmSource: 'instagram',
      utmMedium: 'bio',
      utmCampaign: 'c1',
      utmContent: null,
      listingCode: 'WB-101',
      igMediaId: null,
      landingPath: '/property/WB-101',
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'e2',
      eventType: 'whatsapp_click',
      sessionHash: 'h1',
      dedupeKey: 'h1:whatsapp_click:c1:WB-101',
      utmSource: 'instagram',
      utmMedium: 'bio',
      utmCampaign: 'c1',
      utmContent: null,
      listingCode: 'WB-101',
      igMediaId: null,
      landingPath: '/property/WB-101',
      createdAt: '2026-12-01T10:01:00Z',
    },
    {
      id: 'e3',
      eventType: 'whatsapp_click',
      sessionHash: 'h1',
      dedupeKey: 'h1:whatsapp_click:c1:WB-101', // duplicate key
      utmSource: 'instagram',
      utmMedium: 'bio',
      utmCampaign: 'c1',
      utmContent: null,
      listingCode: 'WB-101',
      igMediaId: null,
      landingPath: '/property/WB-101',
      createdAt: '2026-12-01T10:02:00Z',
    },
  ];
  const funnel = buildInstagramCrmFunnel({
    events,
    leads: [
      { id: 'l1', normalizedPhone: '9876543210', source: 'Instagram', stage: 'Closed Won', preferredLocations: ['Wakad'] },
      { id: 'l2', normalizedPhone: '9876543210', source: 'Instagram', stage: 'New Lead', preferredLocations: ['Wakad'] }, // duplicate phone
      { id: 'l3', normalizedPhone: '9111111111', source: 'Website', utmSource: 'instagram', stage: 'Visit Scheduled', preferredLocations: ['Baner'] },
      { id: 'l4', normalizedPhone: '9222222222', source: 'Website', stage: 'New Lead', preferredLocations: ['Hinjewadi'] }, // not IG
    ],
    deals: [
      { id: 'd1', leadId: 'l1', stage: 'Closed Won', actualRevenue: 18000, closedAt: '2026-12-05T00:00:00Z' },
      { id: 'd2', leadId: 'l4', stage: 'Closed Won', actualRevenue: 50000, closedAt: '2026-12-05T00:00:00Z' },
    ],
  });
  assert.equal(funnel.websiteVisits, 1);
  assert.equal(funnel.whatsappClicks, 1);
  assert.equal(funnel.attributedEnquiries, 2); // NOT 3 (deduped l2) and NOT inflated by WhatsApp clicks!
  assert.equal(funnel.qualifiedLeads, 2);
  assert.equal(funnel.propertyVisits, 2);
  assert.equal(funnel.rentalsClosed, 1);
  assert.equal(funnel.confirmedBrokerageRevenue, 18000);
  assert.equal(funnel.byLocality.find((x) => x.locality === 'Wakad')?.revenue, 18000);
});
