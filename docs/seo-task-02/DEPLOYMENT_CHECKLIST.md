# Task 02 Deployment Checklist

> **Do NOT deploy until all manual pre-deployment checks below are reviewed and approved by the site owner.**

## Pre-Deployment Manual Checks

- [ ] **Confirm official Instagram handle:** Decide whether the canonical handle is `@with_broker` (currently in `index.html`, `src/data/properties.ts`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts`) or `@with_brokers` (`INSTAGRAM_ALLOWED_USERNAME = 'with_brokers'` in Instagram publishing/OAuth/analytics/scheduler tests and defaults). Both returned a login wall when fetched externally, so owner confirmation is required before changing SEO/schema links.
- [ ] **Verify Vercel Fluid Compute & function timeout settings:** `vercel.json` does not declare a `fluid` setting. Confirm Fluid Compute and serverless max duration (>= 10s recommended for the 5.5s SSR budget) in the Vercel Dashboard.
- [ ] **Confirm preview host `noindex`:** Ensure Vercel preview deployments (`*.vercel.app`) emit `X-Robots-Tag: noindex, nofollow` and never override canonical URLs (`https://www.withbrokers.in`).
- [ ] **Confirm Firebase / Neon / R2 / Meta env vars are unchanged:** No new environment variables or paid services were added in Task 02.
- [ ] **Confirm `firestore.rules` was NOT changed or redeployed:** Rule deployment is intentionally out of scope for Task 02.
- [ ] **Review local verification:**
  - All `194/194` unit tests passing (`src/utils/*.test.ts` + `src/lib/*.test.ts`).
  - `compile_applet` (`vite build`) succeeding.
  - `lint_applet` (`tsc --noEmit`) succeeding with 0 errors.

## Deployment Steps (When Approved)

1. Push/promote the approved build to production using your normal Vercel workflow.
2. Immediately execute every `curl` and browser check in `POST_DEPLOYMENT_VERIFICATION.md`.
3. Inspect Vercel function logs for any `property_ssr_503`, `sitemap_unavailable`, or `inventory_query_non_ok` JSON events.
4. Confirm homepage (`/`), a live `/property/:code`, a live `/roommate/:code`, `/flats-for-rent-in-karve-nagar-pune`, and `/owner-add-property` load and hydrate cleanly on desktop and mobile.
5. Verify cookie consent banner behavior: no tracking hits before Accept, events fire after Accept, withdrawal clears `wb_anon_sid` and `wb_session_utm`.
6. **Only after deployment checks pass:**
   - Resubmit `https://www.withbrokers.in/sitemap.xml` in Google Search Console.
   - Configure Custom Event triggers & GA4 tags in `GTM-KFV72PMK` per `ANALYTICS_SETUP_GUIDE.md`.
   - Use GSC URL Inspection on `/`, `/flats-for-rent-in-karve-nagar-pune`, and 1–2 live `/property/:code` URLs to confirm live fetchability.
