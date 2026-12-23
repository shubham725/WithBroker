# Remaining SEO Issues & Recommended Task 03 Actions

This file explicitly documents items that could **not** (or should **not**) be resolved automatically in Task 02 without owner verification, external dashboard access, or production deployment.

## High-Priority Owner / Manual Verifications

1. **Instagram Handle Mismatch (`@with_broker` vs. `@with_brokers`) — Action Required**
   - Older SEO metadata and static pages (`index.html`, `src/data/properties.ts`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts`) reference `@with_broker` (`https://www.instagram.com/with_broker/`).
   - Instagram OAuth, publishing, scheduler, and analytics code (`src/lib/instagramScheduler.ts`, `src/lib/instagramAnalytics.ts`, `src/lib/r2Storage.test.ts`, `src/lib/instagramScheduler.test.ts`) default/expect `INSTAGRAM_ALLOWED_USERNAME = 'with_brokers'`.
   - External unauthenticated HTTP checks returned a `302` login wall for both handles. **We did NOT alter the SEO links blindly.** Once the owner confirms the live canonical handle, update whichever side is outdated so `sameAs` schema, contact page, and Instagram module match identically.

2. **Vercel Fluid Compute & Serverless Duration Verification**
   - `vercel.json` does not specify a `fluid` configuration key. Confirm in Vercel Dashboard → Settings → Functions that Fluid Compute and timeout limits comfortably exceed the `5500ms` SSR deadline.

3. **`public_roommates` Security Rule Audit (`firestore.rules:681`)**
   - `firestore.rules` was intentionally left untouched and undeployed in Task 02. Manually audit `match /public_roommates/{listingId}` (and its query/read constraints for unauthenticated REST SSR reads) to confirm no rule-evaluation bottlenecks or unintended denials remain.

4. **Google Tag Manager Container (`GTM-KFV72PMK`) Tag Setup**
   - Code-side Consent Mode v2 default-denied and `window.dataLayer` pushes are implemented, but triggers, GA4 Event tags, Consent Checks, and Key Events must be configured inside the GTM & GA4 web dashboards (see `ANALYTICS_SETUP_GUIDE.md`).

5. **Real-World Core Web Vitals & CrUX Field Data**
   - No Lighthouse or CrUX field scores are fabricated here. After deploying, measure real mobile LCP/INP/CLS via PageSpeed Insights and Google Search Console Core Web Vitals reports.

## Recommended Task 03 Scope (Post-Deployment)

1. **Align Instagram handle** across `index.html`, `src/data/properties.ts`, `src/data/seoCatalog.ts`, `src/lib/propertyOg.ts`, and `INSTAGRAM_ALLOWED_USERNAME`.
2. **Monitor GSC Coverage & Sitemap** 1–2 weeks after deployment to confirm soft-404s drop, `5xx` errors disappear, and Karve Nagar / populated locality hubs enter indexing cleanly.
3. **Photo dimension & WebP/AVIF optimization** if field LCP on property detail pages exceeds 2.5s.
4. **Content expansion for high-demand empty Pune localities** (`lohegaon`, `kalyani-nagar`, `dhanori`, etc.) only as real active inventory is onboarded — keep empty localities `noindex` until populated.
5. **External `withbroker.in` confusion check:** Continue ensuring canonical URLs, `sameAs`, and public references exclusively use `https://www.withbrokers.in/`.
