# Task 02 Rollback Plan

## Immediate Rollback (Preferred)

If production shows unexpected `503` spikes, SSR rendering glitches, broken hydration, or sitemap anomalies after deploying Task 02:

1. **Vercel Instant Rollback:** In Vercel Dashboard → Project → **Deployments**, select the previous known-good production deployment and click **Promote to Production** / **Instant Rollback**. This immediately restores both static assets and serverless functions (`api/*`) with zero database changes required.
2. **Verify recovery:** Run the smoke checks in `POST_DEPLOYMENT_VERIFICATION.md` against `/`, `/sitemap.xml`, and a live `/property/:code` URL.

## Database & Rules Safety

- Task 02 made **zero** Firestore schema migrations, **zero** production DB edits, and **zero** `firestore.rules` changes. No database rollback is needed.
- Task 02 made **zero** changes to Instagram OAuth tokens, Neon PostgreSQL tables, Cloudflare R2 objects, or scheduler jobs.

## Targeted Code Rollbacks (If Only One Area Regresses)

| Symptom | Files to Revert |
|---|---|
| Homepage SSR rewrite issue on `/` | `vercel.json` (revert `"/"` rewrite back to `"/index.html"`) |
| Sitemap outage / caching issue | `api/sitemap.ts` |
| Metadata title/description regression | `src/utils/seoText.ts`, `src/utils/seoMetadata.ts`, `src/lib/propertyOg.ts` |
| SSR timeout / `503` threshold too aggressive | Adjust `FIRESTORE_TOTAL_BUDGET_MS` / `FIRESTORE_PER_ATTEMPT_TIMEOUT_MS` in `src/lib/propertyOg.ts` |
| Analytics / consent banner issue | `index.html` (Consent Mode snippet), `src/utils/analyticsPolicy.ts`, `src/lib/analyticsTracker.ts`, `src/components/PrivacyNoticeBar.tsx` |
