# Task 02 — SEO & Production Reliability Implementation Report

**Platform:** WithBroker Pune (`https://www.withbrokers.in/`)  
**Scope:** Implementation of priority fixes identified in `docs/seo-audit/` (Task 01) without redesigning the application, modifying production database records, deploying code, or introducing paid services.  
**Status:** Implemented locally and verified with automated tests, production build (`vite build`), and TypeScript type check (`tsc --noEmit`). Not yet deployed.

## Summary of Implemented Work

| Audit Ref | Area | What Was Implemented | Primary Files |
|---|---|---|---|
| `WB-SEO-001` | Locality SEO | Added dedicated **Karve Nagar** area hub (`21` total Pune areas), removed `'karve nagar'` from Kothrud `matchKeywords`, added `'karve-nagar'` to Kothrud `nearbySlugs`, and aligned `CORE_PUNE_TARGET_AREA_SLUGS` to include `keshav-nagar`, `kothrud`, and `karve-nagar`. | `src/data/seoCatalog.ts` |
| `WB-SEO-002` | Server Reliability | Enforced a shared `5500ms` total request deadline (`2500ms` per attempt) with bounded retries on transient errors only, structured safe JSON logging, and accurate HTTP `200` / `404` / `503` responses with `Retry-After: 30`. | `src/lib/propertyOg.ts`, `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, `api/property-image.ts` |
| `WB-SEO-003` | SSR Content | Expanded escaped semantic `#root` HTML for homepage, property detail, roommate detail, category hubs, locality pages, rental guides, guides index, and `/owner-add-property` with zero PII leakage. Routed `/` through SSR in `vercel.json`. | `src/lib/propertyOg.ts`, `api/seo-page.ts`, `vercel.json` |
| `WB-SEO-004` | Dynamic Sitemap | Removed fake `today` fallback `<lastmod>` dates (omit `<lastmod>` when unknown; use `STATIC_SEO_LASTMOD` for static/category/legal pages), added real area max-`lastmod` computation, added `X-Sitemap-Cache` header (`live` / `stale-lkg`), and replaced silent baseline fallback during DB outages with verified LKG cache or HTTP `503` + `Retry-After: 30` + `no-store`. | `api/sitemap.ts` |
| `WB-SEO-005` | Internal Linking | Replaced outdated static fallback links to empty `noindex` localities (`lohegaon`, `kalyani-nagar`, `dhanori`) in `index.html` with populated areas (`chandan-nagar`, `mundhwa`, `keshav-nagar`, `kothrud`, `karve-nagar`). Added cross-linking across SSR property, roommate, locality, category, and guide pages. | `index.html`, `src/lib/propertyOg.ts`, `api/property.ts`, `api/roommate.ts` |
| `WB-SEO-006` | Smart Metadata Engine | Created pure Node-safe metadata sanitizer & builder shared by SSR and client hydration. Targets ~50–65 char titles and ~140–160 char descriptions, strips Plus Codes, GPS coordinates, numbered survey/plot references, internal `WB-` IDs, pincodes, and duplicate brand suffixes, and emits matching `RealEstateListing` JSON-LD. Removed inaccurate hardcoded `og:image:width`/`height`. | `src/utils/seoText.ts`, `src/lib/propertyOg.ts`, `src/utils/seoMetadata.ts` |
| `WB-SEO-007` | Consent & Analytics | Enforced strict opt-in (`'unset'` is NOT granted), added Google Consent Mode v2 default `denied` before `GTM-KFV72PMK` in `index.html`, added consent withdrawal clearing (`wb_anon_sid`, `wb_session_utm`, dedup map), bounded dedup Map (`max 50 keys`, `800ms`), PII scrubbing, Firestore-rule-compliant event names, and semantic `window.dataLayer` pushes gated by consent. | `src/utils/analyticsPolicy.ts`, `src/lib/analyticsTracker.ts`, `src/components/PrivacyNoticeBar.tsx`, `index.html`, listing/modal components |
| Additional | Crawl Hygiene & Guards | Blocked `/api/instagram/` in `public/robots.txt` (preserving `/api/property-image/`), rejected malformed locality labels like `"2b"`/`"1a"`/`"b2"` in `propertyLogic.ts` and `ExploreAreasSection.tsx`, and improved numbered descriptive `alt` text in `PostRoommateModal.tsx`. | `public/robots.txt`, `src/utils/propertyLogic.ts`, `src/components/ExploreAreasSection.tsx`, `src/components/PostRoommateModal.tsx` |

## Defect Caught During Verification

During automated testing after initial edits, a regex defect was caught in `src/utils/seoText.ts`: `SURVEY_NUMBER_RE` previously allowed `s\.?` followed by optional whitespace and any letters, which truncated `"Wadgaon Sheri"` to `"Wadgaon"`. The regex was tightened to require explicit numbered tokens (`\d[\d/A-Za-z-]*`) and dot/`no.` after `s`/`sr`, and regression assertions covering `"Wadgaon Sheri"`, `"Somnath Nagar"`, `"Near Symbiosis"`, and `"S.No. 14/2"` were added to `src/utils/seoTask02.test.ts`.

## Verification Summary (Local Only)

- **Automated tests:** `npx --yes tsx --test --test-reporter=spec src/utils/*.test.ts src/lib/*.test.ts` — **194/194 passed** (`0` failed, `0` skipped).
- **Task 02 + SEO + Sitemap subset:** `seo.test.ts`, `seoTask02.test.ts`, `sitemap.test.ts` — **29/29 passed** (`seoTask02.test.ts`: **9/9 passed**).
- **Production build:** `compile_applet` (`vite build`) — **succeeded**.
- **Type check / lint:** `lint_applet` (`tsc --noEmit`) — **succeeded with 0 errors**.

## Protection Confirmations

- `docs/seo-audit/` (all 12 Task 01 files) remains untouched.
- No production database records modified.
- No `firestore.rules` weakened or deployed.
- No paid APIs, Redis, billing, or new npm dependencies introduced.
- Existing branding, purple theme (`#6B1CD4`), Firebase project, Auth, Admin, CRM, property/roommate management, AI Property Import, and Instagram marketing/Reels/Scheduler modules are preserved.
- No deployment, GitHub push, or Google Search Console validation triggered.
- Instagram handle mismatch (`@with_broker` vs `with_brokers`) was NOT altered blindly; see `REMAINING_SEO_ISSUES.md` for manual owner verification.

## Full Task 02 Documentation Index

1. `IMPLEMENTATION_REPORT.md` (this file)
2. `SERVER_RELIABILITY_REPORT.md`
3. `SITEMAP_FIX_REPORT.md`
4. `SSR_CONTENT_REPORT.md`
5. `METADATA_REPORT.md`
6. `INTERNAL_LINKING_REPORT.md`
7. `ANALYTICS_SETUP_GUIDE.md`
8. `TEST_REPORT.md`
9. `DEPLOYMENT_CHECKLIST.md`
10. `ROLLBACK_PLAN.md`
11. `POST_DEPLOYMENT_VERIFICATION.md`
12. `REMAINING_SEO_ISSUES.md`
