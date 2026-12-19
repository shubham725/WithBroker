import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  Filter,
  Info,
  Lightbulb,
  Link2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { CrmDeal, CrmLead } from '../../types/crm';
import type { InstagramSelectableListing } from '../../utils/instagramMarketing';
import {
  ENGAGEMENT_RATE_FORMULA_LABEL,
  META_INSIGHTS_METRIC_CATALOG,
  buildInstagramCampaignUrl,
  buildInstagramCrmFunnel,
  computeMetricDelta,
  getRangeBoundsMs,
  normalizeMediaFormat,
  summarizeFormatPerformance,
  generateSmartMarketingInsights,
  type AccountAnalyticsSnapshot,
  type AnalyticsDateRange,
  type AnalyticsSyncRunRecord,
  type AttributionCrmDealLite,
  type AttributionCrmLeadLite,
  type AttributionEventRecord,
  type MediaAnalyticsRecord,
  type MetricCatalogEntry,
} from '../../utils/instagramAnalytics';
import { formatINR } from '../../utils/propertyLogic';

interface AnalyticsApiResponse {
  ok: boolean;
  storageMode: 'postgres' | 'memory';
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  account: {
    connected: boolean;
    username: string | null;
    followersCount: number | null;
    mediaCount: number | null;
    apiVersion: string;
  };
  permission: {
    hasInsightsPermission: boolean;
    requiredPermissions: string[];
    reconnectionRequired: boolean;
    metaAppId: string;
    metaConfigId: string;
    standardAccessNote: string;
  };
  metricCatalog: MetricCatalogEntry[];
  retentionPolicy: {
    attributionEventsDays: number;
    syncRunsDays: number;
    snapshotsDays: number;
  };
  snapshots: AccountAnalyticsSnapshot[];
  mediaMetrics: MediaAnalyticsRecord[];
  attributionEvents: AttributionEventRecord[];
  syncRuns: AnalyticsSyncRunRecord[];
  error?: string;
}

interface CrmInstagramAnalyticsProps {
  resolveAdminToken: () => Promise<string | null>;
  eligibleListings: InstagramSelectableListing[];
  crmLeads?: CrmLead[];
  crmDeals?: CrmDeal[];
  onNotify?: (message: string) => void;
}

const DATE_RANGES: Array<{ id: AnalyticsDateRange; label: string }> = [
  { id: '7d', label: '7D' },
  { id: '14d', label: '14D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All' },
];

function formatNumberOrUnavailable(val: number | null | undefined, suffix = ''): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toLocaleString('en-IN')}${suffix}`;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Never synced';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function DeltaBadge({ delta, percent }: { delta: number | null; percent: number | null }) {
  if (delta === null) return null;
  const isPos = delta > 0;
  const isNeg = delta < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        isPos ? 'text-emerald-700' : isNeg ? 'text-red-700' : 'text-[#645E78]'
      }`}
    >
      {isPos ? (
        <TrendingUp className="h-3 w-3" aria-hidden="true" />
      ) : isNeg ? (
        <TrendingDown className="h-3 w-3" aria-hidden="true" />
      ) : null}
      <span>
        {delta > 0 ? `+${delta.toLocaleString('en-IN')}` : delta.toLocaleString('en-IN')}
        {percent !== null ? ` (${percent > 0 ? '+' : ''}${percent}%)` : ''}
      </span>
    </span>
  );
}

