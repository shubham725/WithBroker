export type AnalyticsDateRange = '7d' | '14d' | '30d' | '90d' | 'all';

export type MetricSupportStatus = 'supported' | 'permission_required' | 'deprecated' | 'unavailable';

export interface MetricCatalogEntry {
  key: string;
  label: string;
  level: 'account' | 'media';
  status: MetricSupportStatus;
  note: string;
  replacement?: string;
}

/**
 * Current Meta Graph API v22.0+ Insights metric reference.
 * Deprecated metrics (removed April 21, 2025) are NEVER queried for new content.
 */
export const META_INSIGHTS_METRIC_CATALOG: MetricCatalogEntry[] = [
  { key: 'reach', label: 'Reach', level: 'account', status: 'supported', note: 'Unique accounts that saw content.' },
  { key: 'views', label: 'Content Views', level: 'account', status: 'supported', note: 'Unified v22+ replacement for impressions & plays.' },
  { key: 'accounts_engaged', label: 'Accounts Engaged', level: 'account', status: 'supported', note: 'Unique accounts interacting with content.' },
  { key: 'total_interactions', label: 'Total Interactions', level: 'account', status: 'supported', note: 'Likes + comments + shares + saves.' },
  { key: 'profile_views', label: 'Profile Views', level: 'account', status: 'supported', note: 'Requires metric_type=total_value; may lag up to 48h.' },
  { key: 'profile_links_taps', label: 'Profile Link Taps', level: 'account', status: 'supported', note: 'Bio/website link taps (account level).' },
  { key: 'website_clicks', label: 'Website Clicks', level: 'account', status: 'unavailable', note: 'Replaced/merged with profile_links_taps on many accounts.' },
  { key: 'likes', label: 'Likes', level: 'media', status: 'supported', note: 'Returned via media insights & like_count.' },
  { key: 'comments', label: 'Comments', level: 'media', status: 'supported', note: 'Returned via media insights & comments_count.' },
  { key: 'shares', label: 'Shares', level: 'media', status: 'supported', note: 'Sends/shares on posts, carousels, and Reels.' },
  { key: 'saved', label: 'Saves', level: 'media', status: 'supported', note: 'Total saves on posts, carousels, and Reels.' },
  { key: 'impressions', label: 'Impressions', level: 'media', status: 'deprecated', replacement: 'views', note: 'Deprecated April 21, 2025 for media created on/after July 2, 2024.' },
  { key: 'plays', label: 'Plays', level: 'media', status: 'deprecated', replacement: 'views', note: 'Deprecated April 21, 2025; replaced by unified views metric.' },
  { key: 'clips_replays_count', label: 'Reel Replays', level: 'media', status: 'deprecated', replacement: 'views', note: 'Deprecated April 21, 2025.' },
  { key: 'ig_reels_aggregated_all_plays_count', label: 'Aggregated Reel Plays', level: 'media', status: 'deprecated', replacement: 'views', note: 'Deprecated April 21, 2025.' },
];

export const INSIGHTS_PERMISSIONS = [
  'instagram_manage_insights',
  'instagram_business_manage_insights',
] as const;

export const ENGAGEMENT_RATE_FORMULA_LABEL =
  'Engagement Rate = (Total Interactions ÷ Reach) × 100. Shown as Unavailable when Reach is missing or 0.';

export const ANALYTICS_RETENTION_POLICY = {
  attributionEventsDays: 90,
  syncRunsDays: 90,
  snapshotsDays: 730, // 2 years
} as const;

export interface AccountAnalyticsSnapshot {
  id: string;
  instagramAccountId: string;
  snapshotDate: string; // YYYY-MM-DD
  periodWindow: 'day' | 'days_28';
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
  reach: number | null;
  views: number | null;
  accountsEngaged: number | null;
  totalInteractions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  profileViews: number | null;
  profileLinksTaps: number | null;
  websiteClicks: number | null;
  metricAvailability: Record<string, MetricSupportStatus>;
  apiVersion: string;
  syncedAt: string;
}

