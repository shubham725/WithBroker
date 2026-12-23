# WithBroker Complete Technical SEO Audit

**Target Property:** `https://www.withbrokers.in/` (Pune Rental Property & Roommate Discovery Platform)  
**Audit Date:** December 22, 2026 (Audit-Only — Zero Production Changes Made)  
**Scope:** Live non-destructive crawl (70 sitemap URLs + 23 diagnostic URLs + 8 simulated Googlebot UA spot-checks), codebase inspection, `robots.txt` / `sitemap.xml` validation, SSR HTML & Schema inspection, analytics audit, and existing unit tests (`20/20` passed).

---

## 1. Existing Architecture Summary

| Layer | Technology & Key Files |
|---|---|
| Frontend SPA | React 19, Vite 8.3 (`type: "module"`, Node `22.x`), Tailwind CSS 4.3 |
| Dev / Full-Stack Server | Express 4 (`server.ts`) mounting Vite middleware in dev |
| Production Hosting | Vercel Serverless Functions (`api/*.ts`) + static `dist/` SPA |
| SSR Metadata & OG Injection | `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, `src/lib/propertyOg.ts` |
| Dynamic Sitemap | `api/sitemap.ts` (reads live Firestore `public_properties` and `public_roommates`) |
| Image Proxy | `api/property-image.ts` (decodes Base64 photo docs stored in Firestore) |
| Primary Data Store | Firebase Cloud Firestore (`arcane-fort-qvc14` / `ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c`) + Firebase Auth |
| Secondary Data Store | Neon PostgreSQL (Instagram marketing module only) |
| Analytics & Tagging | Google Tag Manager (`GTM-KFV72PMK` in `index.html:75`) + custom `src/lib/analyticsTracker.ts` |
| SEO Catalog & Routing | `src/data/seoCatalog.ts`, `src/utils/seoMetadata.ts`, `vercel.json` |

---

## 2. Executive Metrics (Live Dec 22, 2026 vs Reported Dec 18, 2026 GSC)

| Metric | Historical GSC (Dec 18, 2026) | Live Audit Measurement (Dec 22, 2026) |
|---|---:|---:|
| 3-Month Clicks / Impressions | 55 / 216 (25.5% CTR, 7.1 avg pos) | N/A (GSC API not connected) |
| Server Error (5xx) | 52 pages (validation started) | **0 / 93** active 5xx (70 sitemap `200`, 19 diag `200`, 4 diag `404`) |
| Discovered — Currently Not Indexed | 54 pages | Explained below (thin SSR, volatile `lastmod`, weak crawl depth, prior 5xx) |
| Excluded by `noindex` | 1 page | Expected on utility/empty-area routes (0 `noindex` in sitemap) |
| Duplicate Titles / Descriptions in Sitemap | — | **0 / 70** duplicate titles, **0 / 70** duplicate descriptions |
| Canonical Mismatches in Sitemap | — | **0 / 70** |
| Titles > 65 chars | — | **46 / 70** (max **152 chars** on `/property/WB-434904`) |
| Meta Descriptions > 165 chars | — | **50 / 70** (max **240 chars** on 5 properties) |
| Sitemap `lastmod` = Today (`2026-12-23`) | — | **32 / 70** URLs |
| `og:image` via `/api/property-image/*` | — | **22 / 70** URLs |
| `og:image` sharing default `flat-1/photo-1.jpeg` | — | **42 / 70** URLs |
| Sitemap TTFB (`ms`) | — | Min `90`, Median `283`, P95 `697`, Max `2,389` |

*Note: Simulated Googlebot User-Agent requests (`8/8` matched browser status/robots/SSR length) cannot confirm how real Googlebot (Google IP ranges, JS rendering, crawl budget) behaves.*

---

## 3. Complete Issue Register

### WB-SEO-001 — Missing Primary Target Locality: Karve Nagar (`HTTP 404`)
- **Severity:** `P0` (Critical)
- **Evidence:** Live request to `https://www.withbrokers.in/flats-for-rent-in-karve-nagar-pune` returned **HTTP 404** (`254 ms`, `noindex, nofollow`, empty canonical). `PUNE_SEO_AREAS` in `src/data/seoCatalog.ts` contains 20 areas and omits `karve-nagar`.
- **Affected URL / Source File:** `/flats-for-rent-in-karve-nagar-pune`; `src/data/seoCatalog.ts` (`PUNE_SEO_AREAS`, `CORE_PUNE_TARGET_AREA_SLUGS` lines 112–121).
- **Root Cause (Confirmed):** `karve-nagar` is absent from the SEO area catalog. Additionally, `CORE_PUNE_TARGET_AREA_SLUGS` omits `chandan-nagar`, `mundhwa`, `hinjewadi`, `wakad`, and `karve-nagar`.
- **Recommended Solution:** Add `karve-nagar` to `PUNE_SEO_AREAS` with factual, non-fabricated Pune copy and update `CORE_PUNE_TARGET_AREA_SLUGS` to match all 10 target Pune localities. Keep it `noindex, follow` until live listings exist (avoid thin empty indexable pages).
- **Expected Benefit:** Captures high-intent Karve Nagar rental and student searches once inventory exists; eliminates 404s on a priority target locality URL.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low (additive catalog entry; existing areas unaffected)
- **Verification Method:** Run `seo.test.ts`, deploy, verify `/flats-for-rent-in-karve-nagar-pune` returns HTTP `200` (`noindex, follow` while 0 listings; `index, follow` and included in `/sitemap.xml` once >=1 active listing).

### WB-SEO-002 — 503 Error Risk & Missing `maxDuration` Timeout Protection on SSR Handlers
- **Severity:** `P1` (High)
- **Evidence:** `api/property.ts:71-78,91-98`, `api/roommate.ts:71-78,91-98`, `api/seo-page.ts:51-58,120-127`, `api/sitemap.ts:597-605`, and `api/property-image.ts:51-58,67-74` all return HTTP `503` on any Firestore REST error, timeout, missing `dist/index.html`, or uncaught error. In `vercel.json`, **no `maxDuration`** is set for `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, or `api/sitemap.ts` (only `rental-search` and `instagram` configure `maxDuration: 60`).
- **Affected URL / Source File:** `/property/*`, `/roommate/*`, SEO pages, `/sitemap.xml`, `/api/property-image/*`; `vercel.json`, `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, `api/sitemap.ts`, `api/property-image.ts`.
- **Root Cause (Confirmed Risk):** Worst-case Firestore retry (`4.5s × 2 = 9.0s`) + `verifyPublicCollectionHealthy` (`3.5s`) = **12.5s+**, exceeding the Vercel Hobby 10s serverless timeout ceiling and triggering HTTP `504` (`FUNCTION_INVOCATION_TIMEOUT`). Live missing-entity checks already hit `1,924 ms` (property) and `1,574 ms` (roommate).
- **Recommended Solution:** Add edge/in-memory short-TTL stale-while-revalidate caching, tighten per-call Firestore fetch timeouts so worst-case stays under `6s`, log structured error codes without leaking secrets, and verify Vercel function timeout/plan settings.
- **Expected Benefit:** Prevents recurring GSC 5xx validation failures during Firestore latency spikes or cold starts.
- **Implementation Difficulty:** Medium
- **Risk of Regression:** Low–Medium (must preserve true `404` on genuinely missing listings)
- **Verification Method:** Load-test with simulated slow Firestore timeouts and confirm bounded latency (`< 6s`), proper `404` for absent IDs, and monitor GSC Server Error (5xx) validation.

### WB-SEO-003 — Thin SSR Content on Category Hubs, Guides, Property & Roommate Pages
- **Severity:** `P1` (High)
- **Evidence:** Measured SSR `#root` plain text lengths from live crawl:
  - `property` (n=28): min `421`, median `513`, max `750` chars
  - `roommate` (n=4): min `447`, median `464`, max `471` chars
  - `guides_hub` (n=1): `528` chars
  - `guide_article` (n=7): min `578`, median `835`, max `933` chars
  - `category` (n=10): min `810`, median `932`, max `1,258` chars
  - `/owner-add-property`: `269` chars
  In `src/lib/propertyOg.ts:1525-1598`, both `category` and `guide` leave `extraBodyHtml` completely empty.
- **Affected URL / Source File:** All `/property/*`, `/roommate/*`, `/guides/*`, and category hub URLs; `src/lib/propertyOg.ts:1525-1598`.
- **Root Cause (Confirmed):** SSR template omits guide article body sections/headings, omits live matching property lists on category hubs, and omits full property details (deposit, brokerage, amenities, full description, photo `<img>` tags) in `#root`.
- **Recommended Solution:** Render real server-side HTML for guide body sections, matching live listing links/cards on category hubs, and complete verified listing specs (rent, deposit, brokerage, furnishing, facilities, location, description, primary photo `<img>` with SEO `alt`) on property/roommate pages.
- **Expected Benefit:** Directly strengthens crawlable relevance, reduces "Discovered — currently not indexed", and improves internal link flow from hubs to listings.
- **Implementation Difficulty:** Medium
- **Risk of Regression:** Low (must keep SSR output consistent with React hydrated UI to avoid hydration flashes/cloaking)
- **Verification Method:** Curl SSR HTML without JS and verify rich semantic `<main>`, `<h2>`, listing anchors, and image tags match rendered client DOM.

### WB-SEO-004 — Volatile / Fake `lastmod` Dates in Sitemap
- **Severity:** `P1` (High)
- **Evidence:** **32 of 70** live sitemap URLs share `lastmod: 2026-12-23` (dynamic UTC "today"), including static legal/info pages (`/about`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, `/data-deletion`), all 10 category hubs, all 12 populated area pages, `/guides`, and `/roommate/WB-RM-1001`.
- **Affected URL / Source File:** `https://www.withbrokers.in/sitemap.xml`; `api/sitemap.ts:363-410`.
- **Root Cause (Confirmed):** Sitemap falls back to dynamic current date (`today`) instead of real content modification timestamps or max `updatedAt` of matching listings.
- **Recommended Solution:** Use fixed release/edit dates for static pages and guides, max active listing `updatedAt` for area/category hubs, and real Firestore `updatedAt` for property/roommate URLs (omit `lastmod` if genuinely unknown).
- **Expected Benefit:** Restores Google's trust in `<lastmod>`, improving crawl efficiency on newly added or updated listings.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low
- **Verification Method:** Request `/sitemap.xml` on two different days with no edits and verify unchanged static/guide `lastmod` values.

### WB-SEO-005 — Homepage SSR Links to `noindex` Empty Localities
- **Severity:** `P1` (High)
- **Evidence:** Static `#root` in `index.html:216-223` links to `/flats-for-rent-in-lohegaon-pune`, `/flats-for-rent-in-kalyani-nagar-pune`, and `/flats-for-rent-in-dhanori-pune`. All 3 returned HTTP `200` with `robots: noindex, follow` in the live crawl (excluded from sitemap due to zero active listings). Meanwhile, populated area pages (`chandan-nagar`, `keshav-nagar`, `kothrud`, `mundhwa`, `roommates-in-wakad-pune`) and live property listings are omitted from homepage SSR `#root`.
- **Affected URL / Source File:** `https://www.withbrokers.in/`; `index.html:216-223`.
- **Root Cause (Confirmed):** Static HTML fallback links were hardcoded and fell out of sync with live inventory.
- **Recommended Solution:** Prioritize linking to populated, indexable locality hubs and active featured listings inside homepage SSR (dynamically injected or updated on deploy/request).
- **Expected Benefit:** Concentrates crawl budget and internal PageRank on indexable pages rather than `noindex` empty hubs.
- **Implementation Difficulty:** Low–Medium
- **Risk of Regression:** Low
- **Verification Method:** Verify homepage SSR links all return HTTP `200` + `index, follow` and appear in `/sitemap.xml`.

### WB-SEO-006 — Oversized Titles & Meta Descriptions (Plus Exposed Plus Code)
- **Severity:** `P1` (High)
- **Evidence:** Out of 70 live sitemap URLs:
  - **46 / 70** titles exceed 65 chars (longest: `152 chars` on `/property/WB-434904`, `93` on `/property/WB-385631`, `89` on `/guides/best-areas-to-rent-a-flat-in-pune`, `86` on `/property/WB-655365`, `84` on `/guides/things-to-check-before-renting-a-flat`).
  - **50 / 70** meta descriptions exceed 165 chars (5 properties hit `240 chars`: `WB-426561`, `WB-434904`, `WB-472990`, `WB-550395`, `WB-587289`).
  - `/property/WB-426561` leaks Google Plus Code `GWRJ+955` directly inside its meta description.
- **Affected URL / Source File:** Property and guide pages; `src/lib/propertyOg.ts:918-931,1083-1097`.
- **Root Cause (Confirmed):** Title/description builders inject raw user-entered full street addresses, survey numbers, and Plus Codes without length-aware truncation or address sanitization.
- **Recommended Solution:** Cap titles cleanly at `55–65 chars` (BHK + primary locality + rent + brand) and meta descriptions at `140–160 chars`; strip Plus Codes (`^[A-Z0-9]{4}\+[A-Z0-9]{2,3}`), survey numbers, and postal codes from snippet text.
- **Expected Benefit:** Prevents mid-word SERP truncation and improves organic click-through rate.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low
- **Verification Method:** Unit-test long/Plus-Code addresses in `seo.test.ts` and re-crawl live sitemap URLs expecting `0` titles > 65–70 chars and `0` descriptions > 165 chars.

### WB-SEO-007 — Analytics Consent Gap & Missing Lead/WhatsApp/Call Conversion Events
- **Severity:** `P1` (High)
- **Evidence:**
  - `index.html:75-80` loads `GTM-KFV72PMK` unconditionally before consent and calls `gtag('js', new Date())` without `gtag('config', ...)`.
  - `src/lib/analyticsTracker.ts:159` only suppresses tracking when `consent === 'opted_out'` (meaning tracking fires while `'unset'`).
  - Grep across `src/` shows `trackAnalyticsEvent` only in `App.tsx` (`page_view`, `property_view`, `roommate_listing_view`, `location_search`/`filter_applied`, `property_saved`) and `ContactModal.tsx` (`enquiry_form_started`, `enquiry_form_submitted`, `whatsapp_click`). Direct `wa.me` / `tel:` links on `PropertyCard`, `PropertyDetails`, `RoommateDetailModal`, `PostPropertyModal`, and `PostRoommateModal` are **not** instrumented via `trackAnalyticsEvent`.
- **Affected URL / Source File:** `index.html:75-80`, `src/lib/analyticsTracker.ts`, `src/components/PropertyCard.tsx`, `src/components/PropertyDetails.tsx`, `src/components/RoommateDetailModal.tsx`, `src/components/PostPropertyModal.tsx`, `src/components/PostRoommateModal.tsx`.
- **Root Cause (Confirmed):** Conversion events were only wired into `ContactModal.tsx` and high-level views in `App.tsx`.
- **Recommended Solution:** Instrument privacy-respecting conversion events for property WhatsApp clicks, roommate WhatsApp clicks, `tel:` call clicks, owner listing submissions, and roommate submissions; configure GA4 inside GTM and verify Consent Mode v2 compliance.
- **Expected Benefit:** Accurate attribution of organic SEO traffic to real enquiries, owner submissions, and roommate leads.
- **Implementation Difficulty:** Low–Medium
- **Risk of Regression:** Low
- **Verification Method:** Verify events fire in GTM Preview / GA4 DebugView on each CTA without blocking navigation or logging PII.

### WB-SEO-008 — `public_roommates` Firestore Rule Triggers Extra 3.5s Health Check on Missing/Fulfilled IDs
- **Severity:** `P2` (Medium)
- **Evidence:** Live missing roommate lookup `/roommate/WB-RM-999999-DOES-NOT-EXIST` took `1,574 ms` (and missing property took `1,924 ms`). Code check showed `firestore.rules:682` restricts `public_roommates` `allow get` to `status == 'Active' || isSoleAdmin()` (unlike `public_properties`, which allows `'Rented'`).
- **Affected URL / Source File:** `firestore.rules:682`, `api/roommate.ts`.
- **Root Cause (Confirmed):** Any fulfilled roommate URL triggers a Firestore `403`, forcing `verifyPublicCollectionHealthy` (up to `3.5s` timeout) before emitting `404`.
- **Recommended Solution:** Decide intentionally whether fulfilled roommate pages should return a soft `"Fulfilled"` status page (`noindex, follow`) or fast `404`, and align the `firestore.rules` read condition carefully without exposing private user data.
- **Expected Benefit:** Cuts lookup latency on dead/expired roommate URLs and lowers risk of timeout-induced 5xx errors.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Medium (touches security rules — requires emulator/rule review)
- **Verification Method:** Test `public_roommates` access with anon/auth rules and confirm response time drops below `500 ms` with zero PII leakage.

### WB-SEO-009 — Base64 Image Proxy Latency & Missing Modern Formats
- **Severity:** `P2` (Medium)
- **Evidence:** **22 of 70** sitemap URLs use `/api/property-image/*` for `og:image`. Live tests of 5 sampled proxy URLs returned `200 image/jpeg` (16–45 KB) in `786–2,523 ms` (first call cold start: `2,523 ms`). No WebP/AVIF negotiation.
- **Affected URL / Source File:** `api/property-image.ts`, property listing photos.
- **Root Cause (Confirmed):** Photos stored as Base64 in Firestore require a Node.js serverless function read + decode per uncached request.
- **Recommended Solution:** Add aggressive immutable CDN caching headers (`Cache-Control: public, max-age=31536000, immutable` with versioned photo IDs) and plan long-term migration to zero-egress object storage (e.g., Cloudflare R2 if billing threshold permits) or build-time optimized static assets.
- **Expected Benefit:** Faster LCP, faster social crawler OG image fetches, lower serverless invocations.
- **Implementation Difficulty:** Medium–High
- **Risk of Regression:** Low (headers) / Medium (storage migration)
- **Verification Method:** Measure repeat-hit `x-vercel-cache: HIT` headers and TTFB `< 100 ms`.

### WB-SEO-010 — Hardcoded Baseline Fallback in Sitemap
- **Severity:** `P2` (Medium)
- **Evidence:** `api/sitemap.ts:573,581-582` enables `includeBaselineFallback: true` and `includeBaselineRoommates: true`.
- **Affected URL / Source File:** `api/sitemap.ts:573,581-582`.
- **Root Cause (Confirmed):** If Firestore fails transiently, sitemap silently returns only the 5 baseline properties + 1 roommate (`WB-RM-1001`) instead of signaling an error.
- **Recommended Solution:** Return cached last-known-good sitemap (or `503` with `Retry-After`) during outages so Google never receives a shrunken sitemap that drops valid listings.
- **Expected Benefit:** Protects live listings from accidental de-prioritization during transient DB outages.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low
- **Verification Method:** Unit-test sitemap generator failure path to verify it does not drop active URLs.

### WB-SEO-011 — SSR vs Client Schema.org Parity & Hardcoded `og:image` Dimensions
- **Severity:** `P2` (Medium)
- **Evidence:**
  - Homepage SSR (`index.html`) emits `Organization | WebSite | FAQPage`; client `buildClientPageMetadata()` emits `WebApplication` (drops `FAQPage`).
  - Property SSR emits `RealEstateListing` wrapping `Apartment`; client emits bare `Apartment`.
  - `og:image:width`/`height` are hardcoded to `1200×630` regardless of actual image dimensions (some property JPEGs are 16–45 KB portrait/square).
  - **42 / 70** sitemap URLs share the exact same fallback `og:image` (`flat-1/photo-1.jpeg`).
- **Affected URL / Source File:** `src/lib/propertyOg.ts`, `src/utils/seoMetadata.ts`, `index.html`.
- **Root Cause (Confirmed):** Separate SSR and client metadata builders drifted slightly; default OG fallback is overused.
- **Recommended Solution:** Unify JSON-LD generation into a single shared helper; generate distinct branded OG cards for category/guide/area hubs; omit hardcoded `og:image:width`/`height` when actual image dimensions are unknown.
- **Expected Benefit:** Consistent entity signals for search engines and AI systems; better social/WhatsApp share previews.
- **Implementation Difficulty:** Low–Medium
- **Risk of Regression:** Low
- **Verification Method:** Compare SSR HTML JSON-LD against post-hydration DOM JSON-LD in headless browser.

### WB-SEO-012 — Brand Instagram Handle Inconsistency (`@with_broker` vs `with_brokers`)
- **Severity:** `P2` (Medium)
- **Evidence:** `index.html:123,175,234`, `seoCatalog.ts`, and `propertyOg.ts` reference `https://www.instagram.com/with_broker/`, whereas Instagram OAuth config (`INSTAGRAM_ALLOWED_USERNAME`) uses `with_brokers`.
- **Affected URL / Source File:** `index.html`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts`.
- **Root Cause (Confirmed Mismatch):** Verify which Instagram handle is the active canonical account.
- **Recommended Solution:** Standardize `sameAs` schema, footer links, and OAuth config to the single active public Instagram handle.
- **Expected Benefit:** Clean `Organization.sameAs` entity reconciliation.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low
- **Verification Method:** Confirm target Instagram URL returns HTTP `200` and matches official brand profile.

### WB-SEO-013 — Missing `/api/instagram/` Disallow in `robots.txt` & Minor Local Data Quality
- **Severity:** `P2` (Medium)
- **Evidence:**
  - `public/robots.txt` cleanly blocks `/admin`, `/api/admin/`, `/api/crm/`, `/api/webhooks/`, `/api/submissions`, `/api/properties`, `/api/photos/`, `/my-roommates`, and allows `/api/property-image/`, but does not explicitly disallow `/api/instagram/`.
  - Earlier visual check noted a live property `locality` rendered as `"2b"` (`1 Available`) on an Explore Areas card.
  - `src/components/PostRoommateModal.tsx:1000` uses a raw `<img>` with generic `alt="Selected room"`.
- **Affected URL / Source File:** `public/robots.txt`, Firestore property record, `src/components/PostRoommateModal.tsx:1000`.
- **Root Cause (Confirmed):** Missing disallow line; unvalidated user-entered locality string; minor accessibility/alt omission.
- **Recommended Solution:** Add `Disallow: /api/instagram/` to `robots.txt`; normalize/validate locality names on save/admin review; improve `alt` text on roommate preview images.
- **Expected Benefit:** Cleaner crawl policy and higher local trust/UX quality.
- **Implementation Difficulty:** Low
- **Risk of Regression:** Low
- **Verification Method:** Re-check `robots.txt`, inspect Explore Areas UI, and check image `alt` text.

### WB-SEO-014 — Commercial Hosting Plan Consideration (Vercel Hobby)
- **Severity:** `P3` (Low)
- **Evidence:** Vercel Hobby tier carries a `10s` serverless timeout ceiling and non-commercial ToS constraints.
- **Affected URL / Source File:** Hosting configuration (`vercel.json`).
- **Root Cause (Suspected/Operational):** WithBroker is a commercial real estate platform operating near the 10s limit on cold DB lookups.
- **Recommended Solution:** Evaluate upgrading hosting plan or migrating heavy endpoints when traffic/revenue justifies it (do NOT enable billing without owner approval).
- **Expected Benefit:** Eliminates timeout ceiling and ensures ToS compliance.
- **Implementation Difficulty:** Low (config/plan decision)
- **Risk of Regression:** Low
- **Verification Method:** Confirm plan limits and `maxDuration` behavior after any future upgrade.

---

## 4. Confirmed Strengths (Keep Intact)

- **0 / 93** live 5xx errors; all **70 / 70** sitemap URLs return HTTP `200`.
- Single-hop canonical `308 → 200` redirects across apex, HTTP, `/index.html`, trailing slash, and legacy routes (`/about-us`, `/contact-us`, `/faqs`, `/owner-form`).
- Missing URLs cleanly return genuine HTTP `404` with `noindex, nofollow`, `X-Robots-Tag: noindex, nofollow`, and no homepage canonical fallback (no soft-404s!).
- Utility filter URLs (`/flats?locality=...`, `/flats`, `/areas`, `/roommates`) cleanly carry `noindex, follow` and canonicalize to primary hubs.
- Zero duplicate titles, zero duplicate descriptions, zero canonical mismatches, zero `noindex` leaks inside `/sitemap.xml`.
- Zero fake ratings/reviews/aggregateRating spam in Schema.org.
- Descriptive property `alt` text via `buildSeoPropertyAltText()` and lazy/async decoding via `SafeImage.tsx`.
- Existing SEO & sitemap unit test suite (`src/utils/seo.test.ts`, `src/utils/sitemap.test.ts`): **20 / 20 passed**.
