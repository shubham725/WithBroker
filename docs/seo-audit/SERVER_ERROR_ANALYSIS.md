# Server Error (5xx) Root Cause Analysis

**Target:** `https://www.withbrokers.in/`  
**Historical GSC Report (Dec 18, 2026):** 52 pages flagged as **Server error (5xx)** (validation started).  
**Live Audit Status (Dec 22, 2026):** **0 / 93** tested URLs returned 5xx (**70 / 70** sitemap URLs `200`, **19** diagnostic URLs `200`, **4** diagnostic URLs `404`).

---

## 1. Confirmed vs Suspected Findings

### Confirmed Current Behavior
Every primary SSR and dynamic API route is currently serving cleanly on live production:
- Home, static pages, category hubs, populated area pages, guides, 28 properties, 4 roommates: HTTP `200`
- Missing property/roommate/unknown paths: genuine HTTP `404` with `X-Robots-Tag: noindex, nofollow`
- Simulated Googlebot UA spot-checks (`8/8`): matched normal browser responses (`7× 200`, `1× 404`)

### Why the Historical 52× 5xx Spike Likely Happened (Ranked Hypotheses)

1. **Confirmed Architectural Risk — `503` Catch-All + Unbounded Timeout Exceeding Vercel 10s Ceiling (`WB-SEO-002`)**
   - Files: `api/property.ts:71-78,91-98`, `api/roommate.ts:71-78,91-98`, `api/seo-page.ts:51-58,120-127`, `api/sitemap.ts:597-605`, `api/property-image.ts:51-58,67-74`.
   - Every Firestore REST failure, network blip, timeout, missing `dist/index.html`, or uncaught exception emits **HTTP `503`**.
   - Retry math:
     - Primary Firestore REST attempt: `4.5s` timeout
     - Retry attempt: `4.5s` timeout
     - `verifyPublicCollectionHealthy` fallback probe: `3.5s` timeout
     - **Total worst case:** `12.5s+` (plus cold-start module init)
   - `vercel.json` does **not** set `maxDuration` on `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, or `api/sitemap.ts` (only `rental-search` and `instagram` set `maxDuration: 60`). On Vercel Hobby (`10s` limit), slow Firestore bursts produce **HTTP `504 FUNCTION_INVOCATION_TIMEOUT`**.
   - Live evidence of slow cold/uncached responses:
     - `/roommate/WB-RM-1001`: `2,389 ms`
     - `/sitemap.xml`: `2,315 ms`
     - `/property/WB-1001`: `2,106 ms`
     - `/property/WB-999999-DOES-NOT-EXIST`: `1,924 ms`
     - `/flats-for-rent-in-chandan-nagar-pune`: `1,789 ms`
     - `/roommate/WB-RM-999999-DOES-NOT-EXIST`: `1,574 ms`
     - `/api/property-image/photo-1796626456267-20ab54f864044fa1`: `2,523 ms`

2. **Confirmed Latency Amplifier — `public_roommates` `firestore.rules:682` (`WB-SEO-008`)**
   - `public_roommates` `allow get` only allows `status == 'Active' || isSoleAdmin()`. Any expired/fulfilled roommate URL receives Firestore `403`, forcing `verifyPublicCollectionHealthy` (`+3.5s` timeout budget) before returning `404`.
   - Under concurrent Googlebot crawling of several old URLs, extra Firestore calls amplify latency and 5xx risk.

3. **Suspected Historical Deployment Cause — Direct `*.ts` Imports / `dist/index.html` Bundling**
   - If a prior deployment ran under Node 20 without native TS stripping, or failed to include `dist/index.html` in the serverless bundle (`ENOENT` caught and converted to `503`), **every** SSR route (52 pages matches the active/discovered route count!) would immediately return `503`.
   - Currently **resolved** on production (Node `22.x` in `package.json`, all 70 sitemap URLs return `200`).
   - Needs confirmation via Vercel historical deployment/function logs (not accessible from this workspace).

4. **Suspected Quota / Burst Throttling**
   - `api/seo-page.ts` and `api/sitemap.ts` query Firestore unauthenticated REST endpoints with `limit: 500` (no pagination, no shared cache layer across lambdas). Googlebot bursts hitting 30–50 pages simultaneously cold-start multiple lambdas and issue redundant Firestore reads.

---

## 2. Notice: Silent Fallback Masking in `api/sitemap.ts` (`WB-SEO-010`)
`api/sitemap.ts:573,581-582` sets `includeBaselineFallback: true` and `includeBaselineRoommates: true`. If Firestore fails during a sitemap request, the endpoint returns HTTP `200` with only 5 baseline properties + 1 baseline roommate (`WB-RM-1001`) instead of alerting or serving last-known-good cached XML.

---

## 3. Recommended Remediation & Verification (For Task 02)

| Action | Issue ID | Risk | Verification |
|---|---|---|---|
| Tighten Firestore REST timeouts so total worst case `< 6s` | `WB-SEO-002` | Low | Unit test timeout path |
| Add `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600` (verify CDN behavior without serving private data) | `WB-SEO-002` | Low | Check `x-vercel-cache` / `age` headers |
| Fix `public_roommates` `allow get` policy or fast-path missing checks | `WB-SEO-008` | Medium | Rule emulator + timing test (`< 500 ms`) |
| Add structured error logging (`route`, `status`, `elapsedMs`, `errorCode`) without PII | `WB-SEO-002` | Low | Check Vercel runtime logs |
| Replace silent baseline sitemap shrink with stale cache or `503` | `WB-SEO-010` | Low | Unit test DB error path |
| Inspect Vercel Runtime Logs + GSC Crawl Stats for Dec 1–20, 2026 | Operational | None | Confirm exact 5xx status (`500` vs `503` vs `504`) |

---

## 4. What Could NOT Be Verified Directly
- Vercel runtime/build logs from the Dec 18, 2026 5xx event.
- Google Search Console URL Inspection "Crawl Stats" breakdown (`500` vs `503` vs `504` vs `timeout`).
- Firebase Firestore quota/read usage history during that window.
