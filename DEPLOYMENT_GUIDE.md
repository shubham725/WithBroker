# WithBroker Instagram Marketing — Deployment Guide

> **Safety Notice:** This guide documents manual deployment steps. Nothing has been deployed, migrated, disconnected, or switched on automatically by this audit.

---

## Phase 1: Hosting Compliance Decision
1. **Recommended:** Upgrade Vercel project from **Hobby** to **Pro ($20/seat/month)** so commercial operation of `www.withbrokers.in` complies with Vercel Terms of Service.
2. **If staying strictly free:** Follow Option B in `FREE_TIER_COST_REPORT.md` (Netlify Free or Cloudflare Pages + adapted API functions) before driving commercial traffic.

---

## Phase 2: Neon PostgreSQL Database Migration
1. Open the **Neon Console** → WithBroker production database.
2. Create a **branch backup / snapshot** of the current production state.
3. Open **SQL Editor** and run the full contents of **`PRODUCTION_MIGRATIONS.sql`** (single `BEGIN; ... COMMIT;` transaction covering `002`–`008` including Task 11's `poster_template_id` and `reel_template_id` columns).
4. Run **`DATABASE_VERIFICATION.sql`** (read-only) and verify:
   - All **10** `crm_instagram_*` tables report `table_exists = true`.
   - All **17** expected additive columns report `column_exists = true`.
   - `crm_instagram_posts_post_type_check` allows `('single', 'carousel', 'reel')`.
   - `crm_instagram_posts_status_check` allows `('draft', 'publishing', 'processing', 'published', 'failed', 'scheduled', 'cancelled')`.
   - Existing `crm_instagram_connections` and `crm_instagram_posts` rows are intact.

> Do **not** execute `migrations/001_withbroker_crm_reference.sql` (Firestore reference blueprint only).

---

## Phase 3: Meta Developer Dashboard Setup (Do NOT Disconnect Yet)
- **Meta App ID:** `1501420784857085`
- **Unified Login Configuration ID:** `851853104689809`
- **Graph API Version:** `v22.0`
- **Redirect URI:** `https://www.withbrokers.in/api/instagram/callback`

Steps:
1. Open **Meta for Developers → App `1501420784857085`**.
2. Confirm App Mode is **Live** and legal URLs resolve cleanly:
   - Privacy Policy: `https://www.withbrokers.in/privacy-policy`
   - Terms of Service: `https://www.withbrokers.in/terms`
   - Data Deletion: `https://www.withbrokers.in/data-deletion`
3. Under **Facebook Login for Business → Configurations → `851853104689809`**, verify/add permissions:
   - Required for publishing: `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement` (or unified Instagram Business equivalents already selected in your configuration).
   - Required for Task 10 live insights: **`instagram_manage_insights`** (and `instagram_business_manage_insights` if using Instagram-login-only config). Standard Access covers your own `@with_brokers` account.
4. Keep **@with_brokers connected** during deployment. Only after the new build is live and you are ready to enable Task 10 live Insights should you click **Reconnect Instagram** in Admin so the refreshed long-lived token carries the newly granted insights scope (60-day expiry).

---

## Phase 4: Environment Variables (Safe Initial Launch State)
Configure all variables from `ENVIRONMENT_CHECKLIST.md` in your production host:
- Keep **`INSTAGRAM_SCHEDULER_ENABLED=false`**
- Keep **`INSTAGRAM_ANALYTICS_SYNC_ENABLED=false`**
- Leave **all `CLOUDFLARE_R2_*` variables unset** unless you explicitly enable R2 billing & bucket.
- Keep `INSTAGRAM_ALLOWED_USERNAME=with_brokers`.

---

## Phase 5: Build & Deploy Application
1. Confirm clean repository state and run local verification:
   ```bash
   npx --yes tsx --test src/lib/instagramOAuth.test.ts src/lib/instagramPublishing.test.ts src/lib/r2Storage.test.ts src/lib/instagramScheduler.test.ts src/lib/instagramAnalytics.test.ts src/utils/*.test.ts
   npm run lint
   npm run build
   ```
2. Push verified changes to the production GitHub branch (triggers deployment) or deploy via hosting CLI.
3. Confirm `.github/workflows/instagram-scheduler.yml` still has `schedule:` **commented out**.

---

## Phase 6: Post-Deploy Verification & Gradual Enablement
1. Execute the checks in **`LIVE_TESTING_CHECKLIST.md`** in order.
2. Verify single-image draft save/restore, carousel preview, local Reel MP4 export, and legal pages on `https://www.withbrokers.in`.
3. Only after live smoke tests pass and you explicitly approve:
   - Test **manual** Insights sync once inside Admin → Instagram → Analytics.
   - Optionally enable `INSTAGRAM_ANALYTICS_SYNC_ENABLED=true` and/or `INSTAGRAM_SCHEDULER_ENABLED=true` and uncomment `.github/workflows/instagram-scheduler.yml` schedule (remember: GitHub Actions cron is best-effort, 15–60 min delay possible).

---

## Rollback Procedure
- **Code rollback:** Promote the previous deployment in Vercel / host dashboard. All database migrations are additive, so no schema rollback is needed.
- **Emergency automation stop:** Set `INSTAGRAM_SCHEDULER_ENABLED=false` and `INSTAGRAM_ANALYTICS_SYNC_ENABLED=false` immediately (effective on next invocation).
