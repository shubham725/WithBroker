# XML Sitemap Audit

**Endpoint:** `https://www.withbrokers.in/sitemap.xml`  
**Source File:** `api/sitemap.ts`  
**Live Fetch (Dec 22, 2026):** HTTP `200`, `12,828 bytes`, `2,315 ms` cold response time, **70 URLs**.

---

## 1. URL Composition (70 Total)

| Page Type | Count | Example |
|---|---:|---|
| Homepage | 1 | `/` |
| Static Info / Legal / Owner Form | 7 | `/about`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, `/data-deletion`, `/owner-add-property` |
| Category Hubs | 10 | `/flats-for-rent-in-pune`, `/1bhk-flats-for-rent-in-pune`, `/2bhk-flats-for-rent-in-pune`, `/rooms-for-rent-in-pune`, `/roommates-in-pune`, `/shared-rooms-in-pune`, `/shared-accommodation-in-pune`, `/room-partner-in-pune`, `/list-your-property-in-pune`, `/post-roommate-requirement-pune` |
| Populated Area — Flats | 9 | `chandan-nagar`, `hadapsar`, `keshav-nagar`, `kharadi`, `koregaon-park`, `kothrud`, `mundhwa`, `viman-nagar`, `wadgaon-sheri` |
| Populated Area — Roommates | 3 | `keshav-nagar`, `wadgaon-sheri`, `wakad` |
| Guides Hub | 1 | `/guides` |
| Guide Articles | 7 | `/guides/*` |
| Active Property Listings | 28 | `/property/WB-*` |
| Active Roommate Listings | 4 | `/roommate/WB-RM-*` |
| **Total** | **70** | — |

---

## 2. Health Validation Summary

| Check | Result |
|---|---|
| All sitemap URLs return HTTP `200` | **PASS (70 / 70)** |
| Zero `noindex` URLs in sitemap | **PASS (0 / 70)** |
| Zero redirected URLs in sitemap | **PASS (0 / 70)** |
| Zero canonical mismatches | **PASS (0 / 70)** |
| Zero duplicate URLs / titles / descriptions | **PASS (0 / 70)** |
| Accurate `<lastmod>` dates | **FAIL — `32 / 70` use dynamic today (`2026-12-23`) (`WB-SEO-004`)** |
| Resilient outage handling | **FAIL — `includeBaselineFallback: true` silently shrinks sitemap (`WB-SEO-010`)** |
| Response speed | **WARN — `2,315 ms` cold fetch (`WB-SEO-002`)** |

---

## 3. `<lastmod>` Distribution Analysis (`WB-SEO-004`)

| `<lastmod>` Date | URL Count | Assessment |
|---|---:|---|
| `2026-12-23` (dynamic "today" UTC) | **32** | **Volatile/inaccurate** — includes `/about`, `/contact`, `/faq`, `/privacy-policy`, `/terms`, `/data-deletion`, `/owner-add-property`, all 10 category hubs, all 12 populated area pages, `/guides`, `/roommate/WB-RM-1001` |
| `2026-11-25` to `2026-12-19` | **38** | Realistic per-listing/guide dates (spread across 14 distinct dates) |

Google Search Console documentation states that `<lastmod>` is only used when consistently and verifiably accurate. Stamping 45.7% of the sitemap with today's date signals low reliability and causes Google to ignore `<lastmod>`.

---

## 4. Pagination & Scalability Note
`api/sitemap.ts` fetches Firestore `public_properties` with `limit: 500` and no pagination cursor. Not currently hitting the limit (28 active listings), but once total listings approach 500, newer/older listings would silently drop from the sitemap.

---

## 5. Recommended Fixes
1. Replace dynamic `today` fallback in `api/sitemap.ts:363-410` with real static release dates (for info/legal/guide pages) and `max(listing.updatedAt)` (for hubs/area pages).
2. Remove silent baseline fallback (`includeBaselineFallback: true`, `includeBaselineRoommates: true`); serve cached last-known-good XML or return `503` on Firestore failure.
3. Add pagination above 500 Firestore documents when inventory scales.
4. Set appropriate `s-maxage` caching to bring sitemap TTFB down from `2,315 ms` toward `< 150 ms` on cache hits.
5. Re-submit `/sitemap.xml` in GSC only after Task 02 deploys these fixes.
