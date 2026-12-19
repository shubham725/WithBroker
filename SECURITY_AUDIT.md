# WithBroker Instagram Marketing — Security Audit

**Audit Date:** 2026-12-19  
**Scope:** Tasks 01–10 (OAuth, Publishing, Posters, Drafts, Carousels, Reels, Optional R2, Scheduling, Analytics, Attribution, Firestore Rules, Dependencies)  
**Verdict:** Strong baseline security posture; 2 targeted maintenance/integrity fixes applied, zero critical runtime vulnerabilities found in application code.

---

## 1. Control-by-Control Verification

| Area | Status | Evidence & Notes |
| --- | --- | --- |
| **Firebase Admin Authentication** | PASS | Admin API endpoints verify Firebase ID tokens and enforce verified sole-admin email allowlist (`yogeshbkumbhar0.2@gmail.com` / `shubhamkumbhar726@gmail.com`) via `verifyAdmin` and `firestore.rules` `isSoleAdmin()`. Unauthenticated `/admin` renders only the sign-in screen. |
| **Instagram Account Restriction** | PASS | OAuth callback verifies connected Instagram username matches `INSTAGRAM_ALLOWED_USERNAME` (`with_brokers`) before saving encrypted credentials. |
| **Encrypted Token Storage (AES-256-GCM)** | PASS | Access tokens are encrypted with AES-256-GCM using `INSTAGRAM_TOKEN_ENCRYPTION_KEY` before persistence in `crm_instagram_connections` (or private Firestore doc). Never returned to client API responses or logs. |
| **OAuth CSRF / State / Nonce** | PASS | `POST /api/instagram/connect` generates cryptographic single-use `state` and `nonce`, stores SHA-256 hashes server-side with 10-min TTL, binds `nonce` to an `HttpOnly; Secure; SameSite=None; Path=/api/instagram` cookie, and compares with `crypto.timingSafeEqual`. Cookie intentionally remains unpartitioned so Meta popup top-level redirects preserve cookie delivery across Chrome iframe boundaries (verified by `instagramOAuth.test.ts`). |
| **Public API Rate Limiting** | PASS | Public attribution endpoint (`POST /api/instagram/attribution`) enforces in-memory rate limiting keyed with an ephemeral process salt and bounded payloads. |
| **SQL Injection Protection** | PASS | Every PostgreSQL query across `src/lib/instagramStorage.ts` and `src/lib/instagramAnalytics.ts` uses parameterized placeholders (`$1`, `$2`, ...). No raw string interpolation of user input into SQL. |
| **SSRF & Redirect Protection** | PASS | Server-side image fetching (`src/lib/instagramPublishing.ts:290-385`) resolves DNS, blocks private/loopback/link-local/reserved IPv4 & IPv6 ranges, sets `redirect: 'error'`, enforces MIME allowlist, and caps response body size at 5 MB. |
| **XSS & Output Sanitization** | PASS | Static scan across `src/`, `api/`, and `server.ts` found zero `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, or `child_process` calls. OAuth callback HTML escapes dynamic text via `escapeHtml()` and script JSON via `safeJsonForScript()`. |
| **Secret Exposure** | PASS | Only `VITE_GOOGLE_MAPS_API_KEY` (public, referrer-scoped browser key) uses the `VITE_` prefix. All Meta secrets, DB URLs, encryption keys, cron secrets, and R2 credentials are server-side only. Zero hardcoded secrets found. |
| **Cron Endpoint Authorization** | PASS | Scheduled publisher and analytics sync endpoints accept either verified admin Firebase token or `Authorization: Bearer <INSTAGRAM_SCHEDULER_SECRET>` verified via `crypto.timingSafeEqual`. Both live triggers remain **disabled by default** (`INSTAGRAM_SCHEDULER_ENABLED=false`, `INSTAGRAM_ANALYTICS_SYNC_ENABLED=false`). |
| **Duplicate Publishing Prevention** | PASS | Uses unique `idempotency_key` on `crm_instagram_posts` and atomic `claimPostForPublishing`. Uncertain publish outcomes and posts with an existing `igContainerId` disable automatic retries (`retrySafe = false`). |
| **Concurrent Scheduling Races** | PASS | `claimDueScheduledPosts` acquires a durable UTC lease (`schedule_lease_expires_at`, `schedule_locked_by`) preventing parallel cron/admin workers from claiming the same post. |
| **R2 Presigned Upload Security** | PASS | Direct browser-to-R2 PUT uses short-lived server-generated presigned URLs after sole-admin verification; validates content type (`video/mp4`), size cap, and object prefix (`reels/temp/...`). Cleanup strictly protects drafts, `scheduled`, `processing`, `publishing`, uncertain failures, and recently published Reels within retention window. |
| **Privacy-Safe Attribution Tracking** | PASS | Stores SHA-256 daily-hashed session tokens only — **never raw visitor IP addresses or personal contact details**. Regression test confirms `x-forwarded-for` IP is never persisted. |
| **Attribution Event Spoofing Defense** | PASS | `POST /api/instagram/attribution` explicitly rejects `'enquiry_submitted'` (HTTP 400). `buildInstagramCrmFunnel` counts `attributedEnquiries` **strictly from authenticated CRM `leads` records** — public beacons cannot forge or inflate confirmed CRM leads or revenue. |

---

## 2. Targeted Fixes Applied in Task 11
1. **Analytics Template Persistence Integrity:** Fixed schema/storage omission where `poster_template_id` and `reel_template_id` were dropped by Neon PostgreSQL `saveMediaMetric` / `listMediaMetrics`. Updated `migrations/008_instagram_analytics.sql`, `PRODUCTION_MIGRATIONS.sql`, and `src/lib/instagramAnalytics.ts`, with a regression test.
2. **Bounded Scheduler Log Retention:** Added `pruneSchedulerLogs(90)` across storage adapters (`src/lib/instagramStorage.ts`) and wired non-fatal invocation at the end of `runScheduledInstagramPublisher` (`src/lib/instagramScheduler.ts`) to prevent unbounded table growth on Neon Free (1 GB cap), with a regression test.

---

## 3. Dependency Vulnerability Audit (`bun audit`, Read-Only)

No blind major upgrades were run during this audit. All 12 reported advisories are **transitive** dependencies:

| Package | Severity | Path / Origin | Production Runtime Impact on Linux / Vercel | Action |
| --- | --- | --- | --- | --- |
| `cross-spawn` (7.0.6) | 1 critical, 2 high | `eslint` (devDependency) | **None** — dev-only and Windows-specific | Monitor; upgrade ESLint ecosystem in scheduled maintenance |
| `websocket-driver` (0.8.0) | 5 high | `firebase > @firebase/database-compat` | **Low / Unused** — app uses Cloud Firestore, not Realtime Database | Keep locked; evaluate removing compat imports when upgrading Firebase SDK |
| `@grpc/grpc-js` (1.9.16, 1.14.7) | 1 high, 1 low | `firebase` / `firebase-admin` | **Low** — advisory affects gRPC server TLS auth context (not used by outbound Firestore client) | Update during next routine `firebase-admin` minor release |
| `esbuild` (0.18.20, 0.25.12, 0.28.2) | 1 moderate | `drizzle-kit` / `tsx` / `vite` (dev tools) | **None** — dev-server CORS advisory (`<=0.24.2`); not exposed in static/serverless production | Monitor `drizzle-kit` updates |
| `minimatch` (11.0.9) | 1 low | `eslint` / `@firebase/eslint-plugin-security-rules` (devDependencies) | **None** — dev-only | Upgrade alongside ESLint |

---

## 4. Remaining Manual Security Items Before Go-Live
1. Verify production Vercel environment variables contain **unique high-entropy values** for `INSTAGRAM_TOKEN_ENCRYPTION_KEY` (32-byte hex/base64) and `INSTAGRAM_SCHEDULER_SECRET` — never reuse dev keys.
2. Confirm `INSTAGRAM_ALLOWED_USERNAME=with_brokers` is set in production.
3. Keep `VITE_GOOGLE_MAPS_API_KEY` HTTP-referrer restricted in Google Cloud Console to `https://www.withbrokers.in/*`.
4. Confirm `.github/workflows/instagram-scheduler.yml` keeps `schedule:` commented out until automatic scheduling is explicitly approved and `INSTAGRAM_SCHEDULER_ENABLED=true` is intentionally set.
5. Note: Minor UI wording discrepancy observed during unauthenticated browser check — footer displays `Instagram (@with_broker)` while `INSTAGRAM_ALLOWED_USERNAME` is `with_brokers`. Verify the live Instagram handle matches before announcing campaigns.
