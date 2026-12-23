# Smart Internal Linking Report (`WB-SEO-005`)

**Primary files:** `index.html`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts`, `api/property.ts`, `api/roommate.ts`

## Issues Fixed

1. **Outdated homepage static fallback links:** `index.html` previously linked to empty `noindex` localities (`lohegaon`, `kalyani-nagar`, `dhanori`). Replaced with populated priority localities: `chandan-nagar`, `mundhwa`, `keshav-nagar`, `kothrud`, and `karve-nagar` alongside existing populated core areas.
2. **Karve Nagar / Kothrud cannibalization (`WB-SEO-001`):** Added dedicated `karve-nagar` hub (21 total Pune areas), removed `'karve nagar'` from Kothrud's `matchKeywords`, added `'karve-nagar'` to Kothrud's `nearbySlugs`, and added `'keshav-nagar'`, `'kothrud'`, and `'karve-nagar'` to `CORE_PUNE_TARGET_AREA_SLUGS`.
3. **Orphaned listing & guide pages:** Added structured contextual cross-links in SSR `#root` HTML across all key page types.

## Internal Linking Graph Implemented

| Source Page | Outbound Contextual Links Added / Verified |
|---|---|
| Homepage (`/`) | Live active flats (`/property/:code`), populated Pune locality hubs (`/flats-for-rent-in-<slug>-pune`), active roommate listings (`/roommate/:code`), category hubs, `/guides`, `/owner-add-property`. |
| Property detail (`/property/:code`) | Breadcrumb to matched Pune area hub, up to 4 similar active flats (`relatedProperties`, locality-sorted in `api/property.ts`), "More flats in `<Area>`", `/flats-for-rent-in-pune`, `/roommates-in-pune`, `/owner-add-property`, `/contact`. |
| Roommate detail (`/roommate/:code`) | Breadcrumb to `/roommates-in-pune` and matched area hub, similar active roommate vacancies (`relatedRoommates`, locality-sorted in `api/roommate.ts`), and navigation back to rental hubs. |
| Locality pages | Matching active properties & roommates, category hubs, nearby populated areas (`nearbySlugs`), and `/owner-add-property` CTA. |
| Category hubs | Live matched properties/roommates and populated area links (avoiding links to empty `noindex` areas). |
| Guides (`/guides` & `/guides/<slug>`) | Matching active listings, `relatedAreaSlugs` links, and `relatedCategoryPaths` links. |
| Owner form (`/owner-add-property`) | Links to live Pune flat hubs, roommate hubs, guides, and contact channels. |

## Verification Note

- Verified in `src/utils/seo.test.ts` and `src/utils/seoTask02.test.ts` that `karve-nagar` matches Karve Nagar listings and does **not** collide with `kothrud`.
- Verified `CORE_PUNE_TARGET_AREA_SLUGS` includes all required priority localities (`wadgaon-sheri`, `viman-nagar`, `kharadi`, `chandan-nagar`, `lohegaon`, `mundhwa`, `keshav-nagar`, `kalyani-nagar`, `koregaon-park`, `dhanori`, `hadapsar`, `kothrud`, `karve-nagar`, `hinjewadi`, `wakad`).
- Area matching in both `propertyMatchesSeoArea()` and `roommateMatchesSeoArea()` now safely handles optional/missing `localitySlug`.