export interface MediaAnalyticsRecord {
  igMediaId: string;
  postId: string | null;
  instagramAccountId: string;
  listingCode: string | null;
  listingKind: 'property' | 'roommate' | null;
  locality: string | null;
  propertyType: string | null;
  mediaType: 'IMAGE' | 'CAROUSEL_ALBUM' | 'VIDEO' | 'REEL';
  mediaProductType: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  captionExcerpt: string | null;
  publishedAt: string | null;
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  totalInteractions: number | null;
  engagementRate: number | null;
  metricAvailability: Record<string, MetricSupportStatus>;
  apiVersion: string;
  syncedAt: string;
  // Local enriched fields from CRM/templates when linked
  posterTemplateId?: string | null;
  reelTemplateId?: string | null;
}

export type AttributionEventType = 'website_visit' | 'whatsapp_click' | 'enquiry_submitted';

export interface AttributionEventRecord {
  id: string;
  eventType: AttributionEventType;
  sessionHash: string;
  dedupeKey: string;
  utmSource: string;
  utmMedium: string | null;
  utmCampaign: string;
  utmContent: string | null;
  listingCode: string | null;
  igMediaId: string | null;
  landingPath: string | null;
  createdAt: string;
}

export interface AnalyticsSyncRunRecord {
  id: string;
  triggerSource: 'manual_admin' | 'cron' | 'test';
  startedAt: string;
  finishedAt: string | null;
  status: 'completed' | 'partial' | 'permission_missing' | 'rate_limited' | 'disabled' | 'failed';
  accountSynced: boolean;
  postsSynced: number;
  postsSkipped: number;
  rateLimited: boolean;
  errorSummary: string | null;
}

export function hasInstagramInsightsPermission(grantedPermissions: string[] = []): boolean {
  const normalized = new Set(grantedPermissions.map((p) => String(p || '').trim().toLowerCase()));
  return INSIGHTS_PERMISSIONS.some((p) => normalized.has(p));
}

export function computeEngagementRate(params: {
  totalInteractions: number | null | undefined;
  reach: number | null | undefined;
}): number | null {
  const { totalInteractions, reach } = params;
  if (
    typeof totalInteractions !== 'number' ||
    !Number.isFinite(totalInteractions) ||
    typeof reach !== 'number' ||
    !Number.isFinite(reach) ||
    reach <= 0
  ) {
    return null;
  }
  return Number(((totalInteractions / reach) * 100).toFixed(2));
}

export function computeTotalInteractions(parts: {
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  reportedTotal?: number | null;
}): number | null {
  if (typeof parts.reportedTotal === 'number' && Number.isFinite(parts.reportedTotal)) {
    return Math.max(0, Math.round(parts.reportedTotal));
  }
  const vals = [parts.likes, parts.comments, parts.shares, parts.saves].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  if (vals.length === 0) return null;
  return Math.max(0, Math.round(vals.reduce((sum, v) => sum + v, 0)));
}

export function computeMetricDelta(
  current: number | null | undefined,
  previous: number | null | undefined
): { value: number | null; percent: number | null } {
  if (
    typeof current !== 'number' ||
    !Number.isFinite(current) ||
    typeof previous !== 'number' ||
    !Number.isFinite(previous)
  ) {
    return { value: null, percent: null };
  }
  const diff = Number((current - previous).toFixed(2));
  if (previous === 0) return { value: diff, percent: null };
  return { value: diff, percent: Number(((diff / previous) * 100).toFixed(1)) };
}

export function getRangeBoundsMs(
  range: AnalyticsDateRange,
  nowMs = Date.now()
): { startMs: number; endMs: number; prevStartMs: number; prevEndMs: number } {
  const daysMap: Record<AnalyticsDateRange, number | null> = {
    '7d': 7,
    '14d': 14,
    '30d': 30,
    '90d': 90,
    all: null,
  };
  const days = daysMap[range];
  if (days === null) {
    return { startMs: 0, endMs: nowMs, prevStartMs: 0, prevEndMs: 0 };
  }
  const windowMs = days * 86_400_000;
  return {
    startMs: nowMs - windowMs,
    endMs: nowMs,
    prevStartMs: nowMs - windowMs * 2,
    prevEndMs: nowMs - windowMs,
  };
}

export function normalizeMediaFormat(
  mediaType: string | null | undefined,
  mediaProductType: string | null | undefined
): 'single' | 'carousel' | 'reel' {
  const prod = String(mediaProductType || '').toUpperCase();
  const type = String(mediaType || '').toUpperCase();
  if (prod === 'REELS' || type === 'REEL' || type === 'VIDEO') return 'reel';
  if (type === 'CAROUSEL_ALBUM') return 'carousel';
  return 'single';
}

