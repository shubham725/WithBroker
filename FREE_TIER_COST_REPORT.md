# Hosting, Pricing & Commercial-Use Compliance Report

**Audit Date:** 2026-12-19  
**Business Context:** **WithBroker (`www.withbrokers.in`) is a commercial real-estate business.** Any hosting or SaaS tier restricted to personal/non-commercial use violates provider Terms of Service and creates suspension risk.  
**Billing Action Taken:** **None.** No paid plans, credit cards, or billing activations were enabled.

---

## 1. Service-by-Service Audit Matrix

| Service | Free Tier Limits | Commercial Use Allowed? | Payment Method Required? | Verdict for WithBroker |
| --- | --- | --- | --- | --- |
| **Vercel Hobby** | 100 GB bandwidth, serverless functions | **NO** — strictly personal, non-commercial use (also permits AI training on Hobby content) | No | **NON-COMPLIANT.** Move off Vercel Hobby before commercial scaling. |
| **Vercel Pro** | $20/seat/month (includes $20 usage credit) | **YES** (commercial allowed; AI training opt-out) | Yes ($20/mo) | **Recommended zero-refactor production host** if budget allows. |
| **Cloudflare Pages + Workers Free** | Pages: unlimited static bandwidth, 500 builds/mo. Workers/Functions: 100k req/day, 10 ms CPU/req | **YES** (commercial allowed) | No | **Best free compliant option for static frontend**, but Node/Express API routes (`pg`, `firebase-admin`) require refactoring or hosting API elsewhere. Workers Paid starts at $5/mo base. |
| **Netlify Free** | Monthly credit/bandwidth/build caps | **YES** (standard Free tier allows commercial use; note separate Open Source plan forbids it) | No | **Viable compliant alternative**; requires verifying serverless timeout/size limits for `/api/instagram/*`. |
| **Render Free** | Sleeps after 15 min idle; free Postgres expires after 30 days | Technically allowed for MVPs/previews, **not intended for production** | No | **Not recommended** for production due to cold sleeps and 30-day DB expiry. Starter paid starts at $7+/mo. |
| **Neon PostgreSQL Free** | 1 GB storage/project, 100 CU-hours/mo, max 2 CU autoscaling, 5 GB egress/mo, 5-min scale-to-zero | **YES** | **No** | **COMPLIANT & sufficient** for Instagram metadata, JPEGs (up to 2.5 MiB each), scheduler logs (90-day auto-prune), and analytics (2-yr snapshot retention). |
| **Firebase Spark (Free)** | Firestore: 50k reads, 20k writes, 20k deletes/day, 1 GiB storage, 10 GiB egress/mo. Auth: 50k MAU (email/social) | **YES** | **No** (SMS auth & Cloud Functions require Blaze) | **COMPLIANT.** Existing app uses Firestore + Google Sign-In only (no Cloud Functions/SMS). |
| **GitHub Actions Free** | 2,000 min/mo (private repos); unlimited public | **YES** | **No** | **COMPLIANT** for optional scheduler trigger (30-min cron ≈ 1,440 short runs/mo). Precision is best-effort (possible minutes to 15–60 min delay). |
| **Cloudflare R2** | 10 GB/mo storage, 1M Class A ops, 10M Class B ops, $0 egress | **YES** | **YES — card required even inside free tier** | **Keep OPTIONAL / DISABLED** unless owner explicitly adds payment method. Single-image & carousel publishing work 100% without R2. |
| **Meta Instagram Graph API (`v22.0`)** | 100 API-published posts / rolling 24h (carousel = 1 post); Standard Access for own account (`@with_brokers`) | **YES** | **No** | **FREE & COMPLIANT.** Long-lived token expires every 60 days (refreshable via `ig_refresh_token` if ≥24h old and unexpired). |

---

## 2. Recommended Path Forward (Two Clear Choices)

### Option A — Lowest Engineering Effort ($20/month)
- Upgrade **Vercel Hobby → Vercel Pro** ($20/seat/month) to stay 100% compliant with zero code changes to `/api/instagram/*` or `vercel.json`.
- Keep **Neon Free**, **Firebase Spark**, **Meta Graph API (Free)**, and **GitHub Actions Free** at **$0/mo**.
- Keep **Cloudflare R2 disabled** until Reel auto-upload is explicitly approved.

### Option B — Strictly $0/month Compliant Hosting (Requires Engineering Migration)
- Migrate static Vite build to **Cloudflare Pages Free** (commercial allowed, unlimited bandwidth).
- Rewrite or adapter-wrap `/api/instagram/*` serverless handlers (currently Node Express-style using `pg`, `node:dns`, `node:crypto`, `firebase-admin`) to **Netlify Functions** (verify Node compatibility) or **Cloudflare Workers** (`nodejs_compat` + Hyperdrive/Neon HTTP serverless driver).
- Note: Expect significant testing effort around SSRF DNS checks (`node:dns`), raw `pg` pooling, and `firebase-admin` token verification in edge runtimes.

---

## 3. Storage & Cost Guardrails Built Into Code
- **Zero video bytes in PostgreSQL or Vercel** — Reels render locally in the browser (`mediabunny` + Canvas).
- **Poster JPEG ceiling** — 2.5 MiB max per image + `(listing_code, sha256)` deduplication index.
- **Bounded database retention** —
  - Scheduler runs & alerts: **90 days** (`pruneSchedulerLogs(90)`, added in Task 11).
  - Attribution events & analytics sync runs: **90 days** (`cleanupExpiredData`).
  - Account daily/28d snapshots: **2 years**.
- **Automation off by default** — prevents accidental background CU-hour drain on Neon Free.
