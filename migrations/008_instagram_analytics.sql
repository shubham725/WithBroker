-- Additive, idempotent migration for WithBroker Task 10:
-- Instagram Analytics, Insights Snapshots & Privacy-Conscious Campaign Attribution.
-- Safe to run multiple times in Neon PostgreSQL SQL Editor.
-- Preserves all existing OAuth, posts, drafts, carousel, Reels, scheduling, and CRM records.
-- Zero raw visitor IP addresses or unnecessary personal information are stored.

-- 1. Account-level daily/windowed metric snapshots (2-year retention policy)
CREATE TABLE IF NOT EXISTS crm_instagram_account_snapshots (
  id TEXT PRIMARY KEY,
  instagram_account_id TEXT NOT NULL,
  snapshot_date DATE NOT NULL,
  period_window TEXT NOT NULL DEFAULT 'day' CHECK (period_window IN ('day', 'days_28')),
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

CREATE INDEX IF NOT EXISTS idx_ig_account_snapshots_date
  ON crm_instagram_account_snapshots (snapshot_date DESC);

-- 2. Published media-level metrics cache (reuses existing crm_instagram_posts linkage)
CREATE TABLE IF NOT EXISTS crm_instagram_media_metrics (
  ig_media_id TEXT PRIMARY KEY,
  post_id TEXT NULL REFERENCES crm_instagram_posts(id) ON DELETE SET NULL,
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

-- Additive upgrades for existing deployments that created crm_instagram_media_metrics before Task 11
ALTER TABLE crm_instagram_media_metrics
  ADD COLUMN IF NOT EXISTS poster_template_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS reel_template_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_ig_media_metrics_published
  ON crm_instagram_media_metrics (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_ig_media_metrics_listing
  ON crm_instagram_media_metrics (listing_code);

-- 3. Privacy-conscious campaign attribution events (NO raw IP, NO PII; 90-day retention)
CREATE TABLE IF NOT EXISTS crm_instagram_attribution_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('website_visit', 'whatsapp_click', 'enquiry_submitted')),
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

CREATE INDEX IF NOT EXISTS idx_ig_attribution_created
  ON crm_instagram_attribution_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ig_attribution_listing
  ON crm_instagram_attribution_events (listing_code);

CREATE INDEX IF NOT EXISTS idx_ig_attribution_campaign
  ON crm_instagram_attribution_events (utm_campaign);

-- 4. Analytics synchronization run log (90-day retention)
CREATE TABLE IF NOT EXISTS crm_instagram_analytics_sync_runs (
  id TEXT PRIMARY KEY,
  trigger_source TEXT NOT NULL CHECK (trigger_source IN ('manual_admin', 'cron', 'test')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'partial', 'permission_missing', 'rate_limited', 'disabled', 'failed')),
  account_synced BOOLEAN NOT NULL DEFAULT FALSE,
  posts_synced INTEGER NOT NULL DEFAULT 0,
  posts_skipped INTEGER NOT NULL DEFAULT 0,
  rate_limited BOOLEAN NOT NULL DEFAULT FALSE,
  error_summary TEXT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_ig_analytics_sync_runs_started
  ON crm_instagram_analytics_sync_runs (started_at DESC);

COMMENT ON TABLE crm_instagram_attribution_events IS
  'Privacy-conscious Instagram campaign attribution events (website visits and WhatsApp button clicks). Stores hashed non-reversible session tokens only — never raw visitor IP addresses or personal contact details. Retention: 90 days.';
COMMENT ON TABLE crm_instagram_account_snapshots IS
  'Daily and 28-day account-level Instagram Insights snapshots cached to stay within Meta rate limits and build long-term history beyond Meta rolling windows. Retention: 2 years.';
