-- Additive, idempotent migration for WithBroker Automatic Instagram Reels Studio.
-- Safe to execute multiple times in Neon PostgreSQL SQL Editor.
-- Preserves all existing single-image posts, carousel posts, OAuth tables, and constraints.
-- Zero video binaries or base64 videos are stored in PostgreSQL.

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
  'Reel metadata and draft configuration: { templateId, durationSec, fps, transitionSpeed, transitionStyle, musicTrackId, musicVolume, muted, openingHook, ctaText, selectedPhotos, showSafeZones, publicVideoUrl, coverUrl, width, height, estimatedSizeBytes }. Zero video bytes stored in DB.';