export function summarizeFormatPerformance(media: MediaAnalyticsRecord[]) {
  const buckets: Record<'single' | 'carousel' | 'reel', MediaAnalyticsRecord[]> = {
    single: [],
    carousel: [],
    reel: [],
  };
  for (const item of media) {
    buckets[normalizeMediaFormat(item.mediaType, item.mediaProductType)].push(item);
  }
  const summarize = (format: 'single' | 'carousel' | 'reel', items: MediaAnalyticsRecord[]) => {
    const reachVals = items.map((i) => i.reach).filter((v): v is number => typeof v === 'number');
    const viewVals = items.map((i) => i.views).filter((v): v is number => typeof v === 'number');
    const intVals = items
      .map((i) => i.totalInteractions)
      .filter((v): v is number => typeof v === 'number');
    const erVals = items
      .map((i) => i.engagementRate)
      .filter((v): v is number => typeof v === 'number');
    return {
      format,
      count: items.length,
      avgReach: reachVals.length ? Math.round(reachVals.reduce((a, b) => a + b, 0) / reachVals.length) : null,
      avgViews: viewVals.length ? Math.round(viewVals.reduce((a, b) => a + b, 0) / viewVals.length) : null,
      avgInteractions: intVals.length ? Number((intVals.reduce((a, b) => a + b, 0) / intVals.length).toFixed(1)) : null,
      avgEngagementRate: erVals.length ? Number((erVals.reduce((a, b) => a + b, 0) / erVals.length).toFixed(2)) : null,
    };
  };
  return [
    summarize('single', buckets.single),
    summarize('carousel', buckets.carousel),
    summarize('reel', buckets.reel),
  ];
}

export interface SmartInsightItem {
  id: string;
  kind: 'observation' | 'recommendation';
  category: 'format' | 'locality' | 'template' | 'timing' | 'trend' | 'weekly_plan';
  title: string;
  detail: string;
  sampleSize: number;
}

/**
 * Deterministic marketing insights strictly derived from real collected metrics.
 * Never fabricates claims when sample size is insufficient.
 */
