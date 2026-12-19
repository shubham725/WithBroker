-- Additive, idempotent migration for WithBroker Instagram organic carousel publishing.
-- Safe to execute multiple times in Neon PostgreSQL SQL Editor.
-- Preserves all existing single-image drafts, published posts, OAuth tables, and constraints.
-- Existing rows default to post_type = 'single' and carousel_config = NULL.

ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'single';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'crm_instagram_posts_post_type_check'
  ) THEN
    ALTER TABLE crm_instagram_posts
      ADD CONSTRAINT crm_instagram_posts_post_type_check
      CHECK (post_type IN ('single', 'carousel'));
  END IF;
END $$;

ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS carousel_config JSONB NULL;

CREATE INDEX IF NOT EXISTS idx_crm_instagram_posters_listing_sha256
  ON crm_instagram_posters (listing_code, sha256);

COMMENT ON COLUMN crm_instagram_posts.post_type IS
  'Publishing mode: single (default, backward compatible) or carousel (2-10 ordered images).';

COMMENT ON COLUMN crm_instagram_posts.carousel_config IS
  'Carousel slide config and Meta metadata: { slides, includeContactSlide, slideCount, posterIds, posterUrls, childContainerIds }. NULL for single-image posts.';
