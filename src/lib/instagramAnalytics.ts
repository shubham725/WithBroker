import crypto from 'node:crypto';
import { Pool } from 'pg';
import {
  decryptSecretToken,
  getMetaInstagramConfig,
  sanitizeGraphVersion,
  sanitizeMetaError,
  type MetaInstagramRuntimeConfig,
} from './instagramOAuth.ts';
import type { InstagramStorageAdapter } from './instagramStorage.ts';
import {
  ANALYTICS_RETENTION_POLICY,
  computeEngagementRate,
  computeTotalInteractions,
  hasInstagramInsightsPermission,
  type AccountAnalyticsSnapshot,
  type AnalyticsSyncRunRecord,
  type AttributionEventRecord,
  type AttributionEventType,
  type MediaAnalyticsRecord,
  type MetricSupportStatus,
} from '../utils/instagramAnalytics.ts';

type FetchLike = typeof fetch;

export interface AnalyticsStorageAdapter {
  readonly mode: 'postgres' | 'memory';
  saveAccountSnapshot(snap: AccountAnalyticsSnapshot): Promise<void>;
  listAccountSnapshots(limit?: number): Promise<AccountAnalyticsSnapshot[]>;
  saveMediaMetric(metric: MediaAnalyticsRecord): Promise<void>;
  listMediaMetrics(limit?: number): Promise<MediaAnalyticsRecord[]>;
  recordAttributionEvent(event: AttributionEventRecord): Promise<{ inserted: boolean; event: AttributionEventRecord }>;
  listAttributionEvents(limit?: number): Promise<AttributionEventRecord[]>;
  recordSyncRun(run: AnalyticsSyncRunRecord): Promise<void>;
  listSyncRuns(limit?: number): Promise<AnalyticsSyncRunRecord[]>;
  cleanupExpiredData(nowMs?: number): Promise<{ deletedEvents: number; deletedSyncRuns: number; deletedSnapshots: number }>;
}

interface MemoryAnalyticsStore {
  snapshots: Map<string, AccountAnalyticsSnapshot>;
  media: Map<string, MediaAnalyticsRecord>;
  events: Map<string, AttributionEventRecord>;
  syncRuns: AnalyticsSyncRunRecord[];
}

declare global {
  var _wbIgAnalyticsMemoryStore: MemoryAnalyticsStore | undefined;
  var _wbIgAnalyticsPgPool: Pool | undefined;
  var _wbIgAnalyticsSchemaReady: Promise<boolean> | undefined;
}

export function createMemoryAnalyticsStorage(initial?: Partial<MemoryAnalyticsStore>): AnalyticsStorageAdapter {
  const store: MemoryAnalyticsStore = {
    snapshots: initial?.snapshots ?? new Map(),
    media: initial?.media ?? new Map(),
    events: initial?.events ?? new Map(),
    syncRuns: initial?.syncRuns ?? [],
  };

  return {
    mode: 'memory',
    async saveAccountSnapshot(snap) {
      const key = `${snap.instagramAccountId}:${snap.snapshotDate}:${snap.periodWindow}`;
      store.snapshots.set(key, { ...snap, metricAvailability: { ...snap.metricAvailability } });
    },
    async listAccountSnapshots(limit = 180) {
      return Array.from(store.snapshots.values())
        .sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate))
        .slice(0, limit)
        .map((s) => ({ ...s, metricAvailability: { ...s.metricAvailability } }));
    },
    async saveMediaMetric(metric) {
      store.media.set(metric.igMediaId, { ...metric, metricAvailability: { ...metric.metricAvailability } });
    },
    async listMediaMetrics(limit = 200) {
      return Array.from(store.media.values())
        .sort((a, b) => Date.parse(b.publishedAt || b.syncedAt) - Date.parse(a.publishedAt || a.syncedAt))
        .slice(0, limit)
        .map((m) => ({ ...m, metricAvailability: { ...m.metricAvailability } }));
    },
    async recordAttributionEvent(event) {
      if (store.events.has(event.dedupeKey)) {
        return { inserted: false, event: { ...store.events.get(event.dedupeKey)! } };
      }
      store.events.set(event.dedupeKey, { ...event });
      return { inserted: true, event: { ...event } };
    },
    async listAttributionEvents(limit = 500) {
      return Array.from(store.events.values())
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, limit)
        .map((e) => ({ ...e }));
    },
    async recordSyncRun(run) {
      const idx = store.syncRuns.findIndex((r) => r.id === run.id);
      if (idx >= 0) store.syncRuns[idx] = { ...run };
      else {
        store.syncRuns.unshift({ ...run });
        if (store.syncRuns.length > 50) store.syncRuns.length = 50;
      }
    },
    async listSyncRuns(limit = 20) {
      return store.syncRuns.slice(0, limit).map((r) => ({ ...r }));
    },
    async cleanupExpiredData(nowMs = Date.now()) {
      const evCutoff = nowMs - ANALYTICS_RETENTION_POLICY.attributionEventsDays * 86_400_000;
      const runCutoff = nowMs - ANALYTICS_RETENTION_POLICY.syncRunsDays * 86_400_000;
      const snapCutoff = nowMs - ANALYTICS_RETENTION_POLICY.snapshotsDays * 86_400_000;
      let deletedEvents = 0;
      let deletedSyncRuns = 0;
      let deletedSnapshots = 0;
      for (const [k, v] of store.events.entries()) {
        if (Date.parse(v.createdAt) < evCutoff) {
          store.events.delete(k);
          deletedEvents += 1;
        }
      }
      const beforeRuns = store.syncRuns.length;
      store.syncRuns = store.syncRuns.filter((r) => Date.parse(r.startedAt) >= runCutoff);
      deletedSyncRuns = beforeRuns - store.syncRuns.length;
      for (const [k, v] of store.snapshots.entries()) {
        if (Date.parse(`${v.snapshotDate}T00:00:00Z`) < snapCutoff) {
          store.snapshots.delete(k);
          deletedSnapshots += 1;
        }
      }
      return { deletedEvents, deletedSyncRuns, deletedSnapshots };
    },
  };
}