const TrendLineChart: React.FC<{
  snapshots: AccountAnalyticsSnapshot[];
  metric: 'reach' | 'views' | 'followersCount';
  label: string;
}> = ({ snapshots, metric, label }) => {
  const points = useMemo(() => {
    return [...snapshots]
      .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate))
      .map((s) => ({
        date: s.snapshotDate,
        value: s[metric],
      }))
      .filter((p): p is { date: string; value: number } => typeof p.value === 'number' && Number.isFinite(p.value));
  }, [snapshots, metric]);

  if (points.length < 2) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[#DCD5EE] bg-[#FAF9FE] px-4 text-center">
        <BarChart3 className="h-6 w-6 text-[#9B8FC0]" aria-hidden="true" />
        <p className="mt-2 text-xs font-semibold text-[#18122B]">
          Not enough snapshots for {label} trend yet
        </p>
        <p className="mt-1 max-w-xs text-[11px] text-[#645E78]">
          Sync analytics on at least 2 different days to plot real historical {label.toLowerCase()} trends.
        </p>
      </div>
    );
  }

  const width = 560;
  const height = 190;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const minV = Math.min(...points.map((p) => p.value));
  const maxV = Math.max(...points.map((p) => p.value));
  const rangeV = maxV - minV || Math.max(1, maxV * 0.2 || 1);

  const coords = points.map((p, i) => {
    const x = padL + (i / Math.max(1, points.length - 1)) * innerW;
    const y = padT + innerH - ((p.value - minV) / rangeV) * innerH;
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const area = `${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} ${polyline} ${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-48 w-full overflow-visible"
      role="img"
      aria-label={`${label} trend chart across ${points.length} snapshots`}
    >
      <defs>
        <linearGradient id={`wbIgGrad-${metric}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6B1CD4" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#6B1CD4" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((t) => {
        const y = padT + innerH - t * innerH;
        const val = Math.round(minV + t * rangeV);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#ECE8F6" strokeDasharray="3 3" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#645E78">
              {val.toLocaleString('en-IN')}
            </text>
          </g>
        );
      })}
      <polygon points={area} fill={`url(#wbIgGrad-${metric})`} />
      <polyline points={polyline} fill="none" stroke="#6B1CD4" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {coords.map((c) => (
        <circle key={c.date} cx={c.x} cy={c.y} r="3.5" fill="#FFFFFF" stroke="#6B1CD4" strokeWidth="2">
          <title>
            {c.date}: {c.value.toLocaleString('en-IN')}
          </title>
        </circle>
      ))}
      <text x={coords[0].x} y={height - 8} textAnchor="start" fontSize="10" fill="#645E78">
        {coords[0].date.slice(5)}
      </text>
      <text x={coords[coords.length - 1].x} y={height - 8} textAnchor="end" fontSize="10" fill="#645E78">
        {coords[coords.length - 1].date.slice(5)}
      </text>
    </svg>
  );
};

