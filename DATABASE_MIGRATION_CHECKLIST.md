# Database Migration Checklist (Migrations 001–008)

## Status Summary
- **Production changes executed by audit:** **None** (strictly read-only review + local file generation).
- **Consolidated script:** `PRODUCTION_MIGRATIONS.sql` (transactional, additive, idempotent).
- **Verification script:** `DATABASE_VERIFICATION.sql` (read-only `SELECT` checks).

## Migration Inventory & Dependency Order

| # | File | Purpose | Run in Neon? | Dependencies |
| --- | --- | --- | --- | --- |
| 001 | `migrations/001_withbroker_crm_reference.sql` | Reference-only Firestore → PostgreSQL CRM blueprint | **NO** — reference only | None |
| 002 | `migrations/002_instagram_unified_login.sql` | `crm_instagram_oauth_states`, `crm_instagram_connections` | YES | None |
| 003 | `migrations/003_instagram_organic_publishing.sql` | `crm_instagram_posters`, `crm_instagram_posts` | YES | 002 |
| 004 | `migrations/004_instagram_poster_design.sql` | Adds `poster_design JSONB` to `crm_instagram_posts` | YES | 003 |
| 005 | `migrations/005_instagram_carousel.sql` | Adds `post_type` + `carousel_config JSONB` + SHA-256 index | YES | 003 |
| 006 | `migrations/006_instagram_reels.sql` | Adds `reel_config JSONB`, widens `post_type` check to include `'reel'` | YES | 003, 005 |
| 007 | `migrations/007_instagram_scheduling.sql` | Adds scheduling/lease/snapshot columns, widens `status` check, adds `crm_instagram_scheduler_runs` & `crm_instagram_scheduler_alerts` | YES | 003 |
| 008 | `migrations/008_instagram_analytics.sql` | Adds `crm_instagram_account_snapshots`, `crm_instagram_media_metrics` (updated in Task 11 with `poster_template_id` & `reel_template_id`), `crm_instagram_attribution_events`, `crm_instagram_analytics_sync_runs` | YES | 003 |

## Audit Findings & Fixes Applied
1. **Task 11 Schema/Code Fix (`migrations/008_instagram_analytics.sql` & `src/lib/instagramAnalytics.ts`):**
   - Previous `crm_instagram_media_metrics` table omitted `poster_template_id TEXT NULL` and `reel_template_id TEXT NULL`, even though `syncInstagramAnalytics` passed both fields.
   - Added both columns to `CREATE TABLE`, added idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, and updated `ensureAnalyticsSchema`, `saveMediaMetric`, and `listMediaMetrics` so template-level performance persists accurately across Neon reloads.
2. **Bounded Retention Pruning (`src/lib/instagramStorage.ts` & `src/lib/instagramScheduler.ts`):**
   - Added `pruneSchedulerLogs(90)` to remove `crm_instagram_scheduler_runs` and `crm_instagram_scheduler_alerts` older than 90 days non-fatally after each scheduled run.
   - Analytics retention (`cleanupExpiredData`) already enforces 90 days for attribution/sync logs and 2 years for account snapshots.
3. **Zero Binary Video Storage:**
   - Verified no table stores MP4 bytes or base64 video payloads. Only poster JPEGs (`BYTEA`, max 2.5 MiB per row with SHA-256 dedupe index) live in `crm_instagram_posters`.

## Execution Steps (Manual — Neon Console)
1. Open the **Neon Console** for the WithBroker production project.
2. Create a **branch or point-in-time snapshot backup** before making any changes.
3. Open **SQL Editor** on the production branch.
4. Paste and run the entire contents of `PRODUCTION_MIGRATIONS.sql` (wrapped in `BEGIN; ... COMMIT;`).
5. Confirm output shows `COMMIT` with zero errors.
6. Run `DATABASE_VERIFICATION.sql` and confirm:
   - All 10 tables show `table_exists = true`.
   - All 17 expected additive columns (including `poster_template_id` and `reel_template_id`) show `column_exists = true`.
   - `crm_instagram_posts_post_type_check` permits `('single', 'carousel', 'reel')`.
   - `crm_instagram_posts_status_check` permits `('draft', 'publishing', 'processing', 'published', 'failed', 'scheduled', 'cancelled')`.
   - Existing `crm_instagram_connections` and `crm_instagram_posts` rows remain intact.
   - Total table size is well below Neon Free's **1 GB** storage ceiling.

## Backward Compatibility & Rollback Safety
- Every migration is strictly additive and idempotent (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, safe constraint replacements inside `DO $$ ... END $$;`).
- Legacy posts keep `poster_design = NULL` (falling back to `poster_theme`), `post_type = 'single'`, `carousel_config = NULL`, `reel_config = NULL`, and `scheduled_timezone = 'Asia/Kolkata'`.
- App rollback does **not** require dropping any columns or tables. If a catastrophic rollback is ever needed, restore the pre-migration Neon branch taken in Step 2.
