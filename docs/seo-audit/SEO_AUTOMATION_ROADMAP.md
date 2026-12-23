# SEO Automation & Admin SEO Manager Roadmap

Planning blueprint for **15 planned Admin SEO Manager capabilities** inside the existing WithBroker Admin Dashboard.  
*Strict Audit-Only Notice: Nothing below has been implemented yet. Zero paid SEO SaaS APIs, zero fake traffic, and zero unofficial indexing hacks are proposed.*

---

## Architecture Principles
- Reuse existing Firebase Auth sole-admin RBAC (`isSoleAdmin()`), existing `api/admin/*` routes, Neon/Firestore storage, and Vercel serverless functions.
- Never store Google OAuth secrets or private keys in client code; use server-side environment variables.
- Respect official API quotas, terms of service, and free-tier ceilings.
- **Important Truth:** No official API guarantees indexing. Google's **Indexing API** is officially restricted strictly to `JobPosting` and `BroadcastEvent` pages — **do NOT use it for real estate rental pages.** Use Search Console URL Inspection (read-only), clean XML sitemaps, and internal linking instead.

---

## 15-Feature Assessment Matrix

| # | Planned Capability | Existing Status | Recommended Architecture | Official API / Free Tier | Ongoing Cost | Limitations & Notes | Complexity |
|---|---|---|---|---|---|---|---|
| 1 | **SEO Overview Dashboard** (clicks, impressions, CTR, avg pos, index counts) | Not built (data exists manually in GSC) | Admin tab calling `/api/admin/seo/overview` backed by cached GSC Search Analytics API responses | Google Search Console API (free, generous quota) | $0 | Requires Google Cloud OAuth/Service Account added as GSC user; 2–3 day data lag | Medium |
| 2 | **Live URL Health Checker** (HTTP status, redirects, canonical, robots, TTFB) | Not built | Server-side low-concurrency batch checker writing snapshots to Firestore/Neon | Internal HTTP fetch (bounded concurrency) | $0 | Must avoid self-DDoS and respect Vercel timeout (`maxDuration` / batch size ≤ 10 URLs) | Low–Medium |
| 3 | **5xx & Soft-404 Alerting** | Partial (errors only in Vercel logs) | Structured error counter per route + optional daily email/CRM alert | Existing backend logs + Resend/SMTP free tier if configured | $0 | Captures app-caught errors; Vercel platform 504s still require Vercel Log Drain / dashboard | Medium |
| 4 | **Sitemap Manager & Preview** (validate live URLs, real `lastmod`, diff vs previous) | Partial (`api/sitemap.ts` generates XML) | Admin viewer displaying exact sitemap breakdown, `lastmod` health, excluded empty areas, and downloadable XML | Internal + GSC `sitemaps.submit` API (free) | $0 | Does not guarantee crawling/indexing | Low |
| 5 | **On-Page Metadata Audit Table** (title/desc lengths, Plus Code detector, duplicates, missing H1) | Not built | Pure shared validator (`src/utils/seoAuditRules.ts`) run against live listings & catalog | None (local/server pure logic) | $0 | Zero external dependency; high ROI | Low |
| 6 | **Bulk Title / Meta Template Editor** (safe length-capped preview before save) | Partial (`propertyOg.ts` uses hardcoded templates) | Admin config doc in Firestore read by shared SSR/client metadata builder with Zod validation | Firestore (within free tier) | $0 | Must keep fallback defaults and run length caps (`≤65` / `≤160`) | Medium |
| 7 | **Locality SEO Readiness Tracker** (top 10 Pune areas: inventory count, index status, gaps) | Partial (`seoCatalog.ts` exists) | Admin matrix crossing `PUNE_SEO_AREAS` with live Firestore active counts | Firestore | $0 | Prevents accidental doorway pages by locking `index` toggle until `≥1` live listing | Low |
| 8 | **Broken Internal Link & Orphan Page Scanner** | Not built | Scheduled/manual crawl of SSR HTML across sitemap URLs flagging links to `noindex`/`404` and orphan pages | Internal low-concurrency crawler | $0 | Keep bounded to <100–300 URLs per run inside serverless timeout | Medium |
| 9 | **Schema / JSON-LD Parity Validator** | Not built | Check SSR JSON-LD types, required fields (`name`, `url`, `offers.price`), and duplicate `@id` | Internal parser (no external API) | $0 | Cannot replace Google Rich Results Test for official eligibility | Low–Medium |
| 10 | **GSC URL Inspection Queue** (check indexing verdict on priority URLs) | Not built | Server-side queue respecting GSC URL Inspection API limits | GSC URL Inspection API (**2,000 req/day/property**, free) | $0 | Read-only inspection; cannot force-index pages | Medium |
| 11 | **Content & Guide Editor with SEO Checklist** (SSR body sections, FAQs, internal links) | Partial (7 hardcoded guides in `seoCatalog.ts`) | Admin editor saving verified structured Markdown/blocks to Firestore rendered via SSR | Firestore | $0 | Sanitize HTML rigorously (XSS-safe); require human editorial review | High |
| 12 | **Expired/Rented Property Redirect & Lifecycle Helper** | Partial (properties can be marked `'Rented'`) | Rule engine: `'Rented'` → keep `200` with similar-locality links (or soft `noindex` after N days); deleted → `404`/`410` | Internal Firestore logic | $0 | Avoid mass `301` redirects to homepage (Google treats as soft-404) | Low–Medium |
| 13 | **Organic Conversion Attribution Panel** (SEO landing page → WhatsApp / call / enquiry / owner lead) | Partial (`analyticsTracker.ts` + Instagram CRM attribution exist) | Reuse existing UTM/session attribution pattern for `organic` search referrer (`google.*`, `bing.*`) + new CTA events | GA4 Data API (free tier) + existing Firestore/Neon leads | $0 | First-party attribution respects consent opt-out; no PII exported | Medium |
| 14 | **Automated Weekly SEO Digest** (new 404s, title overflows, newly unlocked localities, lead counts) | Not built | Reuse existing Task 09 scheduling pattern (GitHub Actions free cron or Vercel Cron within limits) | GitHub Actions free tier (public/private allowance) | $0 | Note GitHub cron delays (not minute-accurate) and Vercel Hobby daily cron limit | Medium |
| 15 | **Core Web Vitals Snapshot Tracker** (LCP, INP, CLS trends) | Not built | Admin button / weekly fetch using PageSpeed Insights API on 5 key templates (home, area, property, roommate, guide) | Google PageSpeed Insights API (free, key recommended) | $0 | Lab scores fluctuate; prioritize real CrUX field data once traffic volume qualifies | Low–Medium |

---

## Recommended Rollout Sequence
- **Phase 1 (Zero External Credentials, Task 02–03):** Features `#5` (Metadata Audit Table), `#7` (Locality Readiness Tracker), `#4` (Sitemap Preview), `#12` (Lifecycle Helper).
- **Phase 2 (Low-Cost Measurement, Task 04):** Connect GSC + GA4 Data API securely (`#1`, `#10`, `#13`, `#15`).
- **Phase 3 (Content & Ongoing QA, Task 05):** Features `#2`, `#3`, `#8`, `#9`, `#11`, `#14`.
