-- Additive, idempotent migration for WithBroker Task 09: Automatic Instagram Post Scheduling.
-- Safe to execute multiple times in Neon PostgreSQL SQL Editor.
-- Preserves all existing OAuth tables, single-image posts, carousel posts, Reel configs, and indexes.
-- Live automatic scheduling remains disabled by default until INSTAGRAM_SCHEDULER_ENABLED=true.

-- 1. Extend crm_instagram_posts with durable scheduling, lease locking, retries, and snapshot columns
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

-- 2. Expand status CHECK constraint to include 'processing' and 'cancelled'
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

-- 3. Add non-negative bounds check for retry attempt counters (idempotent)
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

-- 4. Partial index for fast due-job polling without scanning historical posts
CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_due_schedule
  ON crm_instagram_posts (scheduled_for ASC, next_retry_at ASC)
  WHERE status = 'scheduled' AND scheduled_for IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posts_schedule_lease
  ON crm_instagram_posts (schedule_lease_expires_at ASC)
  WHERE status = 'processing' AND schedule_lease_expires_at IS NOT NULL;

-- 5. Scheduler execution history table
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

-- 6. Scheduler admin alerts table (paused listings, expired tokens, rate limits, missed jobs)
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

-- 7. Comments documenting schema intent
COMMENT ON COLUMN crm_instagram_posts.listing_snapshot IS
  'Approved listing snapshot captured at scheduling time ({ monthlyRent, deposit, locality, propertyType, title, availabilityStatus }) to detect material edits or rented/removed listings before auto-publish.';
COMMENT ON COLUMN crm_instagram_posts.schedule_lease_expires_at IS
  'Durable UTC lease expiry preventing concurrent workers from double-publishing the same scheduled post.';
COMMENT ON COLUMN crm_instagram_posts.scheduled_timezone IS
  'Display timezone used when the admin scheduled the post (defaults to Asia/Kolkata; scheduled_for is always stored in UTC).';
