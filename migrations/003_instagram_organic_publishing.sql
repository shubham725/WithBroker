-- Additive, idempotent migration for zero-cost organic Instagram publishing.
-- Safe to execute multiple times in Neon PostgreSQL SQL Editor.
-- Preserves existing crm_instagram_oauth_states and crm_instagram_connections tables.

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
