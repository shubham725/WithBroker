# SEO Fix Priority Matrix (Implementation Queue)

Strictly ordered by **business impact × risk reduction ÷ effort**. All items remain **NOT IMPLEMENTED** in Task 01 (audit only).

---

## Priority Overview

| Order | Issue ID | Severity | Issue Summary | Affected Files | Effort | Regression Risk | Target Task |
|---:|---|---|---|---|---|---|---|
| 1 | `WB-SEO-001` | `P0` | Add missing target locality **Karve Nagar** (`HTTP 404` → `200`, `noindex` until inventory) & sync `CORE_PUNE_TARGET_AREA_SLUGS` | `src/data/seoCatalog.ts` | Small (0.5h) | Low | **TASK 02** |
| 2 | `WB-SEO-004` | `P1` | Replace volatile/fake `lastmod` (`today` on 32/70 URLs) with real timestamps | `api/sitemap.ts:363-410` | Small (1h) | Low | **TASK 02** |
| 3 | `WB-SEO-006` | `P1` | Cap titles (`≤65 chars`) & meta descriptions (`≤160 chars`); strip Google Plus Codes (`GWRJ+955`) & survey numbers | `src/lib/propertyOg.ts:918-931,1083-1097` | Small (1.5h) | Low | **TASK 02** |
| 4 | `WB-SEO-005` | `P1` | Remove `noindex` empty-area links (`lohegaon`, `kalyani-nagar`, `dhanori`) from homepage SSR; link populated hubs & live listings | `index.html:216-223` (+ SSR home injector) | Small (1–2h) | Low | **TASK 02** |
| 5 | `WB-SEO-002` | `P1` | Bound Firestore REST timeouts (`< 6s` worst case), add edge `s-maxage` + `stale-while-revalidate`, structured error logging | `api/property.ts`, `api/roommate.ts`, `api/seo-page.ts`, `api/sitemap.ts`, `vercel.json` | Medium (3–4h) | Low–Med | **TASK 02** |
| 6 | `WB-SEO-003` | `P1` | Populate SSR `extraBodyHtml` on category hubs (live listing links), guides (article body), properties/roommates (full specs + `<img>`), and `/owner-add-property` | `src/lib/propertyOg.ts:1525-1598` | Medium (4–6h) | Low | **TASK 02** |
| 7 | `WB-SEO-007` | `P1` | Fix Consent Mode v2 gating + wire `trackAnalyticsEvent` on property/roommate `wa.me`, `tel:`, owner & roommate submit CTAs; confirm GA4 inside GTM | `index.html:75-80`, `src/lib/analyticsTracker.ts`, `PropertyCard.tsx`, `PropertyDetails.tsx`, `RoommateDetailModal.tsx`, `PostPropertyModal.tsx`, `PostRoommateModal.tsx` | Medium (2–3h) | Low | **TASK 02** |
| 8 | `WB-SEO-010` | `P2` | Remove silent baseline fallback in sitemap (`includeBaselineFallback: true`) | `api/sitemap.ts:573,581-582` | Small (1h) | Low | **TASK 02** |
| 9 | `WB-SEO-008` | `P2` | Optimize `public_roommates` `allow get` rule / missing lookup to avoid extra `3.5s` health check | `firestore.rules:682`, `api/roommate.ts` | Small (1h) | Medium (rules) | **TASK 02/03** |
| 10 | `WB-SEO-012` | `P2` | Standardize Instagram handle (`@with_broker` vs `with_brokers`) across `index.html`, `seoCatalog.ts`, `propertyOg.ts` | `index.html`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts` | Tiny (0.5h) | Low | **TASK 02** |
| 11 | `WB-SEO-013` | `P2` | Add `Disallow: /api/instagram/` in `robots.txt`; normalize `"2b"` locality label; improve generic `alt="Selected room"` | `public/robots.txt`, locality input/record, `src/components/PostRoommateModal.tsx:1000` | Small (1h) | Low | **TASK 02** |
| 12 | `WB-SEO-011` | `P2` | Unify SSR & client JSON-LD builders; create distinct OG cards for hubs/guides (replace 42× repeated fallback); drop hardcoded `1200×630` | `src/lib/propertyOg.ts`, `src/utils/seoMetadata.ts`, `index.html` | Medium (3–4h) | Low | **TASK 03** |
| 13 | `WB-SEO-009` | `P2` | Immutable CDN caching on `/api/property-image/*`; evaluate WebP/AVIF & future object storage; trim initial public JS payload | `api/property-image.ts`, `vite.config.ts` | Med–High (4–8h) | Low–Med | **TASK 03** |
| 14 | `WB-SEO-014` | `P3` | Review commercial Vercel plan vs Hobby ToS & `10s` timeout cap (owner decision — no billing change without approval) | Hosting plan | Decision | Low | Ongoing |

---

## Estimated Total Effort
- **Recommended TASK 02 (Items #1–#11, highest SEO & reliability ROI):** ~**16–22 engineering hours** (~2–3 focused days), zero paid services required.
- **Follow-on TASK 03 (Items #12–#13 + Phase 1 Admin SEO Manager):** ~**12–18 hours**.
