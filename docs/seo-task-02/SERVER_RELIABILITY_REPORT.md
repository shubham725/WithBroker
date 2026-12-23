# Server Reliability & Firestore Hardening Report (`WB-SEO-002`)

## Root Causes Addressed

Task 01 flagged server-side rendering timeouts, silent fallback responses on Firestore failures, and unbounded fetch waits across SSR endpoints and sitemap generation. This report documents the safeguards added without changing Firebase credentials, weakening `firestore.rules`, or adding paid infrastructure.

## Timeout, Deadline & Retry Controls

Implemented in `src/lib/propertyOg.ts` and shared across `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, and `api/property-image.ts`:

| Constant / Helper | Value / Behavior | Purpose |
|---|---|---|
| `FIRESTORE_TOTAL_BUDGET_MS` | `5500` ms | Shared wall-clock deadline across parallel and sequential Firestore calls in a single SSR request. |
| `FIRESTORE_PER_ATTEMPT_TIMEOUT_MS` | `2500` ms | AbortController timeout per upstream HTTP call so one slow query cannot hang the serverless invocation. |
| `FIRESTORE_MIN_RETRY_REMAINING_MS` | `900` ms | Prevents starting a retry when insufficient budget remains to finish safely. |
| `createRequestDeadline()` | `Date.now() + FIRESTORE_TOTAL_BUDGET_MS` | Passed into `verifyPublicCollectionHealthy`, `fetchFirestoreDocumentWithStatus`, `fetchPublicPropertyForOgWithStatus`, `fetchPublicRoommateForOgWithStatus`, `fetchPublicPhotoBytesWithStatus`, `fetchActiveSeoInventory`, `renderSeoLandingHtmlWithLiveInventory`, and `getProductionSpaHtml`. |
| Retry policy | Transient errors only (HTTP `5xx` / network timeout / abort) | Never retries `400`, `403`, or `404` responses; avoids retry amplification and respects the shared deadline. |

## HTTP Status & Header Contract

| Condition | HTTP Status | Key Headers |
|---|---|---|
| Valid public property / roommate / SEO route | `200` | `Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=900` (on public SEO responses) |
| Missing property / roommate (`404` from Firestore) | `404` | No public long-term cache; `noindex` semantics preserved |
| Upstream Firestore outage / `5xx` / expired deadline | `503` | `Retry-After: 30`, `Cache-Control: no-store` |
| Private / admin / auth / unpublished / error routes | Unchanged non-public policy | `Cache-Control: private, no-store` (never publicly cached at CDN) |

## Safe Structured Logging

Added `logSsrEvent()` in `src/lib/propertyOg.ts` producing single-line JSON logs with `ts`, `scope: "withbroker-ssr"`, `level`, `event`, `collection`, `status`, `attempt`, `durationMs`, and concise safe `reason` strings. No tokens, cookies, API keys, request headers, emails, or phone numbers are logged.

## `public_roommates` Collection Note

- Rule block in `firestore.rules:681` (`match /public_roommates/{listingId}`) was **NOT** modified or deployed.
- At the application layer, `public_roommates` health checks share the bounded `5500ms` request deadline and avoid spamming Firestore when the collection is already verified healthy via the existing 60-second positive health cache.
- Manual audit of the `firestore.rules` block remains recommended in `REMAINING_SEO_ISSUES.md`.

## Vercel Fluid Compute

`vercel.json` does not declare a `fluid` setting, so Fluid Compute status cannot be verified from source files alone. Confirm Fluid Compute and function timeout settings directly in the Vercel Dashboard before deployment (recorded in `DEPLOYMENT_CHECKLIST.md`).

## Test Coverage

Verified locally in `src/utils/seoTask02.test.ts` (`Task 02: Firestore retry, 404/403/500/timeout handling, and HTTP 503 Retry-After headers`):
- Transient `500` followed by `200` retries once and succeeds cleanly.
- Persistent `500` returns HTTP `503` with `Retry-After: 30`.
- Missing documents (`404`) and permission errors (`403`) are classified accurately without spurious retries.
- Expired request deadlines abort cleanly without hanging.

## What Is Verified vs. Not Verified

- **Verified:** Unit-tested HTTP status codes, retry bounds, deadline propagation, structured logs, and TypeScript/Vite builds.
- **Not yet verified:** Live production latency, real Firestore cold-start timings, Vercel Edge cache hit ratio, and Vercel Fluid Compute configuration (requires post-deployment verification).
