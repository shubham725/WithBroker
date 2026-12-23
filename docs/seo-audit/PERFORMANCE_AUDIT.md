# Performance, Core Web Vitals & Asset Audit

*Note: Real Lighthouse / CrUX field metrics were NOT executed in this audit (no Chrome Lighthouse / GSC CrUX API access). All numbers below are real measured HTTP TTFB timings from our Dec 22, 2026 live crawl and previously compiled Vite bundle outputs.*

---

## 1. Live Server Response Timings (TTFB / Total Fetch `ms`)

**70 Sitemap URLs (sequential crawl, Dec 22, 2026):**
- **Min:** `90 ms`
- **Median:** `283 ms`
- **P95:** `697 ms`
- **Max:** `2,389 ms`

**Slowest Live Endpoints Observed:**

| URL | Status | Elapsed (`ms`) | Likely Cause |
|---|---:|---:|---|
| `/api/property-image/photo-1796626456267-20ab54f864044fa1` | `200` | `2,523` | Cold serverless start + Firestore Base64 decode |
| `/roommate/WB-RM-1001` | `200` | `2,389` | Cold start + Firestore REST lookup |
| `/sitemap.xml` | `200` | `2,315` | Full Firestore collection read (no warm cache) |
| `/property/WB-1001` | `200` | `2,106` | Cold start + Firestore REST lookup |
| `/property/WB-999999-DOES-NOT-EXIST` | `404` | `1,924` | Missing doc triggers `verifyPublicCollectionHealthy` |
| `/flats-for-rent-in-chandan-nagar-pune` | `200` | `1,789` | Cold start + area query |
| `/roommate/WB-RM-999999-DOES-NOT-EXIST` | `404` | `1,574` | `firestore.rules:682` 403 → extra health check |

**CDN Cache Hits (Simulated Googlebot UA spot-checks):**
- `/roommate/WB-RM-1001`: `12 ms`
- `/guides/how-to-find-a-flat-for-rent-in-pune`: `21 ms`
- `/property/WB-889909`: `34 ms`
*This confirms Vercel edge caching works well when warm; the problem is cold starts and uncached/missing-doc double round-trips.*

---

## 2. JavaScript & CSS Bundle Observations (Prior Production Vite Build)

*(Note: `dist/assets/` is not present on disk in this audit-only turn; values below reflect the prior verified production build from this repository.)*
- `index-*.js`: ~`1.4 MB`
- `vendor-firebase-*.js`: ~`1.4 MB`
- `vendor-react-*.js`: ~`536 KB`
- `index-*.css`: ~`145 KB`
- Lazy-loaded chunks (good!): `AdminDashboard-*.js` (~`872 KB`), `CrmInstagramReelsStudio-*.js` (~`589 KB`), `vendor-icons-*.js` (~`77 KB`), `CrmInstagramAnalytics-*.js` (~`66 KB`), `CrmInstagramCalendar-*.js` (~`62 KB`).

**Key Risk (Suspected INP / LCP Impact on Mid-Range Android Mobile):**
- Initial public visitor downloads heavy app + Firebase bundles (`~3.3 MB` uncompressed) even to read a static guide or listing page.
- Splitting non-critical public routes, Leaflet/map libraries, and Firebase Auth/Firestore init where unnecessary can materially improve mobile LCP and INP.

---

## 3. Image Delivery Audit (`WB-SEO-009`)
- **22 / 70** sitemap URLs reference `/api/property-image/*` serverless Base64 proxy for `og:image`.
- Sampled 5 proxy images: all returned `200 image/jpeg`, `16–45 KB`, `786–2,523 ms`.
- Positive: `SafeImage.tsx:89-90` already applies `loading={eager ? 'eager' : 'lazy'}` and `decoding="async"`.
- Gap: No WebP/AVIF negotiation, no `srcSet` responsive widths, and `PostRoommateModal.tsx:1000` uses a raw `<img>` with generic `alt="Selected room"`.
- Gap: Primary hero/LCP image on property detail and listing cards should ensure `eager` + `fetchPriority="high"` while below-the-fold cards stay lazy.

---

## 4. Recommended Performance Upgrades (Task 02+)
1. Add immutable caching headers on versioned `/api/property-image/*` responses (`Cache-Control: public, max-age=31536000, immutable`).
2. Add short-TTL `s-maxage` + `stale-while-revalidate` on SSR HTML & `/sitemap.xml` so cold bursts stay fast.
3. Audit Vite `manualChunks` and defer Firebase Auth initialization for anonymous read-only SEO/guide visitors.
4. Measure actual **Lighthouse Mobile** + **Web Vitals (LCP, INP, CLS)** in Chrome / PageSpeed Insights after Task 02 changes.
5. Long-term zero/low-cost image CDN option: migrate Firestore Base64 photos to object storage (only after verifying zero-billing requirements and user approval).