export function generateSmartMarketingInsights(params: {
  media: MediaAnalyticsRecord[];
  snapshots: AccountAnalyticsSnapshot[];
}): { sufficientData: boolean; notice: string | null; items: SmartInsightItem[] } {
  const { media, snapshots } = params;
  const items: SmartInsightItem[] = [];

  if (media.length < 3) {
    return {
      sufficientData: false,
      notice: `Insufficient data for reliable insights (${media.length} synced posts). Sync at least 3–5 published posts with reach metrics to unlock observations and recommendations.`,
      items: [],
    };
  }

  // 1. Format performance
  const formatStats = summarizeFormatPerformance(media).filter((f) => f.count > 0 && f.avgEngagementRate !== null);
  if (formatStats.length >= 2) {
    const sorted = [...formatStats].sort((a, b) => (b.avgEngagementRate ?? 0) - (a.avgEngagementRate ?? 0));
    const best = sorted[0];
    items.push({
      id: 'obs-format',
      kind: 'observation',
      category: 'format',
      title: `${best.format === 'reel' ? 'Reels' : best.format === 'carousel' ? 'Carousels' : 'Single Images'} lead engagement rate`,
      detail: `Average engagement rate is ${best.avgEngagementRate}% across ${best.count} synced posts (avg reach: ${best.avgReach ?? 'Unavailable'}).`,
      sampleSize: best.count,
    });
    items.push({
      id: 'rec-format',
      kind: 'recommendation',
      category: 'weekly_plan',
      title: `Prioritize ${best.format === 'reel' ? 'Reels' : best.format === 'carousel' ? 'Carousels' : 'Single Images'} in your next weekly plan`,
      detail: `Keep testing all formats, allocating at least 2 of your next 4–5 drafts to ${best.format} posts to confirm consistency.`,
      sampleSize: media.length,
    });
  }

  // 2. Locality performance
  const byLocality = new Map<string, number[]>();
  for (const m of media) {
    if (!m.locality || typeof m.reach !== 'number' || m.reach <= 0) continue;
    const list = byLocality.get(m.locality) ?? [];
    list.push(m.reach);
    byLocality.set(m.locality, list);
  }
  const locSummary = Array.from(byLocality.entries())
    .filter(([, vals]) => vals.length >= 1)
    .map(([locality, vals]) => ({
      locality,
      count: vals.length,
      avgReach: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    }))
    .sort((a, b) => b.avgReach - a.avgReach);
  if (locSummary.length >= 2) {
    const top = locSummary[0];
    items.push({
      id: 'obs-locality',
      kind: 'observation',
      category: 'locality',
      title: `${top.locality} leads average reach`,
      detail: `${top.locality} listings averaged ${top.avgReach.toLocaleString('en-IN')} reach across ${top.count} post${top.count === 1 ? '' : 's'}.`,
      sampleSize: top.count,
    });
  }

  // 3. Template performance
  const byTemplate = new Map<string, number[]>();
  for (const m of media) {
    const tpl = m.posterTemplateId || m.reelTemplateId;
    if (!tpl || typeof m.engagementRate !== 'number') continue;
    const list = byTemplate.get(tpl) ?? [];
    list.push(m.engagementRate);
    byTemplate.set(tpl, list);
  }
  const tplSummary = Array.from(byTemplate.entries())
    .filter(([, vals]) => vals.length >= 2)
    .map(([tpl, vals]) => ({
      tpl,
      count: vals.length,
      avgEr: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)),
    }))
    .sort((a, b) => b.avgEr - a.avgEr);
  if (tplSummary.length >= 1) {
    items.push({
      id: 'obs-template',
      kind: 'observation',
      category: 'template',
      title: `Template "${tplSummary[0].tpl}" averages ${tplSummary[0].avgEr}% ER`,
      detail: `Measured across ${tplSummary[0].count} linked posts with real Meta reach data.`,
      sampleSize: tplSummary[0].count,
    });
  }

  // 4. Posting hour trend (IST)
  const byHourBucket = new Map<string, number[]>();
  for (const m of media) {
    if (!m.publishedAt || typeof m.reach !== 'number') continue;
    const ms = Date.parse(m.publishedAt);
    if (!Number.isFinite(ms)) continue;
    const istHour = new Date(ms + 5.5 * 3600_000).getUTCHours();
    const bucket = istHour < 12 ? 'Morning (before 12 PM IST)' : istHour < 17 ? 'Afternoon (12–5 PM IST)' : 'Evening (after 5 PM IST)';
    const list = byHourBucket.get(bucket) ?? [];
    list.push(m.reach);
    byHourBucket.set(bucket, list);
  }
  const timeSummary = Array.from(byHourBucket.entries())
    .filter(([, vals]) => vals.length >= 2)
    .map(([bucket, vals]) => ({
      bucket,
      count: vals.length,
      avgReach: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    }))
    .sort((a, b) => b.avgReach - a.avgReach);
  if (timeSummary.length >= 1) {
    items.push({
      id: 'obs-timing',
      kind: 'observation',
      category: 'timing',
      title: `Strongest observed slot: ${timeSummary[0].bucket}`,
      detail: `Averaged ${timeSummary[0].avgReach.toLocaleString('en-IN')} reach across ${timeSummary[0].count} posts. Treat as directional until you have 10+ posts per window.`,
      sampleSize: timeSummary[0].count,
    });
  }

  // 5. Follower trend from snapshots
  const orderedSnaps = snapshots
    .filter((s) => typeof s.followersCount === 'number')
    .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  if (orderedSnaps.length >= 2) {
    const first = orderedSnaps[0].followersCount!;
    const last = orderedSnaps[orderedSnaps.length - 1].followersCount!;
    const delta = last - first;
    items.push({
      id: 'obs-trend',
      kind: 'observation',
      category: 'trend',
      title: `Follower change: ${delta >= 0 ? `+${delta}` : delta} across ${orderedSnaps.length} snapshots`,
      detail: `Moved from ${first.toLocaleString('en-IN')} (${orderedSnaps[0].snapshotDate}) to ${last.toLocaleString('en-IN')} (${orderedSnaps[orderedSnaps.length - 1].snapshotDate}).`,
      sampleSize: orderedSnaps.length,
    });
  }

  return {
    sufficientData: items.length > 0,
    notice:
      items.length === 0
        ? 'Posts are synced, but more reach/interaction variance is needed before highlighting patterns.'
        : null,
    items,
  };
}

/**
 * Generates a campaign-trackable website URL for bio links, link stickers, or website buttons.
 * NOTE: Instagram feed caption URLs are generally NOT clickable.
 */
