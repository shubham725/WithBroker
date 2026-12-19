# Environment Variable Checklist

> **Zero secret values are included in this document.** Configure values exclusively in your hosting provider's encrypted server-side Environment Variables panel (never commit secrets to Git, never prefix server secrets with `VITE_`).

## 1. Required for Core Website & Instagram OAuth / Publishing

| Variable | Scope | Purpose | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server | Neon PostgreSQL pooled connection string (`sslmode=require`) | Required for OAuth tokens, posters, posts, scheduling, and analytics in production (no in-memory fallback allowed in prod). |
| `INSTAGRAM_APP_ID` | Server | Meta App ID (`1501420784857085`) | From Meta Developer Dashboard → App Settings → Basic. |
| `INSTAGRAM_APP_SECRET` | Server | Meta App Secret | Keep strictly server-side; never log or expose. |
| `INSTAGRAM_LOGIN_CONFIG_ID` | Server | Meta Unified Login Configuration ID (`851853104689809`) | Must include publish + insights permissions once enabled. |
| `INSTAGRAM_REDIRECT_URI` | Server | Exact OAuth callback URL (`https://www.withbrokers.in/api/instagram/callback`) | Must match Valid OAuth Redirect URIs in Meta Dashboard character-for-character. |
| `INSTAGRAM_TOKEN_ENCRYPTION_KEY` | Server | 32-byte key (64 hex chars or base64) for AES-256-GCM token encryption | Rotate only with a planned reconnect (rotating invalidates stored ciphertext). |
| `INSTAGRAM_ALLOWED_USERNAME` | Server | Allowed Instagram Business handle (`with_brokers`) | Blocks linking any unauthorized account. |
| `INSTAGRAM_GRAPH_API_VERSION` | Server | Meta Graph API version (`v22.0`) | Keep pinned to `v22.0` unless upgrading and re-testing. |
| `VITE_GOOGLE_MAPS_API_KEY` | Client (Public) | Scoped Google Maps JavaScript API key | Restrict by HTTP referrer (`https://www.withbrokers.in/*`) in Google Cloud Console. |

## 2. Firebase Admin Authentication (Recommended / Required for Sole-Admin Verification)

| Variable | Scope | Purpose | Notes |
| --- | --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Server | Service account JSON string for server-side Firebase Admin ID token verification | Alternatively supply individual admin credentials supported by the server loader. Never prefix with `VITE_`. |
| `ADMIN_ALLOWED_EMAILS` | Server (Optional override) | Comma-separated verified owner emails | Defaults to existing WithBroker owner email allowlist; keep in sync with `firestore.rules`. |

## 3. Disabled by Default — Keep Off Until Explicitly Approved

| Variable | Default / Required Value | Purpose |
| --- | --- | --- |
| `INSTAGRAM_SCHEDULER_ENABLED` | **`false`** | Master kill switch for automatic scheduled post execution. Keep `false` until migrations, hosting compliance, and manual dry-runs are signed off. |
| `INSTAGRAM_SCHEDULER_SECRET` | Set before enabling cron | High-entropy random Bearer token (≥32 bytes) used by GitHub Actions / cron callers for `/api/instagram/schedule` & analytics cron sync. |
| `INSTAGRAM_ANALYTICS_SYNC_ENABLED` | **`false`** | Master kill switch for background/cron Meta Insights sync. Manual admin sync can still be tested once insights permissions are granted. |
| `INSTAGRAM_MAX_SCHEDULED_PER_RUN` | Optional (`3` default) | Bounds posts published per worker invocation to respect serverless timeouts and Meta quotas. |

## 4. Optional — Cloudflare R2 (Reels Hosting & Auto-Cleanup)

> **Leave all R2 variables unset unless you explicitly activate Cloudflare R2 (payment method required on Cloudflare even within free tier).** Single-image posts and carousels work completely **without** R2. Automatic Reel scheduling is safely blocked (`REEL_HOSTING_REQUIRED`) while R2 is unconfigured.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_R2_ACCOUNT_ID` | Server | Cloudflare Account ID |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | Server | S3-compatible R2 API token access key |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Server | S3-compatible R2 API token secret key |
| `CLOUDFLARE_R2_BUCKET_NAME` | Server | Dedicated bucket name for temporary Reels |
| `CLOUDFLARE_R2_PUBLIC_BASE_URL` | Server | Public HTTPS custom domain/endpoint Meta fetches MP4s from |
| `R2_REEL_RETENTION_HOURS` | Server (Optional) | Grace window (default `24`) before confirmed-published temp MP4s become cleanup-eligible |

## 5. GitHub Actions Repository Secrets (Only If Enabling Scheduled Workflow)

| Secret Name | Purpose |
| --- | --- |
| `WITHBROKER_APP_URL` | Production origin (`https://www.withbrokers.in`) |
| `INSTAGRAM_SCHEDULER_SECRET` | Matches server-side `INSTAGRAM_SCHEDULER_SECRET` |

> In `.github/workflows/instagram-scheduler.yml`, keep the `schedule:` cron lines commented out until approved for live automation.
