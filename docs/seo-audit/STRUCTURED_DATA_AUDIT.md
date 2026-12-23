# Structured Data, OpenGraph & Social Metadata Audit

**Scope:** Live SSR JSON-LD schema types across all 70 sitemap URLs (`https://www.withbrokers.in/`), plus code comparison between SSR (`src/lib/propertyOg.ts`, `index.html`) and client hydration (`src/utils/seoMetadata.ts`).

---

## 1. Live SSR JSON-LD Schema Distribution (70 Sitemap URLs)

| Schema Stack | URL Count | Page Types |
|---|---:|---|
| `Organization \| WebSite \| RealEstateListing \| BreadcrumbList` | 28 | Active Property Listings |
| `Organization \| WebSite \| CollectionPage \| BreadcrumbList \| FAQPage` | 22 | Category & Area Hubs |
| `Organization \| WebSite \| Article \| BreadcrumbList \| FAQPage` | 7 | Guide Articles |
| `Organization \| WebSite \| WebPage \| BreadcrumbList` | 4 | Static Pages |
| `Organization \| WebSite \| Accommodation \| BreadcrumbList` | 4 | Active Roommate Listings |
| `Organization \| WebSite \| FAQPage` | 1 | Homepage (`/`) |
| `Organization \| WebSite \| AboutPage \| BreadcrumbList` | 1 | `/about` |
| `Organization \| WebSite \| ContactPage \| BreadcrumbList` | 1 | `/contact` |
| `Organization \| WebSite \| WebPage \| BreadcrumbList \| FAQPage` | 1 | `/faq` |
| `Organization \| WebSite \| CollectionPage \| BreadcrumbList` | 1 | `/guides` |

**Positive Finding:** Zero fake `AggregateRating`, `Review`, or inflated pricing claims were detected anywhere in the schema output.

---

## 2. Confirmed Issues & Discrepancies

### `WB-SEO-011` — SSR vs Client Schema Parity Mismatch
- **Homepage:** Static `index.html` emits `Organization | WebSite | FAQPage`; client `buildClientPageMetadata()` (`src/utils/seoMetadata.ts`) emits `WebApplication` and drops `FAQPage`.
- **Property Pages:** SSR (`src/lib/propertyOg.ts`) emits `RealEstateListing` wrapping `Apartment`; client emits bare `Apartment` and drops `RealEstateListing`.
- **Risk:** Search engines rendering JS may observe shifting entity types between initial HTML and hydrated DOM.
- **Fix:** Extract a single shared JSON-LD builder used by both SSR handlers and client metadata hydration.

### `WB-SEO-011` — Hardcoded `og:image:width` / `og:image:height` & Repeated Default Image
- `og:image:width` and `og:image:height` are hardcoded to `1200×630` even for portrait/small property photos (`16–45 KB` JPEGs).
- **OG Image Origins across 70 Sitemap URLs:**
  - `https://www.withbrokers.in/assets/properties/flat-1/photo-1.jpeg`: **42 URLs (60%)**
  - `/api/property-image/*` (Base64 Firestore proxy): **22 URLs (31.4%)**
  - Unique static `/assets/properties/flat-*/photo-*.jpeg?v=...`: **5 URLs**
  - Unique `/assets/aistudio/*.jpg`: **1 URL**
- **Fix:** Generate clean branded OG cards per hub/guide/area (using real platform branding, not generic filler), and omit hardcoded dimensions when actual image width/height are unknown.

### `WB-SEO-012` — `Organization.sameAs` Instagram Handle Mismatch
- `index.html:123,175,234`, `src/data/seoCatalog.ts`, and `src/lib/propertyOg.ts` link to `https://www.instagram.com/with_broker/`, whereas Instagram OAuth config (`INSTAGRAM_ALLOWED_USERNAME`) uses `with_brokers`. Reconcile to the single active public account.

### `WB-SEO-006` — Title & Meta Description Overflow (Impacts OpenGraph & SERP)
- **46 / 70** sitemap titles > `65 chars` (max `152 chars` on `/property/WB-434904`).
- **50 / 70** sitemap meta descriptions > `165 chars` (max `240 chars` on 5 listings including `WB-426561` with exposed Plus Code `GWRJ+955`).
- Also `/guides/best-areas-to-rent-a-flat-in-pune` has an `89-char` title.

### Missing `ItemList` on Collection Hubs
- `CollectionPage` on locality and category hubs currently lists no `ItemList` referencing the live properties shown on the page. Adding real active listing URLs in `ItemList` (and matching SSR `<a>` links) strengthens structured discovery.

---

## 3. Rich Results Expectation Check (Honest Guidance)
- **FAQPage Rich Results:** Google restricted FAQ rich results primarily to authoritative government and health websites (since August 2023). Keeping valid `FAQPage` markup is harmless and helpful for entity understanding / AI search parsers, **but should not be expected to trigger FAQ dropdowns in Google SERPs**.
- **RealEstateListing / Apartment / Accommodation:** Valid Schema.org vocabulary useful for entity clarity and social/AI comprehension, though Google does not display classic star/price rich snippets for standard residential rental listings.
- **BreadcrumbList:** Eligible for clean breadcrumb trails in Google search results.

---

## 4. Verification Method
After Task 02 unifies metadata generation:
1. Validate representative URLs (home, 1 area, 1 category, 1 property, 1 roommate, 1 guide) in Google Rich Results Test and Schema Markup Validator.
2. Verify zero parity drift between SSR HTML JSON-LD and post-hydration DOM JSON-LD.