export function buildInstagramCampaignUrl(params: {
  baseOrigin?: string;
  path?: string;
  listingCode?: string;
  campaign: string;
  medium?: 'bio' | 'story' | 'reel' | 'carousel' | 'post' | 'dm';
  igMediaId?: string;
}): string {
  const origin = (params.baseOrigin || 'https://www.withbrokers.in').replace(/\/+$/, '');
  const cleanPath = params.listingCode
    ? `/property/${encodeURIComponent(params.listingCode.trim())}`
    : (params.path || '/').startsWith('/')
      ? params.path || '/'
      : `/${params.path}`;
  const url = new URL(`${origin}${cleanPath}`);
  url.searchParams.set('utm_source', 'instagram');
  url.searchParams.set('utm_medium', params.medium || 'bio');
  url.searchParams.set(
    'utm_campaign',
    params.campaign
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 64) || 'withbroker_ig'
  );
  if (params.igMediaId?.trim()) {
    url.searchParams.set('utm_content', params.igMediaId.trim().slice(0, 64));
  }
  return url.toString();
}

export interface ParsedCampaignAttribution {
  utmSource: string;
  utmMedium: string | null;
  utmCampaign: string;
  utmContent: string | null;
  listingCode: string | null;
  igMediaId: string | null;
  landingPath: string;
}

/**
 * Extracts campaign attribution strictly when a valid Instagram campaign identifier exists.
 * Returns null for normal/organic visits so zero noise is recorded.
 */
export function parseAttributionFromUrl(rawUrl: string): ParsedCampaignAttribution | null {
  try {
    const parsed = new URL(rawUrl, 'https://www.withbrokers.in');
    const source = (parsed.searchParams.get('utm_source') || '').trim().toLowerCase();
    const campaign = (parsed.searchParams.get('utm_campaign') || '').trim().slice(0, 80);
    if (source !== 'instagram' && source !== 'ig') return null;
    if (!campaign || !/^[a-zA-Z0-9._-]+$/.test(campaign)) return null;

    const medium = (parsed.searchParams.get('utm_medium') || '').trim().slice(0, 40) || null;
    const content = (parsed.searchParams.get('utm_content') || '').trim().slice(0, 64) || null;
    const propMatch = /^\/(?:property|roommate)\/([A-Za-z0-9_-]+)/i.exec(parsed.pathname);
    const listingParam = (parsed.searchParams.get('listing') || '').trim().slice(0, 48);
    const listingCode = propMatch?.[1] || listingParam || null;

    return {
      utmSource: 'instagram',
      utmMedium: medium,
      utmCampaign: campaign,
      utmContent: content,
      listingCode,
      igMediaId: content && /^\d{8,32}$/.test(content) ? content : null,
      landingPath: parsed.pathname.slice(0, 200),
    };
  } catch {
    return null;
  }
}

/**
 * Appends a subtle campaign reference to a prefilled wa.me URL for attributable Instagram sessions.
 */
export function appendAttributionRefToWhatsAppUrl(
  waUrl: string,
  attribution: Pick<ParsedCampaignAttribution, 'utmCampaign' | 'listingCode'> | null
): string {
  if (!attribution || !waUrl.startsWith('https://wa.me/')) return waUrl;
  try {
    const parsed = new URL(waUrl);
    const existingText = parsed.searchParams.get('text') || '';
    const refTag = `[IG Ref: ${attribution.utmCampaign}${attribution.listingCode ? ` | ${attribution.listingCode}` : ''}]`;
    if (existingText.includes(refTag)) return waUrl;
    const updated = existingText ? `${existingText}\n${refTag}` : refTag;
    parsed.searchParams.set('text', updated);
    return parsed.toString();
  } catch {
    return waUrl;
  }
}

export interface AttributionCrmLeadLite {
  id: string;
  leadCode?: string;
  name?: string;
  normalizedPhone?: string;
  source: string;
  stage: string;
  propertyIdRef?: string;
  preferredLocations?: string[];
  utmSource?: string;
  utmCampaign?: string;
  nextFollowUpAt?: string | null;
  createdAt?: string;
}

export interface AttributionCrmDealLite {
  id: string;
  leadId?: string;
  propertyCode?: string;
  stage?: string;
  brokerageAmount?: number | null;
  actualRevenue?: number | null;
  closedAt?: string | null;
}

