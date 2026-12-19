-- =============================================================================
-- WithBroker Instagram Marketing — Read-Only Database Verification Script
-- =============================================================================
-- Safe to run anytime in Neon PostgreSQL SQL Editor.
-- Contains ONLY SELECT statements (zero writes, zero DDL, zero side effects).
-- =============================================================================

-- 1. Confirm all 10 expected Instagram tables exist
WITH expected(table_name) AS (
  VALUES
    ('crm_instagram_oauth_states'),
    ('crm_instagram_connections'),
    ('crm_instagram_posters'),
    ('crm_instagram_posts'),
    ('crm_instagram_scheduler_runs'),
    ('crm_instagram_scheduler_alerts'),
    ('crm_instagram_account_snapshots'),
    ('crm_instagram_media_metrics'),
    ('crm_instagram_attribution_events'),
    ('crm_instagram_analytics_sync_runs')
)
SELECT
  e.table_name,
  EXISTS (
    SELECT 1
    FROM information_schema.tables t
    WHERE t.table_schema = 'public' AND t.table_name = e.table_name
  ) AS table_exists
FROM expected e
ORDER BY e.table_name;

-- 2. Confirm critical additive columns added in migrations 004–008 & Task 11
WITH expected_cols(table_name, column_name) AS (
  VALUES
    ('crm_instagram_posts', 'poster_design'),
    ('crm_instagram_posts', 'post_type'),
    ('crm_instagram_posts', 'carousel_config'),
    ('crm_instagram_posts', 'reel_config'),
    ('crm_instagram_posts', 'schedule_locked_at'),
    ('crm_instagram_posts', 'schedule_locked_by'),
    ('crm_instagram_posts', 'schedule_lease_expires_at'),
    ('crm_instagram_posts', 'schedule_attempt_count'),
    ('crm_instagram_posts', 'schedule_max_attempts'),
    ('crm_instagram_posts', 'next_retry_at'),
    ('crm_instagram_posts', 'cancelled_at'),
    ('crm_instagram_posts', 'paused_reason'),
    ('crm_instagram_posts', 'listing_snapshot'),
    ('crm_instagram_posts', 'scheduled_timezone'),
    ('crm_instagram_posts', 'schedule_note'),
    ('crm_instagram_media_metrics', 'poster_template_id'),
    ('crm_instagram_media_metrics', 'reel_template_id')
)
SELECT
  ec.table_name,
  ec.column_name,
  EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = ec.table_name
      AND c.column_name = ec.column_name
  ) AS column_exists
FROM expected_cols ec
ORDER BY ec.table_name, ec.column_name;

-- 3. Verify updated CHECK constraints (post_type, status, schedule attempts)
SELECT
  conrelid::regclass AS table_name,
  conname AS constraint_name,
  pg_get_constraintdef(oid) AS constraint_definition
FROM pg_constraint
WHERE conname IN (
  'crm_instagram_posts_post_type_check',
  'crm_instagram_posts_status_check',
  'crm_instagram_posts_schedule_attempts_check',
  'crm_instagram_posters_content_type_check',
  'crm_instagram_posters_width_check',
  'crm_instagram_posters_height_check',
  'crm_instagram_posters_size_bytes_check',
  'uq_ig_account_snapshot',
  'uq_ig_attribution_dedupe'
)
ORDER BY table_name, constraint_name;

-- 4. Verify foreign keys pointing to core Instagram tables
SELECT
  tc.table_name,
  kcu.column_name,
  ccu.table_name AS references_table,
  ccu.column_name AS references_column,
  rc.delete_rule
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
JOIN information_schema.referential_constraints rc
  ON rc.constraint_name = tc.constraint_name
  AND rc.constraint_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND tc.table_name LIKE 'crm_instagram_%'
ORDER BY tc.table_name, kcu.column_name;

-- 5. Verify performance & partial indexes exist
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename LIKE 'crm_instagram_%'
ORDER BY tablename, indexname;

-- 6. Row counts & storage footprint check (helps monitor 1 GB Neon Free limit)
SELECT
  table_name,
  pg_size_pretty(pg_total_relation_size(quote_ident(table_name))) AS total_size
FROM (
  VALUES
    ('crm_instagram_oauth_states'),
    ('crm_instagram_connections'),
    ('crm_instagram_posters'),
    ('crm_instagram_posts'),
    ('crm_instagram_scheduler_runs'),
    ('crm_instagram_scheduler_alerts'),
    ('crm_instagram_account_snapshots'),
    ('crm_instagram_media_metrics'),
    ('crm_instagram_attribution_events'),
    ('crm_instagram_analytics_sync_runs')
) AS t(table_name)
WHERE EXISTS (
  SELECT 1 FROM information_schema.tables info
  WHERE info.table_schema = 'public' AND info.table_name = t.table_name
)
ORDER BY pg_total_relation_size(quote_ident(table_name)) DESC;

-- 7. Connection sanity check (metadata ONLY — never reads raw secret payload)
SELECT
  id,
  updated_at,
  jsonb_object_keys(payload) AS payload_key
FROM crm_instagram_connections
ORDER BY id, payload_key;

-- 8. Post status & type distribution (confirms legacy rows remain intact)
SELECT
  post_type,
  status,
  COUNT(*) AS post_count
FROM crm_instagram_posts
GROUP BY post_type, status
ORDER BY post_type, status;

-- 9. Check for any stuck publishing/processing rows or expired leases
SELECT
  id,
  listing_code,
  post_type,
  status,
  schedule_attempt_count,
  schedule_lease_expires_at,
  ig_container_id IS NOT NULL AS has_container_id,
  updated_at
FROM crm_instagram_posts
WHERE status IN ('publishing', 'processing')
ORDER BY updated_at ASC;

-- 10. Check unacknowledged scheduler alerts
SELECT
  COUNT(*) AS unacked_alerts
FROM crm_instagram_scheduler_alerts
WHERE acknowledged_at IS NULL;
