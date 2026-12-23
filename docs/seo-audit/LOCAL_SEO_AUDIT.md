# Local SEO Audit — Pune Target Localities

**Business:** WithBroker — Pune rental property & roommate discovery platform  
**Target Market:** 10 priority Pune localities for organic tenant, roommate, and property owner demand.

---

## 1. Target 10 Pune Locality Matrix (Live Dec 22, 2026)

| # | Locality | Target URL | Live HTTP | Robots | In Sitemap? | In `CORE_PUNE_TARGET_AREA_SLUGS`? | Status / Action |
|---|---|---|---:|---|---|---|---|
| 1 | Wadgaon Sheri | `/flats-for-rent-in-wadgaon-sheri-pune` | `200` | `index, follow` | Yes | Yes | Healthy (also has `roommates-in-wadgaon-sheri-pune` in sitemap) |
| 2 | Viman Nagar | `/flats-for-rent-in-viman-nagar-pune` | `200` | `index, follow` | Yes | Yes | Healthy |
| 3 | Kharadi | `/flats-for-rent-in-kharadi-pune` | `200` | `index, follow` | Yes | Yes | Healthy |
| 4 | Chandan Nagar | `/flats-for-rent-in-chandan-nagar-pune` | `200` | `index, follow` | Yes | **No** | Add to core slug list & homepage SSR |
| 5 | Lohegaon | `/flats-for-rent-in-lohegaon-pune` | `200` | `noindex, follow` | No (0 listings) | Yes | Remove link from homepage SSR until inventory added |
| 6 | Mundhwa | `/flats-for-rent-in-mundhwa-pune` | `200` | `index, follow` | Yes | **No** | Add to core slug list & homepage SSR |
| 7 | Hadapsar | `/flats-for-rent-in-hadapsar-pune` | `200` | `index, follow` | Yes | Yes | Healthy |
| 8 | **Karve Nagar** | `/flats-for-rent-in-karve-nagar-pune` | **`404`** | `noindex, nofollow` | No | **No** | **`WB-SEO-001` (P0):** Missing from `PUNE_SEO_AREAS`! |
| 9 | Hinjewadi | `/flats-for-rent-in-hinjewadi-pune` | `200` | `noindex, follow` | No (0 listings) | **No** | Add to core slug list; acquire verified IT-park listings |
| 10 | Wakad | `/flats-for-rent-in-wakad-pune` | `200` | `noindex, follow` | No (flats=0) | **No** | `roommates-in-wakad-pune` IS live & indexed! Add flats inventory |

### Additional Live Populated Non-Top-10 Areas (In Sitemap)
- `/flats-for-rent-in-keshav-nagar-pune` (`200`, `index, follow`) + `/roommates-in-keshav-nagar-pune`
- `/flats-for-rent-in-koregaon-park-pune` (`200`, `index, follow`)
- `/flats-for-rent-in-kothrud-pune` (`200`, `index, follow`)

*Also `kalyani-nagar` and `dhanori` returned `200 noindex, follow` (0 listings) yet are still linked from homepage SSR (`index.html:216-223`, `WB-SEO-005`).*

---

## 2. Local Data & Entity Findings

1. **Missing Target Locality — Karve Nagar (`WB-SEO-001`):** Completely absent from `src/data/seoCatalog.ts`, causing a live `404` on `/flats-for-rent-in-karve-nagar-pune`. Karve Nagar is a strong student + family rental market near Kothrud and Warje.
2. **Garbage Locality Label Observed (`WB-SEO-013`):** An earlier UI check spotted a live Explore Areas card rendered as `"2b"` (`1 Available`) due to unnormalized user-submitted locality text. Normalize locality inputs against an approved Pune locality enum/alias map.
3. **Google Plus Code & Survey Numbers in Snippets (`WB-SEO-006`):** Property `WB-426561` displays `GWRJ+955` in its meta description, and `WB-434904` emits a `152`-character title with survey numbers and full street text. Strip Plus Codes/survey numbers and extract clean `Society + Locality + Pune` labels.
4. **Instagram Handle Mismatch (`WB-SEO-012`):** `sameAs` links point to `@with_broker`, while OAuth config uses `with_brokers`. Reconcile to the single live public profile.
5. **No Duplicate Doorway Risk Observed:** Empty areas correctly serve `noindex, follow`, and secondary keyword variants (`/rooms-for-rent-in-wadgaon-sheri-pune`, `/shared-room-in-wadgaon-sheri-pune`) are `noindex, follow` until unique depth exists.

---

## 3. High-Value Local SEO Opportunities (Zero Paid Ads)
- **Locality × BHK hubs only when inventory ≥ 3:** Do NOT mass-generate empty pages. Create `/1bhk-flats-for-rent-in-kharadi-pune` or `/2bhk-flats-for-rent-in-viman-nagar-pune` only once real listings exist.
- **Unique factual locality snapshots:** Add genuine transit corridors, IT parks (EON, Magarpatta, Hinjewadi Phase 1–3, World Trade Center), colleges (Symbiosis Viman Nagar, Cummins Karve Nagar), and typical rent bands derived strictly from WithBroker's own live listings (never fabricated averages).
- **Google Business Profile (Free):** Claim/optimize a Pune service-area profile linking to `https://www.withbrokers.in/`, using verified NAP details, real platform screenshots, and honest tenant/owner reviews.
- **Owner Acquisition Loop:** Every verified new listing in Lohegaon, Hinjewadi, Wakad, or Karve Nagar automatically unlocks an indexable area hub in `api/sitemap.ts`.
