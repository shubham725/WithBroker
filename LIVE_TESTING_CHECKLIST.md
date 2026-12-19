# Live Production Testing Checklist

> **Important Distinction:** Automated tests (`185/185`) run against mocked Meta APIs and in-memory storage. Unauthenticated browser checks verified rendering and `/admin` gating only. **Every check below must be performed manually by the authenticated owner after deployment before marking live publishing or analytics sync verified.**

---

## 1. Public Website & SEO (No Login Required)
- [ ] `https://www.withbrokers.in/` loads cleanly on desktop and mobile with zero console errors.
- [ ] `/privacy-policy`, `/terms`, and `/data-deletion` return HTTP 200 and render full legal copy.
- [ ] `/robots.txt` and `/sitemap.xml` return valid responses and exclude `/admin` and `/api/instagram/*`.
- [ ] Visiting a listing URL with `?utm_source=instagram&utm_medium=bio&utm_campaign=smoke_test` records a privacy-safe visit event (no raw IP) after consenting to analytics.
- [ ] Confirm footer Instagram handle link matches your active handle (`@with_brokers` vs `@with_broker`).
- [ ] Review live property list for any placeholder locality data (observed `"2b"` entry in current catalog carousel).

## 2. Admin Authentication & Isolation
- [ ] Unauthenticated visit to `https://www.withbrokers.in/admin` shows **only** the Private Owner Admin Sign In card.
- [ ] Sign in with authorized WithBroker Google account succeeds.
- [ ] Signing in with any non-admin Google account is denied access to Instagram CRM & Firestore admin actions.
- [ ] Direct unauthenticated `GET /api/instagram/status`, `/api/instagram/analytics`, and `POST /api/instagram/schedule` return `401`.

## 3. Instagram Connection & Token Health
- [ ] Connection status shows `@with_brokers` connected with valid expiry countdown (60-day long-lived token window).
- [ ] Confirm `instagram_content_publish` permission is active.
- [ ] Verify token is **never** exposed in network response bodies or browser DevTools logs.
- [ ] Check whether `instagram_manage_insights` is granted (if not, add inside Meta Config `851853104689809` and reconnect once when ready).

## 4. Poster Templates, Draft Persistence & Smart Captions
- [ ] Switch across all **6 premium templates** (Royal Purple, Luxury Black & Gold, Minimal Clean White, Modern Real Estate, Bold Rent Highlight, Roommate & Flatmate Special).
- [ ] Customize brand color, rent highlight style, field visibility toggles, headline, selected photo, and aspect ratio (`4:5` / `1:1`).
- [ ] Save Draft → reload browser page → reopen Draft → confirm **exact** design, headline, photo, and aspect ratio restore identically.
- [ ] Generate smart caption + hashtags and verify clean formatting with rent, deposit, locality, listing ID, and WhatsApp contact.

## 5. Reels Studio (Local Export Without R2)
- [ ] Open Reels tab — confirm lazy chunk (`CrmInstagramReelsStudio-*.js`) loads on demand.
- [ ] Generate a 15-second 9:16 vertical MP4 locally in browser and verify playback + download works cleanly without server upload.
- [ ] Confirm automatic Reel scheduling is safely blocked (`REEL_HOSTING_REQUIRED`) when R2 is unconfigured.

## 6. Single-Image & Carousel Publishing (Only When Approved for Real Post)
- [ ] **Do NOT test with fake listings.** Use one real, approved, available Pune property.
- [ ] Test **Single Image** publish (or keep as draft until owner approves live post). Confirm Meta returns valid `ig_media_id` and `permalink`.
- [ ] Confirm duplicate-publish protection blocks accidentally re-publishing the same listing/idempotency key.
- [ ] Test **Carousel** (2–10 slides: cover poster + original photos + optional branded contact slide) when ready for a real multi-photo post. Confirm consistent aspect ratios and live permalink.

## 7. Scheduling Safety (Keep Live Cron Disabled During Initial Smoke Test)
- [ ] Open Calendar tab — confirm lazy chunk (`CrmInstagramCalendar-*.js`) loads on demand.
- [ ] Schedule a single-image draft for a future IST time → confirm status shows `scheduled` and live scheduler banner confirms **automation disabled by default**.
- [ ] Reschedule and then **Cancel** the test job; confirm status transitions to `cancelled` and nothing publishes.
- [ ] Verify database shows `crm_instagram_scheduler_runs` and `crm_instagram_scheduler_alerts` tables exist cleanly via `DATABASE_VERIFICATION.sql`.

## 8. Analytics & CRM Lead Funnel
- [ ] Open Analytics tab — confirm lazy chunk (`CrmInstagramAnalytics-*.js`) loads on demand.
- [ ] After insights permission is granted, trigger one **manual** Admin Sync (leave background cron disabled).
- [ ] Confirm real reach, views, likes, comments, saves, shares, and template IDs (`poster_template_id` / `reel_template_id`) persist across page reload.
- [ ] Confirm public attribution click/visit counters never create or inflate CRM `leads` counts.

## 9. Optional R2 Check (Skip Unless R2 Explicitly Enabled)
- [ ] Only if R2 billing & env vars are configured: upload a test Reel MP4 directly via presigned URL, verify HTTPS playback URL is reachable, and confirm cleanup protects drafts/`scheduled`/`processing` posts.
