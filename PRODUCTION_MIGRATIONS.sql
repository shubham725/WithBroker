-- =============================================================================
-- WithBroker Instagram Marketing — Consolidated Production Migrations (002–008)
-- =============================================================================
-- Target Database: Neon PostgreSQL (existing production database)
-- Transactional:   YES (BEGIN ... COMMIT — rolls back cleanly on any error)
-- Idempotent:      YES (safe to execute on fresh DB or partially migrated DB)
-- Destructive:     NO  (zero DROP TABLE, zero TRUNCATE, zero data loss)
--
-- Excluded Intentionally:
--   001_withbroker_crm_reference.sql is a reference-only Firestore→PostgreSQL
--   blueprint and MUST NOT be executed unless migrating the core CRM off Firestore.
--
-- Dependency Order:
--   002 -> 003 -> 004 -> 005 -> 006 -> 007 -> 008
--   (008 references crm_instagram_posts(id) from 003;
--    004–007 extend crm_instagram_posts from 003;
--    005 indexes crm_instagram_posters from 003.)
--
-- Important:
--   - Back up Neon branch/database (create a Neon snapshot/branch) BEFORE running.
--   - Do NOT enable live scheduling or analytics sync flags until verified.
--   - Zero video binaries or base64 video payloads are stored in PostgreSQL.
--   - Zero raw visitor IP addresses or PII are stored in attribution events.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 002: Instagram Unified Login OAuth State & Encrypted Token Storage
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm_instagram_oauth_states (
  state_hash TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  admin_uid TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  consumed_at BIGINT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_oauth_states_expires
  ON crm_instagram_oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS crm_instagram_connections (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 003: Zero-Cost Organic Single-Image Instagram Publishing
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crm_instagram_posters (
  id TEXT PRIMARY KEY,
  listing_code TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type = 'image/jpeg'),
  bytes BYTEA NOT NULL,
  width INTEGER NOT NULL CHECK (width = 1080),
  height INTEGER NOT NULL CHECK (height IN (1080, 1350)),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2621440),
  sha256 TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posters_listing_code
  ON crm_instagram_posters (listing_code);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posters_created_at
  ON crm_instagram_posters (created_at DESC);

CREATE TABLE IF NOT EXISTS crm_instagram_posts (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  listing_kind TEXT NOT NULL CHECK (listing_kind IN ('property', 'roommate')),
  listing_code TEXT NOT NULL,
  listing_title TEXT NOT NULL,
  locality TEXT NOT NULL DEFAULT '',
  monthly_rent INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER NULL,
  property_type TEXT NOT NULL DEFAULT '',
  poster_id TEXT NULL REFERENCES crm_instagram_posters(id) ON DELETE SET NULL,
  poster_url TEXT NULL,
  poster_theme TEXT NOT NULL DEFAULT 'purple' CHECK (poster_theme IN ('purple', 'midnight', 'light')),
  poster_aspect TEXT NOT NULL DEFAULT '4:5' CHECK (poster_aspect IN ('4:5', '1:1')),
  poster_headline TEXT NOT NULL DEFAULT '',
  poster_subheadline TEXT NOT NULL DEFAULT '',
  poster_badge_text TEXT NOT NULL DEFAULT '',
  source_image_url TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL,
  hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  full_caption TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'publishing', 'published', 'failed', 'scheduled')),
  instagram_account_id TEXT NULL,
  instagram_username TEXT NULL,
  ig_container_id TEXT NULL,
  ig_media_id TEXT NULL,
  permalink TEXT NULL,
  failure_code TEXT NULL,
  failure_reason TEXT NULL,
  retry_safe BOOLEAN NOT NULL DEFAULT FALSE,
  scheduled_for TIMESTAMPTZ NULL,
  published_at TIMESTAMPTZ NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_status
  ON crm_instagram_posts (status);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_listing_code
  ON crm_instagram_posts (listing_code);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_created_at
  ON crm_instagram_posts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_ig_media_id
  ON crm_instagram_posts (ig_media_id)
  WHERE ig_media_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 004: Exact Poster Design Draft Persistence (6 Premium Templates)
-- -----------------------------------------------------------------------------
ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS poster_design JSONB NULL;

COMMENT ON COLUMN crm_instagram_posts.poster_design IS
  'Exact poster design config: { templateId, brandColor, rentHighlightStyle, fieldVisibility }. NULL on legacy posts (fallback to poster_theme).';

-- -----------------------------------------------------------------------------
-- 005: Organic Carousel Publishing (2–10 Ordered Images)
-- -----------------------------------------------------------------------------
ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'single';

ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS carousel_config JSONB NULL;

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posters_listing_sha256
  ON crm_instagram_posters (listing_code, sha256);

COMMENT ON COLUMN crm_instagram_posts.post_type IS
  'Publishing mode: single (default, backward compatible), carousel (2-10 ordered images), or reel (vertical 9:16 video).';

COMMENT ON COLUMN crm_instagram_posts.carousel_config IS
  'Carousel slide config and Meta metadata: { slides, includeContactSlide, slideCount, posterIds, posterUrls, childContainerIds }. NULL for single-image posts.';

-- -----------------------------------------------------------------------------
-- 006: Automatic Instagram Reels Studio Metadata (Zero Video Bytes in DB)
-- -----------------------------------------------------------------------------
ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS reel_config JSONB NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'crm_instagram_posts_post_type_check'
  ) THEN
    ALTER TABLE crm_instagram_posts
      DROP CONSTRAINT crm_instagram_posts_post_type_check;
  END IF;

  ALTER TABLE crm_instagram_posts
    ADD CONSTRAINT crm_instagram_posts_post_type_check
    CHECK (post_type IN ('single', 'carousel', 'reel'));
