# Advanced SSR Content Report (`WB-SEO-003`)

**Primary files:** `src/lib/propertyOg.ts`, `api/seo-page.ts`, `api/property.ts`, `api/roommate.ts`, `vercel.json`

## Why This Matters

Crawlers and link-preview bots read the initial server-rendered HTML before JavaScript executes. Task 02 expands the escaped visible `#root` HTML returned for every major public route while keeping zero PII (no private phone numbers, emails, exact street/flat numbers, or internal notes) in SSR output.

## Homepage SSR Routing Change

Updated `vercel.json` to rewrite `"/"` from `"/index.html"` to `"/api/seo-page?path=/"`, enabling the homepage to render live active rental flats, populated Pune localities, and active roommate listings in the initial HTML payload.

## Route-by-Route SSR Enhancements

| Route Type | Visible `#root` HTML Content Rendered Server-Side |
|---|---|
| `/` (Homepage) | Hero overview, **Active Rental Flats in Pune** (live inventory cards/links), **Popular Pune Localities with Live Flats** (only populated areas), active roommate links, and navigation to guides and free owner listing. |
| `/property/:code` | Breadcrumb (Home → Flats in Pune → Matched Area → Property), `<h1>` clean title + locality, concise summary, primary image with clean `alt` (no inaccurate hardcoded `og:image:width`/`height`), Property Highlights list (`Monthly Rent`, `Security Deposit`, `Brokerage`, `Property Type`, `Furnishing`, `Locality`, `Status`, optional `Available From`, `Suitable For`, `Parking`), sanitized About section, Facilities & Amenities, Similar Rental Flats in Pune (`relatedProperties`), and footer links to locality/category/owner pages. |
| `/roommate/:code` | Breadcrumb, clean `<h1>`, summary, image with descriptive `alt`, vacancy details, and similar active roommate links (`relatedRoommates`). |
| `/flats-for-rent-in-<area>-pune` & `/roommates-in-<area>-pune` | Area introduction, live matching listings, category filter links, nearby populated areas, FAQs, and owner CTA links. |
| Category hubs (e.g. `/1bhk-flats-for-rent-in-pune`, `/roommates-in-pune`) | Live matched inventory list, populated area cross-links, editorial overview, and FAQs. |
| `/guides` & `/guides/<slug>` | Full guide `sections` (headings, paragraphs, bullets), read time, `updatedAt` date, matching live listings, related Pune area links, and category links. |
| `/owner-add-property` | **How Free Property Listing Works** steps, owner benefits, **Owner Submission FAQ**, and clear navigation. |

## Security & XSS Safety

- Every dynamic field injected into SSR attributes and text nodes passes through `escapeHtmlAttr()`.
- JSON-LD strings pass through `safeJsonLd()`.
- Test `Task 02: SSR #root HTML enriches property, roommate, category, guide, owner form, and homepage while escaping XSS` verified raw script injection payloads are escaped safely and never appear as executable `<script>` tags in `#root`.

## Scope Verification

- **Verified locally:** SSR injector output tested across all route families in `src/utils/seo.test.ts` and `src/utils/seoTask02.test.ts`.
- **Not yet verified:** Live production HTML response on `https://www.withbrokers.in/` (requires deployment and `curl` verification per `POST_DEPLOYMENT_VERIFICATION.md`).
