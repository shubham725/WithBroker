# Dynamic Sitemap Fix Report (`WB-SEO-004`)

**File modified:** `api/sitemap.ts`  
**Tests:** `src/utils/sitemap.test.ts`, `src/utils/seoTask02.test.ts`

## Problems Identified in Task 01

1. Missing or unknown document timestamps fell back to the current date (`today`), sending false freshness signals to Googlebot on every crawl.
2. When Firestore failed transiently, `handler()` risked silently serving a minimal baseline sitemap (shrinking the indexed URL set).
3. Location pages lacked derived real `lastmod` timestamps computed from the newest active listing inside each locality.

## Fixes Implemented

### 1. Real `<lastmod>` Dates Only
- Removed fake `today` stamping for property and roommate URLs: when `updatedAt` / `updateTime` is absent or invalid, `<lastmod>` is **omitted** rather than fabricated.
- Added `STATIC_SEO_LASTMOD = '2026-12-01'` in `src/data/seoCatalog.ts` for stable static, legal, category, and guides-index routes.
- Added `pickLatestIsoDate()` and `computeLocationLastmodMapFromRows()` in `api/sitemap.ts` to compute each populated locality URL's `<lastmod>` from the latest real `updatedAt` across active properties (`/flats-for-rent-in-<slug>-pune`) and active, non-expired roommates (`/roommates-in-<slug>-pune`).

### 2. Strict Inclusion & Exclusion Rules
- Properties are included only when `workflowStatus === 'Available'` and `availabilityLabel !== 'Rented Out'` with a valid listing code.
- Roommates are included only when `status === 'Active'` and not expired (`expiresAt > nowMs`).
- Location pages are emitted only when populated by matching active inventory; empty `noindex` localities are excluded.
- `public/robots.txt` blocks `/api/instagram/` while keeping `/api/property-image/` crawlable.

### 3. Bounded Timeout & Safe Outage Handling
- Added `SITEMAP_TOTAL_BUDGET_MS = 5500` and `SITEMAP_PER_ATTEMPT_TIMEOUT_MS = 2500`.
- Added in-memory `lastKnownGoodSitemap` cache (`MAX_STALE_SITEMAP_AGE_MS` = 6 hours) with `resetSitemapLastKnownGoodCacheForTest()` for deterministic tests.
- In `generateLiveSitemapOutcome()` and `handler()`, `includeBaselineFallback` and `includeBaselineRoommates` are explicitly `false` for live requests:
  - **Healthy Firestore:** HTTP `200`, `X-Sitemap-Cache: live`, `Cache-Control: public, max-age=300, s-maxage=1800, stale-while-revalidate=3600`.
  - **Firestore outage with warm LKG cache:** HTTP `200`, `X-Sitemap-Cache: stale-lkg`, `Cache-Control: public, max-age=60, s-maxage=60` (serves last verified live XML instead of fake fallback).
  - **Firestore outage with cold cache:** HTTP `503`, `Retry-After: 30`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`.
- Non-canonical Vercel preview hostnames automatically receive `X-Robots-Tag: noindex, nofollow`.

## Test Verification

Passed in `src/utils/seoTask02.test.ts` and `src/utils/sitemap.test.ts`:
- Verifies unknown `lastmod` does not emit `2099-01-01` (mocked `today`).
- Verifies `STATIC_SEO_LASTMOD` is used for static/legal/category pages.
- Verifies `computeLocationLastmodMapFromRows()` maps active `Wadgaon Sheri` row to `/flats-for-rent-in-wadgaon-sheri-pune: '2026-12-10'`.
- Verifies outage with empty cache returns `503` + `Retry-After: 30` + `no-store`.
- Verifies healthy response returns `200` + `X-Sitemap-Cache: live` and populates LKG cache.
- Verifies subsequent outage serves `200` + `X-Sitemap-Cache: stale-lkg` with the previously verified live property URL.

## Note on Google Search Console

Resubmitting `https://www.withbrokers.in/sitemap.xml` must happen **after** deploying Task 02 to production. No GSC submission or validation has been triggered.