END $$;

COMMENT ON COLUMN crm_instagram_posts.reel_config IS
  'Reel metadata and draft configuration: { templateId, durationSec, fps, transitionSpeed, transitionStyle, musicTrackId, musicVolume, muted, openingHook, ctaText, selectedPhotos, showSafeZones, publicVideoUrl, r2ObjectKey, coverUrl, width, height, estimatedSizeBytes }. Zero video bytes stored in DB.';

-- -----------------------------------------------------------------------------
-- 007: Automatic Post Scheduling, Lease Locks, Runs & Alerts
-- -----------------------------------------------------------------------------
ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS schedule_locked_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS schedule_locked_by TEXT NULL,
  ADD COLUMN IF NOT EXISTS schedule_lease_expires_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS schedule_attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS schedule_max_attempts INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS paused_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS listing_snapshot JSONB NULL,
  ADD COLUMN IF NOT EXISTS scheduled_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS schedule_note TEXT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'crm_instagram_posts_status_check'
  ) THEN
    ALTER TABLE crm_instagram_posts
      DROP CONSTRAINT crm_instagram_posts_status_check;
  END IF;

  ALTER TABLE crm_instagram_posts
    ADD CONSTRAINT crm_instagram_posts_status_check
    CHECK (status IN ('draft', 'publishing', 'processing', 'published', 'failed', 'scheduled', 'cancelled'));
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'crm_instagram_posts_schedule_attempts_check'
  ) THEN
    ALTER TABLE crm_instagram_posts
      ADD CONSTRAINT crm_instagram_posts_schedule_attempts_check
      CHECK (schedule_attempt_count >= 0 AND schedule_max_attempts >= 1 AND schedule_max_attempts <= 10);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_due_schedule
  ON crm_instagram_posts (scheduled_for ASC, next_retry_at ASC)
  WHERE status = 'scheduled' AND scheduled_for IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_schedule_lease
  ON crm_instagram_posts (schedule_lease_expires_at ASC)
  WHERE status = 'processing' AND schedule_lease_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm_instagram_scheduler_runs (
  id TEXT PRIMARY KEY,
  trigger_source TEXT NOT NULL CHECK (trigger_source IN ('cron', 'github_actions', 'manual_admin', 'test')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'disabled', 'partial', 'failed')),
  due_count INTEGER NOT NULL DEFAULT 0,
  claimed_count INTEGER NOT NULL DEFAULT 0,
  published_count INTEGER NOT NULL DEFAULT 0,
  paused_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT NULL,
  details JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_scheduler_runs_started
  ON crm_instagram_scheduler_runs (started_at DESC);

CREATE TABLE IF NOT EXISTS crm_instagram_scheduler_alerts (
  id TEXT PRIMARY KEY,
  post_id TEXT NULL REFERENCES crm_instagram_posts(id) ON DELETE SET NULL,
  listing_code TEXT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ NULL,
  acknowledged_by TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_scheduler_alerts_created
  ON crm_instagram_scheduler_alerts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_scheduler_alerts_unacked
  ON crm_instagram_scheduler_alerts (acknowledged_at)
  WHERE acknowledged_at IS NULL;

COMMENT ON COLUMN crm_instagram_posts.listing_snapshot IS
  'Approved listing snapshot captured at scheduling time ({ monthlyRent, deposit, locality, propertyType, title, availabilityStatus }) to detect material edits or rented/removed listings before auto-publish.';
COMMENT ON COLUMN crm_instagram_posts.schedule_lease_expires_at IS
  'Durable UTC lease expiry preventing concurrent workers from double-publishing the same scheduled post.';
COMMENT ON COLUMN crm_instagram_posts.scheduled_timezone IS
  'Display timezone used when the admin scheduled the post (defaults to Asia/Kolkata; scheduled_for is always stored in UTC).';

-- -----------------------------------------------------------------------------
-- 008: Instagram Analytics, Insights Snapshots & Attribution (incl. Task 11 fix)
-- -----------------------------------------------------------------------------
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

-- Additive upgrade if crm_instagram_media_metrics already existed prior to Task 11
ALTER TABLE crm_instagram_media_metrics
  ADD COLUMN IF NOT EXISTS poster_template_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS reel_template_id TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_ig_media_metrics_published
  ON crm_instagram_media_metrics (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_ig_media_metrics_listing
  ON crm_instagram_media_metrics (listing_code);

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

COMMIT;

-- =============================================================================
-- Rollback Guidance (Manual Only — Never Run Automatically)
-- =============================================================================
-- All changes are additive and backward compatible. Rolling back application
-- code does NOT require dropping tables or columns. If a full rollback of new
-- tables from 007–008 is ever required after restoring a Neon branch snapshot:
--   DROP TABLE IF EXISTS crm_instagram_analytics_sync_runs;
--   DROP TABLE IF EXISTS crm_instagram_attribution_events;
--   DROP TABLE IF EXISTS crm_instagram_media_metrics;
--   DROP TABLE IF EXISTS crm_instagram_account_snapshots;
--   DROP TABLE IF EXISTS crm_instagram_scheduler_alerts;
--   DROP TABLE IF EXISTS crm_instagram_scheduler_runs;
-- Never drop crm_instagram_connections, crm_instagram_posters, or
-- crm_instagram_posts in production.
-- =============================================================================