const FormatBarChart: React.FC<{
  stats: ReturnType<typeof summarizeFormatPerformance>;
}> = ({ stats }) => {
  const hasAnyReach = stats.some((s) => typeof s.avgReach === 'number' && s.avgReach > 0);
  if (!hasAnyReach) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[#DCD5EE] bg-[#FAF9FE] px-4 text-center">
        <BarChart3 className="h-6 w-6 text-[#9B8FC0]" aria-hidden="true" />
        <p className="mt-2 text-xs font-semibold text-[#18122B]">Format comparison awaits synced reach data</p>
        <p className="mt-1 max-w-xs text-[11px] text-[#645E78]">
          Once published Single, Carousel, or Reel posts sync real reach, averages appear here.
        </p>
      </div>
    );
  }

  const maxReach = Math.max(1, ...stats.map((s) => s.avgReach ?? 0));
  const labelMap: Record<'single' | 'carousel' | 'reel', string> = {
    single: 'Single Image',
    carousel: 'Carousel',
    reel: 'Reel',
  };
  const colorMap: Record<'single' | 'carousel' | 'reel', string> = {
    single: '#6B1CD4',
    carousel: '#8B5CF6',
    reel: '#18122B',
  };

  return (
    <div className="flex h-48 flex-col justify-between gap-3 pt-2">
      {stats.map((s) => {
        const pct = s.avgReach ? Math.max(4, Math.round((s.avgReach / maxReach) * 100)) : 0;
        return (
          <div key={s.format} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#18122B]">
                {labelMap[s.format]}{' '}
                <span className="font-normal text-[#645E78]">({s.count})</span>
              </span>
              <span className="tabular-nums text-[#645E78]">
                Avg Reach:{' '}
                <strong className="text-[#18122B]">
                  {formatNumberOrUnavailable(s.avgReach)}
                </strong>{' '}
                · ER:{' '}
                <strong className="text-[#6B1CD4]">
                  {formatNumberOrUnavailable(s.avgEngagementRate, '%')}
                </strong>
              </span>
            </div>
            <div className="h-5 w-full overflow-hidden rounded-lg bg-[#F1ECFA]">
              {s.avgReach !== null ? (
                <div
                  className="h-full rounded-lg transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: colorMap[s.format] }}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const CrmInstagramAnalytics: React.FC<CrmInstagramAnalyticsProps> = ({
  resolveAdminToken,
  eligibleListings,
  crmLeads = [],
  crmDeals = [],
  onNotify,
}) => {
  const [data, setData] = useState<AnalyticsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [dateRange, setDateRange] = useState<AnalyticsDateRange>('30d');
  const [trendMetric, setTrendMetric] = useState<'reach' | 'views' | 'followersCount'>('reach');
  const [formatFilter, setFormatFilter] = useState<'all' | 'single' | 'carousel' | 'reel'>('all');
  const [localityFilter, setLocalityFilter] = useState<string>('all');
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'publishedAt' | 'reach' | 'views' | 'totalInteractions' | 'engagementRate'>('publishedAt');
  const [showMetricCatalog, setShowMetricCatalog] = useState(false);

  // Campaign UTM URL builder state
  const [utmListingCode, setUtmListingCode] = useState<string>('');
  const [utmMedium, setUtmMedium] = useState<'bio' | 'story' | 'reel' | 'carousel' | 'post' | 'dm'>('bio');
  const [utmCampaign, setUtmCampaign] = useState<string>('pune_rentals');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setError('Admin authentication is required to view Instagram analytics.');
        return;
      }
      const res = await fetch('/api/instagram/analytics', {
        method: 'GET',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as AnalyticsApiResponse | null;
      if (!res.ok || !json || !json.ok) {
        setError(json?.error || 'Unable to load Instagram analytics.');
        return;
      }
      setData(json);
    } catch {
      setError('Network error while loading Instagram analytics.');
    } finally {
      setLoading(false);
    }
  }, [resolveAdminToken]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const token = await resolveAdminToken();
      if (!token) {
        setError('Sign in as administrator to sync Meta Insights.');
        return;
      }
      const res = await fetch('/api/instagram/analytics', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'sync' }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        permissionMissing?: boolean;
        rateLimited?: boolean;
        run?: AnalyticsSyncRunRecord;
        error?: string;
      } | null;

      if (!res.ok || !json) {
        setError(json?.error || 'Analytics sync failed.');
        return;
      }
      if (json.permissionMissing) {
        setError(
          json.run?.errorSummary ||
            'Missing instagram_manage_insights permission. Reconnect @with_brokers with insights enabled.'
        );
      } else if (json.rateLimited) {
        setError(json.run?.errorSummary || 'Meta API rate limit reached. Try syncing again later.');
      } else if (!json.ok) {
        setError(json.run?.errorSummary || json.error || 'Analytics sync could not complete.');
      } else {
        const msg = `Synced ${json.run?.postsSynced ?? 0} post${json.run?.postsSynced === 1 ? '' : 's'} from Meta Graph API.`;
        setNotice(msg);
        onNotify?.(msg);
      }
      await fetchAnalytics();
    } catch {
      setError('Network error while syncing Meta Insights.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCleanupRetention = async () => {
    setCleaning(true);
    setError(null);
    setNotice(null);
    try {
      const token = await resolveAdminToken();
      if (!token) return;
      const res = await fetch('/api/instagram/analytics', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'cleanup-retention' }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        cleanup?: { deletedEvents: number; deletedSyncRuns: number; deletedSnapshots: number };
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error || 'Retention cleanup failed.');
        return;
      }
      const c = json.cleanup;
      const msg = `Retention cleanup done: ${c?.deletedEvents ?? 0} events, ${c?.deletedSyncRuns ?? 0} sync logs, ${c?.deletedSnapshots ?? 0} old snapshots removed.`;
      setNotice(msg);
      onNotify?.(msg);
      await fetchAnalytics();
    } catch {
      setError('Network error during retention cleanup.');
    } finally {
      setCleaning(false);
    }
  };

  const bounds = useMemo(() => getRangeBoundsMs(dateRange), [dateRange]);

  const filteredSnapshots = useMemo(() => {
    const snaps = data?.snapshots ?? [];
    if (dateRange === 'all') return snaps;
    return snaps.filter((s) => {
      const ms = Date.parse(`${s.snapshotDate}T23:59:59Z`);
      return Number.isFinite(ms) && ms >= bounds.startMs && ms <= bounds.endMs;
    });
  }, [data?.snapshots, dateRange, bounds]);

  const previousSnapshots = useMemo(() => {
    const snaps = data?.snapshots ?? [];
    if (dateRange === 'all') return [];
    return snaps.filter((s) => {
      const ms = Date.parse(`${s.snapshotDate}T23:59:59Z`);
      return Number.isFinite(ms) && ms >= bounds.prevStartMs && ms < bounds.prevEndMs;
    });
  }, [data?.snapshots, dateRange, bounds]);

  const latestSnap = filteredSnapshots[0] ?? data?.snapshots[0] ?? null;
  const prevSnap = previousSnapshots[0] ?? (filteredSnapshots.length > 1 ? filteredSnapshots[filteredSnapshots.length - 1] : null);

  const filteredMediaByRange = useMemo(() => {
    const items = data?.mediaMetrics ?? [];
    if (dateRange === 'all') return items;
    return items.filter((m) => {
      const ms = Date.parse(m.publishedAt || m.syncedAt);
      return Number.isFinite(ms) && ms >= bounds.startMs && ms <= bounds.endMs;
    });
  }, [data?.mediaMetrics, dateRange, bounds]);

  const formatStats = useMemo(
    () => summarizeFormatPerformance(filteredMediaByRange),
    [filteredMediaByRange]
  );

  const localities = useMemo(() => {
    const set = new Set<string>();
    for (const m of data?.mediaMetrics ?? []) if (m.locality) set.add(m.locality);
    return Array.from(set).sort();
  }, [data?.mediaMetrics]);

  const propertyTypes = useMemo(() => {
    const set = new Set<string>();
    for (const m of data?.mediaMetrics ?? []) if (m.propertyType) set.add(m.propertyType);
    return Array.from(set).sort();
  }, [data?.mediaMetrics]);

  const eventsByListing = useMemo(() => {
    const map = new Map<string, { visits: number; waClicks: number }>();
    for (const ev of data?.attributionEvents ?? []) {
      const key = ev.listingCode || ev.igMediaId || '';
      if (!key) continue;
      const cur = map.get(key) ?? { visits: 0, waClicks: 0 };
      if (ev.eventType === 'website_visit') cur.visits += 1;
      else if (ev.eventType === 'whatsapp_click') cur.waClicks += 1;
      map.set(key, cur);
    }
    return map;
  }, [data?.attributionEvents]);

  const displayedMedia = useMemo(() => {
    const list = filteredMediaByRange.filter((m) => {
      if (formatFilter !== 'all' && normalizeMediaFormat(m.mediaType, m.mediaProductType) !== formatFilter) {
        return false;
      }
      if (localityFilter !== 'all' && m.locality !== localityFilter) return false;
      if (propertyTypeFilter !== 'all' && m.propertyType !== propertyTypeFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'publishedAt') {
        return Date.parse(b.publishedAt || b.syncedAt) - Date.parse(a.publishedAt || a.syncedAt);
      }
      return (b[sortBy] ?? -1) - (a[sortBy] ?? -1);
    });
  }, [filteredMediaByRange, formatFilter, localityFilter, propertyTypeFilter, sortBy]);

  const smartInsights = useMemo(
    () =>
      generateSmartMarketingInsights({
        media: filteredMediaByRange,
        snapshots: filteredSnapshots,
      }),
    [filteredMediaByRange, filteredSnapshots]
  );

  // Map existing CRM leads/deals (paise -> INR for confirmed received brokerage revenue ONLY)
  const funnelSummary = useMemo(() => {
    const leadsLite: AttributionCrmLeadLite[] = crmLeads.map((l) => ({
      id: l.id,
      leadCode: l.leadCode,
      name: l.name,
      normalizedPhone: l.normalizedPhone,
      source: l.source,
      stage: l.stage,
      propertyIdRef: l.propertyIdRef,
      preferredLocations: l.preferredLocations,
      utmSource: l.utmSource,
      utmCampaign: l.utmCampaign,
      nextFollowUpAt: l.nextFollowUpAt,
      createdAt: l.createdAt,
    }));
    const dealsLite: AttributionCrmDealLite[] = crmDeals.map((d) => ({
      id: d.id,
      leadId: d.leadId,
      propertyCode: d.propertyCode,
      stage: d.dealStatus,
      actualRevenue: Math.round((d.amountReceivedPaise || 0) / 100),
      brokerageAmount: Math.round((d.amountReceivedPaise || 0) / 100),
      closedAt: d.closedAt,
    }));
    const rangeEvents =
      dateRange === 'all'
        ? data?.attributionEvents ?? []
        : (data?.attributionEvents ?? []).filter((ev) => {
            const ms = Date.parse(ev.createdAt);
            return Number.isFinite(ms) && ms >= bounds.startMs && ms <= bounds.endMs;
          });
    return buildInstagramCrmFunnel({
      events: rangeEvents,
      leads: leadsLite,
      deals: dealsLite,
    });
  }, [crmLeads, crmDeals, data?.attributionEvents, dateRange, bounds]);

  const generatedUtmUrl = useMemo(
    () =>
      buildInstagramCampaignUrl({
        listingCode: utmListingCode || undefined,
        medium: utmMedium,
        campaign: utmCampaign || 'pune_rentals',
      }),
    [utmListingCode, utmMedium, utmCampaign]
  );

  const handleCopyUtm = async () => {
    try {
      await navigator.clipboard.writeText(generatedUtmUrl);
      setCopiedUrl(true);
      onNotify?.('Campaign tracking URL copied.');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onNotify?.('Copy failed — select the URL manually.');
    }
  };

  if (loading && !data) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-[#ECE8F6] bg-white p-8 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#6B1CD4]" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-[#18122B]">Loading Instagram Analytics…</p>
      </div>
    );
  }

  const reachDelta = computeMetricDelta(latestSnap?.reach, prevSnap?.reach);
  const viewsDelta = computeMetricDelta(latestSnap?.views, prevSnap?.views);
  const followerCount = latestSnap?.followersCount ?? data?.account.followersCount ?? null;
  const followerDelta = computeMetricDelta(followerCount, prevSnap?.followersCount);
  const accountEr =
    latestSnap && typeof latestSnap.totalInteractions === 'number' && typeof latestSnap.reach === 'number' && latestSnap.reach > 0
      ? Number(((latestSnap.totalInteractions / latestSnap.reach) * 100).toFixed(2))
      : null;

  return (
    <div className="space-y-5" data-testid="ig-analytics-dashboard">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-[#18122B]">
              Instagram Insights &amp; Lead Attribution
            </h3>
            <span className="rounded-md bg-[#F4EEFE] px-2 py-0.5 text-[10px] font-bold text-[#6B1CD4]">
              Graph {data?.account.apiVersion || 'v22.0'}
            </span>
            <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold text-[#4B5563]">
              {data?.storageMode === 'postgres' ? 'Neon Persistent' : 'Memory Fallback'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#645E78]">
            Last synced: <strong className="text-[#18122B]">{formatDateTime(data?.lastSyncedAt)}</strong>
            {' · '}Auto-sync:{' '}
            <strong className="text-[#18122B]">
              {data?.autoSyncEnabled ? 'Enabled' : 'Disabled (manual only)'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-0.5"
            role="tablist"
            aria-label="Analytics date range"
          >
            {DATE_RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={dateRange === r.id}
                onClick={() => setDateRange(r.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  dateRange === r.id
                    ? 'bg-white text-[#6B1CD4] shadow-2xs'
                    : 'text-[#645E78] hover:text-[#18122B]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing}
            data-testid="ig-analytics-sync-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B1CD4] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#5815B0] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Syncing…' : 'Sync Analytics'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCleanupRetention()}
            disabled={cleaning}
            title={`Clean events/logs > ${data?.retentionPolicy.attributionEventsDays ?? 90}d and snapshots > ${data?.retentionPolicy.snapshotsDays ?? 730}d`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs font-semibold text-[#18122B] transition-colors hover:border-[#6B1CD4]/40 hover:text-[#6B1CD4] disabled:opacity-60"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{cleaning ? 'Cleaning…' : 'Retention'}</span>
          </button>
        </div>
      </div>

      {/* Permission & Reconnection Notice */}
      {data && (!data.account.connected || !data.permission.hasInsightsPermission) && (
        <div
          role="alert"
          data-testid="ig-analytics-permission-banner"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0 space-y-1.5 text-xs">
              <p className="font-bold text-amber-900">
                {!data.account.connected
                  ? 'Connect @with_brokers to sync real Instagram Insights'
                  : 'Insights permission required — reconnect @with_brokers once'}
              </p>
              <p className="leading-relaxed text-amber-900/90">
                To read account and post analytics, your existing Meta Login Configuration (
                <span className="font-mono font-semibold">{data.permission.metaConfigId}</span> inside Meta App{' '}
                <span className="font-mono font-semibold">{data.permission.metaAppId}</span>) must include{' '}
                <strong className="font-mono">instagram_manage_insights</strong> or{' '}
                <strong className="font-mono">instagram_business_manage_insights</strong>.{' '}
                {data.permission.standardAccessNote}
              </p>
              <ol className="list-inside list-decimal space-y-0.5 text-[11px] text-amber-900/85">
                <li>Open Meta App {data.permission.metaAppId} → Facebook Login for Business → Configurations → {data.permission.metaConfigId}.</li>
                <li>Add <span className="font-mono">instagram_manage_insights</span> (or <span className="font-mono">instagram_business_manage_insights</span>) and save.</li>
                <li>Return here, click Disconnect &amp; Reconnect @with_brokers once, then click Sync Analytics.</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Grid (Unavailable strictly shown as "Unavailable", never 0) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Account Reach</p>
          <p className="mt-1 font-display text-xl font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.reach)}
          </p>
          <div className="mt-0.5 min-h-[16px]">
            <DeltaBadge delta={reachDelta.value} percent={reachDelta.percent} />
          </div>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Content Views</p>
          <p className="mt-1 font-display text-xl font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.views)}
          </p>
          <div className="mt-0.5 min-h-[16px]">
            <DeltaBadge delta={viewsDelta.value} percent={viewsDelta.percent} />
          </div>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Followers</p>
          <p className="mt-1 font-display text-xl font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(followerCount)}
          </p>
          <div className="mt-0.5 min-h-[16px]">
            <DeltaBadge delta={followerDelta.value} percent={followerDelta.percent} />
          </div>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Total Interactions</p>
          <p className="mt-1 font-display text-xl font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.totalInteractions)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#645E78] tabular-nums">
            L:{latestSnap?.likes ?? '—'} · C:{latestSnap?.comments ?? '—'} · S:{latestSnap?.shares ?? '—'} · Sv:{latestSnap?.saves ?? '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5" title={ENGAGEMENT_RATE_FORMULA_LABEL}>
          <p className="flex items-center gap-1 text-[11px] font-semibold text-[#645E78]">
            <span>Engagement Rate</span>
            <Info className="h-3 w-3 text-[#9B8FC0]" aria-hidden="true" />
          </p>
          <p className="mt-1 font-display text-xl font-extrabold text-[#6B1CD4] tabular-nums">
            {formatNumberOrUnavailable(accountEr, '%')}
          </p>
          <p className="mt-0.5 text-[10px] text-[#645E78]">Interactions ÷ Reach</p>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Profile Views</p>
          <p className="mt-1 font-display text-lg font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.profileViews)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Profile Link Taps</p>
          <p className="mt-1 font-display text-lg font-extrabold text-[#18122B] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.profileLinksTaps)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-3.5">
          <p className="text-[11px] font-semibold text-[#645E78]">Website Clicks</p>
          <p className="mt-1 font-display text-lg font-extrabold text-[#9CA3AF] tabular-nums">
            {formatNumberOrUnavailable(latestSnap?.websiteClicks)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#645E78]">See Link Taps above</p>
        </div>
        <div className="col-span-2 rounded-2xl border border-[#ECE8F6] bg-white p-3.5 sm:col-span-1 lg:col-span-2">
          <p className="text-[11px] font-semibold text-[#645E78]">Synced Published Posts</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-3">
            <span className="font-display text-lg font-extrabold text-[#18122B] tabular-nums">
              {filteredMediaByRange.length}
            </span>
            <span className="text-[11px] text-[#645E78] tabular-nums">
              Single: <strong>{formatStats.find((s) => s.format === 'single')?.count ?? 0}</strong> ·{' '}
              Carousel: <strong>{formatStats.find((s) => s.format === 'carousel')?.count ?? 0}</strong> ·{' '}
              Reel: <strong>{formatStats.find((s) => s.format === 'reel')?.count ?? 0}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-[#18122B]">Account Trend</h4>
            <div className="inline-flex rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] p-0.5">
              {(
                [
                  { id: 'reach', label: 'Reach' },
                  { id: 'views', label: 'Views' },
                  { id: 'followersCount', label: 'Followers' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTrendMetric(m.id)}
                  className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                    trendMetric === m.id ? 'bg-white text-[#6B1CD4] shadow-2xs' : 'text-[#645E78]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <TrendLineChart
            snapshots={filteredSnapshots}
            metric={trendMetric}
            label={trendMetric === 'followersCount' ? 'Followers' : trendMetric === 'views' ? 'Views' : 'Reach'}
          />
        </div>

        <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-[#18122B]">Format Breakdown</h4>
            <span className="text-[10px] font-semibold text-[#645E78]">Real synced averages</span>
          </div>
          <FormatBarChart stats={formatStats} />
        </div>
      </div>

      {/* Smart Marketing Insights (Deterministic — zero paid AI APIs) */}
      <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
          <h4 className="font-display text-sm font-bold text-[#18122B]">Smart Marketing Insights</h4>
          <span className="rounded-md bg-[#F4EEFE] px-2 py-0.5 text-[10px] font-bold text-[#6B1CD4]">
            Deterministic · Real Data Only
          </span>
        </div>
        {!smartInsights.sufficientData ? (
          <p className="rounded-xl border border-dashed border-[#DCD5EE] bg-[#FAF9FE] px-4 py-3 text-xs text-[#645E78]">
            {smartInsights.notice}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {smartInsights.items.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 ${
                  item.kind === 'observation'
                    ? 'border-[#ECE8F6] bg-[#FAF9FE]'
                    : 'border-emerald-200 bg-emerald-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      item.kind === 'observation'
                        ? 'bg-[#ECE8F6] text-[#18122B]'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {item.kind}
                  </span>
                  <span className="text-[10px] text-[#645E78] tabular-nums">n={item.sampleSize}</span>
                </div>
                <p className="mt-2 text-xs font-bold text-[#18122B]">{item.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#645E78]">{item.detail}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Individual Post Analytics */}
      <div className="rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
            <h4 className="font-display text-sm font-bold text-[#18122B]">Individual Post Analytics</h4>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as any)}
              className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#18122B]"
            >
              <option value="all">All Formats</option>
              <option value="single">Single Image</option>
              <option value="carousel">Carousel</option>
              <option value="reel">Reel</option>
            </select>
            <select
              aria-label="Filter by locality"
              value={localityFilter}
              onChange={(e) => setLocalityFilter(e.target.value)}
              className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#18122B]"
            >
              <option value="all">All Localities</option>
              {localities.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by property type"
              value={propertyTypeFilter}
              onChange={(e) => setPropertyTypeFilter(e.target.value)}
              className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#18122B]"
            >
              <option value="all">All Types</option>
              {propertyTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort posts"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#18122B]"
            >
              <option value="publishedAt">Newest</option>
              <option value="reach">Highest Reach</option>
              <option value="views">Highest Views</option>
              <option value="totalInteractions">Most Interactions</option>
              <option value="engagementRate">Highest ER%</option>
            </select>
          </div>
        </div>

        {displayedMedia.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#DCD5EE] bg-[#FAF9FE] px-4 py-6 text-center text-xs text-[#645E78]">
            No synced Instagram posts match the current filter. Click <strong>Sync Analytics</strong> once insights permissions are enabled.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#ECE8F6] text-[10px] font-bold uppercase tracking-wide text-[#645E78]">
                  <th className="py-2 pr-3">Post</th>
                  <th className="py-2 px-2">Format</th>
                  <th className="py-2 px-2">Published</th>
                  <th className="py-2 px-2 text-right">Reach</th>
                  <th className="py-2 px-2 text-right">Views</th>
                  <th className="py-2 px-2 text-right">Interactions</th>
                  <th className="py-2 px-2 text-right">ER %</th>
                  <th className="py-2 pl-2 text-right">Visits / WA Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFFA]">
                {displayedMedia.map((m) => {
                  const fmt = normalizeMediaFormat(m.mediaType, m.mediaProductType);
                  const tracked =
                    (m.listingCode ? eventsByListing.get(m.listingCode) : undefined) ||
                    eventsByListing.get(m.igMediaId);
                  return (
                    <tr key={m.igMediaId} className="hover:bg-[#FAF9FE]">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          {m.thumbnailUrl ? (
                            <img
                              src={m.thumbnailUrl}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-lg border border-[#ECE8F6] object-cover"
                            />
                          ) : (
                            <div className="h-10 w-10 shrink-0 rounded-lg bg-[#F1ECFA]" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#18122B]">
                              {m.listingCode || m.captionExcerpt?.slice(0, 32) || m.igMediaId}
                            </p>
                            <p className="truncate text-[10px] text-[#645E78]">
                              {[m.propertyType, m.locality].filter(Boolean).join(' · ') || 'Instagram Post'}
                            </p>
                            {m.permalink && (
                              <a
                                href={m.permalink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6B1CD4] hover:underline"
                              >
                                <span>View</span>
                                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="rounded-md bg-[#F4EEFE] px-2 py-0.5 text-[10px] font-bold uppercase text-[#6B1CD4]">
                          {fmt}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-[#645E78]">{formatDateShort(m.publishedAt)}</td>
                      <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[#18122B]">
                        {formatNumberOrUnavailable(m.reach)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#18122B]">
                        {formatNumberOrUnavailable(m.views)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-[#18122B]">
                        <span title={`Likes: ${m.likes ?? '—'}, Comments: ${m.comments ?? '—'}, Shares: ${m.shares ?? '—'}, Saves: ${m.saves ?? '—'}`}>
                          {formatNumberOrUnavailable(m.totalInteractions)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold tabular-nums text-[#6B1CD4]">
                        {formatNumberOrUnavailable(m.engagementRate, '%')}
                      </td>
                      <td className="py-2.5 pl-2 text-right tabular-nums text-[#645E78]">
                        {tracked ? `${tracked.visits} / ${tracked.waClicks}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CRM Lead Attribution Funnel & Campaign Link Builder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-[#18122B]">
                Instagram → CRM Conversion Funnel
              </h4>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
              Received Brokerage: {formatINR(funnelSummary.confirmedBrokerageRevenue)}
            </span>
          </div>

          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <strong>WhatsApp Clicks are NOT confirmed enquiries.</strong> They measure outbound button taps from attributable Instagram visits only. Enquiries, visits, and brokerage revenue come directly from deduplicated CRM leads &amp; paid deals.
          </p>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {[
              { label: 'Website Visits', value: funnelSummary.websiteVisits, tone: 'text-[#18122B]' },
              { label: 'WhatsApp Clicks', value: funnelSummary.whatsappClicks, tone: 'text-amber-700' },
              { label: 'CRM Enquiries', value: funnelSummary.attributedEnquiries, tone: 'text-[#6B1CD4]' },
              { label: 'Qualified Leads', value: funnelSummary.qualifiedLeads, tone: 'text-[#18122B]' },
              { label: 'Property Visits', value: funnelSummary.propertyVisits, tone: 'text-[#18122B]' },
              { label: 'Rentals Closed', value: funnelSummary.rentalsClosed, tone: 'text-emerald-700' },
            ].map((step) => (
              <div key={step.label} className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3">
                <p className="text-[10px] font-semibold text-[#645E78]">{step.label}</p>
                <p className={`mt-1 font-display text-xl font-extrabold tabular-nums ${step.tone}`}>
                  {step.value.toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>

          {funnelSummary.byLocality.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#18122B]">Attributed Leads by Locality</p>
              <div className="flex flex-wrap gap-2">
                {funnelSummary.byLocality.slice(0, 8).map((loc) => (
                  <span
                    key={loc.locality}
                    className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1 text-[11px] text-[#18122B]"
                  >
                    <strong>{loc.locality}</strong>: {loc.leads} lead{loc.leads === 1 ? '' : 's'}
                    {loc.rentals > 0 ? ` · ${loc.rentals} rented (${formatINR(loc.revenue)})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {funnelSummary.uniqueLeads.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-[#ECE8F6]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#FAF9FE] text-[10px] font-bold uppercase text-[#645E78]">
                  <tr>
                    <th className="px-3 py-2">Lead</th>
                    <th className="px-2 py-2">Stage</th>
                    <th className="px-2 py-2">Campaign</th>
                    <th className="px-2 py-2">Follow-up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EFFA]">
                  {funnelSummary.uniqueLeads.slice(0, 20).map((lead) => (
                    <tr key={lead.id}>
                      <td className="px-3 py-2 font-semibold text-[#18122B]">
                        {lead.name || lead.leadCode || lead.id}
                      </td>
                      <td className="px-2 py-2 text-[#645E78]">{lead.stage}</td>
                      <td className="px-2 py-2 font-mono text-[10px] text-[#6B1CD4]">
                        {lead.utmCampaign || '—'}
                      </td>
                      <td className="px-2 py-2 text-[#645E78]">
                        {lead.nextFollowUpAt ? formatDateShort(lead.nextFollowUpAt) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Campaign UTM Link Builder */}
        <div className="space-y-3 rounded-2xl border border-[#ECE8F6] bg-white p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
            <h4 className="font-display text-sm font-bold text-[#18122B]">Campaign Link Builder</h4>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Instagram feed caption URLs are generally not clickable — use these links in your{' '}
              <strong>bio link, Stories link stickers, or website buttons</strong>.
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#645E78]">Target Listing (optional)</span>
              <select
                value={utmListingCode}
                onChange={(e) => setUtmListingCode(e.target.value)}
                className="w-full rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs text-[#18122B]"
              >
                <option value="">WithBroker Homepage</option>
                {eligibleListings.slice(0, 60).map((l) => (
                  <option key={l.id} value={l.code}>
                    {l.code} — {l.title} ({l.locality})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[#645E78]">Placement</span>
                <select
                  value={utmMedium}
                  onChange={(e) => setUtmMedium(e.target.value as any)}
                  className="w-full rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs text-[#18122B]"
                >
                  <option value="bio">Bio Link</option>
                  <option value="story">Story Sticker</option>
                  <option value="reel">Reel</option>
                  <option value="carousel">Carousel</option>
                  <option value="post">Feed Post</option>
                  <option value="dm">DM Reply</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[#645E78]">Campaign Slug</span>
                <input
                  type="text"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="wakad_2bhk_may"
                  className="w-full rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs text-[#18122B]"
                />
              </label>
            </div>

            <div className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-2.5">
              <p className="break-all font-mono text-[10px] text-[#18122B]">{generatedUtmUrl}</p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyUtm()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#18122B] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2E2252]"
            >
              {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedUrl ? 'Copied Tracking URL' : 'Copy Tracked URL'}</span>
            </button>
          </div>
          <p className="text-[10px] text-[#645E78]">
            Privacy-safe: uses session storage + daily salted hashes. Zero raw visitor IP addresses stored.
          </p>
        </div>
      </div>

      {/* Collapsible Meta Metrics Reference Table */}
      <div className="rounded-2xl border border-[#ECE8F6] bg-white">
        <button
          type="button"
          onClick={() => setShowMetricCatalog((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-[#18122B] sm:px-5"
        >
          <span>Supported vs Deprecated Meta Graph API v22.0 Metrics</span>
          {showMetricCatalog ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {showMetricCatalog && (
          <div className="overflow-x-auto border-t border-[#ECE8F6] px-4 py-3 sm:px-5">
            <table className="w-full min-w-[600px] text-left text-[11px]">
              <thead className="text-[10px] font-bold uppercase text-[#645E78]">
                <tr>
                  <th className="py-1.5 pr-3">Metric</th>
                  <th className="py-1.5 px-2">Level</th>
                  <th className="py-1.5 px-2">Status</th>
                  <th className="py-1.5 pl-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFFA]">
                {(data?.metricCatalog || META_INSIGHTS_METRIC_CATALOG).map((entry) => (
                  <tr key={`${entry.level}-${entry.key}`}>
                    <td className="py-1.5 pr-3 font-mono font-semibold text-[#18122B]">{entry.key}</td>
                    <td className="py-1.5 px-2 capitalize text-[#645E78]">{entry.level}</td>
                    <td className="py-1.5 px-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          entry.status === 'supported'
                            ? 'bg-emerald-100 text-emerald-800'
                            : entry.status === 'deprecated'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="py-1.5 pl-2 text-[#645E78]">
                      {entry.note}
                      {entry.replacement ? ` (Use ${entry.replacement})` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
