# Indexing, Crawlability & Canonical Audit

**Historical GSC Page Indexing (Dec 18, 2026):**
- **Server error (5xx):** 52 pages (validation started; 0 active on Dec 22 crawl)
- **Discovered — currently not indexed:** 54 pages
- **Excluded by `noindex` tag:** 1 page
- **Duplicate canonical / Redirect / Crawled not indexed:** 0 pages

---

## 1. Live Crawl Breakdown by Indexability (Dec 22, 2026)

| Category | Count | HTTP Status | Meta Robots | `X-Robots-Tag` | Canonical Behavior |
|---|---:|---|---|---|---|
| Sitemap URLs | 70 | `70× 200` | `index, follow, max-image-preview:large` | None | Self-referencing exact match (`0` mismatches) |
| Canonical Redirect Variants | 8 | `8× 308 → 200` | `index, follow` (target) | None | Target canonical |
| Empty Priority Localities | 5 | `5× 200` | `noindex, follow` | None | Self-referencing (excluded from sitemap) |
| Secondary Locality Variants | 2 | `2× 200` | `noindex, follow` | None | Self-referencing (excluded from sitemap) |
| Utility/Filter Routes | 4 | `4× 200` | `noindex, follow` | None | Canonicalized to parent hub (`/flats-for-rent-in-pune` or `/roommates-in-pune`) |
| Missing/Non-existent Routes | 3 | `3× 404` | `noindex, nofollow` | `noindex, nofollow` | Empty (no soft-404) |
| Missing Target Locality (`karve-nagar`) | 1 | `1× 404` | `noindex, nofollow` | `noindex, nofollow` | Empty (**Issue `WB-SEO-001`**) |

### Tested `noindex, follow` Routes (Intentional — Not Errors)
- Empty primary localities (`0` live listings): `/flats-for-rent-in-lohegaon-pune`, `/flats-for-rent-in-kalyani-nagar-pune`, `/flats-for-rent-in-dhanori-pune`, `/flats-for-rent-in-hinjewadi-pune`, `/flats-for-rent-in-wakad-pune`.
- Secondary variants: `/rooms-for-rent-in-wadgaon-sheri-pune`, `/shared-room-in-wadgaon-sheri-pune`.
- Utility routes: `/flats?locality=Kharadi&type=2BHK`, `/flats`, `/areas`, `/roommates`.

*Note: Having `noindex, follow` on empty localities and filter URLs is **good SEO hygiene** because it prevents thin-content index bloat while letting link equity flow.*

---

## 2. Why 54 Pages Are "Discovered — Currently Not Indexed"

Google typically places pages in *Discovered — currently not indexed* when it knows a URL exists (via sitemap or links) but defers crawling or indexing due to crawl budget, perceived value, or site reliability. Confirmed contributing factors:

1. **Prior 5xx Outage (52 pages):** Google dramatically throttles crawling after repeated 5xx responses, delaying discovery/indexing across the entire domain.
2. **Thin Server-Side HTML (`WB-SEO-003`):**
   - Property pages: `421–750` chars plain text (median `513`) — missing deposit, brokerage, facilities, full description, and image tags in SSR `#root`.
   - Roommate pages: `447–471` chars plain text.
   - Guides: `528–933` chars (`extraBodyHtml` empty — missing article body!).
   - Category hubs: `810–1,258` chars (`extraBodyHtml` empty — missing live listings!).
   - `/owner-add-property`: `269` chars.
3. **Volatile `lastmod` (`WB-SEO-004`):** `32 / 70` URLs claim modification "today" (`2026-12-23`), weakening Google's ability to prioritize genuinely fresh pages.
4. **Homepage SSR Crawl Depth & Mixed Signals (`WB-SEO-005`):**
   - Homepage static `#root` links to 3 `noindex` empty localities (`lohegaon`, `kalyani-nagar`, `dhanori`).
   - Homepage SSR does **not** link directly to active property listings or all populated area pages (`chandan-nagar`, `keshav-nagar`, `kothrud`, `mundhwa`, `roommates-in-wakad-pune`).
5. **Domain Age & Authority:** 55 clicks / 216 impressions over 3 months indicates a young site still building external trust and consistent local backlinks.

---

## 3. Redirect Chain Verification

All 8 tested legacy/alias URLs resolved in **exactly 1 hop (`308 → 200`)** with zero redirect loops or chains:
- `https://withbrokers.in/` → `https://www.withbrokers.in/`
- `http://www.withbrokers.in/` → `https://www.withbrokers.in/`
- `https://www.withbrokers.in/index.html` → `https://www.withbrokers.in/`
- `/about-us` → `/about`
- `/contact-us` → `/contact`
- `/faqs` → `/faq`
- `/owner-form` → `/owner-add-property`
- `/flats-for-rent-in-pune/` → `/flats-for-rent-in-pune`

---

## 4. `robots.txt` Review (`public/robots.txt`)

- **Allowed:** `/` and `/api/property-image/` (does **not** block CSS, JS, or images — good!).
- **Disallowed:** `/admin`, `/api/admin/`, `/api/crm/`, `/api/webhooks/`, `/api/submissions`, `/api/properties`, `/api/photos/`, `/my-roommates`.
- **Sitemap directive:** `Sitemap: https://www.withbrokers.in/sitemap.xml`.
- **Minor Gap (`WB-SEO-013`):** Add `Disallow: /api/instagram/` so crawlers never probe Instagram API routes (even though they return `401`/`404`).

---

## 5. Recommended Action Plan (No Guaranteed Indexing Claims)
1. Stabilize SSR reliability (`WB-SEO-002`) and let GSC 5xx validation complete.
2. Enrich SSR HTML on properties, roommates, categories, and guides (`WB-SEO-003`).
3. Replace fake `lastmod` timestamps (`WB-SEO-004`).
4. Update homepage SSR links to point only to populated, indexable hubs and active featured properties (`WB-SEO-005`).
5. Earn authentic local Pune mentions/citations and keep listing inventory fresh (no mass submissions or artificial indexing tricks).