export interface InstagramLeadFunnelSummary {
  websiteVisits: number;
  whatsappClicks: number; // Explicitly distinct from confirmed enquiries!
  attributedEnquiries: number;
  qualifiedLeads: number;
  propertyVisits: number;
  rentalsClosed: number;
  confirmedBrokerageRevenue: number;
  byLocality: Array<{ locality: string; leads: number; rentals: number; revenue: number }>;
  uniqueLeads: AttributionCrmLeadLite[];
}

const QUALIFIED_STAGES = new Set([
  'Contacted',
  'Requirement Captured',
  'Properties Suggested',
  'Interested',
  'Visit Scheduled',
  'Visit Completed',
  'Negotiation',
  'Token / Advance Received',
  'Agreement in Progress',
  'Closed Won',
]);

const VISIT_STAGES = new Set([
  'Visit Scheduled',
  'Visit Completed',
  'Negotiation',
  'Token / Advance Received',
  'Agreement in Progress',
  'Closed Won',
]);

/**
 * Deduplicates CRM leads originating from Instagram and calculates the real conversion funnel.
 * WhatsApp button clicks are NEVER counted as confirmed customer enquiries.
 */
export function buildInstagramCrmFunnel(params: {
  events: AttributionEventRecord[];
  leads: AttributionCrmLeadLite[];
  deals: AttributionCrmDealLite[];
}): InstagramLeadFunnelSummary {
  const websiteVisits = new Set(
    params.events.filter((e) => e.eventType === 'website_visit').map((e) => e.dedupeKey)
  ).size;
  const whatsappClicks = new Set(
    params.events.filter((e) => e.eventType === 'whatsapp_click').map((e) => e.dedupeKey)
  ).size;

  const igLeadsRaw = params.leads.filter((l) => {
    const src = String(l.source || '').trim().toLowerCase();
    const utm = String(l.utmSource || '').trim().toLowerCase();
    return src === 'instagram' || utm === 'instagram' || utm === 'ig';
  });

  // Deduplicate by normalized phone (when available) else lead id
  const seenKeys = new Set<string>();
  const uniqueLeads: AttributionCrmLeadLite[] = [];
  for (const lead of igLeadsRaw) {
    const phoneKey = String(lead.normalizedPhone || '').replace(/\D/g, '');
    const key = phoneKey ? `phone:${phoneKey}` : `id:${lead.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueLeads.push(lead);
  }

  const igLeadIds = new Set(uniqueLeads.map((l) => l.id));
  const qualifiedLeads = uniqueLeads.filter((l) => QUALIFIED_STAGES.has(l.stage)).length;
  const propertyVisits = uniqueLeads.filter((l) => VISIT_STAGES.has(l.stage)).length;
  const closedLeads = uniqueLeads.filter((l) => l.stage === 'Closed Won');

  const closedDeals = params.deals.filter(
    (d) => d.leadId && igLeadIds.has(d.leadId) && (d.stage === 'Closed Won' || d.stage === 'Completed' || Boolean(d.closedAt))
  );
  const confirmedBrokerageRevenue = closedDeals.reduce((sum, d) => {
    const val = typeof d.actualRevenue === 'number' ? d.actualRevenue : typeof d.brokerageAmount === 'number' ? d.brokerageAmount : 0;
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);

  const locMap = new Map<string, { locality: string; leads: number; rentals: number; revenue: number }>();
  for (const lead of uniqueLeads) {
    const loc = lead.preferredLocations?.[0] || 'Unspecified';
    const cur = locMap.get(loc) ?? { locality: loc, leads: 0, rentals: 0, revenue: 0 };
    cur.leads += 1;
    if (lead.stage === 'Closed Won') {
      cur.rentals += 1;
      const dealRev = closedDeals
        .filter((d) => d.leadId === lead.id)
        .reduce((s, d) => s + (d.actualRevenue ?? d.brokerageAmount ?? 0), 0);
      cur.revenue += dealRev;
    }
    locMap.set(loc, cur);
  }

  return {
    websiteVisits,
    whatsappClicks,
    attributedEnquiries: uniqueLeads.length,
    qualifiedLeads,
    propertyVisits,
    rentalsClosed: Math.max(closedLeads.length, closedDeals.length),
    confirmedBrokerageRevenue: Math.round(confirmedBrokerageRevenue),
    byLocality: Array.from(locMap.values()).sort((a, b) => b.leads - a.leads),
    uniqueLeads,
  };
}