function getMemoryAnalyticsStore(): MemoryAnalyticsStore {
  if (!globalThis._wbIgAnalyticsMemoryStore) {
    globalThis._wbIgAnalyticsMemoryStore = {
      snapshots: new Map(),
      media: new Map(),
      events: new Map(),
      syncRuns: [],
    };
  }
  return globalThis._wbIgAnalyticsMemoryStore;
}

function getPostgresPool(env: Record<string, string | undefined>): Pool | null {
  const url = (env.DATABASE_URL || '').trim();
  if (!url) return null;
  if (!globalThis._wbIgAnalyticsPgPool) {
    globalThis._wbIgAnalyticsPgPool = new Pool({
      connectionString: url,
      max: 4,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
    });
  }
  return globalThis._wbIgAnalyticsPgPool;
}

async function ensureAnalyticsSchema(pool: Pool): Promise<boolean> {
  if (!globalThis._wbIgAnalyticsSchemaReady) {
    globalThis._wbIgAnalyticsSchemaReady = (async () => {
      try {
        const res = await pool.query<{ exists: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'crm_instagram_account_snapshots'
           ) AS exists`
        );
        if (res.rows[0]?.exists) {
          await pool.query(`
            ALTER TABLE crm_instagram_media_metrics
              ADD COLUMN IF NOT EXISTS poster_template_id TEXT NULL,
              ADD COLUMN IF NOT EXISTS reel_template_id TEXT NULL;
          `);
          return true;
        }
        await pool.query(`
          CREATE TABLE IF NOT EXISTS crm_instagram_account_snapshots (
            id TEXT PRIMARY KEY,
            instagram_account_id TEXT NOT NULL,
            snapshot_date DATE NOT NULL,
            period_window TEXT NOT NULL DEFAULT 'day',
            followers_count INTEGER NULL,
            follows_count INTEGER NULL,
            media_count INTEGER NULL,
            reach INTEGER NULL,
            views INTEGER NULL,
            accounts_engaged INTEGER NULL,
            total_interactions INTEGER NULL,
            likes INTEGER NULL,
            comments INTEGER NULL,
            shares INTEGER NULL,
            saves INTEGER NULL,
            profile_views INTEGER NULL,
            profile_links_taps INTEGER NULL,
            website_clicks INTEGER NULL,
            metric_availability JSONB NOT NULL DEFAULT '{}'::jsonb,
            api_version TEXT NOT NULL DEFAULT 'v22.0',
            synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT uq_ig_account_snapshot UNIQUE (instagram_account_id, snapshot_date, period_window)
          );
          CREATE TABLE IF NOT EXISTS crm_instagram_media_metrics (
            ig_media_id TEXT PRIMARY KEY,
            post_id TEXT NULL,
            instagram_account_id TEXT NOT NULL,
            listing_code TEXT NULL,
            listing_kind TEXT NULL,
            locality TEXT NULL,
            property_type TEXT NULL,
            media_type TEXT NOT NULL DEFAULT 'IMAGE',
            media_product_type TEXT NULL,
            permalink TEXT NULL,
            thumbnail_url TEXT NULL,
            caption_excerpt TEXT NULL,
            published_at TIMESTAMPTZ NULL,
            reach INTEGER NULL,
            views INTEGER NULL,
            likes INTEGER NULL,
            comments INTEGER NULL,
            shares INTEGER NULL,
            saves INTEGER NULL,
            total_interactions INTEGER NULL,
            engagement_rate DOUBLE PRECISION NULL,
            poster_template_id TEXT NULL,
            reel_template_id TEXT NULL,
            metric_availability JSONB NOT NULL DEFAULT '{}'::jsonb,
            api_version TEXT NOT NULL DEFAULT 'v22.0',
            synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS crm_instagram_attribution_events (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            session_hash TEXT NOT NULL,
            dedupe_key TEXT NOT NULL,
            utm_source TEXT NOT NULL,
            utm_medium TEXT NULL,
            utm_campaign TEXT NOT NULL,
            utm_content TEXT NULL,
            listing_code TEXT NULL,
            ig_media_id TEXT NULL,
            landing_path TEXT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT uq_ig_attribution_dedupe UNIQUE (dedupe_key)
          );
          CREATE TABLE IF NOT EXISTS crm_instagram_analytics_sync_runs (
            id TEXT PRIMARY KEY,
            trigger_source TEXT NOT NULL,
            started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            finished_at TIMESTAMPTZ NULL,
            status TEXT NOT NULL,
            account_synced BOOLEAN NOT NULL DEFAULT FALSE,
            posts_synced INTEGER NOT NULL DEFAULT 0,
            posts_skipped INTEGER NOT NULL DEFAULT 0,
            rate_limited BOOLEAN NOT NULL DEFAULT FALSE,
            error_summary TEXT NULL,
            details JSONB NOT NULL DEFAULT '{}'::jsonb
          );
        `);
        return true;
      } catch {
        console.warn(
          '[Instagram Analytics] Tables are missing and could not be auto-created. Run migrations/008_instagram_analytics.sql in Neon SQL Editor.'
        );
        return false;
      }
    })();
  }
  return globalThis._wbIgAnalyticsSchemaReady;
}

function toIso(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : String(v);
}

function toNumOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function createPostgresAnalyticsStorage(pool: Pool): AnalyticsStorageAdapter {
  return {
    mode: 'postgres',
    async saveAccountSnapshot(snap) {
      if (!(await ensureAnalyticsSchema(pool))) return;
      await pool.query(
        `
        INSERT INTO crm_instagram_account_snapshots (
          id, instagram_account_id, snapshot_date, period_window,
          followers_count, follows_count, media_count, reach, views,
          accounts_engaged, total_interactions, likes, comments, shares, saves,
          profile_views, profile_links_taps, website_clicks, metric_availability, api_version, synced_at
        ) VALUES (
          $1, $2, $3::date, $4,
          $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15,
          $16, $17, $18, $19::jsonb, $20, $21::timestamptz
        )
        ON CONFLICT (instagram_account_id, snapshot_date, period_window) DO UPDATE SET
          followers_count = COALESCE(EXCLUDED.followers_count, crm_instagram_account_snapshots.followers_count),
          follows_count = COALESCE(EXCLUDED.follows_count, crm_instagram_account_snapshots.follows_count),
          media_count = COALESCE(EXCLUDED.media_count, crm_instagram_account_snapshots.media_count),
          reach = COALESCE(EXCLUDED.reach, crm_instagram_account_snapshots.reach),
          views = COALESCE(EXCLUDED.views, crm_instagram_account_snapshots.views),
          accounts_engaged = COALESCE(EXCLUDED.accounts_engaged, crm_instagram_account_snapshots.accounts_engaged),
          total_interactions = COALESCE(EXCLUDED.total_interactions, crm_instagram_account_snapshots.total_interactions),
          likes = COALESCE(EXCLUDED.likes, crm_instagram_account_snapshots.likes),
          comments = COALESCE(EXCLUDED.comments, crm_instagram_account_snapshots.comments),
          shares = COALESCE(EXCLUDED.shares, crm_instagram_account_snapshots.shares),
          saves = COALESCE(EXCLUDED.saves, crm_instagram_account_snapshots.saves),
          profile_views = COALESCE(EXCLUDED.profile_views, crm_instagram_account_snapshots.profile_views),
          profile_links_taps = COALESCE(EXCLUDED.profile_links_taps, crm_instagram_account_snapshots.profile_links_taps),
          website_clicks = COALESCE(EXCLUDED.website_clicks, crm_instagram_account_snapshots.website_clicks),
          metric_availability = EXCLUDED.metric_availability,
          api_version = EXCLUDED.api_version,
          synced_at = EXCLUDED.synced_at
        `,
        [
          snap.id,
          snap.instagramAccountId,
          snap.snapshotDate,
          snap.periodWindow,
          snap.followersCount,
          snap.followsCount,
          snap.mediaCount,
          snap.reach,
          snap.views,
          snap.accountsEngaged,
          snap.totalInteractions,
          snap.likes,
          snap.comments,
          snap.shares,
          snap.saves,
          snap.profileViews,
          snap.profileLinksTaps,
          snap.websiteClicks,
          JSON.stringify(snap.metricAvailability || {}),
          snap.apiVersion,
          snap.syncedAt,
        ]
      );
    },
    async listAccountSnapshots(limit = 180) {
      if (!(await ensureAnalyticsSchema(pool))) return [];
      const res = await pool.query(
        `SELECT * FROM crm_instagram_account_snapshots ORDER BY snapshot_date DESC LIMIT $1`,
        [Math.max(1, Math.min(730, limit))]
      );
      return res.rows.map((r) => ({
        id: r.id,
        instagramAccountId: r.instagram_account_id,
        snapshotDate:
          r.snapshot_date instanceof Date
            ? r.snapshot_date.toISOString().slice(0, 10)
            : String(r.snapshot_date).slice(0, 10),
        periodWindow: r.period_window === 'days_28' ? 'days_28' : 'day',
        followersCount: toNumOrNull(r.followers_count),
        followsCount: toNumOrNull(r.follows_count),
        mediaCount: toNumOrNull(r.media_count),
        reach: toNumOrNull(r.reach),
        views: toNumOrNull(r.views),
        accountsEngaged: toNumOrNull(r.accounts_engaged),
        totalInteractions: toNumOrNull(r.total_interactions),
        likes: toNumOrNull(r.likes),
        comments: toNumOrNull(r.comments),
        shares: toNumOrNull(r.shares),
        saves: toNumOrNull(r.saves),
        profileViews: toNumOrNull(r.profile_views),
        profileLinksTaps: toNumOrNull(r.profile_links_taps),
        websiteClicks: toNumOrNull(r.website_clicks),
        metricAvailability: r.metric_availability || {},
        apiVersion: r.api_version || 'v22.0',
        syncedAt: toIso(r.synced_at) || new Date().toISOString(),
      }));
    },
    async saveMediaMetric(metric) {
      if (!(await ensureAnalyticsSchema(pool))) return;
      await pool.query(
        `
        INSERT INTO crm_instagram_media_metrics (
          ig_media_id, post_id, instagram_account_id, listing_code, listing_kind,
          locality, property_type, media_type, media_product_type, permalink,
          thumbnail_url, caption_excerpt, published_at, reach, views, likes,
          comments, shares, saves, total_interactions, engagement_rate,
          poster_template_id, reel_template_id,
          metric_availability, api_version, synced_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13::timestamptz, $14, $15, $16,
          $17, $18, $19, $20, $21,
          $22, $23,
          $24::jsonb, $25, $26::timestamptz
        )
        ON CONFLICT (ig_media_id) DO UPDATE SET
          post_id = COALESCE(EXCLUDED.post_id, crm_instagram_media_metrics.post_id),
          listing_code = COALESCE(EXCLUDED.listing_code, crm_instagram_media_metrics.listing_code),
          listing_kind = COALESCE(EXCLUDED.listing_kind, crm_instagram_media_metrics.listing_kind),
          locality = COALESCE(EXCLUDED.locality, crm_instagram_media_metrics.locality),
          property_type = COALESCE(EXCLUDED.property_type, crm_instagram_media_metrics.property_type),
          media_type = EXCLUDED.media_type,
          media_product_type = EXCLUDED.media_product_type,
          permalink = COALESCE(EXCLUDED.permalink, crm_instagram_media_metrics.permalink),
          thumbnail_url = COALESCE(EXCLUDED.thumbnail_url, crm_instagram_media_metrics.thumbnail_url),
          caption_excerpt = COALESCE(EXCLUDED.caption_excerpt, crm_instagram_media_metrics.caption_excerpt),
          published_at = COALESCE(EXCLUDED.published_at, crm_instagram_media_metrics.published_at),
          reach = COALESCE(EXCLUDED.reach, crm_instagram_media_metrics.reach),
          views = COALESCE(EXCLUDED.views, crm_instagram_media_metrics.views),
          likes = COALESCE(EXCLUDED.likes, crm_instagram_media_metrics.likes),
          comments = COALESCE(EXCLUDED.comments, crm_instagram_media_metrics.comments),
          shares = COALESCE(EXCLUDED.shares, crm_instagram_media_metrics.shares),
          saves = COALESCE(EXCLUDED.saves, crm_instagram_media_metrics.saves),
          total_interactions = COALESCE(EXCLUDED.total_interactions, crm_instagram_media_metrics.total_interactions),
          engagement_rate = COALESCE(EXCLUDED.engagement_rate, crm_instagram_media_metrics.engagement_rate),
          poster_template_id = COALESCE(EXCLUDED.poster_template_id, crm_instagram_media_metrics.poster_template_id),
          reel_template_id = COALESCE(EXCLUDED.reel_template_id, crm_instagram_media_metrics.reel_template_id),
          metric_availability = EXCLUDED.metric_availability,
          api_version = EXCLUDED.api_version,
          synced_at = EXCLUDED.synced_at
        `,
        [
          metric.igMediaId,
          metric.postId,
          metric.instagramAccountId,
          metric.listingCode,
          metric.listingKind,
          metric.locality,
          metric.propertyType,
          metric.mediaType,
          metric.mediaProductType,
          metric.permalink,
          metric.thumbnailUrl,
          metric.captionExcerpt,
          metric.publishedAt,
          metric.reach,
          metric.views,
          metric.likes,
          metric.comments,
          metric.shares,
          metric.saves,
          metric.totalInteractions,
          metric.engagementRate,
          metric.posterTemplateId ?? null,
          metric.reelTemplateId ?? null,
          JSON.stringify(metric.metricAvailability || {}),
          metric.apiVersion,
          metric.syncedAt,
        ]
      );
    },
    async listMediaMetrics(limit = 200) {
      if (!(await ensureAnalyticsSchema(pool))) return [];
      const res = await pool.query(
        `SELECT * FROM crm_instagram_media_metrics ORDER BY published_at DESC NULLS LAST, synced_at DESC LIMIT $1`,
        [Math.max(1, Math.min(500, limit))]
      );
      return res.rows.map((r) => ({
        igMediaId: r.ig_media_id,
        postId: r.post_id ?? null,
        instagramAccountId: r.instagram_account_id,
        listingCode: r.listing_code ?? null,
        listingKind: r.listing_kind ?? null,
        locality: r.locality ?? null,
        propertyType: r.property_type ?? null,
        mediaType: r.media_type || 'IMAGE',
        mediaProductType: r.media_product_type ?? null,
        permalink: r.permalink ?? null,
        thumbnailUrl: r.thumbnail_url ?? null,
        captionExcerpt: r.caption_excerpt ?? null,
        publishedAt: toIso(r.published_at),
        reach: toNumOrNull(r.reach),
        views: toNumOrNull(r.views),
        likes: toNumOrNull(r.likes),
        comments: toNumOrNull(r.comments),
        shares: toNumOrNull(r.shares),
        saves: toNumOrNull(r.saves),
        totalInteractions: toNumOrNull(r.total_interactions),
        engagementRate: toNumOrNull(r.engagement_rate),
        posterTemplateId: r.poster_template_id ?? null,
        reelTemplateId: r.reel_template_id ?? null,
        metricAvailability: r.metric_availability || {},
        apiVersion: r.api_version || 'v22.0',
        syncedAt: toIso(r.synced_at) || new Date().toISOString(),
      }));
    },
    async recordAttributionEvent(event) {
      if (!(await ensureAnalyticsSchema(pool))) return { inserted: false, event };
      const res = await pool.query(
        `
        INSERT INTO crm_instagram_attribution_events (
          id, event_type, session_hash, dedupe_key, utm_source, utm_medium,
          utm_campaign, utm_content, listing_code, ig_media_id, landing_path, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::timestamptz)
        ON CONFLICT (dedupe_key) DO NOTHING
        RETURNING id
        `,
        [
          event.id,
          event.eventType,
          event.sessionHash,
          event.dedupeKey,
          event.utmSource,
          event.utmMedium,
          event.utmCampaign,
          event.utmContent,
          event.listingCode,
          event.igMediaId,
          event.landingPath,
          event.createdAt,
        ]
      );
      return { inserted: res.rowCount === 1, event };
    },
    async listAttributionEvents(limit = 500) {
      if (!(await ensureAnalyticsSchema(pool))) return [];
      const res = await pool.query(
        `SELECT * FROM crm_instagram_attribution_events ORDER BY created_at DESC LIMIT $1`,
        [Math.max(1, Math.min(2000, limit))]
      );
      return res.rows.map((r) => ({
        id: r.id,
        eventType: r.event_type as AttributionEventType,
        sessionHash: r.session_hash,
        dedupeKey: r.dedupe_key,
        utmSource: r.utm_source,
        utmMedium: r.utm_medium ?? null,
        utmCampaign: r.utm_campaign,
        utmContent: r.utm_content ?? null,
        listingCode: r.listing_code ?? null,
        igMediaId: r.ig_media_id ?? null,
        landingPath: r.landing_path ?? null,
        createdAt: toIso(r.created_at) || new Date().toISOString(),
      }));
    },
    async recordSyncRun(run) {
      if (!(await ensureAnalyticsSchema(pool))) return;
      await pool.query(
        `
        INSERT INTO crm_instagram_analytics_sync_runs (
          id, trigger_source, started_at, finished_at, status,
          account_synced, posts_synced, posts_skipped, rate_limited, error_summary
        ) VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          finished_at = EXCLUDED.finished_at,
          status = EXCLUDED.status,
          account_synced = EXCLUDED.account_synced,
          posts_synced = EXCLUDED.posts_synced,
          posts_skipped = EXCLUDED.posts_skipped,
          rate_limited = EXCLUDED.rate_limited,
          error_summary = EXCLUDED.error_summary
        `,
        [
          run.id,
          run.triggerSource,
          run.startedAt,
          run.finishedAt,
          run.status,
          run.accountSynced,
          run.postsSynced,
          run.postsSkipped,
          run.rateLimited,
          run.errorSummary,
        ]
      );
    },
    async listSyncRuns(limit = 20) {
      if (!(await ensureAnalyticsSchema(pool))) return [];
      const res = await pool.query(
        `SELECT * FROM crm_instagram_analytics_sync_runs ORDER BY started_at DESC LIMIT $1`,
        [Math.max(1, Math.min(100, limit))]
      );
      return res.rows.map((r) => ({
        id: r.id,
        triggerSource: r.trigger_source,
        startedAt: toIso(r.started_at) || new Date().toISOString(),
        finishedAt: toIso(r.finished_at),
        status: r.status,
        accountSynced: Boolean(r.account_synced),
        postsSynced: Number(r.posts_synced || 0),
        postsSkipped: Number(r.posts_skipped || 0),
        rateLimited: Boolean(r.rate_limited),
        errorSummary: r.error_summary ?? null,
      }));
    },
    async cleanupExpiredData(nowMs = Date.now()) {
      if (!(await ensureAnalyticsSchema(pool))) {
        return { deletedEvents: 0, deletedSyncRuns: 0, deletedSnapshots: 0 };
      }
      const evRes = await pool.query(
        `DELETE FROM crm_instagram_attribution_events WHERE created_at < $1::timestamptz`,
        [new Date(nowMs - ANALYTICS_RETENTION_POLICY.attributionEventsDays * 86_400_000).toISOString()]
      );
      const runRes = await pool.query(
        `DELETE FROM crm_instagram_analytics_sync_runs WHERE started_at < $1::timestamptz`,
        [new Date(nowMs - ANALYTICS_RETENTION_POLICY.syncRunsDays * 86_400_000).toISOString()]
      );
      const snapRes = await pool.query(
        `DELETE FROM crm_instagram_account_snapshots WHERE snapshot_date < $1::date`,
        [new Date(nowMs - ANALYTICS_RETENTION_POLICY.snapshotsDays * 86_400_000).toISOString().slice(0, 10)]
      );
      return {
        deletedEvents: evRes.rowCount ?? 0,
        deletedSyncRuns: runRes.rowCount ?? 0,
        deletedSnapshots: snapRes.rowCount ?? 0,
      };
    },
  };
}

export function resolveAnalyticsStorageAdapter(
  env: Record<string, string | undefined> = process.env
): AnalyticsStorageAdapter {
  const pool = getPostgresPool(env);
  if (pool) return createPostgresAnalyticsStorage(pool);
  return createMemoryAnalyticsStorage(getMemoryAnalyticsStore());
}

/**
 * Generates a non-reversible daily-salted session hash for attribution deduplication.
 * Raw visitor IP addresses are NEVER stored or logged.
 */
export function hashAttributionSession(rawSessionId: string, nowMs = Date.now()): string {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  return crypto
    .createHash('sha256')
    .update(`wb-ig-attr:${day}:${rawSessionId.trim().slice(0, 128)}`)
    .digest('hex')
    .slice(0, 24);
}

function isMetaRateLimitResponse(status: number, body: any): boolean {
  if (status === 429) return true;
  const code = Number(body?.error?.code);
  return code === 4 || code === 17 || code === 32 || code === 613 || code === 80002;
}

function extractInsightTotalValue(entry: any): number | null {
  if (!entry) return null;
  if (typeof entry.total_value?.value === 'number') return entry.total_value.value;
  if (Array.isArray(entry.values) && entry.values.length > 0) {
    const nums = entry.values
      .map((v: any) => (typeof v?.value === 'number' ? v.value : null))
      .filter((n: number | null): n is number => n !== null);
    if (nums.length > 0) return nums[nums.length - 1];
  }
  return null;
}

async function fetchMetaJson(fetchImpl: FetchLike, url: string) {
  const res = await fetchImpl(url, { method: 'GET' });
  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  return { status: res.status, ok: res.ok, json };
}

export interface SyncAnalyticsParams {
  igStorage: InstagramStorageAdapter;
  analyticsStorage: AnalyticsStorageAdapter;
  env?: Record<string, string | undefined>;
  config?: MetaInstagramRuntimeConfig;
  fetchImpl?: FetchLike;
  triggerSource?: AnalyticsSyncRunRecord['triggerSource'];
  nowMs?: number;
  maxMediaToSync?: number;
}

/**
 * Performs incremental Meta Graph API v22.0+ Insights sync using the connected @with_brokers account.
 * NEVER requests deprecated metrics (`impressions`, `plays`).
 * Unavailable metrics are stored strictly as `null` (displayed as "Unavailable", never 0).
 */
export async function syncInstagramAnalytics(params: SyncAnalyticsParams): Promise<{
  ok: boolean;
  run: AnalyticsSyncRunRecord;
  permissionMissing: boolean;
  reconnectionRequired: boolean;
  rateLimited: boolean;
}> {
  const env = params.env ?? process.env;
  const cfg = params.config ?? getMetaInstagramConfig({ env });
  const fetchImpl = params.fetchImpl ?? fetch;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const todayStr = nowIso.slice(0, 10);
  const graphVersion = sanitizeGraphVersion(cfg.graphVersion);
  const maxMedia = Math.max(1, Math.min(50, params.maxMediaToSync ?? 25));

  const run: AnalyticsSyncRunRecord = {
    id: `igsync_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    triggerSource: params.triggerSource ?? 'manual_admin',
    startedAt: nowIso,
    finishedAt: null,
    status: 'failed',
    accountSynced: false,
    postsSynced: 0,
    postsSkipped: 0,
    rateLimited: false,
    errorSummary: null,
  };

  const connection = await params.igStorage.getConnection();
  const allowedHandle = String(env.INSTAGRAM_ALLOWED_USERNAME || 'with_brokers')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();

  if (!connection || connection.connectionStatus !== 'Connected') {
    run.errorSummary = 'Instagram account @with_brokers is not connected.';
    run.finishedAt = new Date().toISOString();
    await params.analyticsStorage.recordSyncRun(run);
    return { ok: false, run, permissionMissing: false, reconnectionRequired: true, rateLimited: false };
  }

  if (allowedHandle && connection.username.trim().replace(/^@/, '').toLowerCase() !== allowedHandle) {
    run.errorSummary = `Analytics sync is restricted to @${allowedHandle}.`;
    run.finishedAt = new Date().toISOString();
    await params.analyticsStorage.recordSyncRun(run);
    return { ok: false, run, permissionMissing: false, reconnectionRequired: false, rateLimited: false };
  }

  if (!hasInstagramInsightsPermission(connection.grantedPermissions)) {
    run.status = 'permission_missing';
    run.errorSummary =
      'Connected token is missing instagram_manage_insights (or instagram_business_manage_insights). Add the permission in your existing Meta Login configuration and reconnect @with_brokers.';
    run.finishedAt = new Date().toISOString();
    await params.analyticsStorage.recordSyncRun(run);
    return { ok: false, run, permissionMissing: true, reconnectionRequired: true, rateLimited: false };
  }

  let accessToken = '';
  try {
    accessToken = decryptSecretToken(connection.encryptedAccessToken, env);
  } catch {
    run.errorSummary = 'Unable to decrypt stored Meta access token.';
    run.finishedAt = new Date().toISOString();
    await params.analyticsStorage.recordSyncRun(run);
    return { ok: false, run, permissionMissing: false, reconnectionRequired: true, rateLimited: false };
  }

  const igUserId = encodeURIComponent(connection.instagramAccountId);
  const encToken = encodeURIComponent(accessToken);

  // 1. Account profile counts (followers_count, follows_count, media_count)
  let followersCount: number | null = connection.followersCount ?? null;
  let followsCount: number | null = null;
  let mediaCount: number | null = connection.mediaCount ?? null;

  try {
    const profileRes = await fetchMetaJson(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${igUserId}?fields=followers_count,follows_count,media_count&access_token=${encToken}`
    );
    if (isMetaRateLimitResponse(profileRes.status, profileRes.json)) {
      run.status = 'rate_limited';
      run.rateLimited = true;
      run.errorSummary = 'Meta API rate limit reached while reading account counts. Try again later.';
      run.finishedAt = new Date().toISOString();
      await params.analyticsStorage.recordSyncRun(run);
      return { ok: false, run, permissionMissing: false, reconnectionRequired: false, rateLimited: true };
    }
    if (profileRes.ok) {
      followersCount = toNumOrNull(profileRes.json.followers_count) ?? followersCount;
      followsCount = toNumOrNull(profileRes.json.follows_count);
      mediaCount = toNumOrNull(profileRes.json.media_count) ?? mediaCount;
    }
  } catch {
    // Keep going to insights call
  }

  // 2. Account-level v22+ insights (total_value metrics; NEVER query deprecated impressions/plays)
  const metricAvailability: Record<string, MetricSupportStatus> = {
    reach: 'unavailable',
    views: 'unavailable',
    accounts_engaged: 'unavailable',
    total_interactions: 'unavailable',
    profile_views: 'unavailable',
    profile_links_taps: 'unavailable',
    website_clicks: 'unavailable',
  };

  let reach: number | null = null;
  let views: number | null = null;
  let accountsEngaged: number | null = null;
  let totalInteractions: number | null = null;
  let likes: number | null = null;
  let comments: number | null = null;
  let shares: number | null = null;
  let saves: number | null = null;
  let profileViews: number | null = null;
  let profileLinksTaps: number | null = null;

  const sinceSec = Math.floor((nowMs - 28 * 86_400_000) / 1000);
  const untilSec = Math.floor(nowMs / 1000);
  const totalValueMetrics = [
    'reach',
    'views',
    'accounts_engaged',
    'total_interactions',
    'likes',
    'comments',
    'shares',
    'saves',
    'profile_views',
    'profile_links_taps',
  ];

  try {
    const insRes = await fetchMetaJson(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${igUserId}/insights?metric=${totalValueMetrics.join(',')}&metric_type=total_value&period=day&since=${sinceSec}&until=${untilSec}&access_token=${encToken}`
    );
    if (isMetaRateLimitResponse(insRes.status, insRes.json)) {
      run.status = 'rate_limited';
      run.rateLimited = true;
      run.errorSummary = 'Meta API rate limit reached while fetching account insights.';
      run.finishedAt = new Date().toISOString();
      await params.analyticsStorage.recordSyncRun(run);
      return { ok: false, run, permissionMissing: false, reconnectionRequired: false, rateLimited: true };
    }
    if (insRes.ok && Array.isArray(insRes.json.data)) {
      for (const entry of insRes.json.data) {
        const val = extractInsightTotalValue(entry);
        const name = String(entry?.name || '');
        if (val !== null) metricAvailability[name] = 'supported';
        if (name === 'reach') reach = val;
        else if (name === 'views') views = val;
        else if (name === 'accounts_engaged') accountsEngaged = val;
        else if (name === 'total_interactions') totalInteractions = val;
        else if (name === 'likes') likes = val;
        else if (name === 'comments') comments = val;
        else if (name === 'shares') shares = val;
        else if (name === 'saves') saves = val;
        else if (name === 'profile_views') profileViews = val;
        else if (name === 'profile_links_taps') profileLinksTaps = val;
      }
      run.accountSynced = true;
    } else if (insRes.json?.error?.code === 10 || insRes.json?.error?.code === 200) {
      run.status = 'permission_missing';
      run.errorSummary = sanitizeMetaError(insRes.json.error.message || 'Insights permission denied.', [accessToken, cfg.appSecret]);
      run.finishedAt = new Date().toISOString();
      await params.analyticsStorage.recordSyncRun(run);
      return { ok: false, run, permissionMissing: true, reconnectionRequired: true, rateLimited: false };
    }
  } catch (err) {
    run.errorSummary = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
  }

  await params.analyticsStorage.saveAccountSnapshot({
    id: `igsnap_${connection.instagramAccountId}_${todayStr}_days_28`,
    instagramAccountId: connection.instagramAccountId,
    snapshotDate: todayStr,
    periodWindow: 'days_28',
    followersCount,
    followsCount,
    mediaCount,
    reach,
    views,
    accountsEngaged,
    totalInteractions: computeTotalInteractions({ likes, comments, shares, saves, reportedTotal: totalInteractions }),
    likes,
    comments,
    shares,
    saves,
    profileViews,
    profileLinksTaps,
    websiteClicks: null, // Explicitly unavailable on modern Graph API; replaced by profile_links_taps
    metricAvailability,
    apiVersion: graphVersion,
    syncedAt: nowIso,
  });

  // 3. Published media insights (linked with WithBroker CRM posts by igMediaId)
  const localPosts = await params.igStorage.listPosts();
  const postByMediaId = new Map(
    localPosts.filter((p) => Boolean(p.igMediaId)).map((p) => [p.igMediaId!, p])
  );

  try {
    const mediaListRes = await fetchMetaJson(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${igUserId}/media?fields=id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count&limit=${maxMedia}&access_token=${encToken}`
    );

    if (isMetaRateLimitResponse(mediaListRes.status, mediaListRes.json)) {
      run.status = 'rate_limited';
      run.rateLimited = true;
      run.errorSummary = 'Meta API rate limit reached while listing media.';
    } else if (mediaListRes.ok && Array.isArray(mediaListRes.json.data)) {
      for (const item of mediaListRes.json.data) {
        const mediaId = String(item?.id || '');
        if (!mediaId) {
          run.postsSkipped += 1;
          continue;
        }
        const linked = postByMediaId.get(mediaId);
        const mediaTypeRaw = String(item.media_type || 'IMAGE').toUpperCase();
        const mediaProductType = item.media_product_type ? String(item.media_product_type).toUpperCase() : null;
        const normalizedMediaType: MediaAnalyticsRecord['mediaType'] =
          mediaProductType === 'REELS'
            ? 'REEL'
            : mediaTypeRaw === 'CAROUSEL_ALBUM'
              ? 'CAROUSEL_ALBUM'
              : mediaTypeRaw === 'VIDEO'
                ? 'VIDEO'
                : 'IMAGE';

        let mReach: number | null = null;
        let mViews: number | null = null;
        let mLikes: number | null = toNumOrNull(item.like_count);
        let mComments: number | null = toNumOrNull(item.comments_count);
        let mShares: number | null = null;
        let mSaves: number | null = null;
        let mTotal: number | null = null;
        const mAvail: Record<string, MetricSupportStatus> = {
          reach: 'unavailable',
          views: 'unavailable',
          likes: mLikes !== null ? 'supported' : 'unavailable',
          comments: mComments !== null ? 'supported' : 'unavailable',
          shares: 'unavailable',
          saved: 'unavailable',
        };

        try {
          // v22+ unified metrics only — NEVER request deprecated impressions or plays
          const mInsRes = await fetchMetaJson(
            fetchImpl,
            `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(mediaId)}/insights?metric=reach,views,likes,comments,shares,saved,total_interactions&access_token=${encToken}`
          );
          if (isMetaRateLimitResponse(mInsRes.status, mInsRes.json)) {
            run.rateLimited = true;
            run.postsSkipped += 1;
            break;
          }
          if (mInsRes.ok && Array.isArray(mInsRes.json.data)) {
            for (const entry of mInsRes.json.data) {
              const name = String(entry?.name || '');
              const val = extractInsightTotalValue(entry);
              if (val !== null) mAvail[name] = 'supported';
              if (name === 'reach') mReach = val;
              else if (name === 'views') mViews = val;
              else if (name === 'likes' && val !== null) mLikes = val;
              else if (name === 'comments' && val !== null) mComments = val;
              else if (name === 'shares') mShares = val;
              else if (name === 'saved') mSaves = val;
              else if (name === 'total_interactions') mTotal = val;
            }
          }
        } catch {
          // Continue with partial metrics rather than failing the whole sync
        }

        const totalInteractionsVal = computeTotalInteractions({
          likes: mLikes,
          comments: mComments,
          shares: mShares,
          saves: mSaves,
          reportedTotal: mTotal,
        });

        await params.analyticsStorage.saveMediaMetric({
          igMediaId: mediaId,
          postId: linked?.id ?? null,
          instagramAccountId: connection.instagramAccountId,
          listingCode: linked?.listingCode ?? null,
          listingKind: linked?.listingKind ?? null,
          locality: linked?.locality ?? null,
          propertyType: linked?.propertyType ?? null,
          mediaType: normalizedMediaType,
          mediaProductType,
          permalink: item.permalink || linked?.permalink || null,
          thumbnailUrl: item.thumbnail_url || item.media_url || linked?.posterUrl || null,
          captionExcerpt:
            typeof item.caption === 'string'
              ? item.caption.trim().slice(0, 140)
              : linked?.caption?.slice(0, 140) || null,
          publishedAt: item.timestamp || linked?.publishedAt || null,
          reach: mReach,
          views: mViews,
          likes: mLikes,
          comments: mComments,
          shares: mShares,
          saves: mSaves,
          totalInteractions: totalInteractionsVal,
          engagementRate: computeEngagementRate({ totalInteractions: totalInteractionsVal, reach: mReach }),
          metricAvailability: mAvail,
          apiVersion: graphVersion,
          syncedAt: nowIso,
          posterTemplateId: linked?.posterDesign?.templateId ?? null,
          reelTemplateId: linked?.reelConfig?.templateId ?? null,
        });
        run.postsSynced += 1;
      }
    }
  } catch (err) {
    if (!run.errorSummary) {
      run.errorSummary = sanitizeMetaError(err, [accessToken, cfg.appSecret]);
    }
  }

  run.status = run.rateLimited
    ? 'rate_limited'
    : run.accountSynced || run.postsSynced > 0
      ? run.errorSummary
        ? 'partial'
        : 'completed'
      : 'failed';
  run.finishedAt = new Date().toISOString();
  await params.analyticsStorage.recordSyncRun(run);

  return {
    ok: run.status === 'completed' || run.status === 'partial',
    run,
    permissionMissing: false,
    reconnectionRequired: false,
    rateLimited: run.rateLimited,
  };
}
