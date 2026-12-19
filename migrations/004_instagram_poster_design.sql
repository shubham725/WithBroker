-- Additive, idempotent migration to persist exact Instagram poster design settings.
-- Safe to execute multiple times in Neon PostgreSQL SQL Editor.
-- Preserves all existing rows, OAuth tables, publishing history, and CHECK constraints.
-- Existing drafts and published posts keep poster_design = NULL and fall back seamlessly
-- to poster_theme + template defaults in the application.

ALTER TABLE crm_instagram_posts
  ADD COLUMN IF NOT EXISTS poster_design JSONB NULL;

COMMENT ON COLUMN crm_instagram_posts.poster_design IS
  'Exact poster design config: { templateId, brandColor, rentHighlightStyle, fieldVisibility }. NULL on legacy posts (fallback to poster_theme).';
